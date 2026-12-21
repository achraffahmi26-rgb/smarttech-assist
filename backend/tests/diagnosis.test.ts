import { describe, expect, it } from "vitest";
import {
  classifyProblem, diagnose, insertGeminiSolution, rankSolutions,
  remainingDiagnosisQuestions, searchKnowledgeBase, KbArticleLike,
} from "../src/diagnosis";

const articles: KbArticleLike[] = [
  {
    id: 1, title: "Wi-Fi qui se déconnecte", slug: "wifi", categoryKind: "CONNECTIVITY",
    keywords: "wifi,connexion,internet,deconnecte", description: "",
    steps: "Oubliez le réseau\nRedémarrez le PC", difficulty: "FACILE", status: "VALIDATED",
  },
  {
    id: 2, title: "Écran noir", slug: "ecran-noir", categoryKind: "HARDWARE",
    keywords: "ecran noir,ne demarre plus", description: "",
    steps: "Forcez l'arrêt 15 secondes", difficulty: "MOYEN", status: "VALIDATED",
  },
  {
    id: 3, title: "Brouillon non validé", slug: "draft", categoryKind: "SOFTWARE",
    keywords: "wifi,connexion", description: "", steps: "Ne doit jamais sortir",
    difficulty: "FACILE", status: "DRAFT",
  },
];

describe("diagnosis classification", () => {
  it("classifies network problems (accents ignored)", () => {
    const r = classifyProblem("Mon Wi-Fi se déconnecte tout le temps, plus d'internet");
    expect(r.classification).toBe("RESEAU");
    expect(r.confidence).toBeGreaterThan(0.5);
    expect(r.confidence).toBeLessThanOrEqual(0.9);
  });

  it("classifies hardware problems", () => {
    expect(classifyProblem("Écran noir, le PC ne s'allume plus").classification).toBe("MATERIEL");
  });

  it("unknown problem stays AUTRE with low confidence", () => {
    const r = classifyProblem("Quelque chose de bizarre se passe parfois");
    expect(r.classification).toBe("AUTRE");
    expect(r.confidence).toBeLessThan(0.5);
  });
});

describe("knowledge base search honesty", () => {
  it("finds a validated article and returns its steps", () => {
    const outcome = diagnose("Le wifi se déconnecte sans arrêt", articles);
    expect(outcome.article?.id).toBe(1);
    expect(outcome.steps.length).toBe(2);
    expect(outcome.questions.length).toBeGreaterThan(0);
  });

  it("never returns a DRAFT article", () => {
    const match = searchKnowledgeBase("wifi connexion", articles);
    expect(match?.article.id).not.toBe(3);
  });

  it("says plainly when no validated solution exists", () => {
    const outcome = diagnose("Mon tableur affiche des formules étranges le mardi", articles);
    expect(outcome.article).toBeNull();
    expect(outcome.steps).toEqual([]);
    expect(outcome.message).toContain("Aucune solution validée");
    expect(outcome.message).toContain("escaladez");
  });
});

