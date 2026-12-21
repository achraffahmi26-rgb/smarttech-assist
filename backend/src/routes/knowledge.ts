import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireRole } from "../auth";
import { addHistory, asyncHandler, notify, paramId, parseBody, presentTicket, slugify } from "../helpers";
import { diagnose, kindForClassification, significantWords } from "../diagnosis";
import { createTicket } from "../ticketHelpers";
import { OPEN_STATUSES } from "../priority";

export const knowledgeRouter = Router();

// ---------- Knowledge base ----------
knowledgeRouter.get(
  "/knowledge",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    // Students only ever see validated articles.
    const where =
      user.role === "STUDENT"
        ? { status: "VALIDATED" }
        : status
          ? { status }
          : {};
    const articles = await prisma.knowledgeArticle.findMany({
      where: {
        ...where,
        ...(search
          ? {
              OR: [
                { title: { contains: search } },
                { keywords: { contains: search } },
                { description: { contains: search } },
              ],
            }
          : {}),
      },
      include: { author: { select: { id: true, firstName: true, lastName: true } } },
      orderBy: { updatedAt: "desc" },
    });
    res.json(
      articles.map((a) => ({
        ...a,
        stepsList: a.steps.split("\n").map((s) => s.trim()).filter(Boolean),
        keywordsList: a.keywords.split(",").map((s) => s.trim()).filter(Boolean),
      })),
    );
  }),
);

const articleSchema = z.object({
  title: z.string().min(3),
  slug: z.string().min(1).optional(),
  categoryKind: z.enum(["SOFTWARE", "HARDWARE", "CONNECTIVITY"]),
  keywords: z.union([z.string(), z.array(z.string())]).optional(),
  description: z.string().optional(),
  steps: z.union([z.string(), z.array(z.string())]).optional(),
  difficulty: z.string().optional(),
  status: z.enum(["DRAFT", "VALIDATED"]).optional(),
});

function normalizeArticle(body: z.infer<typeof articleSchema>) {
  return {
    title: body.title,
    slug: body.slug ?? slugify(body.title),
    categoryKind: body.categoryKind,
    keywords: Array.isArray(body.keywords) ? body.keywords.join(",") : body.keywords ?? "",
    description: body.description ?? "",
    steps: Array.isArray(body.steps) ? body.steps.join("\n") : body.steps ?? "",
    difficulty: body.difficulty ?? "FACILE",
  };
}

knowledgeRouter.post(
  "/knowledge",
  requireAuth,
  requireRole("TECHNICIAN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const body = parseBody(articleSchema, req, res);
    if (!body) return;
    const data = normalizeArticle(body);
    if (await prisma.knowledgeArticle.findUnique({ where: { slug: data.slug } })) {
      res.status(409).json({ error: "Un article avec ce slug existe déjà." });
      return;
    }
    // Only an admin can publish directly as VALIDATED.
    const status = req.user!.role === "ADMIN" && body.status === "VALIDATED" ? "VALIDATED" : "DRAFT";
    const article = await prisma.knowledgeArticle.create({
      data: { ...data, status, authorId: req.user!.id },
    });
    res.status(201).json(article);
  }),
);

knowledgeRouter.patch(
  "/knowledge/:id",
  requireAuth,
  requireRole("TECHNICIAN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(articleSchema.partial(), req, res);
    if (!body) return;
    const existing = await prisma.knowledgeArticle.findUnique({ where: { id } });
    if (!existing) { res.status(404).json({ error: "Article introuvable." }); return; }
    if (body.status === "VALIDATED" && req.user!.role !== "ADMIN") {
      res.status(403).json({ error: "Seul un administrateur peut valider un article." });
      return;
    }
    const data: Record<string, unknown> = {};
    if (body.title !== undefined) data.title = body.title;
    if (body.slug !== undefined) data.slug = body.slug;
    if (body.categoryKind !== undefined) data.categoryKind = body.categoryKind;
    if (body.keywords !== undefined)
      data.keywords = Array.isArray(body.keywords) ? body.keywords.join(",") : body.keywords;
    if (body.description !== undefined) data.description = body.description;
    if (body.steps !== undefined)
      data.steps = Array.isArray(body.steps) ? body.steps.join("\n") : body.steps;
    if (body.difficulty !== undefined) data.difficulty = body.difficulty;
    if (body.status !== undefined) data.status = body.status;
    res.json(await prisma.knowledgeArticle.update({ where: { id }, data }));
  }),
);

knowledgeRouter.delete(
  "/knowledge/:id",
  requireAuth,
  requireRole("TECHNICIAN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    await prisma.knowledgeArticle.delete({ where: { id } }).catch(() => null);
    res.json({ ok: true });
  }),
);

