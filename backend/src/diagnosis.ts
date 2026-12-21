/**
 * Rule-based diagnosis assistant (pure module, unit-tested).
 *
 * Honesty contract: this is keyword classification + search over VALIDATED
 * knowledge-base articles only. When no validated article matches well
 * enough, it returns article=null and says so plainly, suggesting escalation
 * to a technician. It never invents a solution.
 */

export type Classification =
  | "RESEAU"
  | "MATERIEL"
  | "SYSTEME"
  | "LOGICIEL"
  | "SECURITE"
  | "PERFORMANCE"
  | "PERIPHERIQUE"
  | "AUTRE";

export interface KbArticleLike {
  id: number;
  title: string;
  slug: string;
  categoryKind: string;
  keywords: string; // comma-separated
  description: string;
  steps: string; // newline-separated
  difficulty: string;
  status: string;
}

/** Strip accents + lowercase so "écran" matches "ecran". */
export function normalizeText(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9\s-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const STOPWORDS = new Set([
  "le", "la", "les", "de", "des", "du", "un", "une", "et", "est", "je", "mon",
  "ma", "mes", "au", "aux", "en", "sur", "pas", "plus", "ne", "se", "qui",
  "que", "avec", "pour", "dans", "par", "il", "elle", "ca", "ce", "the",
  "my", "is", "not", "to", "a", "of", "and", "it", "pc", "ordinateur",
  "laptop", "probleme", "souci", "aide", "bonjour", "svp", "merci",
]);

export function significantWords(text: string): string[] {
  return normalizeText(text)
    .split(" ")
    .filter((w) => w.length >= 3 && !STOPWORDS.has(w));
}

const CLASSIFICATION_KEYWORDS: Record<Exclude<Classification, "AUTRE">, string[]> = {
  RESEAU: [
    "wifi", "wi-fi", "internet", "reseau", "connexion", "ethernet", "dns",
    "routeur", "box", "deconnecte", "deconnexion", "vpn", "ping", "ip",
  ],
  MATERIEL: [
    "ecran noir", "ecran casse", "batterie", "chargeur", "disque dur", "ssd",
    "ram", "memoire vive", "clavier casse", "touche", "ventilateur",
    "surchauffe", "chauffe", "bruit", "charniere", "dalle", "carte mere",
    "ne demarre plus", "ne s allume plus", "bip",
  ],
  SYSTEME: [
    "windows", "linux", "ubuntu", "macos", "demarrage", "boot", "bios",
    "uefi", "ecran bleu", "bsod", "mise a jour", "update", "pilote",
    "driver", "reinstallation", "formatage",
  ],
  LOGICIEL: [
    "logiciel", "application", "programme", "installation", "installer",
    "office", "word", "excel", "powerpoint", "navigateur", "chrome",
    "plantage", "crash", "erreur", "bug", "licence", "activation",
  ],
  SECURITE: [
    "mot de passe", "password", "virus", "malware", "pirate", "hacker",
    "phishing", "compte bloque", "session", "authentification", "antivirus",
    "ransomware", "suspect",
  ],
  PERFORMANCE: [
    "lent", "lenteur", "rame", "freeze", "bloque", "fige", "saccade",
    "performance", "stockage plein", "disque plein", "espace disque",
  ],
  PERIPHERIQUE: [
    "imprimante", "imprimer", "souris", "clavier", "usb", "webcam",
    "camera", "micro", "casque", "enceinte", "son", "audio", "hdmi",
    "projecteur", "bluetooth",
  ],
};

export interface ClassificationResult {
  classification: Classification;
  confidence: number; // 0..1
  matchedKeywords: string[];
}

export function classifyProblem(problem: string): ClassificationResult {
  const text = ` ${normalizeText(problem)} `;
  let best: Classification = "AUTRE";
  let bestMatches: string[] = [];

  (Object.keys(CLASSIFICATION_KEYWORDS) as Exclude<Classification, "AUTRE">[]).forEach(
    (cls) => {
      const matches = CLASSIFICATION_KEYWORDS[cls].filter((kw) =>
        text.includes(normalizeText(kw)),
      );
      if (matches.length > bestMatches.length) {
        best = cls;
        bestMatches = matches;
      }
    },
  );

  if (bestMatches.length === 0) {
    return { classification: "AUTRE", confidence: 0.2, matchedKeywords: [] };
  }
  // 1 keyword -> 0.55, 2 -> 0.75, 3+ -> 0.9 (capped, never certain)
  const confidence = Math.min(0.9, 0.35 + bestMatches.length * 0.2);
  return { classification: best, confidence, matchedKeywords: bestMatches };
}

export interface KbMatch {
  article: KbArticleLike;
  score: number; // keyword overlap count
  matchedKeywords: string[];
}

export interface ArticleOutcomeStat {
  resolved: number;
  failed: number;
}

/** Past outcomes per article id, used only to adjust the estimate. */
export type ArticleOutcomeStats =
  | Map<number, ArticleOutcomeStat>
  | Record<number, ArticleOutcomeStat>;

export interface RankedSolution extends KbMatch {
  /** Estimated probability (0..1) that this solution resolves the problem. */
  successProbability: number;
  /** Plain-French basis of the estimate. Always labelled as an estimate. */
  probabilityBasis: string;
}

function statFor(
  stats: ArticleOutcomeStats | undefined,
  articleId: number,
): ArticleOutcomeStat | undefined {
  if (!stats) return undefined;
  return stats instanceof Map ? stats.get(articleId) : stats[articleId];
}

/**
 * Rank ALL validated articles matching the problem, best estimated chance
 * of success first. Deterministic: probability desc, then keyword score
 * desc, then article id asc.
 *
 * The probability is an ESTIMATE combining: keyword match strength,
 * whether the article category kind matches the classification, and past
 * outcomes for that article when `stats` is provided. It is never a
 * guarantee and the basis string says so in plain French.
 */
export function rankSolutions(
  problem: string,
  articles: KbArticleLike[],
  stats?: ArticleOutcomeStats,
  classificationHint?: Classification,
): RankedSolution[] {
  const classification = classificationHint ?? classifyProblem(problem).classification;
  const expectedKind = kindForClassification(classification);
  const text = ` ${normalizeText(problem)} `;
  const words = new Set(significantWords(problem));
  const ranked: RankedSolution[] = [];

  for (const article of articles) {
    if (article.status !== "VALIDATED") continue;
    const keywords = article.keywords
      .split(",")
      .map((k) => normalizeText(k))
      .filter(Boolean);
    const matched = keywords.filter((kw) =>
      kw.includes(" ") ? text.includes(kw) : words.has(kw) || text.includes(` ${kw} `),
    );
    if (matched.length === 0) continue;
    // Multi-word keywords count double: they are much more specific.
    const score = matched.reduce((sum, kw) => sum + (kw.includes(" ") ? 2 : 1), 0);
    const categoryMatch =
      classification !== "AUTRE" && article.categoryKind === expectedKind;

    let probability = 0.35 + Math.min(score, 6) * 0.07 + (categoryMatch ? 0.12 : 0);
    const stat = statFor(stats, article.id);
    const attempts = stat ? stat.resolved + stat.failed : 0;
    if (stat && attempts > 0) {
      // Blend the keyword/category estimate with the observed success rate.
      probability = probability * 0.65 + (stat.resolved / attempts) * 0.35;
    }
    probability = Math.round(Math.max(0.05, Math.min(0.95, probability)) * 100) / 100;

    const basisParts = [
      `Estimation (pas une garantie) : ${matched.length} mot(s)-clé(s) validé(s) correspondent à votre description (${matched.join(", ")})`,
      categoryMatch
        ? `catégorie de l'article (${article.categoryKind}) cohérente avec la classification ${classification}`
        : classification === "AUTRE"
          ? "classification incertaine, aucun signal de catégorie"
          : `catégorie de l'article (${article.categoryKind}) différente du type attendu pour la classification ${classification}`,
      stat && attempts > 0
        ? `historique sur cette solution : ${stat.resolved} résolution(s) et ${stat.failed} échec(s) enregistrés`
        : "aucun historique d'issue enregistré pour cette solution",
    ];
    ranked.push({
      article,
      score,
      matchedKeywords: matched,
      successProbability: probability,
      probabilityBasis: `${basisParts.join(" ; ")}.`,
    });
  }

  ranked.sort(
    (a, b) =>
      b.successProbability - a.successProbability ||
      b.score - a.score ||
      a.article.id - b.article.id,
  );
  return ranked;
}

/**
 * Search VALIDATED articles by keyword overlap with the problem text.
 * A match needs at least one strong keyword hit (multi-word keyword or a
 * keyword appearing in the problem); single generic word overlap with the
 * title alone is not enough to claim a validated solution exists.
 * Returns the top-ranked solution (see rankSolutions for the full list).
 */
export function searchKnowledgeBase(
  problem: string,
  articles: KbArticleLike[],
  stats?: ArticleOutcomeStats,
): KbMatch | null {
  return rankSolutions(problem, articles, stats)[0] ?? null;
}

export interface DiagnosisQuestion {
  id: string;
  text: string;
  options: string[];
}

export interface DiagnosisAnswerInput {
  questionId?: string;
  question?: string;
  answer: string;
}

interface BankQuestion extends DiagnosisQuestion {
  /** Branch condition on answers so far (question id -> answer text). */
  when?: (answers: Map<string, string>) => boolean;
}

const OUI_NON = ["Oui", "Non", "Je ne sais pas"];
const ERROR_OPTIONS = ["Oui, je peux le recopier", "Non, aucun message", "Je ne sais pas"];
const normAnswer = (answers: Map<string, string>, id: string) =>
  normalizeText(answers.get(id) ?? "");

/**
 * Decision-tree question bank: ONE smart question at a time, chosen by
 * classification and branched by the answers already given (e.g. Wi-Fi
 * only vs Ethernet changes the next question). Answered questions are
 * never asked again.
 */
const QUESTION_BANK: Record<Classification, BankQuestion[]> = {
  RESEAU: [
    {
      id: "reseau-portee",
      text: "Le problème concerne-t-il uniquement le Wi-Fi ou aussi le câble Ethernet ?",
      options: ["Wi-Fi uniquement", "Wi-Fi et Ethernet", "Ethernet uniquement", "Je ne sais pas"],
    },
    {
      id: "reseau-autres-appareils",
      text: "D'autres appareils arrivent-ils à se connecter au même réseau ?",
      options: OUI_NON,
      // Pointless when only the wired connection is broken.
      when: (a) => !normAnswer(a, "reseau-portee").includes("ethernet uniquement"),
    },
    {
      id: "reseau-message-erreur",
      text: "Un message d'erreur s'affiche-t-il ? Si oui, lequel exactement ?",
      options: ERROR_OPTIONS,
      // Asked once the scope is known to include Ethernet, or after the
      // other-devices check on the Wi-Fi-only branch.
      when: (a) =>
        normAnswer(a, "reseau-portee").includes("ethernet") ||
        a.has("reseau-autres-appareils"),
    },
    {
      id: "reseau-apres-maj",
      text: "Le problème est-il apparu après une mise à jour ou un changement de box/routeur ?",
      options: OUI_NON,
    },
    {
      id: "reseau-redemarrage",
      text: "Avez-vous déjà redémarré l'ordinateur et le routeur/box ?",
      options: ["Oui, les deux", "Oui, seulement l'ordinateur", "Non, pas encore"],
    },
  ],
  MATERIEL: [
    {
      id: "materiel-allumage",
      text: "L'ordinateur s'allume-t-il (voyants, ventilateur) malgré le problème ?",
      options: ["Oui, il s'allume", "Non, rien ne s'allume", "Je ne sais pas"],
    },
    {
      id: "materiel-choc",
      text: "Le problème est-il apparu après une chute, un choc ou un liquide renversé ?",
      options: OUI_NON,
    },
    {
      id: "materiel-chargeur",
      text: "Avez-vous essayé avec un autre chargeur ou sur secteur uniquement ?",
      options: ["Oui, autre chargeur", "Oui, secteur uniquement", "Non, pas encore"],
      when: (a) => !normAnswer(a, "materiel-allumage").startsWith("oui"),
    },
    {
      id: "materiel-voyant",
      text: "Un voyant, un bip ou un message d'erreur particulier apparaît-il ?",
      options: ERROR_OPTIONS,
    },
  ],
  SYSTEME: [
    {
      id: "systeme-os",
      text: "Quel système d'exploitation utilisez-vous (Windows, Linux, macOS) et quelle version ?",
      options: ["Windows", "Linux", "macOS", "Je ne sais pas"],
    },
    {
      id: "systeme-apres-maj",
      text: "Le problème est-il apparu après une mise à jour ou l'installation d'un pilote ?",
      options: OUI_NON,
    },
    {
      id: "systeme-message-erreur",
      text: "Un message d'erreur s'affiche-t-il ? Si oui, lequel exactement ?",
      options: ERROR_OPTIONS,
    },
    {
      id: "systeme-demarrage",
      text: "L'ordinateur arrive-t-il jusqu'à l'écran de connexion ?",
      options: ["Oui", "Non, il bloque avant", "Parfois seulement"],
    },
  ],
  LOGICIEL: [
    {
      id: "logiciel-lequel",
      text: "Quel logiciel est concerné et quelle est sa version ?",
      options: ["Microsoft Office", "Navigateur (Chrome, Edge...)", "Un autre logiciel"],
    },
    {
      id: "logiciel-message-erreur",
      text: "Un message d'erreur s'affiche-t-il ? Si oui, lequel exactement ?",
      options: ERROR_OPTIONS,
    },
    {
      id: "logiciel-frequence",
      text: "Le problème survient-il à chaque lancement ou seulement parfois ?",
      options: ["À chaque lancement", "Parfois seulement", "Une seule fois"],
    },
    {
      id: "logiciel-apres-maj",
      text: "Le problème est-il apparu après une mise à jour du logiciel ou du système ?",
      options: OUI_NON,
    },
  ],
  SECURITE: [
    {
      id: "securite-compte",
      text: "S'agit-il de votre compte étudiant, de votre session Windows ou d'un autre compte ?",
      options: ["Compte étudiant", "Session Windows", "Un autre compte"],
    },
    {
      id: "securite-lien-suspect",
      text: "Avez-vous cliqué sur un lien ou ouvert une pièce jointe suspecte récemment ?",
      options: OUI_NON,
    },
    {
      id: "securite-recuperation",
      text: "Avez-vous encore accès à votre adresse e-mail de récupération ?",
      options: OUI_NON,
    },
    {
      id: "securite-message",
      text: "Un message précis s'affiche-t-il (compte bloqué, mot de passe refusé...) ?",
      options: ERROR_OPTIONS,
    },
  ],
  PERFORMANCE: [
    {
      id: "performance-portee",
      text: "La lenteur concerne-t-elle tout le système ou un logiciel en particulier ?",
      options: ["Tout le système", "Un logiciel en particulier", "Surtout au démarrage"],
    },
    {
      id: "performance-espace",
      text: "Combien d'espace libre reste-t-il sur votre disque ?",
      options: ["Moins de 10 Go", "Entre 10 et 50 Go", "Plus de 50 Go", "Je ne sais pas"],
    },
    {
      id: "performance-depuis-quand",
      text: "Depuis quand le problème est-il apparu (après une installation, une mise à jour) ?",
      options: ["Après une installation", "Après une mise à jour", "Progressivement", "Je ne sais pas"],
    },
    {
      id: "performance-chauffe",
      text: "Le ventilateur souffle-t-il fort ou le PC chauffe-t-il pendant les lenteurs ?",
      options: OUI_NON,
    },
  ],
  PERIPHERIQUE: [
    {
      id: "peripherique-detecte",
      text: "Le périphérique est-il détecté par l'ordinateur (gestionnaire de périphériques) ?",
      options: OUI_NON,
    },
    {
      id: "peripherique-autre-port",
      text: "Avez-vous essayé un autre port USB / un autre câble ?",
      options: OUI_NON,
    },
    {
      id: "peripherique-autre-pc",
      text: "Le périphérique fonctionne-t-il sur un autre ordinateur ?",
      options: OUI_NON,
    },
    {
      id: "peripherique-message",
      text: "Un message d'erreur s'affiche-t-il quand vous branchez l'appareil ?",
      options: ERROR_OPTIONS,
    },
  ],
  AUTRE: [
    {
      id: "autre-description",
      text: "Pouvez-vous décrire précisément ce qui se passe (messages d'erreur, moment d'apparition) ?",
      options: ["Je peux décrire précisément", "C'est intermittent", "Je ne sais pas"],
    },
    {
      id: "autre-depuis-quand",
      text: "Depuis quand le problème est-il apparu ?",
      options: ["Aujourd'hui", "Depuis quelques jours", "Depuis plus longtemps"],
    },
    {
      id: "autre-message-erreur",
      text: "Un message d'erreur s'affiche-t-il ? Si oui, lequel exactement ?",
      options: ERROR_OPTIONS,
    },
    {
      id: "autre-redemarrage",
      text: "Avez-vous déjà essayé de redémarrer l'ordinateur ?",
      options: OUI_NON,
    },
  ],
};

export function findDiagnosisQuestion(questionId: string): DiagnosisQuestion | null {
  for (const bank of Object.values(QUESTION_BANK)) {
    const found = bank.find((q) => q.id === questionId);
    if (found) return { id: found.id, text: found.text, options: found.options };
  }
  return null;
}

/**
 * Remaining questions for a classification given the answers so far:
 * answered ones are skipped and branch conditions are applied, so the
 * first element is the single next smart question to ask.
 */
export function remainingDiagnosisQuestions(
  classification: Classification,
  answers: DiagnosisAnswerInput[] = [],
): DiagnosisQuestion[] {
  const bank = QUESTION_BANK[classification] ?? QUESTION_BANK.AUTRE;
  const byText = new Map(bank.map((q) => [q.text, q.id]));
  const answerMap = new Map<string, string>();
  for (const a of answers) {
    const id =
      a.questionId && bank.some((q) => q.id === a.questionId)
        ? a.questionId
        : a.question
          ? byText.get(a.question)
          : undefined;
    if (id) answerMap.set(id, a.answer);
  }
  return bank
    .filter((q) => !answerMap.has(q.id) && (!q.when || q.when(answerMap)))
    .map((q) => ({ id: q.id, text: q.text, options: q.options }));
}

export interface DiagnosisSource {
  id: number;
  title: string;
  slug: string;
}

export interface DiagnosisOutcome {
  classification: Classification;
  confidence: number;
  /** Plain-French explanation of the confidence (signals used). */
  confidenceExplanation: string;
  classificationKeywords: string[];
  article: KbArticleLike | null;
  steps: string[];
  /** All validated matches, ranked by estimated success probability. */
  solutions: RankedSolution[];
  sources: DiagnosisSource[];
  /** The single next smart question, or null when the tree is exhausted. */
  nextQuestion: DiagnosisQuestion | null;
  /** Remaining question texts (backward compatibility). */
  questions: string[];
  message: string;
}

export interface DiagnoseOptions {
  stats?: ArticleOutcomeStats;
  answers?: DiagnosisAnswerInput[];
}

function stepsOf(article: KbArticleLike): string[] {
  return article.steps.split("\n").map((s) => s.trim()).filter(Boolean);
}

export function diagnose(
  problem: string,
  articles: KbArticleLike[],
  options: DiagnoseOptions = {},
): DiagnosisOutcome {
  const { classification, confidence, matchedKeywords } = classifyProblem(problem);
  const solutions = rankSolutions(problem, articles, options.stats, classification);
  const top = solutions[0] ?? null;
  const remaining = remainingDiagnosisQuestions(classification, options.answers ?? []);
  const sources = solutions.map((s) => ({
    id: s.article.id,
    title: s.article.title,
    slug: s.article.slug,
  }));

  // A validated article raises confidence, but we never claim certainty.
  const finalConfidence = top
    ? Math.round(Math.min(0.95, Math.max(confidence, 0.5 + top.score * 0.1)) * 100) / 100
    : confidence;

  const explanationParts: string[] = [
    matchedKeywords.length > 0
      ? `Classification ${classification} : mot(s)-clé(s) détecté(s) dans votre description : ${matchedKeywords.join(", ")}.`
      : `Classification ${classification} : aucun mot-clé de classification net détecté, la confiance reste donc faible.`,
  ];
  if (top) {
    explanationParts.push(
      `Base de connaissances : ${solutions.length} solution(s) validée(s) correspondent ; la première, « ${top.article.title} » (source validée), correspond aux mots-clés : ${top.matchedKeywords.join(", ")}.`,
    );
    explanationParts.push(
      top.article.categoryKind === kindForClassification(classification) &&
        classification !== "AUTRE"
        ? `Signal de catégorie : l'article est de type ${top.article.categoryKind}, cohérent avec la classification ${classification}.`
        : `Signal de catégorie : l'article est de type ${top.article.categoryKind}, sans cohérence nette avec la classification ${classification}, ce qui rend l'estimation plus prudente.`,
    );
  } else {
    explanationParts.push(
      "Base de connaissances : aucune solution validée ne correspond aux mots-clés de votre description, je ne vais donc pas inventer de solution.",
    );
  }
  const givenAnswers = (options.answers ?? []).filter((a) => a.answer.trim());
  if (givenAnswers.length > 0) {
    explanationParts.push(
      `Vos réponses prises en compte : ${givenAnswers
        .map((a) => `${a.question ?? a.questionId ?? "précision"} → ${a.answer}`)
        .join(" ; ")}.`,
    );
  }
  explanationParts.push(
    `Confiance estimée à ${Math.round(finalConfidence * 100)} % : c'est une estimation à partir de ces signaux, pas une certitude.`,
  );
  const confidenceExplanation = explanationParts.join(" ");

  const base = {
    classification,
    confidence: finalConfidence,
    confidenceExplanation,
    classificationKeywords: matchedKeywords,
    solutions,
    sources,
    nextQuestion: remaining[0] ?? null,
    questions: remaining.map((q) => q.text),
  };

  if (!top) {
    return {
      ...base,
      article: null,
      steps: [],
      message:
        "Aucune solution validée dans notre base de connaissances ne correspond à ce problème. " +
        "Répondez aux questions ci-dessous ou escaladez vers un technicien : le diagnostic et la main-d'œuvre sont gratuits.",
    };
  }

  return {
    ...base,
    article: top.article,
    steps: stepsOf(top.article),
    message:
      `Solution validée trouvée : « ${top.article.title} »` +
      (solutions.length > 1
        ? ` (${solutions.length} solutions validées classées par probabilité estimée de réussite)`
        : "") +
      ". Suivez les étapes ci-dessous, puis indiquez si le problème est résolu. " +
      "Si ça ne marche pas, on passera à la solution suivante sans répéter les étapes déjà essayées. " +
      "Sinon, escaladez vers un technicien (diagnostic et main-d'œuvre gratuits).",
  };
}

/**
 * Insert a validated article surfaced by Gemini (but missed by keywords)
 * into the ranked solutions. Steps still come only from the article.
 * No-op when the article is already ranked.
 */
export function insertGeminiSolution(
  outcome: DiagnosisOutcome,
  article: KbArticleLike,
): DiagnosisOutcome {
  if (article.status !== "VALIDATED") return outcome;
  if (outcome.solutions.some((s) => s.article.id === article.id)) return outcome;
  const categoryMatch =
    outcome.classification !== "AUTRE" &&
    article.categoryKind === kindForClassification(outcome.classification);
  const solution: RankedSolution = {
    article,
    score: 0,
    matchedKeywords: [],
    successProbability: categoryMatch ? 0.55 : 0.45,
    probabilityBasis:
      `Estimation (pas une garantie) : solution suggérée par Gemini, mais issue uniquement ` +
      `de l'article validé « ${article.title} » de la base de connaissances (source validée) ; ` +
      "aucun mot-clé direct ne la reliait à votre description, d'où une probabilité prudente. " +
      "Les étapes viennent de l'article validé, pas du modèle.",
  };
  outcome.solutions = [...outcome.solutions, solution].sort(
    (a, b) =>
      b.successProbability - a.successProbability ||
      b.score - a.score ||
      a.article.id - b.article.id,
  );
  outcome.sources = outcome.solutions.map((s) => ({
    id: s.article.id,
    title: s.article.title,
    slug: s.article.slug,
  }));
  outcome.article = outcome.solutions[0]?.article ?? null;
  outcome.steps = outcome.article ? stepsOf(outcome.article) : [];
  outcome.confidenceExplanation +=
    ` Gemini a aussi repéré la source validée « ${article.title} », ajoutée au classement ;` +
    " ses étapes viennent de la base de connaissances, pas du modèle.";
  return outcome;
}

/** Map a diagnosis classification to the category kind used by tickets/KB. */
export function kindForClassification(classification: string): string {
  switch (classification) {
    case "MATERIEL":
    case "PERIPHERIQUE":
      return "HARDWARE";
    case "RESEAU":
      return "CONNECTIVITY";
    default:
      return "SOFTWARE";
  }
}

/** Specialty tag a technician should have for a classification. */
export function specialtyForClassification(classification: string): string {
  return classification;
}
