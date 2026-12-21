import { describe, expect, it } from "vitest";
import {
  computePriority,
  isOverdue,
  levelForScore,
  slaDueDate,
} from "../src/priority";

describe("priority scoring", () => {
  it("maximum inputs score 100 / CRITIQUE", () => {
    const r = computePriority({
      academicUrgency: 5, studyImpact: 5, severity: 5,
      hasAlternative: false, academicLevel: 5,
    });
    expect(r.score).toBe(100);
    expect(r.level).toBe("CRITIQUE");
    expect(r.justification).toContain("CRITIQUE");
  });

  it("minimum inputs score 0 / BASSE", () => {
    const r = computePriority({
      academicUrgency: 1, studyImpact: 1, severity: 1,
      hasAlternative: true, academicLevel: 1,
    });
    expect(r.score).toBe(0);
    expect(r.level).toBe("BASSE");
  });

  it("no alternative device adds its weight (15 pts by default)", () => {
    const base = { academicUrgency: 1, studyImpact: 1, severity: 1, academicLevel: 1 };
    const withAlt = computePriority({ ...base, hasAlternative: true });
    const withoutAlt = computePriority({ ...base, hasAlternative: false });
    expect(withoutAlt.score - withAlt.score).toBe(15);
    expect(withoutAlt.justification).toContain("aucun appareil de remplacement");
  });

  it("level thresholds: 75/55/35", () => {
    expect(levelForScore(75)).toBe("CRITIQUE");
    expect(levelForScore(74)).toBe("HAUTE");
    expect(levelForScore(55)).toBe("HAUTE");
    expect(levelForScore(54)).toBe("MOYENNE");
    expect(levelForScore(35)).toBe("MOYENNE");
    expect(levelForScore(34)).toBe("BASSE");
  });

  it("custom weights are normalized (need not sum to 100)", () => {
    const r = computePriority(
      { academicUrgency: 5, studyImpact: 1, severity: 1, hasAlternative: true, academicLevel: 1 },
      { academicUrgency: 10, studyImpact: 0, severity: 0, noAlternative: 0, academicLevel: 0 },
    );
    expect(r.score).toBe(100);
  });

  it("out-of-range inputs are clamped", () => {
    const r = computePriority({
      academicUrgency: 99, studyImpact: -3, severity: 5,
      hasAlternative: false, academicLevel: 42,
    });
    expect(r.score).toBeLessThanOrEqual(100);
    expect(r.score).toBeGreaterThan(0);
  });

  it("SLA due date follows the level", () => {
    const created = new Date("2026-12-21T10:00:00Z");
    expect(slaDueDate(created, "CRITIQUE").toISOString()).toBe("2026-12-21T14:00:00.000Z");
    expect(slaDueDate(created, "BASSE").getTime() - created.getTime()).toBe(120 * 3600_000);
  });

  it("isOverdue only for open tickets past SLA", () => {
    const past = new Date(Date.now() - 3600_000);
    expect(isOverdue({ status: "EN_COURS", slaDueAt: past })).toBe(true);
    expect(isOverdue({ status: "RESOLU", slaDueAt: past })).toBe(false);
    expect(isOverdue({ status: "EN_COURS", slaDueAt: null })).toBe(false);
  });
});
