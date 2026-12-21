import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { execSync } from "child_process";
import fs from "fs";
import path from "path";
import request from "supertest";
import bcrypt from "bcryptjs";

// Isolated SQLite DB for the API smoke tests (must be set before importing app).
process.env.DATABASE_URL = "file:./test.db";
process.env.JWT_SECRET = "test-secret";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let app: any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
let prisma: any;

beforeAll(async () => {
  execSync("npx prisma db push --schema prisma/schema.dev.prisma --skip-generate", {
    cwd: path.join(__dirname, ".."),
    env: { ...process.env, DATABASE_URL: "file:./test.db" },
    stdio: "pipe",
  });
  ({ app } = await import("../src/app"));
  ({ prisma } = await import("../src/prisma"));
  await prisma.priorityRule.create({ data: {} });
  await prisma.category.create({
    data: { name: "Wi-Fi & réseau", slug: "wifi-reseau", kind: "CONNECTIVITY" },
  });
  await prisma.category.create({
    data: { name: "Disque & stockage", slug: "disque-stockage", kind: "HARDWARE" },
  });
  await prisma.knowledgeArticle.create({
    data: {
      title: "Wi-Fi qui se déconnecte", slug: "wifi-deconnecte", categoryKind: "CONNECTIVITY",
      keywords: "wifi,deconnecte,connexion", description: "", steps: "Oubliez le réseau\nRedémarrez",
      difficulty: "FACILE", status: "VALIDATED",
      authorId: (
        await prisma.user.create({
          data: {
            email: "admin@test.local", passwordHash: await bcrypt.hash("Admin123!", 10),
            firstName: "Admin", lastName: "Test", role: "ADMIN",
          },
        })
      ).id,
    },
  });
  await prisma.user.create({
    data: {
      email: "tech@test.local", passwordHash: await bcrypt.hash("Tech123!", 10),
      firstName: "Tech", lastName: "Test", role: "TECHNICIAN",
      technicianProfile: { create: { specialties: "RESEAU,MATERIEL", isAvailable: true } },
    },
  });
}, 60_000);

afterAll(async () => {
  await prisma.$disconnect();
  const dbPath = path.join(__dirname, "..", "prisma", "test.db");
  if (fs.existsSync(dbPath)) fs.unlinkSync(dbPath);
});

