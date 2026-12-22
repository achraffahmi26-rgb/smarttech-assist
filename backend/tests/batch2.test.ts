import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execFileSync, execSync } from "child_process";
import fs from "fs";
import os from "os";
import path from "path";
import request from "supertest";
import bcrypt from "bcryptjs";
import express from "express";
import { notificationPriorityForType, sortNotifications } from "../src/notifications";
import { base32Encode, totpCode, verifyTotp } from "../src/totp";
import { csvEscape, toCsv } from "../src/csv";
import { createRateLimiter } from "../src/middleware";
import { parseDateOnly, slotsForDate } from "../src/appointments";

// Isolated SQLite DB for batch-2 API tests (set before importing app).
process.env.DATABASE_URL = "file:./test-batch2.db";
process.env.JWT_SECRET = "test-secret-batch2";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let app: any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let prisma: any;

const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

describe("pure modules: notifications, TOTP, CSV, rate limit, slots", () => {
  it("derives notification priority from event type, urgent upgrades", () => {
    expect(notificationPriorityForType("QUOTE_PENDING")).toBe("HIGH");
    expect(notificationPriorityForType("REPAIR_DONE")).toBe("HIGH");
    expect(notificationPriorityForType("PC_READY")).toBe("HIGH");
    expect(notificationPriorityForType("INCIDENT_RESOLVED")).toBe("HIGH");
    expect(notificationPriorityForType("TICKET_MESSAGE")).toBe("NORMAL");
    expect(notificationPriorityForType("INCIDENT_JOINED")).toBe("LOW");
    expect(notificationPriorityForType("TICKET_CREATED", { urgent: true })).toBe("HIGH");
    expect(notificationPriorityForType("WHATEVER")).toBe("NORMAL");
  });

  it("sorts unread first, then priority, then newest", () => {
    const sorted = sortNotifications([
      { isRead: true, priority: "HIGH", createdAt: new Date(3000) },
      { isRead: false, priority: "LOW", createdAt: new Date(2000) },
      { isRead: false, priority: "HIGH", createdAt: new Date(1000) },
      { isRead: false, priority: "NORMAL", createdAt: new Date(4000) },
    ]);
    expect(sorted.map((n) => n.priority)).toEqual(["HIGH", "NORMAL", "LOW", "HIGH"]);
  });

  it("matches the RFC 4226/6238 test vector and ±1 window", () => {
    // RFC secret: ASCII "12345678901234567890", T=59s -> 94287082 (8 digits).
    const secret = base32Encode(Buffer.from("12345678901234567890", "ascii"));
    expect(secret).toBe("GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
    expect(totpCode(secret, 59_000, 8)).toBe("94287082");
    expect(totpCode(secret, 59_000)).toBe("287082");
    expect(verifyTotp(secret, "287082", 59_000)).toBe(true);
    expect(verifyTotp(secret, "287082", 59_000 + 30_000)).toBe(true); // +1 step
    expect(verifyTotp(secret, "287082", 59_000 + 120_000)).toBe(false);
    expect(verifyTotp(secret, "000000", 59_000)).toBe(false);
    expect(verifyTotp(secret, "abcdef", 59_000)).toBe(false);
  });

  it("escapes CSV quotes, commas, newlines and formulas, with BOM", () => {
    expect(csvEscape('a,"b"')).toBe('"a,""b"""');
    expect(csvEscape("=SUM(A1:A2)")).toBe("'=SUM(A1:A2)");
    expect(csvEscape(null)).toBe("");
    const csv = toCsv(["a", "b"], [["x\ny", 1]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"x\ny",1');
  });

  it("rate limiter returns 429 JSON after the budget", async () => {
    const limited = express();
    limited.use(createRateLimiter({ name: "test", windowMs: 60_000, max: 2 }));
    limited.get("/x", (_req, res) => res.json({ ok: true }));
    expect((await request(limited).get("/x")).status).toBe(200);
    expect((await request(limited).get("/x")).status).toBe(200);
    const third = await request(limited).get("/x");
    expect(third.status).toBe(429);
    expect(third.body.error).toBeTruthy();
    expect(third.body.retryAfterSeconds).toBeGreaterThan(0);
    expect(third.headers["retry-after"]).toBeTruthy();
  });

  it("builds working-hour slots and excludes booked ranges", () => {
    expect(parseDateOnly("2027-02-30")).toBeNull();
    expect(parseDateOnly("05/01/2027")).toBeNull();
    const date = parseDateOnly("2027-01-05")!;
    const booked = [{
      startsAt: new Date(2027, 0, 5, 9, 30),
      endsAt: new Date(2027, 0, 5, 10, 30),
    }];
    const slots = slotsForDate(date, booked);
    expect(slots).toHaveLength(6); // 9,10,11,14,15,16
    expect(slots.filter((s) => s.available)).toHaveLength(4);
    expect(slots[0].available).toBe(false);
    expect(slots[3].startsAt.getHours()).toBe(14);
  });
});

describe("API batch2: notifications, QR, chat, appointments, analytics, export, search, 2FA", () => {
  let adminToken = "";
  let techToken = "";
  let tech2Token = "";
  let studentToken = "";
  let student2Token = "";
  let techId = 0;
  let tech2Id = 0;
  let categoryId = 0;
  let articleId = 0;
  let draftArticleId = 0;
  let ticketId = 0;
  let ticketCode = "";
  let ticket2Code = "";
  let quoteId = 0;

  beforeAll(async () => {
    execSync("npx prisma db push --schema prisma/schema.dev.prisma --skip-generate", {
      cwd: path.join(__dirname, ".."),
      env: { ...process.env, DATABASE_URL: "file:./test-batch2.db" },
      stdio: "pipe",
    });
    ({ app } = await import("../src/app"));
    ({ prisma } = await import("../src/prisma"));
    await prisma.priorityRule.create({ data: {} });
    const category = await prisma.category.create({
      data: { name: "Wi-Fi & réseau", slug: "wifi-reseau", kind: "CONNECTIVITY" },
    });
    categoryId = category.id;
    const admin = await prisma.user.create({
      data: {
        email: "admin@batch2.local", passwordHash: await bcrypt.hash("Admin123!", 10),
        firstName: "Admin", lastName: "Batch2", role: "ADMIN",
      },
    });
    const article = await prisma.knowledgeArticle.create({
      data: {
        title: "Wi-Fi qui se déconnecte", slug: "wifi-deconnecte", categoryKind: "CONNECTIVITY",
        keywords: "wifi,deconnecte", description: "Aide wifi", steps: "Oubliez le réseau",
        difficulty: "FACILE", status: "VALIDATED", authorId: admin.id,
      },
    });
    articleId = article.id;
    const draft = await prisma.knowledgeArticle.create({
      data: {
        title: "Brouillon draftword", slug: "brouillon-draftword", categoryKind: "SOFTWARE",
        keywords: "draftword", description: "", steps: "Secret",
        difficulty: "FACILE", status: "DRAFT", authorId: admin.id,
      },
    });
    draftArticleId = draft.id;
    const tech = await prisma.user.create({
      data: {
        email: "tech@batch2.local", passwordHash: await bcrypt.hash("Tech123!", 10),
        firstName: "Tech", lastName: "Batch2", role: "TECHNICIAN",
        technicianProfile: { create: { specialties: "RESEAU", isAvailable: true } },
      },
    });
    techId = tech.id;
    const tech2 = await prisma.user.create({
      data: {
        email: "tech2@batch2.local", passwordHash: await bcrypt.hash("Tech123!", 10),
        firstName: "Autre", lastName: "Tech", role: "TECHNICIAN",
        technicianProfile: { create: { specialties: "", isAvailable: false } },
      },
    });
    tech2Id = tech2.id;

    const login = async (email: string, password: string) =>
      (await request(app).post("/api/auth/login").send({ email, password })).body.token;
    adminToken = await login("admin@batch2.local", "Admin123!");
    techToken = await login("tech@batch2.local", "Tech123!");
    tech2Token = await login("tech2@batch2.local", "Tech123!");
    const register = async (email: string, firstName: string) =>
      (await request(app).post("/api/auth/register").send({
        email, password: "Student123!", firstName, lastName: "Batch2", yearLevel: 4,
      })).body.token;
    studentToken = await register("etu@batch2.local", "Etu");
    student2Token = await register("etu2@batch2.local", "EtuDeux");
  }, 60_000);

  afterAll(async () => {
    await prisma.$disconnect();
    const dbPath = path.join(__dirname, "..", "prisma", "test-batch2.db");
    if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
  });

  it("creates an urgent ticket and emits prioritized notifications", async () => {
    const res = await request(app).post("/api/tickets").set(auth(studentToken)).send({
      title: 'Wifi "coupé", avant examen',
      description: "Le wifi se déconnecte toutes les 5 minutes.",
      categoryId, severity: 5, academicUrgency: 5, studyImpact: 5, hasAlternative: false,
    });
    expect(res.status).toBe(201);
    ticketId = res.body.id;
    ticketCode = res.body.code;
    expect(res.body.technicianId).toBe(techId);

    const mine = await request(app).get("/api/notifications?unread=1").set(auth(studentToken));
    expect(mine.status).toBe(200);
    const created = mine.body.notifications.find((n: any) => n.type === "TICKET_CREATED");
    expect(created.priority).toBe("HIGH"); // urgent ticket
    expect(mine.body.unreadCount).toBeGreaterThanOrEqual(1);

    const techNotifs = await request(app).get("/api/notifications").set(auth(techToken));
    const assigned = techNotifs.body.notifications.find((n: any) => n.type === "TICKET_ASSIGNED");
    expect(assigned.priority).toBe("HIGH");

    const count = await request(app).get("/api/notifications/unread-count").set(auth(studentToken));
    expect(count.body.unreadCount).toBe(mine.body.unreadCount);
  });

  it("quote approval is HIGH, unread filter/sort/read/read-all work", async () => {
    const quote = await request(app)
      .post(`/api/tickets/${ticketId}/part-quotes`).set(auth(techToken))
      .send({ partName: "Carte Wi-Fi", priceMad: 250 });
    expect(quote.status).toBe(201);
    quoteId = quote.body.id;

    const unread = await request(app).get("/api/notifications?unread=1").set(auth(studentToken));
    expect(unread.body.notifications.every((n: any) => !n.isRead)).toBe(true);
    expect(unread.body.notifications[0].priority).toBe("HIGH");
    const pending = unread.body.notifications.find((n: any) => n.type === "QUOTE_PENDING");
    expect(pending.priority).toBe("HIGH");

    const read = await request(app)
      .patch(`/api/notifications/${pending.id}/read`).set(auth(studentToken));
    expect(read.status).toBe(200);
    expect(read.body.isRead).toBe(true);
    // Another user's notification is not readable/markable.
    const foreign = await request(app)
      .patch(`/api/notifications/${pending.id}/read`).set(auth(student2Token));
    expect(foreign.status).toBe(404);

    await request(app).patch("/api/notifications/read-all").set(auth(studentToken));
    const count = await request(app).get("/api/notifications/unread-count").set(auth(studentToken));
    expect(count.body.unreadCount).toBe(0);
  });

  it("chat list endpoint, notification to the other party, timeline event", async () => {
    const sent = await request(app)
      .post(`/api/tickets/${ticketId}/messages`).set(auth(studentToken))
      .send({ body: "Bonjour, le wifi coupe toujours." });
    expect(sent.status).toBe(201);

    const list = await request(app).get(`/api/tickets/${ticketId}/messages`).set(auth(techToken));
    expect(list.status).toBe(200);
    expect(list.body).toHaveLength(1);
    expect(list.body[0].author.firstName).toBe("Etu");

    const techNotifs = await request(app).get("/api/notifications?unread=1").set(auth(techToken));
    expect(techNotifs.body.notifications.some((n: any) => n.type === "TICKET_MESSAGE")).toBe(true);

    const forbidden = await request(app)
      .get(`/api/tickets/${ticketId}/messages`).set(auth(student2Token));
    expect(forbidden.status).toBe(403);

    const detail = await request(app).get(`/api/tickets/${ticketId}`).set(auth(studentToken));
    expect(detail.body.timeline.some((t: any) => t.action === "MESSAGE_SENT")).toBe(true);
  });

  it("QR payload and by-code lookup are strictly authorized", async () => {
    const qr = await request(app).get(`/api/tickets/${ticketId}/qr`).set(auth(studentToken));
    expect(qr.status).toBe(200);
    expect(qr.body.code).toBe(ticketCode);
    expect(qr.body.payload).toBe(`smarttech://ticket/${ticketCode}`);
    expect(qr.body.url).toBe(`/api/tickets/by-code/${ticketCode}`);

    expect((await request(app).get(`/api/tickets/by-code/${ticketCode}`).set(auth(techToken))).status).toBe(200);
    expect((await request(app).get(`/api/tickets/by-code/${ticketCode}`).set(auth(adminToken))).status).toBe(200);
    // Other student refused; any technician may verify a scanned ticket
    // (Fahmi spec 2026-12-22: scan QR to verify date/problem, then take charge).
    expect((await request(app).get(`/api/tickets/by-code/${ticketCode}`).set(auth(student2Token))).status).toBe(403);
    expect((await request(app).get(`/api/tickets/by-code/${ticketCode}`).set(auth(tech2Token))).status).toBe(200);
    expect((await request(app).get(`/api/tickets/${ticketId}/qr`).set(auth(student2Token))).status).toBe(403);
    expect((await request(app).get("/api/tickets/by-code/ST-1999-9999").set(auth(adminToken))).status).toBe(404);
  });

  it("appointments: type, availability, double-booking, reschedule, cancel", async () => {
    const at = (hour: number, minute = 0) => new Date(2027, 0, 5, hour, minute).toISOString();
    const before = await request(app)
      .get(`/api/appointments/availability?technicianId=${techId}&date=2027-01-05`)
      .set(auth(studentToken));
    expect(before.status).toBe(200);
    expect(before.body.freeSlots).toHaveLength(6);
    expect((await request(app)
      .get("/api/appointments/availability?technicianId=99999&date=2027-01-05")
      .set(auth(studentToken))).status).toBe(404);
    expect((await request(app)
      .get(`/api/appointments/availability?technicianId=${techId}&date=2027-02-30`)
      .set(auth(studentToken))).status).toBe(400);

    const created = await request(app).post("/api/appointments").set(auth(studentToken)).send({
      ticketId, technicianId: techId, startsAt: at(9), endsAt: at(10),
    });
    expect(created.status).toBe(201);
    expect(created.body.type).toBe("DIAGNOSTIC_PHYSIQUE");
    expect(created.body.status).toBe("PENDING");
    const appt1 = created.body.id;

    const after = await request(app)
      .get(`/api/appointments/availability?technicianId=${techId}&date=2027-01-05`)
      .set(auth(studentToken));
    expect(after.body.freeSlots).toHaveLength(5);
    expect(after.body.slots[0].available).toBe(false);

    // Technician double-booking (another student, same slot).
    const techConflict = await request(app).post("/api/appointments").set(auth(student2Token)).send({
      technicianId: techId, startsAt: at(9, 30), endsAt: at(10, 30),
    });
    expect(techConflict.status).toBe(409);
    // Student double-booking (same student, other technician, same slot).
    const studentConflict = await request(app).post("/api/appointments").set(auth(studentToken)).send({
      technicianId: tech2Id, startsAt: at(9, 30), endsAt: at(10, 30),
      type: "VERIFICATION_POST_REPARATION",
    });
    expect(studentConflict.status).toBe(409);
    expect(studentConflict.body.error).toContain("étudiant");

    // Confirm -> student notified APPOINTMENT_CONFIRMED.
    const confirmed = await request(app)
      .patch(`/api/appointments/${appt1}`).set(auth(techToken)).send({ status: "CONFIRMED" });
    expect(confirmed.status).toBe(200);
    const notifs = await request(app).get("/api/notifications?unread=1").set(auth(studentToken));
    expect(notifs.body.notifications.some((n: any) => n.type === "APPOINTMENT_CONFIRMED")).toBe(true);

    // Second appointment, reschedule into a conflict -> 409, then success.
    const second = await request(app).post("/api/appointments").set(auth(studentToken)).send({
      ticketId, technicianId: techId, startsAt: at(10), endsAt: at(11),
      type: "REMPLACEMENT_PIECE",
    });
    expect(second.status).toBe(201);
    expect(second.body.type).toBe("REMPLACEMENT_PIECE");
    const clash = await request(app)
      .patch(`/api/appointments/${second.body.id}`).set(auth(studentToken))
      .send({ startsAt: at(9, 30), endsAt: at(10, 30) });
    expect(clash.status).toBe(409);
    const moved = await request(app)
      .patch(`/api/appointments/${second.body.id}`).set(auth(studentToken))
      .send({ startsAt: at(14) });
    expect(moved.status).toBe(200);
    expect(new Date(moved.body.endsAt).getTime() - new Date(moved.body.startsAt).getTime())
      .toBe(3600_000); // duration preserved
    expect(moved.body.status).toBe("PENDING"); // student reschedule re-pends

    // Cancel alias frees the slot.
    const cancelled = await request(app)
      .delete(`/api/appointments/${second.body.id}`).set(auth(studentToken));
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.status).toBe("CANCELLED");
    const finalAvail = await request(app)
      .get(`/api/appointments/availability?technicianId=${techId}&date=2027-01-05`)
      .set(auth(studentToken));
    expect(finalAvail.body.freeSlots).toHaveLength(5); // only 9h booked
  });

  it("repair + resolution notify PC_READY; satisfaction analytics scoped", async () => {
    const decision = await request(app)
      .post(`/api/part-quotes/${quoteId}/decision`).set(auth(studentToken))
      .send({ decision: "ACCEPTED" });
    expect(decision.status).toBe(200);
    const repair = await request(app)
      .post(`/api/tickets/${ticketId}/repair`).set(auth(techToken))
      .send({ summary: "Carte Wi-Fi remplacée", partReplaced: "Carte Wi-Fi" });
    expect(repair.status).toBe(201);
    const resolved = await request(app)
      .patch(`/api/tickets/${ticketId}/status`).set(auth(techToken)).send({ status: "RESOLU" });
    expect(resolved.status).toBe(200);

    const notifs = await request(app).get("/api/notifications?unread=1").set(auth(studentToken));
    const repairNotif = notifs.body.notifications.find((n: any) => n.type === "REPAIR_DONE");
    expect(repairNotif.priority).toBe("HIGH");
    expect(notifs.body.notifications.some(
      (n: any) => n.type === "PC_READY" && n.priority === "HIGH",
    )).toBe(true);

    const feedback = await request(app)
      .post(`/api/tickets/${ticketId}/feedback`).set(auth(studentToken))
      .send({ rating: 5, comment: "Super, rapide" });
    expect(feedback.status).toBe(201);

    // Second resolved ticket (student 2, rating 3) for the average.
    const t2 = await request(app).post("/api/tickets").set(auth(student2Token)).send({
      title: "Wifi lent au foyer", description: "Le wifi est très lent le soir.",
      categoryId, severity: 2, academicUrgency: 2, studyImpact: 2, hasAlternative: true,
    });
    expect(t2.status).toBe(201);
    ticket2Code = t2.body.code;
    await request(app).patch(`/api/tickets/${t2.body.id}/status`)
      .set(auth(techToken)).send({ status: "RESOLU" });
    await request(app).post(`/api/tickets/${t2.body.id}/feedback`)
      .set(auth(student2Token)).send({ rating: 3, comment: "Correct" });

    const admin = await request(app).get("/api/admin/satisfaction").set(auth(adminToken));
    expect(admin.status).toBe(200);
    expect(admin.body.count).toBe(2);
    expect(admin.body.averageRating).toBe(4);
    expect(admin.body.distribution).toEqual({ "1": 0, "2": 0, "3": 1, "4": 0, "5": 1 });
    expect(admin.body.byTechnician[0]).toMatchObject({ technicianId: techId, count: 2 });
    expect(admin.body.recentComments).toHaveLength(2);

    const mine = await request(app).get("/api/admin/satisfaction?mine=1").set(auth(techToken));
    expect(mine.body.scope).toBe("mine");
    expect(mine.body.count).toBe(2);
    // Technician scope is forced: asking for another technician changes nothing.
    const forced = await request(app)
      .get(`/api/admin/satisfaction?technicianId=${techId}`).set(auth(tech2Token));
    expect(forced.body.count).toBe(0);
    expect((await request(app).get("/api/admin/satisfaction").set(auth(studentToken))).status).toBe(403);
  });

  it("KB feedback upserts, stats in payload, feeds diagnosis ranking stats", async () => {
    const first = await request(app)
      .post(`/api/knowledge/${articleId}/feedback`).set(auth(studentToken))
      .send({ helpful: true });
    expect(first.status).toBe(201);
    expect(first.body).toMatchObject({ helpfulCount: 1, notHelpfulCount: 0, helpfulRate: 1 });

    const changed = await request(app)
      .post(`/api/knowledge/${articleId}/feedback`).set(auth(studentToken))
      .send({ helpful: false, comment: "Pas marché chez moi" });
    expect(changed.body).toMatchObject({ helpfulCount: 0, notHelpfulCount: 1, helpfulRate: 0 });

    const second = await request(app)
      .post(`/api/knowledge/${articleId}/feedback`).set(auth(student2Token))
      .send({ helpful: true });
    expect(second.body).toMatchObject({ helpfulCount: 1, notHelpfulCount: 1, helpfulRate: 0.5 });

    const list = await request(app).get("/api/knowledge").set(auth(studentToken));
    const article = list.body.find((a: any) => a.id === articleId);
    expect(article).toMatchObject({ helpfulCount: 1, notHelpfulCount: 1, helpfulRate: 0.5 });

    const single = await request(app).get(`/api/knowledge/${articleId}`).set(auth(studentToken));
    expect(single.body.helpfulRate).toBe(0.5);
    // Drafts stay invisible to students, feedback included.
    expect((await request(app)
      .post(`/api/knowledge/${draftArticleId}/feedback`).set(auth(studentToken))
      .send({ helpful: true })).status).toBe(404);
    expect((await request(app)
      .get(`/api/knowledge/${draftArticleId}`).set(auth(studentToken))).status).toBe(404);

    const { getArticleOutcomeStats } = await import("../src/diagnosisSessions");
    const stats = await getArticleOutcomeStats();
    const entry = (stats instanceof Map ? stats.get(articleId) : stats[articleId])!;
    expect(entry.resolved).toBeGreaterThanOrEqual(1); // helpful vote
    expect(entry.failed).toBeGreaterThanOrEqual(1); // not-helpful vote
  });

  it("CSV exports are scoped, escaped, BOM-prefixed and secret-free", async () => {
    const mine = await request(app).get("/api/export/tickets.csv").set(auth(studentToken));
    expect(mine.status).toBe(200);
    expect(mine.headers["content-type"]).toContain("text/csv");
    expect(mine.text.charCodeAt(0)).toBe(0xfeff);
    expect(mine.text).toContain(ticketCode);
    expect(mine.text).not.toContain(ticket2Code);
    expect(mine.text).toContain('""coupé""'); // quote escaping

    const techCsv = await request(app).get("/api/export/tickets.csv").set(auth(techToken));
    expect(techCsv.text).toContain(ticketCode);
    expect(techCsv.text).toContain(ticket2Code);
    const tech2Csv = await request(app).get("/api/export/tickets.csv").set(auth(tech2Token));
    expect(tech2Csv.text).not.toContain(ticketCode);

    const users = await request(app).get("/api/export/users.csv").set(auth(adminToken));
    expect(users.status).toBe(200);
    expect(users.text).toContain("etu@batch2.local");
    expect(users.text).not.toContain("passwordHash");
    expect(users.text).not.toContain("totpSecret");
    expect(users.text).not.toContain("$2"); // no bcrypt hashes
    expect((await request(app).get("/api/export/users.csv").set(auth(studentToken))).status).toBe(403);
    expect((await request(app).get("/api/export/users.csv").set(auth(techToken))).status).toBe(403);
  });

  it("advanced search is grouped and role-scoped", async () => {
    const studentSearch = await request(app)
      .get(`/api/search?q=${ticket2Code}&type=tickets`).set(auth(studentToken));
    expect(studentSearch.status).toBe(200);
    expect(studentSearch.body.counts.tickets).toBe(0); // not their ticket

    const ownSearch = await request(app)
      .get("/api/search?q=wifi&type=tickets").set(auth(studentToken));
    expect(ownSearch.body.results.tickets.some((t: any) => t.code === ticketCode)).toBe(true);
    expect(ownSearch.body.results.users).toEqual([]);

    const studentKb = await request(app)
      .get("/api/search?q=draftword&type=knowledge").set(auth(studentToken));
    expect(studentKb.body.counts.knowledge).toBe(0); // draft hidden
    const adminKb = await request(app)
      .get("/api/search?q=draftword&type=knowledge").set(auth(adminToken));
    expect(adminKb.body.counts.knowledge).toBe(1);

    const studentUsers = await request(app)
      .get("/api/search?q=tech@batch2&type=users").set(auth(studentToken));
    expect(studentUsers.body.counts.users).toBe(0);
    const adminUsers = await request(app)
      .get("/api/search?q=tech@batch2&type=users").set(auth(adminToken));
    expect(adminUsers.body.counts.users).toBe(1);
    expect(adminUsers.body.results.users[0].passwordHash).toBeUndefined();

    const grouped = await request(app).get("/api/search?q=wifi").set(auth(adminToken));
    expect(grouped.body.results).toHaveProperty("tickets");
    expect(grouped.body.results).toHaveProperty("users");
    expect(grouped.body.results).toHaveProperty("knowledge");
    expect(grouped.body.results.knowledge[0]).toHaveProperty("helpfulRate");

    expect((await request(app).get("/api/search").set(auth(adminToken))).status).toBe(400);
    expect((await request(app).get("/api/search?q=x&type=bogus").set(auth(adminToken))).status).toBe(400);
  });

  it("TOTP 2FA: setup, enable, login gate, disable, secret never exposed", async () => {
    const setup = await request(app).post("/api/auth/2fa/setup").set(auth(student2Token));
    expect(setup.status).toBe(200);
    const secret = setup.body.secret;
    expect(secret).toMatch(/^[A-Z2-7]+$/);
    expect(setup.body.otpauthUrl).toContain("otpauth://totp/");
    expect(setup.body.totpEnabled).toBe(false);

    // Not enabled yet: login without code still works.
    const beforeEnable = await request(app).post("/api/auth/login")
      .send({ email: "etu2@batch2.local", password: "Student123!" });
    expect(beforeEnable.status).toBe(200);

    const validCodes = new Set([
      totpCode(secret, Date.now() - 30_000),
      totpCode(secret),
      totpCode(secret, Date.now() + 30_000),
    ]);
    const wrong = ["000000", "111111", "222222"].find((c) => !validCodes.has(c))!;
    expect((await request(app).post("/api/auth/2fa/enable")
      .set(auth(student2Token)).send({ code: wrong })).status).toBe(401);

    const enabled = await request(app).post("/api/auth/2fa/enable")
      .set(auth(student2Token)).send({ code: totpCode(secret) });
    expect(enabled.status).toBe(200);
    expect(enabled.body.totpEnabled).toBe(true);
    expect((await request(app).post("/api/auth/2fa/setup").set(auth(student2Token))).status).toBe(409);

    const noCode = await request(app).post("/api/auth/login")
      .send({ email: "etu2@batch2.local", password: "Student123!" });
    expect(noCode.status).toBe(401);
    expect(noCode.body.requires2fa).toBe(true);
    const badCode = await request(app).post("/api/auth/login")
      .send({ email: "etu2@batch2.local", password: "Student123!", totpCode: wrong });
    expect(badCode.status).toBe(401);
    expect(badCode.body.requires2fa).toBe(true);
    const good = await request(app).post("/api/auth/login")
      .send({ email: "etu2@batch2.local", password: "Student123!", totpCode: totpCode(secret) });
    expect(good.status).toBe(200);
    expect(good.body.token).toBeTruthy();
    expect(good.body.user.totpSecret).toBeUndefined();
    expect(good.body.user.totpEnabled).toBe(true);

    const me = await request(app).get("/api/users/me").set(auth(good.body.token));
    expect(me.body.totpSecret).toBeUndefined();
    expect(JSON.stringify(me.body)).not.toContain(secret);

    expect((await request(app).post("/api/auth/2fa/disable")
      .set(auth(good.body.token)).send({ code: wrong })).status).toBe(401);
    const disabled = await request(app).post("/api/auth/2fa/disable")
      .set(auth(good.body.token)).send({ code: totpCode(secret) });
    expect(disabled.status).toBe(200);
    const afterDisable = await request(app).post("/api/auth/login")
      .send({ email: "etu2@batch2.local", password: "Student123!" });
    expect(afterDisable.status).toBe(200);
  });

  it("central error handler: malformed JSON 400, unknown route 404, no stack", async () => {
    const bad = await request(app)
      .post("/api/auth/login")
      .set("Content-Type", "application/json")
      .send("{not json");
    expect(bad.status).toBe(400);
    expect(bad.body.error).toBeTruthy();
    expect(bad.body.stack).toBeUndefined();
    const missing = await request(app).get("/api/does-not-exist").set(auth(adminToken));
    expect(missing.status).toBe(404);
    expect(missing.body.error).toBeTruthy();
  });

  it("backup script copies the SQLite database", () => {
    const outDir = fs.mkdtempSync(path.join(os.tmpdir(), "smarttech-backup-"));
    try {
      const script = path.join(__dirname, "..", "..", "scripts", "backup-db.sh");
      const output = execFileSync("bash", [script, outDir], {
        env: { ...process.env, DATABASE_URL: "file:./test-batch2.db" },
        encoding: "utf8",
      });
      expect(output).toContain("SQLite backup written");
      const files = fs.readdirSync(outDir).filter((f) => f.endsWith(".db"));
      expect(files).toHaveLength(1);
      expect(fs.statSync(path.join(outDir, files[0])).size).toBeGreaterThan(0);
    } finally {
      fs.rmSync(outDir, { recursive: true, force: true });
    }
  });
});
