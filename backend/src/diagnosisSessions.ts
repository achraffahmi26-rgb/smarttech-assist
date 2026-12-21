/**
 * Shared persistence/presentation for diagnosis sessions (text + screenshot
 * routes): ranked-solution snapshots, past-outcome stats, question steps.
 */
import { prisma } from "./prisma";
import type {
  ArticleOutcomeStats,
  DiagnosisOutcome,
  KbArticleLike,
  RankedSolution,
} from "./diagnosis";

export interface StoredSolution {
  articleId: number;
  title: string;
  slug: string;
  score: number;
  matchedKeywords: string[];
  successProbability: number;
  probabilityBasis: string;
  stepsList: string[];
  source: { id: number; title: string };
}

export function stepsListOf(article: { steps: string }): string[] {
  return article.steps.split("\n").map((s) => s.trim()).filter(Boolean);
}

export function toStoredSolutions(solutions: RankedSolution[]): StoredSolution[] {
  return solutions.map((s) => ({
    articleId: s.article.id,
    title: s.article.title,
    slug: s.article.slug,
    score: s.score,
    matchedKeywords: s.matchedKeywords,
    successProbability: s.successProbability,
    probabilityBasis: s.probabilityBasis,
    stepsList: stepsListOf(s.article),
    source: { id: s.article.id, title: s.article.title },
  }));
}

export function parseStoredSolutions(json: string | null | undefined): StoredSolution[] {
  try {
    const parsed = JSON.parse(json || "[]") as StoredSolution[];
    return Array.isArray(parsed) ? parsed.filter((s) => s && s.articleId) : [];
  } catch {
    return [];
  }
}

/** API shape for ranked solutions, with already-tried ones flagged. */
export function presentSolutions(
  solutions: StoredSolution[],
  triedArticleIds: Set<number> = new Set(),
) {
  return solutions.map((s, i) => ({
    rank: i + 1,
    articleId: s.articleId,
    title: s.title,
    slug: s.slug,
    score: s.score,
    stepsList: s.stepsList,
    successProbability: s.successProbability,
    probabilityBasis: s.probabilityBasis,
    matchedKeywords: s.matchedKeywords,
    source: s.source,
    tried: triedArticleIds.has(s.articleId),
  }));
}

export function sourcesOf(solutions: StoredSolution[]) {
  return solutions.map((s) => ({ id: s.articleId, title: s.title, slug: s.slug }));
}

/** Article object for the current solution, steps from the KB only. */
export function presentArticle(article: KbArticleLike | null | undefined) {
  return article ? { ...article, stepsList: stepsListOf(article) } : null;
}

/** Rebuild an article-like object from a stored solution snapshot. */
export function articleFromStored(s: StoredSolution): KbArticleLike {
  return {
    id: s.articleId,
    title: s.title,
    slug: s.slug,
    categoryKind: "",
    keywords: s.matchedKeywords.join(","),
    description: "",
    steps: s.stepsList.join("\n"),
    difficulty: "",
    status: "VALIDATED",
  };
}

/**
 * Past outcomes per article: sessions RESOLVED with that article, plus
 * SOLUTION_ATTEMPT steps marked FAILED. Feeds rankSolutions' estimate.
 */
export interface KnowledgeFeedbackStats {
  helpfulCount: number;
  notHelpfulCount: number;
  totalCount: number;
  /** helpful / total, null when nobody voted yet. */
  helpfulRate: number | null;
}

export const EMPTY_FEEDBACK_STATS: KnowledgeFeedbackStats = {
  helpfulCount: 0,
  notHelpfulCount: 0,
  totalCount: 0,
  helpfulRate: null,
};

/** Helpful/not-helpful vote counts per article id. */
export async function getKnowledgeFeedbackStats(): Promise<
  Map<number, KnowledgeFeedbackStats>