describe("ranked solutions with estimated success probability", () => {
  const rankedArticles: KbArticleLike[] = [
    ...articles,
    {
      id: 4, title: "Vérifier la connexion", slug: "connexion", categoryKind: "CONNECTIVITY",
      keywords: "connexion", description: "", steps: "Testez un autre réseau",
      difficulty: "FACILE", status: "VALIDATED",
    },
    {
      id: 5, title: "Article hors catégorie", slug: "hors-cat", categoryKind: "SOFTWARE",
      keywords: "wifi", description: "", steps: "Étape logicielle",
      difficulty: "FACILE", status: "VALIDATED",
    },
  ];

  it("ranks all validated matches deterministically with a labelled estimate basis", () => {
    const ranked = rankSolutions("wifi connexion deconnecte", rankedArticles);
    expect(ranked.map((r) => r.article.id)).toEqual([1, 4, 5]);
    expect(ranked[0].successProbability).toBeGreaterThan(ranked[1].successProbability);
    // Same keyword score, but the CONNECTIVITY article beats the SOFTWARE
    // one for a RESEAU classification (category signal).
    expect(ranked[1].successProbability).toBeGreaterThan(ranked[2].successProbability);
    for (const r of ranked) {
      expect(r.successProbability).toBeGreaterThan(0);
      expect(r.successProbability).toBeLessThanOrEqual(0.95);
      expect(r.probabilityBasis).toContain("Estimation");
      expect(r.probabilityBasis).toContain("pas une garantie");
    }
    expect(ranked[0].probabilityBasis).toContain("wifi");
    expect(ranked[0].probabilityBasis).toContain("cohérente");
    expect(ranked[0].probabilityBasis).toContain("aucun historique");
    // Deterministic: same input, same order.
    expect(rankSolutions("wifi connexion deconnecte", rankedArticles).map((r) => r.article.id))
      .toEqual([1, 4, 5]);
  });

  it("past outcomes move the estimate and are cited in the basis", () => {
    const stats = new Map([
      [1, { resolved: 0, failed: 9 }],
      [4, { resolved: 9, failed: 1 }],
    ]);
    const ranked = rankSolutions("wifi connexion deconnecte", rankedArticles, stats);
    const byId = new Map(ranked.map((r) => [r.article.id, r]));
    expect(byId.get(4)!.successProbability).toBeGreaterThan(
      rankSolutions("wifi connexion deconnecte", rankedArticles)[1].successProbability,
    );
    expect(byId.get(1)!.probabilityBasis).toContain("0 résolution(s) et 9 échec(s)");
    expect(byId.get(4)!.probabilityBasis).toContain("9 résolution(s) et 1 échec(s)");
  });

  it("diagnose explains confidence with keywords, KB source and category signal", () => {
    const outcome = diagnose("Mon wifi se déconnecte, connexion internet coupée", rankedArticles);
    expect(outcome.solutions.length).toBeGreaterThanOrEqual(2);
    expect(outcome.sources[0]).toEqual({ id: 1, title: "Wi-Fi qui se déconnecte", slug: "wifi" });
    expect(outcome.confidenceExplanation).toContain("wifi");
    expect(outcome.confidenceExplanation).toContain("Wi-Fi qui se déconnecte");
    expect(outcome.confidenceExplanation).toContain("source validée");
    expect(outcome.confidenceExplanation).toContain("Signal de catégorie");
    expect(outcome.confidenceExplanation).toContain("estimation");
    expect(outcome.article?.id).toBe(outcome.solutions[0].article.id);
  });

  it("inserts a Gemini-surfaced validated article into the ranking, steps from KB", () => {
    const outcome = diagnose("wifi connexion deconnecte", rankedArticles);
    const geminiArticle: KbArticleLike = {
      id: 9, title: "Redémarrer la box", slug: "box", categoryKind: "CONNECTIVITY",
      keywords: "box", description: "", steps: "Débranchez la box 30 secondes",
      difficulty: "FACILE", status: "VALIDATED",
    };
    insertGeminiSolution(outcome, geminiArticle);
    const inserted = outcome.solutions.find((sol) => sol.article.id === 9);
    expect(inserted).toBeTruthy();
    expect(inserted!.probabilityBasis).toContain("Gemini");
    expect(inserted!.probabilityBasis).toContain("source validée");
    expect(outcome.sources.some((src) => src.id === 9)).toBe(true);
    expect(outcome.confidenceExplanation).toContain("Redémarrer la box");
    // Already-ranked article is not duplicated; drafts never inserted.
    insertGeminiSolution(outcome, geminiArticle);
    expect(outcome.solutions.filter((sol) => sol.article.id === 9)).toHaveLength(1);
    insertGeminiSolution(outcome, { ...geminiArticle, id: 10, status: "DRAFT" });
    expect(outcome.solutions.some((sol) => sol.article.id === 10)).toBe(false);
  });
});

describe("one smart question at a time (decision tree)", () => {
  it("branches on Wi-Fi only vs Ethernet and skips answered questions", () => {
    const first = remainingDiagnosisQuestions("RESEAU", []);
    expect(first[0].id).toBe("reseau-portee");
    expect(first[0].options).toContain("Wi-Fi uniquement");

    const wifiOnly = remainingDiagnosisQuestions("RESEAU", [
      { questionId: "reseau-portee", answer: "Wi-Fi uniquement" },
    ]);
    expect(wifiOnly[0].id).toBe("reseau-autres-appareils");
    expect(wifiOnly.some((q) => q.id === "reseau-portee")).toBe(false);

    const ethernet = remainingDiagnosisQuestions("RESEAU", [
      { questionId: "reseau-portee", answer: "Ethernet uniquement" },
    ]);
    // Other-devices question is skipped on the Ethernet-only branch.
    expect(ethernet[0].id).toBe("reseau-message-erreur");
    expect(ethernet.some((q) => q.id === "reseau-autres-appareils")).toBe(false);
  });

  it("walks at least 3 sequential questions before exhausting", () => {
    const answers: { questionId: string; answer: string }[] = [];
    const seen: string[] = [];
    for (let i = 0; i < 6; i++) {
      const next = remainingDiagnosisQuestions("RESEAU", answers)[0];
      if (!next) break;
      seen.push(next.id);
      answers.push({ questionId: next.id, answer: next.options[0] });
    }
    expect(seen.length).toBeGreaterThanOrEqual(3);
    expect(new Set(seen).size).toBe(seen.length);
    expect(remainingDiagnosisQuestions("RESEAU", answers)).toHaveLength(0);
  });

  it("diagnose returns nextQuestion and remaining questions, answers cited", () => {
    const outcome = diagnose("wifi deconnecte", articles, {
      answers: [{ questionId: "reseau-portee", question: "Portée ?", answer: "Ethernet uniquement" }],
    });
    expect(outcome.nextQuestion?.id).toBe("reseau-message-erreur");
    expect(outcome.questions).toContain(outcome.nextQuestion!.text);
    expect(outcome.confidenceExplanation).toContain("Ethernet uniquement");
  });
});
