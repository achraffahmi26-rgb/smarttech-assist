import { AuthUser } from "./auth";
import { prisma } from "./prisma";
import { addHistory, getPriorityRule, nextTicketCode, notify } from "./helpers";
import { OPEN_STATUSES, computePriority, slaDueDate } from "./priority";
import { classifyProblem, kindForClassification } from "./diagnosis";

export const ticketInclude = {
  category: true,
  student: {
    select: {
      id: true, email: true, firstName: true, lastName: true, phone: true,
      studentProfile: true,
    },
  },
  technician: {
    select: {
      id: true, email: true, firstName: true, lastName: true, phone: true,
      technicianProfile: true,
    },
  },
  device: true,
  attachments: { orderBy: { createdAt: "asc" as const } },
  history: {
    orderBy: { createdAt: "asc" as const },
    include: { actor: { select: { id: true, firstName: true, lastName: true, role: true } } },
  },
  messages: {
    orderBy: { createdAt: "asc" as const },
    include: { author: { select: { id: true, firstName: true, lastName: true, role: true } } },
  },
  quotes: { orderBy: { createdAt: "asc" as const } },
  repairs: { orderBy: { createdAt: "asc" as const } },
  appointments: { orderBy: { startsAt: "asc" as const } },
  feedback: true,
  remoteSessions: { orderBy: { createdAt: "asc" as const } },
  incidents: {
    include: {
      group: {
        include: {
          category: true,
          tickets: { include: { ticket: { select: { id: true, code: true, title: true, status: true, studentId: true } } } },
          members: { select: { id: true, studentId: true, createdAt: true } },
        },
      },
    },
  },
};

export const ticketListInclude = {
  category: true,
  student: { select: { id: true, firstName: true, lastName: true, email: true } },
  technician: { select: { id: true, firstName: true, lastName: true, email: true } },
  device: true,
};

export function canAccessTicket(
  user: AuthUser,
  ticket: { studentId: number; technicianId: number | null },
): boolean {
  if (user.role === "ADMIN") return true;
  if (user.role === "STUDENT") return ticket.studentId === user.id;
  // TECHNICIAN: assigned to them, or still unassigned (so they can claim it)
  return ticket.technicianId === user.id || ticket.technicianId === null;
}

/**
 * Suggest a technician: available, specialty matching the classification
 * first, then lowest number of open assigned tickets.
 */
export async function suggestTechnician(classification: string): Promise<number | null> {
  const technicians = await prisma.user.findMany({
    where: { role: "TECHNICIAN", isActive: true, technicianProfile: { isAvailable: true } },
    include: { technicianProfile: true },
  });
  if (technicians.length === 0) return null;

  const withWorkload = await Promise.all(
    technicians.map(async (tech) => {
      const open = await prisma.ticket.count({
        where: { technicianId: tech.id, status: { in: [...OPEN_STATUSES] } },
      });
      const specialties = (tech.technicianProfile?.specialties || "")
        .split(",")
        .map((s) => s.trim().toUpperCase())
        .filter(Boolean);
      return { id: tech.id, open, match: specialties.includes(classification.toUpperCase()) };
    }),
  );
  withWorkload.sort((a, b) =>
    a.match === b.match ? a.open - b.open : a.match ? -1 : 1,
  );
  return withWorkload[0].id;
}

export interface CreateTicketInput {
  studentId: number;
  title: string;
  description: string;
  categoryId: number;
  deviceId?: number | null;
  severity: number;
  academicUrgency: number;
  studyImpact: number;
  hasAlternative: boolean;
  deadlineAt?: Date | null;
  diagnosisReport?: string | null;
  classification?: string;
}

/** Create a ticket with computed priority, SLA due date and auto-assignment. */
export async function createTicket(input: CreateTicketInput) {
  const category = await prisma.category.findUnique({ where: { id: input.categoryId } });
  if (!category) throw Object.assign(new Error("Catégorie introuvable."), { status: 400 });

  if (input.deviceId) {
    const device = await prisma.studentDevice.findFirst({
      where: { id: input.deviceId, studentId: input.studentId },
    });
    if (!device) throw Object.assign(new Error("Appareil introuvable."), { status: 400 });
  }

  const student = await prisma.user.findUnique({
    where: { id: input.studentId },
    include: { studentProfile: true },
  });
  const academicLevel = student?.studentProfile?.yearLevel ?? 1;
  const classification =
    input.classification ??
    classifyProblem(`${input.title} ${input.description}`).classification;
  const kind = category.kind || kindForClassification(classification);

  const rule = await getPriorityRule();
  const priority = computePriority(
    {
      academicUrgency: input.academicUrgency,
      studyImpact: input.studyImpact,
      severity: input.severity,
      hasAlternative: input.hasAlternative,
      academicLevel,
    },
    rule,
  );
  const now = new Date();
  const technicianId = await suggestTechnician(classification);

  const ticket = await prisma.ticket.create({
    data: {
      code: await nextTicketCode(now),
      studentId: input.studentId,
      technicianId,
      deviceId: input.deviceId ?? null,
      categoryId: input.categoryId,
      title: input.title,
      description: input.description,
      classification,
      kind,
      status: "NOUVEAU",
      severity: input.severity,
      academicUrgency: input.academicUrgency,
      studyImpact: input.studyImpact,
      hasAlternative: input.hasAlternative,
      deadlineAt: input.deadlineAt ?? null,
      slaDueAt: slaDueDate(now, priority.level, rule),
      priorityScore: priority.score,
      priorityLevel: priority.level,
      priorityJustification: priority.justification,
      diagnosisReport: input.diagnosisReport ?? null,
    },
    include: ticketInclude,
  });

  await addHistory(
    ticket.id,
    input.studentId,
    "CREATED",
    `Demande enregistrée : ${ticket.title} (${ticket.code}). ${priority.justification}`,
  );
  await addHistory(
    ticket.id,
    input.studentId,
    "PROBLEM_IDENTIFIED",
    `Classification ${classification} · catégorie « ${category.name} » (${kind}) · priorité ${priority.level} (${priority.score}/100).`,
  );
  const urgent = ticket.priorityLevel === "CRITIQUE" || ticket.priorityLevel === "HAUTE";
  await notify(
    input.studentId,
    "TICKET_CREATED",
    `Ticket ${ticket.code} enregistré`,
    `${ticket.title} — priorité ${ticket.priorityLevel} (${ticket.priorityScore}/100). ` +
      "Diagnostic et main-d'œuvre gratuits.",
    ticket.id,
    undefined,
    { urgent },
  );
  if (technicianId) {
    await addHistory(ticket.id, technicianId, "AUTO_ASSIGNED", "Assignation automatique (spécialité + charge).");
    await notify(
      technicianId,
      "TICKET_ASSIGNED",
      `Nouveau ticket ${ticket.code}`,
      `${ticket.title} — priorité ${ticket.priorityLevel} (${ticket.priorityScore}/100).`,
      ticket.id,
      undefined,
      { urgent },
    );
  }
  return prisma.ticket.findUniqueOrThrow({ where: { id: ticket.id }, include: ticketInclude });
}
