/**
 * Collective incidents: detection (same category + shared keywords < 72h),
 * persistence as IncidentGroup, and the "Moi aussi, je suis concerné"
 * membership (lightweight link, never a duplicate ticket).
 */
import { prisma } from "./prisma";
import { notify } from "./helpers";
import { significantWords } from "./diagnosis";
import { OPEN_STATUSES } from "./priority";

export interface IncidentCandidate {
  categoryId: number;
  categoryName: string;
  keywords: string[];
  ticketIds: number[];
  tickets: { id: number; code: string; title: string; createdAt: Date }[];
}

/** Group open tickets: same category, shared significant keywords, within 72h, >= 2. */
export async function detectIncidentCandidates(): Promise<IncidentCandidate[]> {
  const since = new Date(Date.now() - 72 * 3600_000);
  const tickets = await prisma.ticket.findMany({
    where: { status: { in: [...OPEN_STATUSES] }, createdAt: { gte: since } },
    include: { category: true },
    orderBy: { createdAt: "asc" },
  });
  const byCategory = new Map<number, typeof tickets>();
  for (const t of tickets) {
    const list = byCategory.get(t.categoryId) ?? [];
    list.push(t);
    byCategory.set(t.categoryId, list);
  }

  const candidates: IncidentCandidate[] = [];
  for (const [categoryId, list] of byCategory) {
    if (list.length < 2) continue;
    const parent = list.map((_, i) => i);
    const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    const words = list.map((t) => new Set(significantWords(`${t.title} ${t.description}`)));
    const shared = new Map<string, Set<string>>();
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const common = [...words[i]].filter((w) => words[j].has(w));
        if (common.length > 0) {
          parent[find(i)] = find(j);
          const key = String(find(i));
          const set = shared.get(key) ?? new Set<string>();
          common.forEach((w) => set.add(w));
          shared.set(key, set);
        }
      }
    }
    const groups = new Map<number, number[]>();
    list.forEach((_, i) => {
      const root = find(i);
      groups.set(root, [...(groups.get(root) ?? []), i]);
    });
    for (const [root, indexes] of groups) {
      if (indexes.length < 2) continue;
      const groupTickets = indexes.map((i) => list[i]);
      candidates.push({
        categoryId,
        categoryName: groupTickets[0].category.name,
        keywords: [...(shared.get(String(root)) ?? new Set<string>())].slice(0, 6),
        ticketIds: groupTickets.map((t) => t.id),
        tickets: groupTickets.map((t) => ({
          id: t.id, code: t.code, title: t.title, createdAt: t.createdAt,
        })),
      });
    }
  }
  return candidates;
}

export const incidentGroupInclude = {
  category: true,
  tickets: {
    include: {
      ticket: {
        select: {
          id: true, code: true, title: true, status: true, studentId: true,
          student: { select: { id: true, firstName: true, lastName: true } },
        },
      },
    },
  },
  members: {
    include: {
      student: { select: { id: true, firstName: true, lastName: true, email: true } },
    },
    orderBy: { createdAt: "asc" as const },
  },
};

/**
 * Persist detected candidates as PROPOSED groups. If an open group already
 * overlaps a candidate, missing ticket links are added to it instead of
 * creating a duplicate group. Returns the groups created by this call.
 */
export async function ensureIncidentGroups() {
  const candidates = await detectIncidentCandidates();
  const created = [];
  for (const candidate of candidates) {
    const existing = await prisma.incidentGroup.findFirst({
      where: {
        status: { in: ["PROPOSED", "VALIDATED"] },
        tickets: { some: { ticketId: { in: candidate.ticketIds } } },
      },
      include: { tickets: true },
    });
    if (existing) {
      const linked = new Set(existing.tickets.map((t) => t.ticketId));
      const missing = candidate.ticketIds.filter((id) => !linked.has(id));
      for (const ticketId of missing) {
        await prisma.incidentTicket.create({ data: { groupId: existing.id, ticketId } });
      }
      continue;
    }
    const group = await prisma.incidentGroup.create({
      data: {
        title: `Incident collectif possible — ${candidate.categoryName} (${candidate.keywords.join(", ") || "tickets similaires"})`,
        categoryId: candidate.categoryId,
        status: "PROPOSED",
        tickets: { create: candidate.ticketIds.map((ticketId) => ({ ticketId })) },
      },
      include: incidentGroupInclude,
    });
    created.push(group);
  }
  return { created, candidates };
}

/** Unique affected students: ticket owners + "moi aussi" members. */
export function affectedStudentIds(group: {
  tickets: { ticket: { studentId: number } }[];
  members: { studentId: number }[];
}): number[] {
  return [
    ...new Set([
      ...group.tickets.map((t) => t.ticket.studentId),
      ...group.members.map((m) => m.studentId),
    ]),
  ];
}

/**
 * Shape a group for the API. Students see counts and ticket summaries only;
 * technician/admin also see the affected students list.
 */
export function presentIncidentGroup(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  group: any,
  viewer: { id: number; role: string },
) {
  const affected = affectedStudentIds(group);
  const isStaff = viewer.role === "TECHNICIAN" || viewer.role === "ADMIN";
  return {
    id: group.id,
    title: group.title,
    status: group.status,
    category: group.category ?? null,
    categoryId: group.categoryId,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt,
    affectedCount: affected.length,
    memberCount: group.members.length,
    ticketCount: group.tickets.length,
    joinedByMe: group.members.some((m: { studentId: number }) => m.studentId === viewer.id),
    hasTicketInGroup: group.tickets.some(
      (t: { ticket: { studentId: number } }) => t.ticket.studentId === viewer.id,
    ),
    tickets: group.tickets.map((t: { ticket: Record<string, unknown> }) => ({
      id: t.ticket.id,
      code: t.ticket.code,
      title: t.ticket.title,
      status: t.ticket.status,
      ...(isStaff ? { student: t.ticket.student } : {}),
    })),
    ...(isStaff
      ? {
          members: group.members.map(
            (m: { id: number; note: string; createdAt: Date; student: unknown }) => ({
              id: m.id, note: m.note, createdAt: m.createdAt, student: m.student,
            }),
          ),
          affectedStudents: [
            ...group.tickets.map((t: { ticket: { student: unknown } }) => t.ticket.student),
            ...group.members.map((m: { student: unknown }) => m.student),
          ].filter(
            (s: unknown, idx: number, arr: unknown[]) =>
              arr.findIndex((x) => (x as { id: number }).id === (s as { id: number }).id) === idx,
          ),
        }
      : {}),
  };
}

/** Notify every affected student (members + ticket owners), except the actor. */
export async function notifyIncidentStudents(
  groupId: number,
  type: string,
  title: string,
  body: string,
  exceptUserId?: number,
): Promise<void> {
  const group = await prisma.incidentGroup.findUnique({
    where: { id: groupId },
    include: incidentGroupInclude,
  });
  if (!group) return;
  for (const studentId of affectedStudentIds(group)) {
    if (studentId === exceptUserId) continue;
    await notify(studentId, type, title, body, undefined, groupId);
  }
}