> {
  const rows = await prisma.knowledgeFeedback.groupBy({
    by: ["articleId", "helpful"],
    _count: { _all: true },
  });
  const stats = new Map<number, KnowledgeFeedbackStats>();
  for (const row of rows) {
    const entry = stats.get(row.articleId) ?? { ...EMPTY_FEEDBACK_STATS };
    if (row.helpful) entry.helpfulCount = row._count._all;
    else entry.notHelpfulCount = row._count._all;
    entry.totalCount = entry.helpfulCount + entry.notHelpfulCount;
    entry.helpfulRate =
      entry.totalCount > 0
        ? Math.round((entry.helpfulCount / entry.totalCount) * 100) / 100
        : null;
    stats.set(row.articleId, entry);
  }
  return stats;
}

export async function getArticleOutcomeStats(): Promise<ArticleOutcomeStats> {
  const [resolved, failed, feedbackStats] = await Promise.all([
    prisma.diagnosisSession.groupBy({
      by: ["articleId"],
      where: { status: "RESOLVED", articleId: { not: null } },
      _count: { _all: true },
    }),
    prisma.diagnosisStep.groupBy({
      by: ["articleId"],
      where: { kind: "SOLUTION_ATTEMPT", outcome: "FAILED", articleId: { not: null } },
      _count: { _all: true },
    }),
    getKnowledgeFeedbackStats(),
  ]);
  const stats = new Map<number, { resolved: number; failed: number }>();
  for (const row of resolved) {
    if (row.articleId != null) {
      stats.set(row.articleId, { resolved: row._count._all, failed: 0 });
    }
  }
  for (const row of failed) {
    if (row.articleId != null) {
      const entry = stats.get(row.articleId) ?? { resolved: 0, failed: 0 };
      entry.failed = row._count._all;
      stats.set(row.articleId, entry);
    }
  }
  // KB helpful/not-helpful votes are an extra outcome signal for ranking:
  // a helpful vote counts like a resolution, a not-helpful one like a
  // failed attempt (same blend in rankSolutions).
  for (const [articleId, feedback] of feedbackStats) {
    const entry = stats.get(articleId) ?? { resolved: 0, failed: 0 };
    entry.resolved += feedback.helpfulCount;
    entry.failed += feedback.notHelpfulCount;
    stats.set(articleId, entry);
  }
  return stats;
}

export interface CreateSessionInput {
  studentId: number;
  problem: string;
  outcome: DiagnosisOutcome;
  source?: string;
  ocrText?: string | null;
  ocrConfidence?: number | null;
  imageName?: string | null;
}

/** Create a session with its ranked solutions + remaining question steps. */
export async function createDiagnosisSession(input: CreateSessionInput) {
  const { outcome } = input;
  const session = await prisma.diagnosisSession.create({
    data: {
      studentId: input.studentId,
      problem: input.problem,
      classification: outcome.classification,
      confidence: outcome.confidence,
      confidenceExplanation: outcome.confidenceExplanation,
      solutionsJson: JSON.stringify(toStoredSolutions(outcome.solutions)),
      currentSolutionIndex: 0,
      articleId: outcome.article?.id ?? null,
      status: "ACTIVE",
      source: input.source ?? "TEXT",
      ocrText: input.ocrText ?? null,
      ocrConfidence: input.ocrConfidence ?? null,
      imageName: input.imageName ?? null,
      report: outcome.message,
    },
  });
  await syncQuestionSteps(session.id, outcome.questions);
  const steps = await prisma.diagnosisStep.findMany({
    where: { sessionId: session.id },
    orderBy: { id: "asc" },
  });
  return { session, steps };
}

/** Ensure a QUESTION step exists for each remaining question text. */
export async function syncQuestionSteps(sessionId: number, questions: string[]) {
  const existing = await prisma.diagnosisStep.findMany({
    where: { sessionId, kind: "QUESTION" },
    select: { question: true },
  });
  const known = new Set(existing.map((s) => s.question));
  for (const question of questions) {
    if (!known.has(question)) {
      await prisma.diagnosisStep.create({
        data: { sessionId, question, kind: "QUESTION" },
      });
    }
  }
}

export function triedArticleIds(
  steps: { kind: string; articleId: number | null }[],
): Set<number> {
  return new Set(
    steps
      .filter((s) => s.kind === "SOLUTION_ATTEMPT" && s.articleId != null)
      .map((s) => s.articleId as number),
  );
}
