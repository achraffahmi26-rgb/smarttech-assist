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

  it("unauthenticated requests are rejected", async () => {
    const res = await request(app).get("/api/tickets");
    expect(res.status).toBe(401);
  });
});
