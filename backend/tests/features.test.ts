import { describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import { assessHealth, buildHealthMetrics, normalizeMetricSources } from "../src/health";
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

  it("CPU usage is scored only when present (>90: -15, >75: -8)", () => {
    const base = { osUpdateStatus: "UP_TO_DATE" as const };
    expect(assessHealth(base).score).toBe(100);
    expect(assessHealth(base).scoredFactors).not.toContain("processeur");
    const high = assessHealth({ ...base, cpuUsagePercent: 95 });
    expect(high.score).toBe(85);
    expect(high.warnings.join(" ")).toContain("Processeur saturé");
    const warm = assessHealth({ ...base, cpuUsagePercent: 80 });
    expect(warm.score).toBe(92);
    expect(warm.warnings.join(" ")).toContain("Processeur très sollicité");
    expect(assessHealth({ ...base, cpuUsagePercent: 40 }).score).toBe(100);
  });

  it("metric sources: value without source is MANUAL, missing is UNAVAILABLE", () => {
    const sources = normalizeMetricSources({
      cpuUsagePercent: 55,
      ramTotalGb: 16, ramUsedGb: 8,
      temperatureC: null,
      osUpdateStatus: "UNKNOWN",
      metricSources: { cpu: "DETECTED", temperature: "DETECTED", windowsUpdate: "DETECTED" },
    });
    expect(sources.cpu).toBe("DETECTED"); // claimed + real value: kept
    expect(sources.ram).toBe("MANUAL"); // value, no source: never "detected"
    expect(sources.temperature).toBe("UNAVAILABLE"); // claimed but no value
    expect(sources.windowsUpdate).toBe("UNAVAILABLE"); // UNKNOWN status
    expect(sources.disk).toBe("UNAVAILABLE");
    expect(sources.battery).toBe("UNAVAILABLE");
  });

  it("metrics dashboard: computed percentages only, unavailable is null", () => {
    const metrics = buildHealthMetrics({
      cpuUsagePercent: 95,
      ramTotalGb: 16, ramUsedGb: 12,
      storageTotalGb: 512, storageFreeGb: 128,
      batteryHealthPercent: 74,
      temperatureC: null,
      osUpdateStatus: "UNKNOWN",
      metricSources: { cpu: "DETECTED" },
    });
    const byKey = new Map(metrics.map((m) => [m.key, m]));
    expect(metrics.map((m) => m.key)).toEqual([
      "cpuUsage", "ramUsage", "diskUsage", "batteryHealth", "temperature", "windowsUpdate",
    ]);
    expect(byKey.get("cpuUsage")).toMatchObject({
      value: 95, unit: "%", status: "Critique", source: "DETECTED",
      sourceLabel: "Détecté automatiquement",
    });
    expect(byKey.get("ramUsage")).toMatchObject({ value: 75, source: "MANUAL", sourceLabel: "Saisi manuellement" });
    expect(byKey.get("diskUsage")!.value).toBe(75);
    expect(byKey.get("batteryHealth")).toMatchObject({ value: 74, status: "À surveiller" });
    expect(byKey.get("temperature")).toMatchObject({
      value: null, status: "Non disponible", source: "UNAVAILABLE", sourceLabel: "Non disponible",
    });
    expect(byKey.get("windowsUpdate")).toMatchObject({ value: null, status: "Non disponible", source: "UNAVAILABLE" });
    // RAM % is not computed from a partial pair.
    const partial = buildHealthMetrics({ ramTotalGb: 16 });
    expect(partial.find((m) => m.key === "ramUsage")!.value).toBeNull();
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
