import { describe, expect, it, vi } from "vitest";
import { diagnose, type KbArticleLike } from "../src/diagnosis";
import {
  buildGeminiPrompt,
  enhanceWithGemini,
  geminiConfigured,
  parseGeminiResponse,
} from "../src/gemini";

const articles: KbArticleLike[] = [
  {
    id: 1,
    title: "Wi-Fi connecté mais pas d'internet",
    slug: "wifi-pas-internet",
    categoryKind: "CONNECTIVITY",
    keywords: "wifi,internet",
    description: "Le Wi-Fi est connecté mais aucune page ne charge.",
    steps: "Oublier le réseau puis se reconnecter\nRedémarrer la box",
    difficulty: "FACILE",
    status: "VALIDATED",
  },
  {
    id: 2,
    title: "Brouillon non validé",
    slug: "brouillon",
    categoryKind: "SOFTWARE",
    keywords: "wifi",
    description: "Ne doit jamais être proposé.",
    steps: "Étape non validée",
    difficulty: "FACILE",
    status: "DRAFT",
  },
];

const outcome = diagnose("Mon wifi est connecté mais pas internet", articles);

describe("gemini enhancement (optional, grounded, honest fallback)", () => {
  it("is not configured without a key and falls back to rules", async () => {
    expect(geminiConfigured({})).toBe(false);
    await expect(
      enhanceWithGemini("wifi", outcome, articles, {}),
    ).resolves.toBeNull();
  });

  it("prompt only contains validated articles and the no-invention rules", () => {
    const prompt = buildGeminiPrompt("wifi cassé", outcome, articles);
    expect(prompt).toContain("wifi-pas-internet");
    expect(prompt).not.toContain("brouillon");
    expect(prompt).toContain("N'invente aucune étape");
  });

  it("parses a grounded JSON answer", () => {
    const parsed = parseGeminiResponse(
      JSON.stringify({
        message: "Essayez d'oublier le réseau puis reconnectez-vous.",
        questions: ["Depuis quand ?", "Autres appareils OK ?", "Box redémarrée ?"],
        articleSlug: "wifi-pas-internet",
      }),
      articles,
    );
    expect(parsed?.articleSlug).toBe("wifi-pas-internet");
    expect(parsed?.questions).toHaveLength(3);
  });

  it("rejects an invented article slug and malformed answers", () => {
    const base = {
      message: "Une réponse assez longue pour passer.",
      questions: ["Question un ?", "Question deux ?", "Question trois ?"],
    };
    expect(
      parseGeminiResponse(JSON.stringify({ ...base, articleSlug: "inventé" }), articles),
    ).toBeNull();
    expect(
      parseGeminiResponse(JSON.stringify({ ...base, articleSlug: "brouillon" }), articles),
    ).toBeNull();
    expect(parseGeminiResponse("pas du json", articles)).toBeNull();
    expect(
      parseGeminiResponse(JSON.stringify({ ...base, questions: ["une seule ?"] }), articles),
    ).toBeNull();
  });

  it("calls Gemini with the key in a header and returns the enhancement", async () => {
    const fetchFn = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      message: "Oubliez le réseau Wi-Fi puis reconnectez-vous.",
                      questions: ["Depuis quand ?", "Autres appareils OK ?", "Box redémarrée ?"],
                      articleSlug: "wifi-pas-internet",
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );
    const result = await enhanceWithGemini(
      "wifi",
      outcome,
      articles,
      { GEMINI_API_KEY: "test-key" },
      fetchFn as unknown as typeof fetch,
    );
    expect(result?.articleSlug).toBe("wifi-pas-internet");
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("generativelanguage.googleapis.com");
    expect(url).not.toContain("test-key");
    expect((init.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
  });

  it("falls back to null on HTTP or network failure", async () => {
    const httpFail = vi.fn(async () => new Response("no", { status: 429 }));
    await expect(
      enhanceWithGemini("wifi", outcome, articles, { GEMINI_API_KEY: "k" },
        httpFail as unknown as typeof fetch),
    ).resolves.toBeNull();
    const netFail = vi.fn(async () => { throw new Error("offline"); });
    await expect(
      enhanceWithGemini("wifi", outcome, articles, { GEMINI_API_KEY: "k" },
        netFail as unknown as typeof fetch),
    ).resolves.toBeNull();
  });
});
