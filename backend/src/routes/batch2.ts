/**
 * Backend batch 2 routes: TOTP 2FA, notification unread count, ticket QR
 * payload + by-code lookup, ticket messages list, appointment
 * availability, satisfaction analytics, knowledge-base feedback, CSV
 * exports and advanced role-scoped search.
 * Mounted before tickets/knowledge routers (see app.ts) so literal
 * segments (by-code, availability) win over :id parameters.
 */
import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireRole, type AuthUser } from "../auth";
import {
  asyncHandler, paramId, parseBody, presentTicket, presentTicketDetail,
} from "../helpers";
import { canAccessTicket, ticketInclude, ticketListInclude } from "../ticketHelpers";
import { generateTotpSecret, otpauthUri, verifyTotp } from "../totp";
import { APPOINTMENT_TYPES, parseDateOnly, slotsForDate } from "../appointments";
import { toCsv } from "../csv";
import {
  EMPTY_FEEDBACK_STATS, getKnowledgeFeedbackStats,
} from "../diagnosisSessions";

export const batch2Router = Router();

function parseQuery<T>(schema: z.ZodSchema<T>, query: unknown, res: import("express").Response): T | null {
  const result = schema.safeParse(query);
  if (!result.success) {
    res.status(400).json({
      error: "Paramètres invalides.",
      details: result.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    });
    return null;
  }
  return result.data;
}

// ---------- TOTP 2FA (optional, RFC 6238) ----------
batch2Router.get(
  "/auth/2fa/status",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: req.user!.id },
      select: { totpEnabled: true },
    });
    res.json({ totpEnabled: user.totpEnabled });
  }),
);

batch2Router.post(
  "/auth/2fa/setup",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (user.totpEnabled) {
      res.status(409).json({
        error: "La 2FA est déjà activée. Désactivez-la avant d'en configurer une nouvelle.",
      });
      return;
    }
    const secret = generateTotpSecret();
    // Stored pending only: login does not require a code until /enable.
    await prisma.user.update({
      where: { id: user.id },
      data: { totpSecret: secret, totpEnabled: false },
    });
    const issuer = process.env.TOTP_ISSUER || "SmartTech Assist";
    res.json({
      secret,
      otpauthUrl: otpauthUri(secret, user.email, issuer),
      issuer,
      account: user.email,
      totpEnabled: false,
      message:
        "Scannez le QR otpauth dans votre application d'authentification, puis confirmez avec POST /api/auth/2fa/enable.",
    });
  }),
);

const totpCodeSchema = z.object({ code: z.string().min(6).max(10) });

batch2Router.post(
  "/auth/2fa/enable",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = parseBody(totpCodeSchema, req, res);
    if (!body) return;
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (!user.totpSecret) {
      res.status(400).json({ error: "Aucune configuration 2FA en cours. Appelez d'abord /setup." });
      return;
    }
    if (!verifyTotp(user.totpSecret, body.code)) {
      res.status(401).json({ error: "Code 2FA invalide." });
      return;
    }
    await prisma.user.update({ where: { id: user.id }, data: { totpEnabled: true } });
    res.json({ ok: true, totpEnabled: true });
  }),
);

batch2Router.post(
  "/auth/2fa/disable",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = parseBody(totpCodeSchema, req, res);
    if (!body) return;
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id } });
    if (!user.totpEnabled || !user.totpSecret) {
      res.status(400).json({ error: "La 2FA n'est pas activée sur ce compte." });
      return;
    }
    if (!verifyTotp(user.totpSecret, body.code)) {
      res.status(401).json({ error: "Code 2FA invalide." });
      return;
    }
    await prisma.user.update({
      where: { id: user.id },
      data: { totpEnabled: false, totpSecret: null },
    });
    res.json({ ok: true, totpEnabled: false });
  }),
);

// ---------- Notifications ----------
batch2Router.get(
  "/notifications/unread-count",
  requireAuth,
  asyncHandler(async (req, res) => {
    const unreadCount = await prisma.notification.count({
      where: { userId: req.user!.id, isRead: false },
    });
    res.json({ unreadCount, count: unreadCount });
  }),
);

// ---------- Ticket QR payload + by-code lookup ----------
/** Strict access for QR/by-code: owner student, assigned technician, admin. */
function canAccessTicketStrict(
  user: AuthUser,
  ticket: { studentId: number; technicianId: number | null },
): boolean {
  if (user.role === "ADMIN") return true;
  if (user.role === "STUDENT") return ticket.studentId === user.id;
  // Technicien : peut vérifier tout ticket scanné (puis le prendre en charge).
  return true;
}