describe("API smoke: auth, ticket, quote decision, repair guard", () => {
  let studentToken = "";
  let techToken = "";
  let ticketId = 0;
  let quoteId = 0;

  it("health is public", async () => {
    const res = await request(app).get("/api/health");
    expect(res.status).toBe(200);
    expect(res.body.status).toBe("ok");
  });

  it("registers a student and refuses staff self-registration", async () => {
    const res = await request(app).post("/api/auth/register").send({
      email: "etu@test.local", password: "Student123!",
      firstName: "Etu", lastName: "Test", filiere: "IIR", yearLevel: 4,
    });
    expect(res.status).toBe(201);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.role).toBe("STUDENT");
    studentToken = res.body.token;

    const staff = await request(app).post("/api/auth/register").send({
      email: "fake-admin@test.local", password: "Student123!",
      firstName: "Fake", lastName: "Admin", role: "ADMIN",
    });
    expect(staff.status).toBe(403);
  });

  it("logs the technician in", async () => {
    const res = await request(app).post("/api/auth/login").send({
      email: "tech@test.local", password: "Tech123!",
    });
    expect(res.status).toBe(200);
    techToken = res.body.token;
  });

  it("creates a ticket with computed priority and auto-assignment", async () => {
    const cats = await request(app).get("/api/categories").set("Authorization", `Bearer ${studentToken}`);
    const res = await request(app)
      .post("/api/tickets")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        title: "Wifi déconnecté avant examen",
        description: "Le wifi se déconnecte toutes les 5 minutes.",
        categoryId: cats.body[0].id,
        severity: 4, academicUrgency: 5, studyImpact: 5, hasAlternative: false,
      });
    expect(res.status).toBe(201);
    expect(res.body.code).toMatch(/^ST-\d{4}-0001$/);
    expect(res.body.priorityLevel).toBe("CRITIQUE");
    expect(res.body.priorityScore).toBeGreaterThanOrEqual(75);
    expect(res.body.technicianId).toBeTruthy();
    expect(res.body.isOverdue).toBe(false);
    ticketId = res.body.id;
  });

  it("diagnosis finds the validated article, and is honest without one", async () => {
    const hit = await request(app)
      .post("/api/ai/diagnosis")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ problem: "Mon wifi se déconnecte sans arrêt" });
    expect(hit.status).toBe(201);
    expect(hit.body.article).not.toBeNull();
    expect(hit.body.classification).toBe("RESEAU");

    const miss = await request(app)
      .post("/api/ai/diagnosis")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ problem: "Mon tableur affiche des formules étranges le mardi" });
    expect(miss.status).toBe(201);
    expect(miss.body.article).toBeNull();
    expect(miss.body.message).toContain("Aucune solution validée");
  });

  it("part replacement is blocked without an accepted quote", async () => {
    const res = await request(app)
      .post(`/api/tickets/${ticketId}/repair`)
      .set("Authorization", `Bearer ${techToken}`)
      .send({ summary: "Remplacement disque", partReplaced: "SSD 512 Go" });
    expect(res.status).toBe(400);
  });

  it("quote flow: create (labor 0) -> student accepts -> repair allowed", async () => {
    const quote = await request(app)
      .post(`/api/tickets/${ticketId}/part-quotes`)
      .set("Authorization", `Bearer ${techToken}`)
      .send({ partName: "SSD NVMe 512 Go", priceMad: 549, isEstimate: true });
    expect(quote.status).toBe(201);
    expect(quote.body.laborMad).toBe(0);
    expect(quote.body.status).toBe("PENDING");
    quoteId = quote.body.id;

    const ticket = await request(app)
      .get(`/api/tickets/${ticketId}`)
      .set("Authorization", `Bearer ${studentToken}`);
    expect(ticket.body.status).toBe("EN_ATTENTE_APPROBATION");

    // Technician cannot decide in the student's place.
    const forbidden = await request(app)
      .post(`/api/part-quotes/${quoteId}/decision`)
      .set("Authorization", `Bearer ${techToken}`)
      .send({ decision: "ACCEPTED" });
    expect(forbidden.status).toBe(403);

    const decision = await request(app)
      .post(`/api/part-quotes/${quoteId}/decision`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ decision: "ACCEPTED" });
    expect(decision.status).toBe(200);
    expect(decision.body.ticketStatus).toBe("EN_COURS");

    const repair = await request(app)
      .post(`/api/tickets/${ticketId}/repair`)
      .set("Authorization", `Bearer ${techToken}`)
      .send({ summary: "SSD installé et données clonées", partReplaced: "SSD NVMe 512 Go" });
    expect(repair.status).toBe(201);
  });


  it("screenshot diagnosis: OCR reads the fixture, fallback is honest", async () => {
    const fixture = path.join(__dirname, "fixtures", "error-wifi.png");
    const res = await request(app)
      .post("/api/ai/diagnosis/screenshot")
      .set("Authorization", `Bearer ${studentToken}`)
      .field("problem", "")
      .attach("file", fixture);
    expect(res.status).toBe(201);
    expect(res.body.ocr.status).toBe("OK");
    expect(res.body.ocr.text.toLowerCase()).toContain("wifi");
    expect(res.body.classification).toBe("RESEAU");
    expect(res.body.article).not.toBeNull();
    expect(res.body.ticketPrefill.description).toContain("Texte lu sur la capture");
    expect(res.body.session.source).toBe("SCREENSHOT");

    const bad = await request(app)
      .post("/api/ai/ocr")
      .set("Authorization", `Bearer ${studentToken}`)
      .field("problem", "Ecran noir au demarrage")
      .attach("file", Buffer.from("not an image"), { filename: "x.png", contentType: "image/png" });
    expect(bad.status).toBe(200);
    expect(bad.body.ocr.status).toBe("FAILED");
    expect(bad.body.ocr.text).toBe("");
    expect(bad.body.ocr.message).toContain("pas pu lire");
    // Manual description still drives classification/KB honestly.
    expect(bad.body.classification).toBe("MATERIEL");
  }, 90_000);

  it("incident membership: join once, no duplicate ticket, leave", async () => {
    // Second student with a similar Wi-Fi ticket -> detectable group.
    const reg2 = await request(app).post("/api/auth/register").send({
      email: "etu2@test.local", password: "Student123!",
      firstName: "Etu2", lastName: "Test", filiere: "IIR", yearLevel: 2,
    });
    const token2 = reg2.body.token;
    const cats = await request(app).get("/api/categories").set("Authorization", `Bearer ${token2}`);
    const t2 = await request(app).post("/api/tickets")
      .set("Authorization", `Bearer ${token2}`)
      .send({
        title: "Wifi deconnecte sans arrêt",
        description: "Le wifi se deconnecte, connexion internet coupée.",
        categoryId: cats.body[0].id,
        severity: 3, academicUrgency: 3, studyImpact: 3, hasAlternative: true,
      });
    expect(t2.status).toBe(201);

    const available = await request(app)
      .get("/api/incidents/available")
      .set("Authorization", `Bearer ${studentToken}`);
    expect(available.status).toBe(200);
    expect(available.body.length).toBeGreaterThanOrEqual(1);
    const group = available.body[0];
    expect(group.affectedCount).toBeGreaterThanOrEqual(2);
    // Ticket owner is already counted: joining again is refused.
    expect(group.hasTicketInGroup).toBe(true);
    const ownerJoin = await request(app)
      .post(`/api/incidents/${group.id}/join`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({});
    expect(ownerJoin.status).toBe(409);

    // Third student joins with one tap, no ticket created.
    const reg3 = await request(app).post("/api/auth/register").send({
      email: "etu3@test.local", password: "Student123!",
      firstName: "Etu3", lastName: "Test", filiere: "IIR", yearLevel: 3,
    });
    const token3 = reg3.body.token;
    const ticketsBefore = await prisma.ticket.count();
    const join = await request(app)
      .post(`/api/incidents/${group.id}/join`)
      .set("Authorization", `Bearer ${token3}`)
      .send({ note: "Même souci en TP." });
    expect(join.status).toBe(201);
    expect(join.body.joinedByMe).toBe(true);
    expect(join.body.affectedCount).toBe(group.affectedCount + 1);
    expect(await prisma.ticket.count()).toBe(ticketsBefore);

    const doubleJoin = await request(app)
      .post(`/api/incidents/${group.id}/join`)
      .set("Authorization", `Bearer ${token3}`)
      .send({});
    expect(doubleJoin.status).toBe(409);

    // Technician sees the affected list.
    const staffView = await request(app)
      .get(`/api/incidents/${group.id}`)
      .set("Authorization", `Bearer ${techToken}`);
    expect(staffView.body.affectedStudents.length).toBe(join.body.affectedCount);
    expect(staffView.body.members).toHaveLength(1);

    // Group resolution notifies the member.
    const resolved = await request(app)
      .patch(`/api/incidents/${group.id}`)
      .set("Authorization", `Bearer ${techToken}`)
      .send({ status: "RESOLVED" });
    expect(resolved.status).toBe(200);
    const notifs = await request(app)
      .get("/api/notifications")
      .set("Authorization", `Bearer ${token3}`);
    expect(
      notifs.body.notifications.some((n: { type: string }) => n.type === "INCIDENT_RESOLVED"),
    ).toBe(true);

    const leave = await request(app)
      .delete(`/api/incidents/${group.id}/join`)
      .set("Authorization", `Bearer ${token3}`);
    expect(leave.status).toBe(200);
    expect(leave.body.joinedByMe).toBe(false);
    const leaveAgain = await request(app)
      .delete(`/api/incidents/${group.id}/join`)
      .set("Authorization", `Bearer ${token3}`);
    expect(leaveAgain.status).toBe(404);
  });

  it("PC health check: consent required, score + history + trend", async () => {
    const device = await request(app)
      .post("/api/devices")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ brand: "Lenovo", model: "ThinkPad T14", os: "Windows 11", ram: "16 Go", storage: "SSD 512 Go" });
    expect(device.status).toBe(201);

    const noConsent = await request(app)
      .post(`/api/devices/${device.body.id}/health`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ consent: false, storageTotalGb: 512, storageFreeGb: 40 });
    expect(noConsent.status).toBe(400);

    const first = await request(app)
      .post(`/api/devices/${device.body.id}/health`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        consent: true, source: "MANUAL",
        storageTotalGb: 512, storageFreeGb: 38,
        batteryHealthPercent: 74, temperatureC: 82, osUpdateStatus: "UPDATE_AVAILABLE",
      });
    expect(first.status).toBe(201);
    expect(first.body.score).toBeLessThan(85);
    expect(first.body.warnings.length).toBeGreaterThan(0);
    expect(first.body.source).toBe("MANUAL");

    const second = await request(app)
      .post(`/api/devices/${device.body.id}/health`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        consent: true, source: "MANUAL",
        storageTotalGb: 512, storageFreeGb: 180,
        batteryHealthPercent: 96, temperatureC: 60, osUpdateStatus: "UP_TO_DATE",
      });
    expect(second.status).toBe(201);
    expect(second.body.score).toBeGreaterThan(first.body.score);

    const history = await request(app)
      .get(`/api/devices/${device.body.id}/health`)
      .set("Authorization", `Bearer ${studentToken}`);
    expect(history.status).toBe(200);
    expect(history.body.history).toHaveLength(2);
    expect(history.body.trend).toBe(second.body.score - first.body.score);
  });

  it("PDF repair report after resolution, blocked before", async () => {
    const early = await request(app)
      .get(`/api/tickets/${ticketId}/report.pdf`)
      .set("Authorization", `Bearer ${studentToken}`);
    expect(early.status).toBe(400);

    const resolve = await request(app)
      .patch(`/api/tickets/${ticketId}/status`)
      .set("Authorization", `Bearer ${techToken}`)
      .send({ status: "RESOLU" });
    expect(resolve.status).toBe(200);

    const pdf = await request(app)
      .get(`/api/tickets/${ticketId}/report.pdf`)
      .set("Authorization", `Bearer ${studentToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on("data", (c: Buffer) => chunks.push(c));
        res.on("end", () => cb(null, Buffer.concat(chunks)));
      });
    expect(pdf.status).toBe(200);
    expect(pdf.headers["content-type"]).toContain("application/pdf");
    expect((pdf.body as Buffer).subarray(0, 5).toString()).toBe("%PDF-");
  });

  it("unauthenticated requests are rejected", async () => {
    const res = await request(app).get("/api/tickets");
    expect(res.status).toBe(401);
  });
});
