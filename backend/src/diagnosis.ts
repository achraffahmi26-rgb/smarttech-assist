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

/**
 * Search VALIDATED articles by keyword overlap with the problem text.
 * A match needs at least one strong keyword hit (multi-word keyword or a
 * keyword appearing in the problem); single generic word overlap with the
 * title alone is not enough to claim a validated solution exists.
 */
export function searchKnowledgeBase(
  problem: string,
  articles: KbArticleLike[],
): KbMatch | null {
  const text = ` ${normalizeText(problem)} `;
  const words = new Set(significantWords(problem));
  let best: KbMatch | null = null;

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
    if (!best || score > best.score) {
      best = { article, score, matchedKeywords: matched };
    }
  }
  return best;
}

const FOLLOW_UP_QUESTIONS: Record<Classification, string[]> = {
  RESEAU: [
    "Le problème concerne-t-il uniquement le Wi-Fi ou aussi le câble Ethernet ?",
    "D'autres appareils arrivent-ils à se connecter au même réseau ?",
    "Avez-vous déjà redémarré l'ordinateur et le routeur/box ?",
  ],
  MATERIEL: [
    "L'ordinateur s'allume-t-il (voyants, ventilateur) malgré le problème ?",
    "Le problème est-il apparu après une chute, un choc ou un liquide renversé ?",
    "Avez-vous essayé avec un autre chargeur ou sur secteur uniquement ?",
  ],
  SYSTEME: [
    "Quel système d'exploitation utilisez-vous (Windows, Linux, macOS) et quelle version ?",
    "Le problème est-il apparu après une mise à jour ou l'installation d'un pilote ?",
    "Un message d'erreur s'affiche-t-il ? Si oui, lequel exactement ?",
  ],
  LOGICIEL: [
    "Quel logiciel est concerné et quelle est sa version ?",
    "Un message d'erreur s'affiche-t-il ? Si oui, lequel exactement ?",
    "Le problème survient-il à chaque lancement ou seulement parfois ?",
  ],
  SECURITE: [
    "S'agit-il de votre compte étudiant, de votre session Windows ou d'un autre compte ?",
    "Avez-vous cliqué sur un lien ou ouvert une pièce jointe suspecte récemment ?",
    "Avez-vous encore accès à votre adresse e-mail de récupération ?",
  ],
  PERFORMANCE: [
    "La lenteur concerne-t-elle tout le système ou un logiciel en particulier ?",
    "Combien d'espace libre reste-t-il sur votre disque ?",
    "Depuis quand le problème est-il apparu (après une installation, une mise à jour) ?",
  ],
  PERIPHERIQUE: [
    "Le périphérique est-il détecté par l'ordinateur (gestionnaire de périphériques) ?",
    "Avez-vous essayé un autre port USB / un autre câble ?",
    "Le périphérique fonctionne-t-il sur un autre ordinateur ?",
  ],
  AUTRE: [
    "Pouvez-vous décrire précisément ce qui se passe (messages d'erreur, moment d'apparition) ?",
    "Depuis quand le problème est-il apparu ?",
    "Avez-vous déjà essayé de redémarrer l'ordinateur ?",
  ],
};

export interface DiagnosisOutcome {
  classification: Classification;
  confidence: number;
  article: KbArticleLike | null;
  steps: string[];
  questions: string[];
  message: string;
}

export function diagnose(problem: string, articles: KbArticleLike[]): DiagnosisOutcome {
  const { classification, confidence } = classifyProblem(problem);
  const match = searchKnowledgeBase(problem, articles);
  const questions = FOLLOW_UP_QUESTIONS[classification];

  if (!match) {
    return {
      classification,
      confidence,
      article: null,
      steps: [],
      questions,
      message:
        "Aucune solution validée dans notre base de connaissances ne correspond à ce problème. " +
        "Répondez aux questions ci-dessous ou escaladez vers un technicien : le diagnostic et la main-d'œuvre sont gratuits.",
    };
  }

  const steps = match.article.steps
    .split("\n")
    .map((s) => s.trim())
    .filter(Boolean);
  // A validated article raises confidence, but we never claim certainty.
  const boosted = Math.min(0.95, Math.max(confidence, 0.5 + match.score * 0.1));
  return {
    classification,
    confidence: Math.round(boosted * 100) / 100,
    article: match.article,
    steps,
    questions,
    message:
      `Solution validée trouvée : « ${match.article.title} ». ` +
      "Suivez les étapes ci-dessous, puis indiquez si le problème est résolu. " +
      "Sinon, escaladez vers un technicien (diagnostic et main-d'œuvre gratuits).",
  };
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