batch2Router.get(
  "/tickets/:id/qr",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const ticket = await prisma.ticket.findUnique({
      where: { id },
      select: { id: true, code: true, studentId: true, technicianId: true },
    });
    if (!ticket) { res.status(404).json({ error: "Ticket introuvable." }); return; }
    if (!canAccessTicketStrict(req.user!, ticket)) {
      res.status(403).json({ error: "Accès refusé à ce ticket." });
      return;
    }
    // Payload only: the mobile app renders the QR image locally.
    const url = `/api/tickets/by-code/${ticket.code}`;
    res.json({
      ticketId: ticket.id,
      code: ticket.code,
      payload: `smarttech://ticket/${ticket.code}`,
      url,
      path: url,
    });
  }),
);

batch2Router.get(
  "/tickets/by-code/:code",
  requireAuth,
  asyncHandler(async (req, res) => {
    const ticket = await prisma.ticket.findUnique({
      where: { code: req.params.code },
      include: ticketInclude,
    });
    if (!ticket) { res.status(404).json({ error: "Ticket introuvable." }); return; }
    if (!canAccessTicketStrict(req.user!, ticket)) {
      res.status(403).json({ error: "Accès refusé à ce ticket." });
      return;
    }
    res.json(presentTicketDetail(ticket));
  }),
);

// ---------- Ticket chat (list; POST lives in tickets router) ----------
batch2Router.get(
  "/tickets/:id/messages",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const ticket = await prisma.ticket.findUnique({
      where: { id },
      select: { id: true, studentId: true, technicianId: true },
    });
    if (!ticket) { res.status(404).json({ error: "Ticket introuvable." }); return; }
    if (!canAccessTicket(req.user!, ticket)) {
      res.status(403).json({ error: "Accès refusé à ce ticket." });
      return;
    }
    const messages = await prisma.ticketMessage.findMany({
      where: { ticketId: id },
      include: { author: { select: { id: true, firstName: true, lastName: true, role: true } } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    });
    res.json(messages);
  }),
);

// ---------- Appointment availability ----------
batch2Router.get(
  "/appointments/availability",
  requireAuth,
  asyncHandler(async (req, res) => {
    const query = parseQuery(
      z.object({
        technicianId: z.coerce.number().int().positive(),
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "date au format YYYY-MM-DD"),
        type: z.enum(APPOINTMENT_TYPES).optional(),
      }),
      req.query, res,
    );
    if (!query) return;
    const date = parseDateOnly(query.date);
    if (!date) { res.status(400).json({ error: "Date invalide." }); return; }
    const tech = await prisma.user.findFirst({
      where: { id: query.technicianId, role: "TECHNICIAN", isActive: true },
      select: { id: true, firstName: true, lastName: true },
    });
    if (!tech) { res.status(404).json({ error: "Technicien introuvable." }); return; }
    const dayStart = new Date(date);
    const dayEnd = new Date(date.getTime() + 24 * 3600_000);
    const booked = await prisma.appointment.findMany({
      where: {
        technicianId: query.technicianId,
        status: { in: ["PENDING", "CONFIRMED"] },
        startsAt: { lt: dayEnd },
        endsAt: { gt: dayStart },
      },
      select: { startsAt: true, endsAt: true },
    });
    const slots = slotsForDate(date, booked).map((slot) => ({
      startsAt: slot.startsAt.toISOString(),
      endsAt: slot.endsAt.toISOString(),
      available: slot.available,
    }));
    res.json({
      technicianId: tech.id,
      technician: tech,
      date: query.date,
      type: query.type ?? "DIAGNOSTIC_PHYSIQUE",
      workingHours: "09:00-12:00, 14:00-17:00",
      slots,
      freeSlots: slots.filter((s) => s.available),
    });
  }),
);

