import { describe, expect, it } from "vitest";
import { classifyProblem, diagnose, searchKnowledgeBase, KbArticleLike } from "../src/diagnosis";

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
