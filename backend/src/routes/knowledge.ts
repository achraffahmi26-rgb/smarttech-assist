import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireRole } from "../auth";
import { addHistory, asyncHandler, notify, paramId, parseBody, presentTicket, slugify } from "../helpers";
import { diagnose, kindForClassification } from "../diagnosis";
import { enhanceWithGemini } from "../gemini";
import {
  detectIncidentCandidates, ensureIncidentGroups, incidentGroupInclude,
  notifyIncidentStudents, presentIncidentGroup,
} from "../incidents";
import { createTicket } from "../ticketHelpers";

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

// ---------- AI diagnosis (rules first; optional Gemini enhancement
// grounded in validated articles only, honest fallback without a key) ----------
knowledgeRouter.post(
  "/ai/diagnosis",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ problem: z.string().min(5) }), req, res);
    if (!body) return;
    const articles = await prisma.knowledgeArticle.findMany({ where: { status: "VALIDATED" } });
    const outcome = diagnose(body.problem, articles);
    const enhancement = await enhanceWithGemini(body.problem, outcome, articles);
    if (enhancement) {
      outcome.message = enhancement.message;
      outcome.questions = enhancement.questions;
      // Gemini may surface a validated article the keywords missed; the
      // steps shown still come from that article, never from the model.
      if (!outcome.article && enhancement.articleSlug) {
        const article = articles.find((a) => a.slug === enhancement.articleSlug);
        if (article) {
          outcome.article = article;
          outcome.steps = article.steps.split("\n").map((s) => s.trim()).filter(Boolean);
        }
      }
    }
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
      aiProvider: enhancement ? "gemini" : "rules",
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
knowledgeRouter.get(
  "/incidents",
  requireAuth,
  requireRole("TECHNICIAN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const [candidates, groups] = await Promise.all([
      detectIncidentCandidates(),
      prisma.incidentGroup.findMany({
        include: incidentGroupInclude,
        orderBy: { createdAt: "desc" },
      }),
    ]);
    res.json({
      candidates,
      groups: groups.map((g) => presentIncidentGroup(g, req.user!)),
    });
  }),
);

knowledgeRouter.post(
  "/incidents/detect",
  requireAuth,
  requireRole("TECHNICIAN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const { created, candidates } = await ensureIncidentGroups();
    if (created.length > 0) {
      const admins = await prisma.user.findMany({ where: { role: "ADMIN", isActive: true } });
      for (const admin of admins) {
        if (admin.id !== req.user!.id) {
          await notify(admin.id, "INCIDENT", "Incident collectif détecté",
            `${created.length} groupe(s) de tickets similaires proposé(s).`);
        }
      }
    }
    res.status(201).json({
      created: created.map((g) => presentIncidentGroup(g, req.user!)),
      candidates,
    });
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
      include: incidentGroupInclude,
    });
    // Every affected student (ticket owners + "moi aussi" members) is told.
    await notifyIncidentStudents(
      id,
      body.status === "RESOLVED" ? "INCIDENT_RESOLVED" : "INCIDENT_UPDATE",
      body.status === "RESOLVED"
        ? "Incident collectif résolu"
        : "Mise à jour de l'incident collectif",
      body.status === "RESOLVED"
        ? `« ${group.title} » est résolu. Si votre PC a toujours le problème, créez un ticket (gratuit).`
        : `« ${group.title} » est passé au statut ${body.status}.`,
      req.user!.id,
    );
    res.json(presentIncidentGroup(group, req.user!));
  }),
);