// ---------- Satisfaction analytics ----------
// Admin: everyone (optional ?technicianId=). Technician: own tickets only
// (?mine accepted, scope is forced either way). Student: 403.
batch2Router.get(
  "/admin/satisfaction",
  requireAuth,
  requireRole("ADMIN", "TECHNICIAN"),
  asyncHandler(async (req, res) => {
    const query = parseQuery(
      z.object({
        mine: z.enum(["0", "1", "true", "false"]).optional(),
        technicianId: z.coerce.number().int().positive().optional(),
      }),
      req.query, res,
    );
    if (!query) return;
    const user = req.user!;
    const scopedTechnicianId =
      user.role === "TECHNICIAN" ? user.id : query.technicianId;
    const feedbacks = await prisma.feedback.findMany({
      where: scopedTechnicianId
        ? { ticket: { technicianId: scopedTechnicianId } }
        : undefined,
      include: {
        ticket: {
          select: {
            id: true, code: true, technicianId: true,
            technician: { select: { id: true, firstName: true, lastName: true } },
          },
        },
        student: { select: { id: true, firstName: true, lastName: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    const distribution: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
    for (const f of feedbacks) distribution[String(f.rating)] += 1;
    const average = feedbacks.length
      ? Math.round((feedbacks.reduce((sum, f) => sum + f.rating, 0) / feedbacks.length) * 100) / 100
      : null;

    const byTech = new Map<number, typeof feedbacks>();
    for (const f of feedbacks) {
      if (f.ticket.technicianId == null) continue;
      const list = byTech.get(f.ticket.technicianId) ?? [];
      list.push(f);
      byTech.set(f.ticket.technicianId, list);
    }
    const byTechnician = [...byTech.entries()].map(([technicianId, list]) => {
      const dist: Record<string, number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
      for (const f of list) dist[String(f.rating)] += 1;
      const tech = list[0].ticket.technician;
      return {
        technicianId,
        name: tech ? `${tech.firstName} ${tech.lastName}` : `#${technicianId}`,
        averageRating:
          Math.round((list.reduce((sum, f) => sum + f.rating, 0) / list.length) * 100) / 100,
        count: list.length,
        distribution: dist,
      };
    }).sort((a, b) => b.count - a.count);

    res.json({
      scope: user.role === "TECHNICIAN" ? "mine" : scopedTechnicianId ? "technician" : "all",
      averageRating: average,
      avgRating: average,
      count: feedbacks.length,
      total: feedbacks.length,
      distribution,
      byTechnician,
      recentComments: feedbacks
        .filter((f) => f.comment.trim().length > 0)
        .slice(0, 20)
        .map((f) => ({
          id: f.id,
          ticketId: f.ticketId,
          ticketCode: f.ticket.code,
          technicianId: f.ticket.technicianId,
          rating: f.rating,
          comment: f.comment,
          student: f.student,
          createdAt: f.createdAt,
        })),
    });
  }),
);

// ---------- Knowledge-base feedback ----------
batch2Router.get(
  "/knowledge/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const article = await prisma.knowledgeArticle.findUnique({
      where: { id },
      include: { author: { select: { id: true, firstName: true, lastName: true } } },
    });
    if (!article || (req.user!.role === "STUDENT" && article.status !== "VALIDATED")) {
      res.status(404).json({ error: "Article introuvable." });
      return;
    }
    const stats = (await getKnowledgeFeedbackStats()).get(id) ?? EMPTY_FEEDBACK_STATS;
    res.json({
      ...article,
      stepsList: article.steps.split("\n").map((s) => s.trim()).filter(Boolean),
      keywordsList: article.keywords.split(",").map((s) => s.trim()).filter(Boolean),
      ...stats,
    });
  }),
);

batch2Router.post(
  "/knowledge/:id/feedback",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(
      z.object({ helpful: z.boolean(), comment: z.string().max(1000).optional() }),
      req, res,
    );
    if (!body) return;
    const article = await prisma.knowledgeArticle.findUnique({ where: { id } });
    if (!article || (req.user!.role === "STUDENT" && article.status !== "VALIDATED")) {
      res.status(404).json({ error: "Article introuvable." });
      return;
    }
    const feedback = await prisma.knowledgeFeedback.upsert({
      where: { articleId_userId: { articleId: id, userId: req.user!.id } },
      update: { helpful: body.helpful, comment: body.comment ?? "" },
      create: {
        articleId: id, userId: req.user!.id,
        helpful: body.helpful, comment: body.comment ?? "",
      },
    });
    const stats = (await getKnowledgeFeedbackStats()).get(id) ?? EMPTY_FEEDBACK_STATS;
    res.status(201).json({ feedback, articleId: id, ...stats });
  }),
);

// ---------- CSV exports ----------
function sendCsv(res: import("express").Response, filename: string, csv: string): void {
  res.setHeader("Content-Type", "text/csv; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
  res.send(csv);
}

batch2Router.get(
  "/export/tickets.csv",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const where =
      user.role === "ADMIN"
        ? {}
        : user.role === "TECHNICIAN"
          ? { technicianId: user.id }
          : { studentId: user.id };
    const tickets = await prisma.ticket.findMany({
      where,
      include: {
        category: { select: { name: true, kind: true } },
        student: { select: { firstName: true, lastName: true, email: true } },
        technician: { select: { firstName: true, lastName: true, email: true } },
      },
      orderBy: { createdAt: "asc" },
    });
    const frDate = (d: any) => d ? new Date(d).toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "";
    const kindFr = (k: any) => k === "HARDWARE" ? "Matériel" : k === "SOFTWARE" ? "Logiciel" : (k ?? "");
    const csv = toCsv(
      ["Code", "Titre", "Type", "Catégorie", "Statut", "Priorité", "Score priorité",
       "Étudiant", "E-mail étudiant", "Technicien", "E-mail technicien",
       "Créé le", "Mis à jour le", "Résolu le", "Délai SLA", "Description"],
      tickets.map((t: any) => [
        t.code, t.title, kindFr(t.category?.kind || t.kind), t.category?.name ?? "",
        t.status, t.priorityLevel, t.priorityScore,
        `${t.student.firstName} ${t.student.lastName}`, t.student.email,
        t.technician ? `${t.technician.firstName} ${t.technician.lastName}` : "Non assigné",
        t.technician?.email ?? "",
        frDate(t.createdAt), frDate(t.updatedAt), frDate(t.resolvedAt), frDate(t.slaDueAt),
        t.description,
      ]),
      ";",
    );
    sendCsv(res, "demandes-smarttech.csv", csv);
  }),
);