// ---------- AI diagnosis (rule-based, honest about no match) ----------
knowledgeRouter.post(
  "/ai/diagnosis",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ problem: z.string().min(5) }), req, res);
    if (!body) return;
    const articles = await prisma.knowledgeArticle.findMany({ where: { status: "VALIDATED" } });
    const outcome = diagnose(body.problem, articles);
    const session = await prisma.diagnosisSession.create({
      data: {
        studentId: req.user!.id,
        problem: body.problem,
        classification: outcome.classification,
        confidence: outcome.confidence,
        articleId: outcome.article?.id ?? null,
        status: "ACTIVE",
        report: outcome.message,
      },
    });
    for (const question of outcome.questions) {
      await prisma.diagnosisStep.create({ data: { sessionId: session.id, question } });
    }
    const steps = await prisma.diagnosisStep.findMany({
      where: { sessionId: session.id },
      orderBy: { id: "asc" },
    });
    res.status(201).json({
      session,
      classification: outcome.classification,
      confidence: outcome.confidence,
      article: outcome.article
        ? { ...outcome.article, stepsList: outcome.steps }
        : null,
      questions: outcome.questions,
      steps,
      message: outcome.message,
    });
  }),
);

knowledgeRouter.post(
  "/ai/diagnosis/:id/answer",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(
      z.object({ answer: z.string().min(1), resolved: z.boolean().optional() }),
      req, res,
    );
    if (!body) return;
    const session = await prisma.diagnosisSession.findUnique({ where: { id } });
    if (!session) { res.status(404).json({ error: "Session de diagnostic introuvable." }); return; }
    if (session.studentId !== req.user!.id) {
      res.status(403).json({ error: "Accès refusé." });
      return;
    }
    const pendingStep = await prisma.diagnosisStep.findFirst({
      where: { sessionId: id, answer: null },
      orderBy: { id: "asc" },
    });
    if (pendingStep) {
      await prisma.diagnosisStep.update({ where: { id: pendingStep.id }, data: { answer: body.answer } });
    } else {
      await prisma.diagnosisStep.create({
        data: { sessionId: id, question: "Précision de l'étudiant", answer: body.answer },
      });
    }
    const updated = await prisma.diagnosisSession.update({
      where: { id },
      data: body.resolved ? { status: "RESOLVED" } : {},
      include: { steps: { orderBy: { id: "asc" } }, article: true },
    });
    res.json({
      session: updated,
      message: body.resolved
        ? "Parfait, problème résolu grâce à la base de connaissances."
        : "Réponse enregistrée. Si le problème persiste, escaladez vers un technicien (gratuit).",
    });
  }),
);

knowledgeRouter.post(
  "/ai/diagnosis/:id/escalate",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(
      z.object({
        title: z.string().min(3).optional(),
        categoryId: z.number().int().positive().optional(),
        deviceId: z.number().int().positive().nullable().optional(),
        severity: z.number().int().min(1).max(5).optional(),
        academicUrgency: z.number().int().min(1).max(5).optional(),
        studyImpact: z.number().int().min(1).max(5).optional(),
        hasAlternative: z.boolean().optional(),
      }),
      req, res,
    );
    if (!body) return;
    const session = await prisma.diagnosisSession.findUnique({
      where: { id },
      include: { steps: { orderBy: { id: "asc" } }, article: true },
    });
    if (!session) { res.status(404).json({ error: "Session de diagnostic introuvable." }); return; }
    if (session.studentId !== req.user!.id) {
      res.status(403).json({ error: "Accès refusé." });
      return;
    }
    if (session.ticketId) {
      res.status(409).json({ error: "Cette session a déjà été escaladée en ticket." });
      return;
    }
    const kind = kindForClassification(session.classification);
    const category =
      (body.categoryId
        ? await prisma.category.findUnique({ where: { id: body.categoryId } })
        : null) ??
      (await prisma.category.findFirst({ where: { kind }, orderBy: { id: "asc" } })) ??
      (await prisma.category.findFirst({ orderBy: { id: "asc" } }));
    if (!category) {
      res.status(400).json({ error: "Aucune catégorie disponible, contactez un administrateur." });
      return;
    }
    const answers = session.steps
      .filter((s) => s.answer)
      .map((s) => `- ${s.question} → ${s.answer}`)
      .join("\n");
    const report = [
      `Diagnostic assisté : classification ${session.classification} (confiance ${Math.round(session.confidence * 100)} %).`,
      session.article
        ? `Article validé proposé : « ${session.article.title} » (insuffisant / non résolu).`
        : "Aucune solution validée trouvée dans la base de connaissances.",
      answers ? `Réponses de l'étudiant :\n${answers}` : "",
    ]
      .filter(Boolean)
      .join("\n");

    const ticket = await createTicket({
      studentId: req.user!.id,
      title: body.title ?? session.problem.slice(0, 90),
      description: session.problem,
      categoryId: category.id,
      deviceId: body.deviceId ?? null,
      severity: body.severity ?? 3,
      academicUrgency: body.academicUrgency ?? 3,
      studyImpact: body.studyImpact ?? 3,
      hasAlternative: body.hasAlternative ?? false,
      diagnosisReport: report,
      classification: session.classification,
    });
    await prisma.diagnosisSession.update({
      where: { id },
      data: { status: "ESCALATED", ticketId: ticket.id, report },
    });
    await addHistory(ticket.id, req.user!.id, "ESCALATED_FROM_DIAGNOSIS", report);
    res.status(201).json({ ticket: presentTicket(ticket) });
  }),
);

