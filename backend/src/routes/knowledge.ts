import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireRole } from "../auth";
import { addHistory, asyncHandler, notify, paramId, parseBody, presentTicketDetail, slugify } from "../helpers";
import {
  diagnose, findDiagnosisQuestion, insertGeminiSolution, kindForClassification,
  significantWords, type DiagnosisOutcome,
} from "../diagnosis";
import {
  articleFromStored, createDiagnosisSession, EMPTY_FEEDBACK_STATS,
  getArticleOutcomeStats, getKnowledgeFeedbackStats,
  parseStoredSolutions, presentArticle, presentSolutions, sourcesOf,
  syncQuestionSteps, toStoredSolutions, triedArticleIds,
  type StoredSolution,
} from "../diagnosisSessions";
import { enhanceWithGemini } from "../gemini";
import {
  affectedStudentIds, detectIncidentCandidates, ensureIncidentGroups,
  incidentGroupInclude, notifyIncidentStudents, presentIncidentGroup,
} from "../incidents";
import { createTicket, ticketInclude } from "../ticketHelpers";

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
    const feedbackStats = await getKnowledgeFeedbackStats();
    res.json(
      articles.map((a) => ({
        ...a,
        stepsList: a.steps.split("\n").map((s) => s.trim()).filter(Boolean),
        keywordsList: a.keywords.split(",").map((s) => s.trim()).filter(Boolean),
        ...(feedbackStats.get(a.id) ?? EMPTY_FEEDBACK_STATS),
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
    res.status(201).json({ ...article, ...EMPTY_FEEDBACK_STATS });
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
    const updated = await prisma.knowledgeArticle.update({ where: { id }, data });
    const stats = (await getKnowledgeFeedbackStats()).get(id) ?? EMPTY_FEEDBACK_STATS;
    res.json({ ...updated, ...stats });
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
// grounded in validated articles only, honest fallback without a key).
// Solutions are ALL validated matches ranked by estimated success
// probability; questions come one at a time from a decision tree. ----------

function diagnosisPayload(
  outcome: DiagnosisOutcome,
  session: unknown,
  steps: unknown,
  aiProvider: string,
) {
  return {
    session,
    classification: outcome.classification,
    confidence: outcome.confidence,
    confidenceExplanation: outcome.confidenceExplanation,
    article: presentArticle(outcome.article),
    solutions: presentSolutions(toStoredSolutions(outcome.solutions)),
    sources: outcome.sources,
    nextQuestion: outcome.nextQuestion,
    questions: outcome.questions,
    steps,
    message: outcome.message,
    aiProvider,
  };
}

/**
 * Chatbot routing, from real data only:
 * - "recurring": several students already reported the same problem
 *   (similar tickets in the last 30 days, or a collective incident group)
 *   -> the validated article is presented as the common solution, with the
 *   real affected-student count and a "moi aussi" join when a group exists.
 * - "easy": a validated FACILE software/connectivity article matched
 *   -> numbered steps directly in chat, no ticket needed if it works.
 * - "ticket": hardware, uncertain, or no validated article
 *   -> one tap creates the ticket from the conversation (escalate).
 */
async function chatbotRouting(problem: string, outcome: DiagnosisOutcome, studentId: number) {
  const since = new Date(Date.now() - 30 * 24 * 3600_000);
  const words = new Set(significantWords(problem));
  const recent = await prisma.ticket.findMany({
    where: {
      classification: outcome.classification,
      status: { not: "ANNULE" },
      createdAt: { gte: since },
    },
    select: { id: true, studentId: true, title: true, description: true },
  });
  const similar = recent.filter((t) =>
    significantWords(`${t.title} ${t.description}`).some((w) => words.has(w)),
  );
  const similarStudents = new Set(similar.map((t) => t.studentId)).size;

  await ensureIncidentGroups().catch(() => null);
  const groups = await prisma.incidentGroup.findMany({
    where: { status: { in: ["PROPOSED", "VALIDATED"] } },
    include: incidentGroupInclude,
  });
  const kind = kindForClassification(outcome.classification);
  const group = groups
    .filter((g) => g.category?.kind === kind)
    .map((g) => {
      // Squashed title so "Wi-Fi" in a title matches "wifi" in the problem.
      const squashed = g.title.toLowerCase().normalize("NFD")
        .replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");
      return {
        g,
        overlap: [...words].filter((w) => squashed.includes(w)).length,
        affected: affectedStudentIds(g).length,
      };
    })
    .filter((x) => x.overlap > 0)
    .sort((a, b) => b.affected - a.affected)[0];

  const affectedCount = Math.max(similarStudents, group?.affected ?? 0);
  const recurring = affectedCount >= 2 && !!outcome.article;
  const easy =
    !recurring &&
    !!outcome.article &&
    outcome.article.difficulty === "FACILE" &&
    outcome.classification !== "MATERIEL";
  return {
    mode: recurring ? "recurring" : easy ? "easy" : "ticket",
    similarTickets: similar.length,
    similarStudents,
    affectedCount,
    commonSolutionTitle: recurring ? outcome.article!.title : null,
    incident: group
      ? {
          id: group.g.id,
          title: group.g.title,
          affectedCount: group.affected,
          joinedByMe: group.g.members.some((m) => m.studentId === studentId),
          hasTicketInGroup: group.g.tickets.some((t) => t.ticket.studentId === studentId),
        }
      : null,
  };
}

knowledgeRouter.post(
  "/ai/diagnosis",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ problem: z.string().min(5) }), req, res);
    if (!body) return;
    const [articles, stats] = await Promise.all([
      prisma.knowledgeArticle.findMany({ where: { status: "VALIDATED" } }),
      getArticleOutcomeStats(),
    ]);
    const outcome = diagnose(body.problem, articles, { stats });
    const enhancement = await enhanceWithGemini(body.problem, outcome, articles);
    if (enhancement) {
      outcome.message = enhancement.message;
      // The decision-tree questions stay deterministic (one smart question
      // at a time); Gemini only rephrases and may surface a validated
      // article the keywords missed, inserted into the ranking with its
      // steps taken from the article, never from the model.
      if (enhancement.articleSlug) {
        const article = articles.find((a) => a.slug === enhancement.articleSlug);
        if (article) insertGeminiSolution(outcome, article);
      }
    }
    const { session, steps } = await createDiagnosisSession({
      studentId: req.user!.id,
      problem: body.problem,
      outcome,
    });
    const chatbot = await chatbotRouting(body.problem, outcome, req.user!.id);
    res.status(201).json({
      ...diagnosisPayload(outcome, session, steps, enhancement ? "gemini" : "rules"),
      chatbot,
    });
  }),
);

