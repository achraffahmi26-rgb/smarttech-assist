/**
 * Optional Gemini enhancement for the diagnosis assistant.
 *
 * Honesty contract (same as diagnosis.ts): Gemini may only rephrase and
 * ask follow-up questions grounded in the VALIDATED knowledge-base articles
 * passed in. It must never invent a solution, a price, or an article that
 * is not in that list. Any failure (no key, timeout, bad JSON, unknown
 * article slug) returns null and the caller falls back to the rule-based
 * outcome unchanged.
 *
 * The key is read from the server environment only (GEMINI_API_KEY) and
 * is never sent to the mobile client or committed to the repository.
 */

import type { DiagnosisOutcome, KbArticleLike } from "./diagnosis";

export interface GeminiEnhancement {
  message: string;
  questions: string[];
  /** Slug of a validated article Gemini grounded its answer in, if any. */
  articleSlug: string | null;
}

const DEFAULT_MODEL = "gemini-2.5-flash";
const TIMEOUT_MS = 8000;
const MAX_ARTICLES_IN_PROMPT = 8;

export function geminiConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  return Boolean(env.GEMINI_API_KEY?.trim());
}

export function buildGeminiPrompt(
  problem: string,
  outcome: DiagnosisOutcome,
  articles: KbArticleLike[],
): string {
  const validated = articles
    .filter((a) => a.status === "VALIDATED")
    .slice(0, MAX_ARTICLES_IN_PROMPT)
    .map(
      (a) =>
        `- slug: ${a.slug}\n  titre: ${a.title}\n  description: ${a.description}\n  étapes validées:\n${a.steps
          .split("\n")
          .map((s) => `    * ${s.trim()}`)
          .filter((s) => s.trim() !== "*")
          .join("\n")}`,
    )
    .join("\n");

  return [
    "Tu es l'assistant de diagnostic de SmartTech Assist, le support informatique gratuit des étudiants EMSI pour leur PC personnel.",
    "Règles strictes :",
    "1. Tu ne peux proposer que les solutions des articles validés ci-dessous. N'invente aucune étape, aucun prix, aucun article.",
    "2. Si aucun article ne correspond, dis-le clairement et propose l'escalade vers un technicien (diagnostic et main-d'œuvre gratuits ; seule une pièce éventuelle est payante, après devis accepté).",
    "3. Réponds en français simple, en 2 à 4 phrases, sans jargon inutile.",
    "4. Pose exactement 3 questions de suivi courtes et utiles pour préciser le problème.",
    '5. Réponds uniquement en JSON valide, sans markdown, au format : {"message": "...", "questions": ["...", "...", "..."], "articleSlug": "slug-ou-null"}',
    "",
    `Problème de l'étudiant : ${problem}`,
    `Classification automatique : ${outcome.classification} (confiance ${Math.round(outcome.confidence * 100)} %)`,
    outcome.article
      ? `Article validé déjà identifié par les règles : ${outcome.article.slug}`
      : "Aucun article validé identifié par les règles.",
    "",
    "Articles validés disponibles :",
    validated || "(aucun)",
  ].join("\n");
}

/** Parse + validate Gemini's JSON. Returns null on anything untrustworthy. */
export function parseGeminiResponse(
  text: string,
  articles: KbArticleLike[],
): GeminiEnhancement | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    return null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const { message, questions, articleSlug } = parsed as Record<string, unknown>;
  if (typeof message !== "string" || message.trim().length < 10) return null;
  if (
    !Array.isArray(questions) ||
    questions.length !== 3 ||
    questions.some((q) => typeof q !== "string" || q.trim().length < 5)
  ) {
    return null;
  }
  let slug: string | null = null;
  if (articleSlug !== null && articleSlug !== undefined) {
    if (typeof articleSlug !== "string") return null;
    // A slug that is not a validated article means the model invented a
    // source: reject the whole enhancement rather than show it.
    if (!articles.some((a) => a.status === "VALIDATED" && a.slug === articleSlug)) {
      return null;
    }
    slug = articleSlug;
  }
  return {
    message: message.trim(),
    questions: (questions as string[]).map((q) => q.trim()),
    articleSlug: slug,
  };
}

type FetchFn = typeof fetch;

/**
 * Ask Gemini to enhance a rule-based outcome. Returns null (fallback)
 * when no key is configured or anything goes wrong.
 */
export async function enhanceWithGemini(
  problem: string,
  outcome: DiagnosisOutcome,
  articles: KbArticleLike[],
  env: NodeJS.ProcessEnv = process.env,
  fetchFn: FetchFn = fetch,
): Promise<GeminiEnhancement | null> {
  const apiKey = env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  const model = env.GEMINI_MODEL?.trim() || DEFAULT_MODEL;

  try {
    const response = await fetchFn(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: buildGeminiPrompt(problem, outcome, articles) }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.2 },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      },
    );
    if (!response.ok) return null;
    const data = (await response.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] } }[];
    };
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("");
    if (!text) return null;
    return parseGeminiResponse(text, articles);
  } catch {
    return null;
  }
}
