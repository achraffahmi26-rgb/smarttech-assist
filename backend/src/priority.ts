/**
 * Priority scoring for SmartTech Assist tickets (pure module, unit-tested).
 *
 * Five factors, each on a 1..5 scale (normalized to 0..1 as (v-1)/4 so a
 * minimum ticket scores 0 and a maximum ticket scores 100):
 *   - academicUrgency : how close the academic deadline is
 *   - studyImpact     : impact on studies / coursework
 *   - severity        : technical severity of the failure
 *   - noAlternative   : 5 when the student has NO alternative device, else 1
 *   - academicLevel   : student year level (1..5)
 * Weights default to 30/25/20/15/10 and are configurable by the admin
 * (PriorityRule row). The score is the weighted average, scaled to 0..100,
 * so custom weights do not need to sum to 100.
 */

export interface PriorityWeights {
  academicUrgency: number;
  studyImpact: number;
  severity: number;
  noAlternative: number;
  academicLevel: number;
}

export interface SlaHours {
  slaHoursCritical: number;
  slaHoursHigh: number;
  slaHoursMedium: number;
  slaHoursLow: number;
}

export const DEFAULT_WEIGHTS: PriorityWeights = {
  academicUrgency: 30,
  studyImpact: 25,
  severity: 20,
  noAlternative: 15,
  academicLevel: 10,
};

export const DEFAULT_SLA: SlaHours = {
  slaHoursCritical: 4,
  slaHoursHigh: 12,
  slaHoursMedium: 48,
  slaHoursLow: 120,
};

export type PriorityLevel = "CRITIQUE" | "HAUTE" | "MOYENNE" | "BASSE";

export interface PriorityInput {
  academicUrgency: number; // 1..5
  studyImpact: number; // 1..5
  severity: number; // 1..5
  hasAlternative: boolean;
  academicLevel: number; // student yearLevel 1..5
}

export interface PriorityResult {
  score: number; // 0..100 integer
  level: PriorityLevel;
  justification: string; // French, lists the main contributing factors
  contributions: Record<keyof PriorityWeights, number>; // points per factor
}

const clamp15 = (v: number): number => Math.min(5, Math.max(1, Math.round(v) || 1));
const norm = (v: number): number => (clamp15(v) - 1) / 4; // 1..5 -> 0..1

export function levelForScore(score: number): PriorityLevel {
  if (score >= 75) return "CRITIQUE";
  if (score >= 55) return "HAUTE";
  if (score >= 35) return "MOYENNE";
  return "BASSE";
}

const FACTOR_LABELS: Record<keyof PriorityWeights, string> = {
  academicUrgency: "urgence académique élevée",
  studyImpact: "fort impact sur les études",
  severity: "gravité technique importante",
  noAlternative: "aucun appareil de remplacement",
  academicLevel: "niveau académique avancé",
};

export function computePriority(
  input: PriorityInput,
  weights: PriorityWeights = DEFAULT_WEIGHTS,
): PriorityResult {
  const values: Record<keyof PriorityWeights, number> = {
    academicUrgency: norm(input.academicUrgency),
    studyImpact: norm(input.studyImpact),
    severity: norm(input.severity),
    noAlternative: input.hasAlternative ? 0 : 1,
    academicLevel: norm(input.academicLevel),
  };

  const totalWeight =
    weights.academicUrgency +
    weights.studyImpact +
    weights.severity +
    weights.noAlternative +
    weights.academicLevel;
  const safeTotal = totalWeight > 0 ? totalWeight : 100;

  const contributions = {} as Record<keyof PriorityWeights, number>;
  let weighted = 0;
  (Object.keys(values) as (keyof PriorityWeights)[]).forEach((key) => {
    const points = (values[key] * weights[key] * 100) / safeTotal;
    contributions[key] = Math.round(points * 10) / 10;
    weighted += points;
  });

  const score = Math.min(100, Math.max(0, Math.round(weighted)));
  const level = levelForScore(score);

  const mainFactors = (Object.keys(contributions) as (keyof PriorityWeights)[])
    .filter((key) => contributions[key] >= 8)
    .sort((a, b) => contributions[b] - contributions[a])
    .map((key) => `${FACTOR_LABELS[key]} (+${contributions[key]} pts)`);

  const justification =
    mainFactors.length > 0
      ? `Priorité ${level} (${score}/100) : ${mainFactors.join(", ")}.`
      : `Priorité ${level} (${score}/100) : aucun facteur aggravant majeur.`;

  return { score, level, justification, contributions };
}

export function slaHoursForLevel(level: PriorityLevel, sla: SlaHours = DEFAULT_SLA): number {
  switch (level) {
    case "CRITIQUE":
      return sla.slaHoursCritical;
    case "HAUTE":
      return sla.slaHoursHigh;
    case "MOYENNE":
      return sla.slaHoursMedium;
    default:
      return sla.slaHoursLow;
  }
}

export function slaDueDate(
  createdAt: Date,
  level: PriorityLevel,
  sla: SlaHours = DEFAULT_SLA,
): Date {
  return new Date(createdAt.getTime() + slaHoursForLevel(level, sla) * 3600_000);
}

export const OPEN_STATUSES = [
  "NOUVEAU",
  "EN_COURS",
  "EN_ATTENTE_ETUDIANT",
  "EN_ATTENTE_APPROBATION",
] as const;

export function isOverdue(
  ticket: { status: string; slaDueAt?: Date | string | null },
  now: Date = new Date(),
): boolean {
  if (!ticket.slaDueAt) return false;
  if (!(OPEN_STATUSES as readonly string[]).includes(ticket.status)) return false;
  return new Date(ticket.slaDueAt).getTime() < now.getTime();
}