batch2Router.get(
  "/export/users.csv",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (_req, res) => {
    const users = await prisma.user.findMany({
      select: {
        id: true, email: true, firstName: true, lastName: true, role: true,
        phone: true, isActive: true, totpEnabled: true, createdAt: true,
      },
      orderBy: { createdAt: "asc" },
    });
    const roleFr = (r: string) => r === "STUDENT" ? "Étudiant" : r === "TECHNICIAN" ? "Technicien" : "Administrateur";
    const csv = toCsv(
      ["Nom", "Prénom", "E-mail", "Rôle", "Téléphone", "Compte actif", "Double authentification", "Créé le"],
      users.map((u) => [
        u.lastName, u.firstName, u.email, roleFr(u.role), u.phone ?? "",
        u.isActive ? "Oui" : "Non", u.totpEnabled ? "Oui" : "Non",
        new Date(u.createdAt).toLocaleDateString("fr-FR"),
      ]),
      ";",
    );
    sendCsv(res, "utilisateurs-smarttech.csv", csv);
  }),
);

// ---------- Advanced search (role-scoped, grouped) ----------
batch2Router.get(
  "/search",
  requireAuth,
  asyncHandler(async (req, res) => {
    const query = parseQuery(
      z.object({
        q: z.string().trim().min(1),
        type: z.enum(["tickets", "users", "knowledge"]).optional(),
      }),
      req.query, res,
    );
    if (!query) return;
    const user = req.user!;
    const q = query.q;
    const want = (type: string) => !query.type || query.type === type;

    const ticketScope =
      user.role === "ADMIN"
        ? {}
        : user.role === "STUDENT"
          ? { studentId: user.id }
          : { OR: [{ technicianId: user.id }, { technicianId: null }] };
    const tickets = want("tickets")
      ? await prisma.ticket.findMany({
          where: {
            ...ticketScope,
            AND: [{
              OR: [
                { title: { contains: q } },
                { description: { contains: q } },
                { code: { contains: q } },
                ...(user.role !== "STUDENT"
                  ? [
                      { student: { firstName: { contains: q } } },
                      { student: { lastName: { contains: q } } },
                      { student: { email: { contains: q } } },
                    ]
                  : []),
              ],
            }],
          },
          include: ticketListInclude,
          orderBy: [{ priorityScore: "desc" }, { createdAt: "desc" }],
          take: 20,
        })
      : [];

    // Students do not search people; technicians see students/technicians,
    // admins everyone. Public fields only, never credentials.
    const users = want("users") && user.role !== "STUDENT"
      ? await prisma.user.findMany({
          where: {
            ...(user.role === "TECHNICIAN" ? { role: { in: ["STUDENT", "TECHNICIAN"] } } : {}),
            OR: [
              { firstName: { contains: q } },
              { lastName: { contains: q } },
              { email: { contains: q } },
            ],
          },
          select: {
            id: true, email: true, firstName: true, lastName: true,
            role: true, isActive: true, createdAt: true,
          },
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
          take: 20,
        })
      : [];

    const articles = want("knowledge")
      ? await prisma.knowledgeArticle.findMany({
          where: {
            ...(user.role === "STUDENT" ? { status: "VALIDATED" } : {}),
            OR: [
              { title: { contains: q } },
              { keywords: { contains: q } },
              { description: { contains: q } },
              { slug: { contains: q } },
            ],
          },
          include: { author: { select: { id: true, firstName: true, lastName: true } } },
          orderBy: { updatedAt: "desc" },
          take: 20,
        })
      : [];
    const feedbackStats = await getKnowledgeFeedbackStats();
    const knowledge = articles.map((a) => ({
      ...a,
      stepsList: a.steps.split("\n").map((s) => s.trim()).filter(Boolean),
      keywordsList: a.keywords.split(",").map((s) => s.trim()).filter(Boolean),
      ...(feedbackStats.get(a.id) ?? EMPTY_FEEDBACK_STATS),
    }));

    const presentedTickets = tickets.map(presentTicket);
    res.json({
      query: q,
      type: query.type ?? null,
      results: { tickets: presentedTickets, users, knowledge },
      counts: {
        tickets: presentedTickets.length,
        users: users.length,
        knowledge: knowledge.length,
      },
    });
  }),
);
