import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { assessHealth } from "../src/health";
import { extractTextFromImage } from "../src/ocr";
import { buildRepairReportPdf } from "../src/reportPdf";

describe("PC health score", () => {
  it("healthy PC scores high with no warnings", () => {
    const r = assessHealth({
      storageTotalGb: 512, storageFreeGb: 220,
      ramTotalGb: 16, ramUsedGb: 7,
      batteryHealthPercent: 95, batteryCycles: 120,
      temperatureC: 55, osUpdateStatus: "UP_TO_DATE",
    });
    expect(r.score).toBeGreaterThanOrEqual(90);
    expect(r.warnings).toHaveLength(0);
    expect(r.label).toBe("Excellent");
  });

  it("full disk + dying battery + overheating scores critical with plain warnings", () => {
    const r = assessHealth({
      storageTotalGb: 256, storageFreeGb: 6,
      ramTotalGb: 8, ramUsedGb: 7.6,
      batteryHealthPercent: 52, batteryCycles: 1100,
      temperatureC: 94, osUpdateStatus: "OUTDATED",
    });
    expect(r.score).toBeLessThan(50);
    expect(r.label).toBe("Critique");
    expect(r.warnings.join(" ")).toContain("Stockage presque plein");
    expect(r.warnings.join(" ")).toContain("Batterie en fin de vie");
    expect(r.warnings.join(" ")).toContain("Surchauffe");
    expect(r.recommendations.length).toBeGreaterThan(0);
  });

  it("missing values are not scored or invented", () => {
    const r = assessHealth({ osUpdateStatus: "UNKNOWN" });
    expect(r.scoredFactors).toHaveLength(0);
    expect(r.warnings).toHaveLength(0);
  });
});

describe("OCR screenshot reading", () => {
  it("reads the error text from a generated screenshot fixture", async () => {
    const image = fs.readFileSync(path.join(__dirname, "fixtures", "error-wifi.png"));
    const result = await extractTextFromImage(image);
    expect(result.ok).toBe(true);
    expect(result.text.toLowerCase()).toContain("wifi");
    expect(result.confidence).toBeGreaterThan(50);
  }, 90_000);

  it("falls back honestly on a non-image buffer", async () => {
    const result = await extractTextFromImage(Buffer.from("not an image at all"));
    expect(result.ok).toBe(false);
    expect(result.text).toBe("");
    expect(result.error).toBeTruthy();
  }, 90_000);
});

describe("PDF repair report", () => {
  it("generates a real PDF with part price and free labor", async () => {
    const pdf = await buildRepairReportPdf({
      ticket: {
        code: "ST-2026-0042",
        title: "Batterie qui ne tient plus",
        description: "Autonomie de 40 minutes.",
        status: "RESOLU",
        classification: "MATERIEL",
        priorityLevel: "MOYENNE",
        priorityScore: 45,
        diagnosisReport: "Capacité batterie à 52 %.",
        createdAt: new Date("2026-12-20T09:00:00Z"),
        resolvedAt: new Date("2026-12-21T11:00:00Z"),
        category: { name: "Batterie & charge" },
        device: { brand: "Lenovo", model: "ThinkPad T14", os: "Windows 11" },
      },
      student: { firstName: "Sara", lastName: "Idrissi", email: "student@smarttech.local" },
      technician: { firstName: "Omar", lastName: "Benali" },
      quotes: [{
        partName: "Batterie 57 Wh", description: "Pièce d'origine.", priceMad: 420,
        isEstimate: false, status: "ACCEPTED",
        decisionAt: new Date("2026-12-20T15:00:00Z"), createdAt: new Date("2026-12-20T14:00:00Z"),
      }],
      repairs: [{
        summary: "Batterie remplacée et calibrée.", partReplaced: "Batterie 57 Wh",
        createdAt: new Date("2026-12-21T10:30:00Z"),
      }],
      history: [{ action: "CREATED", detail: "Ticket créé.", createdAt: new Date() }],
      feedback: { rating: 5, comment: "Parfait." },
    });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(1500);
  });
});