// ---------- Incident groups (collective incidents) ----------
interface IncidentCandidate {
  categoryId: number;
  categoryName: string;
  keywords: string[];
  ticketIds: number[];
  tickets: { id: number; code: string; title: string; createdAt: Date }[];
}

/** Group open tickets: same category, shared significant keywords, within 72h, >= 2. */
async function detectIncidentCandidates(): Promise<IncidentCandidate[]> {
  const since = new Date(Date.now() - 72 * 3600_000);
  const tickets = await prisma.ticket.findMany({
    where: { status: { in: [...OPEN_STATUSES] }, createdAt: { gte: since } },
    include: { category: true },
    orderBy: { createdAt: "asc" },
  });
  const byCategory = new Map<number, typeof tickets>();
  for (const t of tickets) {
    const list = byCategory.get(t.categoryId) ?? [];
    list.push(t);
    byCategory.set(t.categoryId, list);
  }

  const candidates: IncidentCandidate[] = [];
  for (const [categoryId, list] of byCategory) {
    if (list.length < 2) continue;
    // Union-find over tickets sharing at least one significant keyword.
    const parent = list.map((_, i) => i);
    const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    const words = list.map((t) => new Set(significantWords(`${t.title} ${t.description}`)));
    const shared = new Map<string, Set<string>>();
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const common = [...words[i]].filter((w) => words[j].has(w));
        if (common.length > 0) {
          parent[find(i)] = find(j);
          const key = String(find(i));
          const set = shared.get(key) ?? new Set<string>();
          common.forEach((w) => set.add(w));
          shared.set(key, set);
        }
      }
    }
    const groups = new Map<number, number[]>();
    list.forEach((_, i) => {
      const root = find(i);
      groups.set(root, [...(groups.get(root) ?? []), i]);
    });
    for (const [root, indexes] of groups) {
      if (indexes.length < 2) continue;
      const groupTickets = indexes.map((i) => list[i]);
      candidates.push({
        categoryId,
        categoryName: groupTickets[0].category.name,
        keywords: [...(shared.get(String(root)) ?? new Set<string>())].slice(0, 6),
        ticketIds: groupTickets.map((t) => t.id),
        tickets: groupTickets.map((t) => ({
          id: t.id, code: t.code, title: t.title, createdAt: t.createdAt,
        })),
      });
    }
  }
  return candidates;
}

knowledgeRouter.get(
  "/incidents",
  requireAuth,
  requireRole("TECHNICIAN", "ADMIN"),
  asyncHandler(async (_req, res) => {
    const [candidates, groups] = await Promise.all([
      detectIncidentCandidates(),
      prisma.incidentGroup.findMany({
        include: {
          category: true,
          tickets: { include: { ticket: { select: { id: true, code: true, title: true, status: true } } } },
        },
        orderBy: { createdAt: "desc" },
      }),
    ]);
    res.json({ candidates, groups });
  }),
);

knowledgeRouter.post(
  "/incidents/detect",
  requireAuth,
  requireRole("TECHNICIAN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const candidates = await detectIncidentCandidates();
    const created = [];
    for (const candidate of candidates) {
      // Skip if an open group already covers exactly these tickets.
      const existing = await prisma.incidentGroup.findFirst({
        where: {
          status: { in: ["PROPOSED", "VALIDATED"] },
          tickets: { some: { ticketId: { in: candidate.ticketIds } } },
        },
        include: { tickets: true },
      });
      const existingIds = existing?.tickets.map((t) => t.ticketId).sort().join(",");
      if (existing && existingIds === [...candidate.ticketIds].sort().join(",")) continue;
      const group = await prisma.incidentGroup.create({
        data: {
          title: `Incident collectif possible — ${candidate.categoryName} (${candidate.keywords.join(", ") || "tickets similaires"})`,
          categoryId: candidate.categoryId,
          status: "PROPOSED",
          tickets: { create: candidate.ticketIds.map((ticketId) => ({ ticketId })) },
        },
        include: { category: true, tickets: { include: { ticket: true } } },
      });
      created.push(group);
    }
    if (created.length > 0) {
      const admins = await prisma.user.findMany({ where: { role: "ADMIN", isActive: true } });
      for (const admin of admins) {
        if (admin.id !== req.user!.id) {
          await notify(admin.id, "INCIDENT", "Incident collectif détecté",
            `${created.length} groupe(s) de tickets similaires proposé(s).`);
        }
      }
    }
    res.status(201).json({ created, candidates });
  }),
);

knowledgeRouter.patch(
  "/incidents/:id",
  requireAuth,
  requireRole("TECHNICIAN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(
      z.object({ status: z.enum(["PROPOSED", "VALIDATED", "RESOLVED"]) }),
      req, res,
    );
    if (!body) return;
    if (!(await prisma.incidentGroup.findUnique({ where: { id } }))) {
      res.status(404).json({ error: "Groupe d'incident introuvable." });
      return;
    }
    const group = await prisma.incidentGroup.update({
      where: { id },
      data: { status: body.status },
      include: { category: true, tickets: { include: { ticket: true } } },
    });
    res.json(group);
  }),
);
