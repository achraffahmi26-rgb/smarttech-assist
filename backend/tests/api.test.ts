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
  const adminUser = await prisma.user.findUnique({ where: { email: "admin@test.local" } });
  await prisma.knowledgeArticle.create({
    data: {
      title: "Vérifier la connexion réseau", slug: "verifier-connexion", categoryKind: "CONNECTIVITY",
      keywords: "connexion", description: "", steps: "Testez un autre réseau\nRedémarrez la box",
      difficulty: "FACILE", status: "VALIDATED", authorId: adminUser.id,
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
    expect(res.body.solutions.length).toBeGreaterThanOrEqual(1);
    expect(res.body.solutions[0].probabilityBasis).toContain("Estimation");
    expect(res.body.sources[0].title).toBeTruthy();
    expect(res.body.confidenceExplanation).toContain("Base de connaissances");
    expect(res.body.nextQuestion.id).toBe("reseau-portee");
    expect(JSON.parse(res.body.session.solutionsJson)).toHaveLength(res.body.solutions.length);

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
    const firstMetrics = new Map<string, any>(first.body.metrics.map((m: any) => [m.key, m]));
    expect(firstMetrics.get("cpuUsage")).toMatchObject({ value: null, status: "Non disponible", source: "UNAVAILABLE" });
    expect(firstMetrics.get("diskUsage").value).toBeGreaterThan(90);
    expect(firstMetrics.get("temperature")).toMatchObject({ value: 82, source: "MANUAL" });
    expect(firstMetrics.get("windowsUpdate")).toMatchObject({ value: "Mise à jour disponible", source: "MANUAL" });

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
    expect(history.body.latest.metrics).toHaveLength(6);
    expect(history.body.history[1].metrics).toHaveLength(6);
  });

  it("PDF printable ticket anytime, incl. after resolution", async () => {
    // Fahmi spec 2026-12-22: organised printable PDF with EMSI logo at any stage.
    const early = await request(app)
      .get(`/api/tickets/${ticketId}/report.pdf`)
      .set("Authorization", `Bearer ${studentToken}`);
    expect(early.status).toBe(200);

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


  it("ranked diagnosis: explanation, branching questions, solution advance, history", async () => {
    const hit = await request(app)
      .post("/api/ai/diagnosis")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ problem: "wifi connexion deconnecte sans arrêt" });
    expect(hit.status).toBe(201);
    expect(hit.body.solutions.length).toBeGreaterThanOrEqual(2);
    expect(hit.body.solutions[0].rank).toBe(1);
    expect(hit.body.solutions[0].successProbability)
      .toBeGreaterThan(hit.body.solutions[1].successProbability);
    expect(hit.body.solutions[0].probabilityBasis).toContain("Estimation");
    expect(hit.body.solutions[0].source.title).toBe(hit.body.article.title);
    expect(hit.body.sources.map((x: any) => x.id)).toContain(hit.body.article.id);
    expect(hit.body.confidenceExplanation).toContain("wifi");
    expect(hit.body.confidenceExplanation).toContain(hit.body.article.title);
    expect(hit.body.nextQuestion.id).toBe("reseau-portee");
    expect(hit.body.nextQuestion.options).toContain("Ethernet uniquement");
    expect(hit.body.session.currentSolutionIndex).toBe(0);
    const sessionId = hit.body.session.id;
    const firstArticleId = hit.body.article.id;
    const secondArticleId = hit.body.solutions[1].articleId;

    // Branch: Ethernet-only skips the other-devices question.
    const a1 = await request(app)
      .post(`/api/ai/diagnosis/${sessionId}/answer`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ answer: "Ethernet uniquement", questionId: "reseau-portee" });
    expect(a1.status).toBe(200);
    expect(a1.body.nextQuestion.id).toBe("reseau-message-erreur");
    expect(a1.body.confidenceExplanation).toContain("Ethernet uniquement");
    expect(a1.body.solutions.length).toBeGreaterThanOrEqual(2);

    const a2 = await request(app)
      .post(`/api/ai/diagnosis/${sessionId}/answer`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ answer: "Non, aucun message", questionId: "reseau-message-erreur" });
    expect(a2.body.nextQuestion.id).toBe("reseau-apres-maj");

    const a3 = await request(app)
      .post(`/api/ai/diagnosis/${sessionId}/answer`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ answer: "Oui", questionId: "reseau-apres-maj" });
    expect(a3.body.nextQuestion.id).toBe("reseau-redemarrage");

    // FAILED advances to the next solution without repeating the tried one.
    const fail1 = await request(app)
      .post(`/api/ai/diagnosis/${sessionId}/solution-result`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ result: "FAILED" });
    expect(fail1.status).toBe(200);
    expect(fail1.body.exhausted).toBe(false);
    expect(fail1.body.article.id).toBe(secondArticleId);
    expect(fail1.body.article.id).not.toBe(firstArticleId);
    expect(fail1.body.message).toContain("sans répéter les étapes déjà essayées");
    expect(fail1.body.solutions.find((x: any) => x.articleId === firstArticleId).tried).toBe(true);
    expect(fail1.body.session.currentSolutionIndex).toBe(1);
    const attempt = fail1.body.session.steps.find((x: any) => x.kind === "SOLUTION_ATTEMPT");
    expect(attempt).toMatchObject({ articleId: firstArticleId, outcome: "FAILED" });
    expect(attempt.answer).toContain("Oubliez le réseau");

    const fail2 = await request(app)
      .post(`/api/ai/diagnosis/${sessionId}/solution-result`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ result: "FAILED" });
    // More validated matches may exist; keep failing until exhausted,
    // never seeing a tried article again.
    let last = fail2;
    const seenArticles = new Set([firstArticleId, secondArticleId]);
    while (!last.body.exhausted) {
      expect(seenArticles.has(last.body.article.id)).toBe(false);
      seenArticles.add(last.body.article.id);
      last = await request(app)
        .post(`/api/ai/diagnosis/${sessionId}/solution-result`)
        .set("Authorization", `Bearer ${studentToken}`)
        .send({ result: "FAILED" });
    }
    expect(last.body.article).toBeNull();
    expect(last.body.message).toContain("Escaladez");

    // Escalation report carries explanation, sources, answers, tried steps.
    const esc = await request(app)
      .post(`/api/ai/diagnosis/${sessionId}/escalate`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({});
    expect(esc.status).toBe(201);
    const report = esc.body.ticket.diagnosisReport;
    expect(report).toContain("Explication de la confiance");
    expect(report).toContain("Sources validées consultées");
    expect(report).toContain("Ethernet uniquement");
    expect(report).toContain("FAILED");
    expect(report).toContain("Oubliez le réseau");
    const escActions = esc.body.ticket.timeline.map((t: any) => t.action);
    expect(escActions).toContain("CREATED");
    expect(escActions).toContain("PROBLEM_IDENTIFIED");
    expect(escActions).toContain("ESCALATED_FROM_DIAGNOSIS");

    // History: own sessions only, with ticket + tried count.
    const history = await request(app)
      .get("/api/ai/diagnosis/history")
      .set("Authorization", `Bearer ${studentToken}`);
    expect(history.status).toBe(200);
    const entry = history.body.find((h: any) => h.id === sessionId);
    expect(entry).toBeTruthy();
    expect(entry.ticketCode).toBe(esc.body.ticket.code);
    expect(entry.triedCount).toBe(seenArticles.size);
    expect(entry.classification).toBe("RESEAU");
    expect(entry.articleTitle).toBeTruthy();
    const dates = history.body.map((h: any) => new Date(h.createdAt).getTime());
    expect(dates).toEqual([...dates].sort((x, y) => y - x));

    const other = await request(app).post("/api/auth/register").send({
      email: "etu-history@test.local", password: "Student123!",
      firstName: "Hist", lastName: "Test", filiere: "IIR", yearLevel: 1,
    });
    const otherHistory = await request(app)
      .get("/api/ai/diagnosis/history")
      .set("Authorization", `Bearer ${other.body.token}`);
    expect(otherHistory.body.some((h: any) => h.id === sessionId)).toBe(false);

    // RESOLVED path closes the session on the current solution.
    const hit2 = await request(app)
      .post("/api/ai/diagnosis")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ problem: "wifi connexion deconnecte" });
    const resolved = await request(app)
      .post(`/api/ai/diagnosis/${hit2.body.session.id}/solution-result`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ result: "RESOLVED" });
    expect(resolved.body.exhausted).toBe(false);
    expect(resolved.body.session.status).toBe("RESOLVED");
    expect(resolved.body.article.id).toBe(hit2.body.article.id);
  });

  it("health metrics: CPU scoring, source labelling, unavailable values", async () => {
    const device = await request(app)
      .post("/api/devices")
      .set("Authorization", `Bearer ${studentToken}`)
      .send({ brand: "HP", model: "Pavilion", os: "Windows 11" });
    const res = await request(app)
      .post(`/api/devices/${device.body.id}/health`)
      .set("Authorization", `Bearer ${studentToken}`)
      .send({
        consent: true,
        cpuUsagePercent: 95,
        ramTotalGb: 16, ramUsedGb: 8,
        osUpdateStatus: "UNKNOWN",
        metricSources: { cpu: "DETECTED", temperature: "DETECTED", windowsUpdate: "DETECTED" },
      });
    expect(res.status).toBe(201);
    expect(res.body.warnings.join(" ")).toContain("Processeur saturé");
    expect(res.body.metricSources.cpu).toBe("DETECTED");
    expect(res.body.metricSources.ram).toBe("MANUAL");
    expect(res.body.metricSources.temperature).toBe("UNAVAILABLE");
    expect(res.body.metricSources.windowsUpdate).toBe("UNAVAILABLE");
    const metrics = new Map<string, any>(res.body.metrics.map((m: any) => [m.key, m]));
    expect(metrics.get("cpuUsage")).toMatchObject({ value: 95, source: "DETECTED", status: "Critique" });
    expect(metrics.get("ramUsage")).toMatchObject({ value: 50, source: "MANUAL" });
    expect(metrics.get("temperature")).toMatchObject({ value: null, status: "Non disponible", source: "UNAVAILABLE" });
    expect(metrics.get("windowsUpdate")).toMatchObject({ value: null, status: "Non disponible" });

    const history = await request(app)
      .get(`/api/devices/${device.body.id}/health`)
      .set("Authorization", `Bearer ${studentToken}`);
    expect(history.body.latest.metrics).toHaveLength(6);
    expect(history.body.history[0].metricSources.cpu).toBe("DETECTED");
  });

  it("ticket timeline: chronological audit with actors for quote + repair flow", async () => {
    const detail = await request(app)
      .get(`/api/tickets/${ticketId}`)
      .set("Authorization", `Bearer ${studentToken}`);
    expect(detail.status).toBe(200);
    const timeline = detail.body.timeline;
    expect(Array.isArray(timeline)).toBe(true);
    const actions = timeline.map((t: any) => t.action);
    for (const expected of [
      "CREATED", "PROBLEM_IDENTIFIED", "QUOTE_CREATED", "QUOTE_ACCEPTED",
      "REPAIR_DONE", "STATUS_CHANGED", "REPORT_AVAILABLE",
    ]) {
      expect(actions).toContain(expected);
    }
    // Chronological, labels in French, actors recorded.
    const ids = timeline.map((t: any) => t.id);
    expect(ids).toEqual([...ids].sort((x, y) => x - y));
    const quote = timeline.find((t: any) => t.action === "QUOTE_CREATED");
    expect(quote.label).toBe("Devis envoyé");
    expect(quote.detail).toContain("549 MAD");
    expect(quote.detail).toContain("main-d'œuvre 0 MAD");
    expect(quote.actor.role).toBe("TECHNICIAN");
    const accepted = timeline.find((t: any) => t.action === "QUOTE_ACCEPTED");
    expect(accepted.label).toContain("accepté");
    expect(accepted.actor.role).toBe("STUDENT");
    expect(actions.indexOf("QUOTE_CREATED")).toBeLessThan(actions.indexOf("QUOTE_ACCEPTED"));
    expect(actions.indexOf("QUOTE_ACCEPTED")).toBeLessThan(actions.indexOf("REPAIR_DONE"));
    expect(actions.indexOf("REPAIR_DONE")).toBeLessThan(actions.indexOf("REPORT_AVAILABLE"));
    expect(timeline[0].label).toBe("Demande enregistrée");
    expect(timeline[0].actor).toBeTruthy();
    expect(timeline[0].createdAt).toBeTruthy();
  });

  it("dashboard aggregates for student, technician and admin", async () => {
    const student = await request(app)
      .get("/api/dashboard")
      .set("Authorization", `Bearer ${studentToken}`);
    expect(student.status).toBe(200);
    expect(student.body.ticketStatusCounts.RESOLU).toBeGreaterThanOrEqual(1);
    expect(student.body.repairHistory.resolvedCount).toBeGreaterThanOrEqual(1);
    expect(student.body.repairHistory.recent.some((t: any) => t.id === ticketId)).toBe(true);
    expect(student.body.nextAppointment).toBeNull();
    expect(student.body.healthAlerts.length).toBeGreaterThanOrEqual(1);
    expect(student.body.healthAlerts[0].metrics).toHaveLength(6);
    expect(Array.isArray(student.body.healthAlerts[0].warnings)).toBe(true);
    expect(Array.isArray(student.body.importantNotifications)).toBe(true);
    expect(student.body.open).toBeGreaterThanOrEqual(0); // legacy field kept

    const tech = await request(app)
      .get("/api/dashboard")
      .set("Authorization", `Bearer ${techToken}`);
    expect(tech.status).toBe(200);
    expect(Array.isArray(tech.body.urgentTickets)).toBe(true);
    expect(Array.isArray(tech.body.overdueTickets)).toBe(true);
    expect(Array.isArray(tech.body.todayPlanning)).toBe(true);
    expect(tech.body.workloadDetail.openAssigned).toBe(tech.body.assigned);
    expect(tech.body.performance.resolvedCount).toBeGreaterThanOrEqual(1);
    expect(typeof tech.body.performance.avgResolutionHours).toBe("number");
    expect(tech.body.performance.satisfactionAvg).toBeNull();

    const adminLogin = await request(app).post("/api/auth/login").send({
      email: "admin@test.local", password: "Admin123!",
    });
    const admin = await request(app)
      .get("/api/dashboard")
      .set("Authorization", `Bearer ${adminLogin.body.token}`);
    expect(admin.status).toBe(200);
    expect(admin.body.performance.totalTickets).toBe(admin.body.totalTickets);
    expect(typeof admin.body.slaCompliancePercent).toBe("number");
    expect(admin.body.statsByCategory.length).toBeGreaterThanOrEqual(1);
    expect(admin.body.statsByCategory[0]).toHaveProperty("category");
    const techWorkload = admin.body.technicianWorkload.find(
      (t: any) => t.name.includes("Tech"),
    );
    expect(techWorkload).toBeTruthy();
    expect(techWorkload.resolvedTickets).toBeGreaterThanOrEqual(1);
    expect(typeof admin.body.avgResolutionHours).toBe("number");
  });

  it("unauthenticated requests are rejected", async () => {
    const res = await request(app).get("/api/tickets");
    expect(res.status).toBe(401);
  });
});
