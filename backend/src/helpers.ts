import { Request, Response } from "express";
import { ZodError, ZodSchema } from "zod";
import { prisma } from "./prisma";
import { isOverdue } from "./priority";
import { presentTimeline } from "./timeline";

export function parseBody<T>(schema: ZodSchema<T>, req: Request, res: Response): T | null {
  const result = schema.safeParse(req.body ?? {});
  if (!result.success) {
    res.status(400).json({
      error: "Données invalides.",
      details: (result.error as ZodError).issues.map((i) => ({
        path: i.path.join("."),
        message: i.message,
      })),
    });
    return null;
  }
  return result.data;
}

export function paramId(req: Request, res: Response, name = "id"): number | null {
  const id = Number(req.params[name]);
  if (!Number.isInteger(id) || id <= 0) {
    res.status(400).json({ error: "Identifiant invalide." });
    return null;
  }
  return id;
}

export const publicUserSelect = {
  id: true,
  email: true,
  firstName: true,
  lastName: true,
  role: true,
  phone: true,
  isActive: true,
  createdAt: true,
  studentProfile: true,
  technicianProfile: true,
} as const;

export type PublicUser = {
  id: number;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  phone: string | null;
  isActive: boolean;
  createdAt: Date;
  studentProfile: unknown;
  technicianProfile: unknown;
};

export async function notify(
  userId: number,
  type: string,
  title: string,
  body: string,
  relatedTicketId?: number,
  relatedIncidentGroupId?: number,
): Promise<void> {
  await prisma.notification.create({
    data: {
      userId, type, title, body,
      relatedTicketId: relatedTicketId ?? null,
      relatedIncidentGroupId: relatedIncidentGroupId ?? null,
    },
  });
}

export async function addHistory(
  ticketId: number,
  actorId: number,
  action: string,
  detail = "",
): Promise<void> {
  await prisma.ticketHistory.create({ data: { ticketId, actorId, action, detail } });
}

/** Next ticket code ST-YYYY-NNNN, based on the highest existing sequence. */
export async function nextTicketCode(now = new Date()): Promise<string> {
  const year = now.getFullYear();
  const prefix = `ST-${year}-`;
  const last = await prisma.ticket.findFirst({
    where: { code: { startsWith: prefix } },
    orderBy: { code: "desc" },
    select: { code: true },
  });
  const seq = last ? Number(last.code.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(seq).padStart(4, "0")}`;
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
}

/** Attach computed fields (isOverdue) to a ticket object for API responses. */
export function presentTicket<T extends { status: string; slaDueAt?: Date | null }>(
  ticket: T,
): T & { isOverdue: boolean } {
  return { ...ticket, isOverdue: isOverdue(ticket) };
}

export async function getPriorityRule() {
  const existing = await prisma.priorityRule.findFirst({ orderBy: { id: "asc" } });
  if (existing) return existing;
  return prisma.priorityRule.create({ data: {} });
}

/** Wrap async route handlers so rejections reach the error middleware. */
export function asyncHandler(
  fn: (req: Request, res: Response) => Promise<void>,
) {
  return (req: Request, res: Response, next: (err?: unknown) => void): void => {
    fn(req, res).catch(next);
  };
}

/** Ticket detail: computed fields + chronological audit timeline. */
export function presentTicketDetail<
  T extends {
    status: string;
    slaDueAt?: Date | null;
    history?: Parameters<typeof presentTimeline>[0];
  },
>(ticket: T) {
  return {
    ...presentTicket(ticket),
    timeline: presentTimeline(ticket.history ?? []),
  };
}