// NOTE: declared before /ai/diagnosis/:id/... so "history" is never
// captured as a session id.
knowledgeRouter.get(
  "/ai/diagnosis/history",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const sessions = await prisma.diagnosisSession.findMany({
      where: { studentId: req.user!.id },
      include: {
        article: { select: { id: true, title: true, slug: true } },
        ticket: { select: { id: true, code: true } },
        steps: { where: { kind: "SOLUTION_ATTEMPT" }, select: { id: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    res.json(
      sessions.map((s) => ({
        id: s.id,
        problem: s.problem,
        source: s.source,
        status: s.status,
        classification: s.classification,
        confidence: s.confidence,
        confidenceExplanation: s.confidenceExplanation,
        articleId: s.articleId,
        articleTitle: s.article?.title ?? null,
        ticketId: s.ticketId,
        ticketCode: s.ticket?.code ?? null,
        ticket: s.ticket ? { id: s.ticket.id, code: s.ticket.code } : null,
        triedCount: s.steps.length,
        createdAt: s.createdAt,
        updatedAt: s.updatedAt,
      })),
    );
  }),
);

async function loadOwnedSession(
  id: number,
  studentId: number,
  res: import("express").Response,
) {
  const session = await prisma.diagnosisSession.findUnique({
    where: { id },
    include: {
      steps: { orderBy: { id: "asc" } },
      article: true,
      ticket: { select: { id: true, code: true } },
    },
  });
  if (!session) {
    res.status(404).json({ error: "Session de diagnostic introuvable." });
    return null;
  }
  if (session.studentId !== studentId) {
    res.status(403).json({ error: "Accès refusé." });
    return null;
  }
  return session;
}

knowledgeRouter.post(
  "/ai/diagnosis/:id/answer",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(
      z.object({
        answer: z.string().min(1),
        resolved: z.boolean().optional(),
        questionId: z.string().min(1).optional(),
      }),
      req, res,
    );
    if (!body) return;
    const session = await loadOwnedSession(id, req.user!.id, res);
    if (!session) return;

    // Record the answer against its question (by id when given, else the
    // first unanswered question step).
    const asked = body.questionId ? findDiagnosisQuestion(body.questionId) : null;
    const targetStep = asked
      ? session.steps.find((s) => s.kind === "QUESTION" && s.question === asked.text && !s.answer) ??
        session.steps.find((s) => s.kind === "QUESTION" && s.question === asked.text)
      : session.steps.find((s) => s.kind === "QUESTION" && !s.answer);
    if (targetStep) {
      await prisma.diagnosisStep.update({
        where: { id: targetStep.id },
        data: { answer: body.answer },
      });
    } else {
      await prisma.diagnosisStep.create({
        data: {
          sessionId: id,
          kind: "QUESTION",
          question: asked?.text ?? "Précision de l'étudiant",
          answer: body.answer,
        },
      });
    }

    // Recompute with problem + all answers so far; already-tried solutions
    // stay in the list (flagged) but never come back on top.
    const stepsNow = await prisma.diagnosisStep.findMany({
      where: { sessionId: id },
      orderBy: { id: "asc" },
    });
    const answers = stepsNow
      .filter((s) => s.kind === "QUESTION" && s.answer)
      .map((s) => ({ question: s.question, answer: s.answer as string }));
    const [articles, stats] = await Promise.all([
      prisma.knowledgeArticle.findMany({ where: { status: "VALIDATED" } }),
      getArticleOutcomeStats(),
    ]);
    const combined = [session.problem, ...answers.map((a) => a.answer)].join("\n");
    const outcome = diagnose(combined, articles, { stats, answers });
    const tried = triedArticleIds(stepsNow);
    const recomputed = toStoredSolutions(outcome.solutions);
    const previous = parseStoredSolutions(session.solutionsJson).filter(
      (p) => !recomputed.some((r) => r.articleId === p.articleId),
    );
    const mergedAll = [...recomputed, ...previous];
    const merged = [
      ...mergedAll.filter((s) => !tried.has(s.articleId)),
      ...mergedAll.filter((s) => tried.has(s.articleId)),
    ];
    const current = merged.find((s) => !tried.has(s.articleId)) ?? null;

    if (!body.resolved) await syncQuestionSteps(id, outcome.questions);
    const updated = await prisma.diagnosisSession.update({
      where: { id },
      data: {
        classification: outcome.classification,
        confidence: outcome.confidence,
        confidenceExplanation: outcome.confidenceExplanation,
        solutionsJson: JSON.stringify(merged),
        currentSolutionIndex: current ? merged.indexOf(current) : merged.length,
        articleId: current?.articleId ?? session.articleId,
        ...(body.resolved ? { status: "RESOLVED" } : {}),
      },
      include: { steps: { orderBy: { id: "asc" } }, article: true },
    });
    const currentArticle = current
      ? articles.find((a) => a.id === current.articleId) ?? articleFromStored(current)
      : null;
    res.json({
      session: updated,
      classification: outcome.classification,
      confidence: outcome.confidence,
      confidenceExplanation: outcome.confidenceExplanation,
      article: presentArticle(currentArticle),
      solutions: presentSolutions(merged, tried),
      sources: sourcesOf(merged),
      nextQuestion: body.resolved ? null : outcome.nextQuestion,
      questions: body.resolved ? [] : outcome.questions,
      steps: updated.steps,
      message: body.resolved
        ? "Parfait, problème résolu grâce à la base de connaissances."
        : outcome.nextQuestion
          ? "Réponse enregistrée. Une question de plus pour préciser le diagnostic."
          : "Réponse enregistrée. Si le problème persiste, escaladez vers un technicien (gratuit).",
      aiProvider: "rules",
    });
  }),
);

knowledgeRouter.post(
  "/ai/diagnosis/:id/solution-result",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(
      z.object({ result: z.enum(["RESOLVED", "FAILED"]) }),
      req, res,
    );
    if (!body) return;
    const session = await loadOwnedSession(id, req.user!.id, res);
    if (!session) return;
    if (session.status === "RESOLVED") {
      res.status(409).json({ error: "Cette session est déjà résolue." });
      return;
    }

    let stored = parseStoredSolutions(session.solutionsJson);
    if (stored.length === 0 && session.article) {
      // Legacy session created before ranked solutions were persisted.
      stored = toStoredSolutions([
        {
          article: session.article,
          score: 0,
          matchedKeywords: [],
          successProbability: 0.5,
          probabilityBasis:
            "Estimation (pas une garantie) : solution validée proposée avant l'historique de classement.",
        },
      ]);
    }
    const tried = triedArticleIds(session.steps);
    const current =
      stored[session.currentSolutionIndex] &&
      !tried.has(stored[session.currentSolutionIndex].articleId)
        ? stored[session.currentSolutionIndex]
        : stored.find((s) => !tried.has(s.articleId)) ?? null;
    if (!current) {
      res.json({
        session,
        exhausted: true,
        article: null,
        solutions: presentSolutions(stored, tried),
        sources: sourcesOf(stored),
        message:
          "Toutes les solutions validées proposées ont déjà été essayées. " +
          "Escaladez vers un technicien : le diagnostic et la main-d'œuvre sont gratuits, " +
          "seule une pièce éventuelle serait payante après devis accepté.",
      });
      return;
    }

    // Record the attempt with the exact steps that were tried.
    await prisma.diagnosisStep.create({
      data: {
        sessionId: id,
        kind: "SOLUTION_ATTEMPT",
        articleId: current.articleId,
        outcome: body.result,
        question: `Solution essayée : ${current.title}`,
        answer: current.stepsList.join("\n"),
      },
    });
    tried.add(current.articleId);

    if (body.result === "RESOLVED") {
      const updated = await prisma.diagnosisSession.update({
        where: { id },
        data: {
          status: "RESOLVED",
          articleId: current.articleId,
          currentSolutionIndex: stored.indexOf(current),
          solutionsJson: JSON.stringify(stored),
        },
        include: { steps: { orderBy: { id: "asc" } }, article: true },
      });
      res.json({
        session: updated,
        exhausted: false,
        article: presentArticle(
          updated.article ?? articleFromStored(current),
        ),
        solutions: presentSolutions(stored, tried),
        sources: sourcesOf(stored),
        confidenceExplanation: session.confidenceExplanation,
        message: `Parfait, la solution « ${current.title} » a résolu le problème.`,
      });
      return;
    }

    // FAILED: advance to the next untried solution, never repeat a tried one.
    const after = stored.slice(stored.indexOf(current) + 1);
    const next =
      after.find((s) => !tried.has(s.articleId)) ??
      stored.find((s) => !tried.has(s.articleId)) ??
      null;
    const updated = await prisma.diagnosisSession.update({
      where: { id },
      data: {
        articleId: next?.articleId ?? current.articleId,
        currentSolutionIndex: next ? stored.indexOf(next) : stored.length,
        solutionsJson: JSON.stringify(stored),
      },
      include: { steps: { orderBy: { id: "asc" } }, article: true },
    });
    const nextArticle = next
      ? (await prisma.knowledgeArticle.findUnique({ where: { id: next.articleId } })) ??
        articleFromStored(next)
      : null;
    res.json({
      session: updated,
      exhausted: next === null,
      article: presentArticle(nextArticle),
      solutions: presentSolutions(stored, tried),
      sources: sourcesOf(stored),
      confidenceExplanation: session.confidenceExplanation,
      message: next
        ? "Ça n'a pas marché, on passe à la solution suivante sans répéter les étapes déjà essayées."
        : "Toutes les solutions validées proposées ont été essayées sans succès. " +
          "Escaladez vers un technicien : le diagnostic et la main-d'œuvre sont gratuits, " +
          "seule une pièce éventuelle serait payante après devis accepté.",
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
    const session = await loadOwnedSession(id, req.user!.id, res);
    if (!session) return;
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
    const stored: StoredSolution[] = parseStoredSolutions(session.solutionsJson);
    const titleById = new Map(stored.map((s) => [s.articleId, s.title]));
    const answers = session.steps
      .filter((s) => s.kind === "QUESTION" && s.answer)
      .map((s) => `- ${s.question} → ${s.answer}`)
      .join("\n");
    const attempts = session.steps.filter((s) => s.kind === "SOLUTION_ATTEMPT");
    const triedReport = attempts.length
      ? attempts
          .map((a) => {
            const title =
              (a.articleId != null ? titleById.get(a.articleId) : undefined) ??
              a.question.replace(/^Solution essayée : /, "");
            const triedSteps = (a.answer ?? "")
              .split("\n")
              .map((line) => line.trim())
              .filter(Boolean)
              .map((line, i) => `    ${i + 1}. ${line}`)
              .join("\n");
            return (
              `- « ${title} » — résultat : ${a.outcome ?? "FAILED"}` +
              (a.outcome === "FAILED" ? " (n'a pas marché)" : "") +
              (triedSteps ? `\n  Étapes essayées :\n${triedSteps}` : "")
            );
          })
          .join("\n")
      : "Aucune solution validée essayée avant l'escalade.";
    const report = [
      `Diagnostic assisté : classification ${session.classification} (confiance ${Math.round(session.confidence * 100)} %).`,
      `Explication de la confiance : ${
        session.confidenceExplanation ||
        `Confiance estimée à ${Math.round(session.confidence * 100)} % (estimation, pas une certitude).`
      }`,
      stored.length
        ? `Sources validées consultées :\n${stored
            .map((s) => `- ${s.title} (${s.slug})`)
            .join("\n")}`
        : session.article
          ? `Source validée consultée : ${session.article.title} (${session.article.slug}).`
          : "Aucune solution validée trouvée dans la base de connaissances.",
      session.article
        ? `Article validé proposé : « ${session.article.title} » (insuffisant / non résolu).`
        : "",
      answers ? `Réponses de l'étudiant :\n${answers}` : "",
      `Solutions déjà essayées :\n${triedReport}`,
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
    const full = await prisma.ticket.findUniqueOrThrow({
      where: { id: ticket.id },
      include: ticketInclude,
    });
    res.status(201).json({ ticket: presentTicketDetail(full) });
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
