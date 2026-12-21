import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireRole, signToken } from "../auth";
import { asyncHandler, getPriorityRule, paramId, parseBody, publicUserSelect, slugify } from "../helpers";
import { OPEN_STATUSES, isOverdue } from "../priority";
import { buildHealthMetrics, healthLabel, normalizeMetricSources } from "../health";
import { sortNotifications } from "../notifications";
import { verifyTotp } from "../totp";

export const coreRouter = Router();

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  role: z.enum(["STUDENT", "TECHNICIAN", "ADMIN"]).optional(),
  phone: z.string().optional(),
  filiere: z.string().optional(),
  yearLevel: z.number().int().min(1).max(5).optional(),
  studentCode: z.string().optional(),
});

async function createUser(data: z.infer<typeof registerSchema> & { role: string; specialties?: string }) {
  const passwordHash = await bcrypt.hash(data.password, 10);
  return prisma.user.create({
    data: {
      email: data.email.toLowerCase(),
      passwordHash,
      firstName: data.firstName,
      lastName: data.lastName,
      role: data.role,
      phone: data.phone ?? null,
      ...(data.role === "STUDENT"
        ? {
            studentProfile: {
              create: {
                filiere: data.filiere ?? "",
                yearLevel: data.yearLevel ?? 1,
                studentCode: data.studentCode ?? null,
              },
            },
          }
        : {}),
      ...(data.role === "TECHNICIAN"
        ? { technicianProfile: { create: { specialties: data.specialties ?? "", isAvailable: true } } }
        : {}),
    },
    select: publicUserSelect,
  });
}

// ---------- Auth ----------
coreRouter.post(
  "/auth/register",
  asyncHandler(async (req, res) => {
    const body = parseBody(registerSchema, req, res);
    if (!body) return;
    // Self-registration is for students only; staff accounts are admin-created.
    if (body.role && body.role !== "STUDENT") {
      res.status(403).json({
        error: "Seuls les étudiants peuvent s'inscrire librement. Les comptes technicien/admin sont créés par un administrateur.",
      });
      return;
    }
    const existing = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (existing) {
      res.status(409).json({ error: "Un compte existe déjà avec cet e-mail." });
      return;
    }
    const user = await createUser({ ...body, role: "STUDENT" });
    res.status(201).json({ token: signToken(user), user });
  }),
);

coreRouter.post(
  "/auth/login",
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        email: z.string().email(),
        password: z.string().min(1),
        totpCode: z.string().optional(),
        code: z.string().optional(),
      }),
      req, res,
    );
    if (!body) return;
    const user = await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } });
    if (!user || !(await bcrypt.compare(body.password, user.passwordHash))) {
      res.status(401).json({ error: "E-mail ou mot de passe incorrect." });
      return;
    }
    if (!user.isActive) {
      res.status(403).json({ error: "Compte désactivé. Contactez un administrateur." });
      return;
    }
    if (user.totpEnabled) {
      const totpCode = body.totpCode ?? body.code;
      if (!totpCode) {
        res.status(401).json({
          error: "Code de double authentification (2FA) requis.",
          requires2fa: true,
        });
        return;
      }
      if (!user.totpSecret || !verifyTotp(user.totpSecret, totpCode)) {
        res.status(401).json({ error: "Code 2FA invalide.", requires2fa: true });
        return;
      }
    }
    const pub = await prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: publicUserSelect });
    res.json({ token: signToken(pub), user: pub });
  }),
);

// ---------- Current user ----------
coreRouter.get(
  "/users/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: publicUserSelect });
    res.json(user);
  }),
);

coreRouter.patch(
  "/users/me",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        firstName: z.string().min(1).optional(),
        lastName: z.string().min(1).optional(),
        phone: z.string().nullable().optional(),
        filiere: z.string().optional(),
        yearLevel: z.number().int().min(1).max(5).optional(),
        studentCode: z.string().nullable().optional(),
        specialties: z.string().optional(),
        isAvailable: z.boolean().optional(),
      }),
      req, res,
    );
    if (!body) return;
    const { filiere, yearLevel, studentCode, specialties, isAvailable, ...userFields } = body;
    await prisma.user.update({ where: { id: req.user!.id }, data: userFields });
    if (req.user!.role === "STUDENT" && (filiere !== undefined || yearLevel !== undefined || studentCode !== undefined)) {
      await prisma.studentProfile.upsert({
        where: { userId: req.user!.id },
        update: { filiere, yearLevel, studentCode },
        create: { userId: req.user!.id, filiere: filiere ?? "", yearLevel: yearLevel ?? 1, studentCode: studentCode ?? null },
      });
    }
    if (req.user!.role === "TECHNICIAN" && (specialties !== undefined || isAvailable !== undefined)) {
      await prisma.technicianProfile.upsert({
        where: { userId: req.user!.id },
        update: { specialties, isAvailable },
        create: { userId: req.user!.id, specialties: specialties ?? "", isAvailable: isAvailable ?? true },
      });
    }
    const user = await prisma.user.findUniqueOrThrow({ where: { id: req.user!.id }, select: publicUserSelect });
    res.json(user);
  }),
);

// ---------- Devices (student's own PCs) ----------
const deviceSchema = z.object({
  brand: z.string().min(1),
  model: z.string().min(1),
  cpu: z.string().optional(),
  ram: z.string().optional(),
  storage: z.string().optional(),
  os: z.string().optional(),
});

coreRouter.get(
  "/devices",
  requireAuth,
  asyncHandler(async (req, res) => {
    const devices = await prisma.studentDevice.findMany({
      where: { studentId: req.user!.id },
      orderBy: { createdAt: "desc" },
    });
    res.json(devices);
  }),
);

coreRouter.post(
  "/devices",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const body = parseBody(deviceSchema, req, res);
    if (!body) return;
    const device = await prisma.studentDevice.create({
      data: { ...body, cpu: body.cpu ?? "", ram: body.ram ?? "", storage: body.storage ?? "", os: body.os ?? "", studentId: req.user!.id },
    });
    res.status(201).json(device);
  }),
);

coreRouter.patch(
  "/devices/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(deviceSchema.partial(), req, res);
    if (!body) return;
    const device = await prisma.studentDevice.findFirst({ where: { id, studentId: req.user!.id } });
    if (!device) { res.status(404).json({ error: "Appareil introuvable." }); return; }
    res.json(await prisma.studentDevice.update({ where: { id }, data: body }));
  }),
);

coreRouter.delete(
  "/devices/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const device = await prisma.studentDevice.findFirst({ where: { id, studentId: req.user!.id } });
    if (!device) { res.status(404).json({ error: "Appareil introuvable." }); return; }
    await prisma.studentDevice.delete({ where: { id } });
    res.json({ ok: true });
  }),
);

// ---------- Categories ----------
coreRouter.get(
  "/categories",
  requireAuth,
  asyncHandler(async (_req, res) => {
    res.json(await prisma.category.findMany({ orderBy: { name: "asc" } }));
  }),
);

const categorySchema = z.object({
  name: z.string().min(1),
  slug: z.string().min(1).optional(),
  kind: z.enum(["SOFTWARE", "HARDWARE", "CONNECTIVITY"]),
  icon: z.string().nullable().optional(),
});

coreRouter.post(
  "/categories",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const body = parseBody(categorySchema, req, res);
    if (!body) return;
    const slug = body.slug ?? slugify(body.name);
    if (await prisma.category.findUnique({ where: { slug } })) {
      res.status(409).json({ error: "Une catégorie avec ce slug existe déjà." });
      return;
    }
    res.status(201).json(await prisma.category.create({ data: { ...body, slug } }));
  }),
);

coreRouter.patch(
  "/categories/:id",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(categorySchema.partial(), req, res);
    if (!body) return;
    if (!(await prisma.category.findUnique({ where: { id } }))) {
      res.status(404).json({ error: "Catégorie introuvable." });
      return;
    }
    res.json(await prisma.category.update({ where: { id }, data: body }));
  }),
);

coreRouter.delete(
  "/categories/:id",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const used = await prisma.ticket.count({ where: { categoryId: id } });
    if (used > 0) {
      res.status(409).json({ error: "Catégorie utilisée par des tickets, suppression impossible." });
      return;
    }
    await prisma.category.delete({ where: { id } }).catch(() => null);
    res.json({ ok: true });
  }),
);

// ---------- Technicians ----------
coreRouter.get(
  "/technicians",
  requireAuth,
  asyncHandler(async (_req, res) => {
    const techs = await prisma.user.findMany({
      where: { role: "TECHNICIAN", isActive: true },
      select: publicUserSelect,
      orderBy: { firstName: "asc" },
    });
    const result = await Promise.all(
      techs.map(async (t) => ({
        ...t,
        specialties: (t.technicianProfile?.specialties || "").split(",").map((s) => s.trim()).filter(Boolean),
        isAvailable: t.technicianProfile?.isAvailable ?? false,
        openTickets: await prisma.ticket.count({
          where: { technicianId: t.id, status: { in: [...OPEN_STATUSES] } },
        }),
      })),
    );
    res.json(result);
  }),
);

// ---------- Notifications ----------
coreRouter.get(
  "/notifications",
  requireAuth,
  asyncHandler(async (req, res) => {
    const unreadOnly = ["1", "true"].includes(String(req.query.unread ?? ""));
    const [notifications, unreadCount] = await Promise.all([
      prisma.notification.findMany({
        where: { userId: req.user!.id, ...(unreadOnly ? { isRead: false } : {}) },
        orderBy: { createdAt: "desc" },
        take: 500,
      }),
      prisma.notification.count({ where: { userId: req.user!.id, isRead: false } }),
    ]);
    // History, smart order: unread first, HIGH > NORMAL > LOW, newest first.
    res.json({
      notifications: sortNotifications(notifications).slice(0, 100),
      unreadCount,
    });
  }),
);

coreRouter.patch(
  "/notifications/read-all",
  requireAuth,
  asyncHandler(async (req, res) => {
    await prisma.notification.updateMany({
      where: { userId: req.user!.id, isRead: false },
      data: { isRead: true },
    });
    res.json({ ok: true });
  }),
);

coreRouter.patch(
  "/notifications/:id/read",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const notif = await prisma.notification.findFirst({ where: { id, userId: req.user!.id } });
    if (!notif) { res.status(404).json({ error: "Notification introuvable." }); return; }
    res.json(await prisma.notification.update({ where: { id }, data: { isRead: true } }));
  }),
);

// ---------- Dashboard (role-shaped decision aggregates) ----------
const TICKET_STATUSES = [
  "NOUVEAU", "EN_COURS", "EN_ATTENTE_ETUDIANT",
  "EN_ATTENTE_APPROBATION", "RESOLU", "CLOTURE", "ANNULE",
] as const;

function avgResolutionHoursOf(
  tickets: { createdAt: Date; resolvedAt: Date | null }[],
): number | null {
  const resolved = tickets.filter((t) => t.resolvedAt);
  if (resolved.length === 0) return null;
  const total = resolved.reduce(
    (sum, t) => sum + (t.resolvedAt!.getTime() - t.createdAt.getTime()),
    0,
  );
  return Math.round((total / resolved.length / 3600_000) * 10) / 10;
}

coreRouter.get(
  "/dashboard",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const now = new Date();
    if (user.role === "STUDENT") {
      const [
        open, resolved, appointments, pendingQuotes, notifications,
        byStatusRaw, nextAppointment, recentResolved, snapshots,
        importantNotifications,
      ] = await Promise.all([
        prisma.ticket.count({ where: { studentId: user.id, status: { in: [...OPEN_STATUSES] } } }),
        prisma.ticket.count({ where: { studentId: user.id, status: { in: ["RESOLU", "CLOTURE"] } } }),
        prisma.appointment.count({ where: { studentId: user.id, status: { in: ["PENDING", "CONFIRMED"] }, startsAt: { gte: now } } }),
        prisma.partQuote.count({ where: { status: "PENDING", ticket: { studentId: user.id } } }),
        prisma.notification.count({ where: { userId: user.id, isRead: false } }),
        prisma.ticket.groupBy({
          by: ["status"],
          where: { studentId: user.id },
          _count: { _all: true },
        }),
        prisma.appointment.findFirst({
          where: {
            studentId: user.id,
            status: { in: ["PENDING", "CONFIRMED"] },
            startsAt: { gte: now },
          },
          include: {
            ticket: { select: { id: true, code: true, title: true } },
            technician: { select: { id: true, firstName: true, lastName: true } },
          },
          orderBy: { startsAt: "asc" },
        }),
        prisma.ticket.findMany({
          where: { studentId: user.id, status: { in: ["RESOLU", "CLOTURE"] } },
          select: {
            id: true, code: true, title: true, status: true,
            createdAt: true, resolvedAt: true,
            category: { select: { id: true, name: true } },
            repairs: {
              select: { id: true, summary: true, partReplaced: true, createdAt: true },
              orderBy: { createdAt: "desc" },
            },
          },
          orderBy: [{ resolvedAt: "desc" }, { createdAt: "desc" }],
          take: 5,
        }),
        prisma.deviceHealthSnapshot.findMany({
          where: { studentId: user.id },
          include: { device: { select: { id: true, brand: true, model: true } } },
          orderBy: { createdAt: "desc" },
        }),
        prisma.notification.findMany({
          where: { userId: user.id, isRead: false },
          orderBy: { createdAt: "desc" },
          take: 50,
        }),
      ]);
      const ticketStatusCounts: Record<string, number> = Object.fromEntries(
        TICKET_STATUSES.map((status) => [status, 0]),
      );
      for (const row of byStatusRaw) ticketStatusCounts[row.status] = row._count._all;
      // Latest snapshot per device = current PC health alerts.
      const latestByDevice = new Map<number, (typeof snapshots)[number]>();
      for (const snap of snapshots) {
        if (!latestByDevice.has(snap.deviceId)) latestByDevice.set(snap.deviceId, snap);
      }
      const healthAlerts = [...latestByDevice.values()].map((snap) => {
        let warnings: string[] = [];
        try { warnings = JSON.parse(snap.warnings) as string[]; } catch { warnings = []; }
        let claimed = {};
        try { claimed = JSON.parse(snap.metricSourcesJson || "{}"); } catch { claimed = {}; }
        const metricSources = normalizeMetricSources({ ...snap, metricSources: claimed });
        return {
          deviceId: snap.deviceId,
          device: snap.device,
          deviceLabel: `${snap.device.brand} ${snap.device.model}`,
          score: snap.score,
          label: healthLabel(snap.score),
          warnings,
          metrics: buildHealthMetrics({ ...snap, metricSources }),
          createdAt: snap.createdAt,
        };
      });
      res.json({
        role: user.role, open, resolved, appointments, pendingQuotes, notifications,
        ticketStatusCounts,
        nextAppointment,
        repairHistory: { resolvedCount: resolved, recent: recentResolved },
        healthAlerts,
        importantNotifications: sortNotifications(importantNotifications).slice(0, 5),
        unreadNotifications: notifications,
      });
      return;
    }
    if (user.role === "TECHNICIAN") {
      const startOfDay = new Date(now); startOfDay.setHours(0, 0, 0, 0);
      const endOfDay = new Date(now); endOfDay.setHours(23, 59, 59, 999);
      const ticketSelect = {
        id: true, code: true, title: true, status: true,
        priorityLevel: true, priorityScore: true, slaDueAt: true, createdAt: true,
        student: { select: { id: true, firstName: true, lastName: true } },
        category: { select: { id: true, name: true } },
      } as const;
      const [
        assignedTickets, todayAppointments, unassigned, todayPlanning,
        resolvedTickets, feedbackAgg,
      ] = await Promise.all([
        prisma.ticket.findMany({
          where: { technicianId: user.id, status: { in: [...OPEN_STATUSES] } },
          select: ticketSelect,
          orderBy: [{ priorityScore: "desc" }, { createdAt: "asc" }],
        }),
        prisma.appointment.count({
          where: { technicianId: user.id, status: { in: ["PENDING", "CONFIRMED"] }, startsAt: { gte: startOfDay, lte: endOfDay } },
        }),
        prisma.ticket.count({ where: { technicianId: null, status: { in: [...OPEN_STATUSES] } } }),
        prisma.appointment.findMany({
          where: {
            technicianId: user.id,
            status: { in: ["PENDING", "CONFIRMED"] },
            startsAt: { gte: startOfDay, lte: endOfDay },
          },
          include: {
            ticket: { select: { id: true, code: true, title: true, priorityLevel: true } },
            student: { select: { id: true, firstName: true, lastName: true } },
          },
          orderBy: { startsAt: "asc" },
        }),
        prisma.ticket.findMany({
          where: { technicianId: user.id, status: { in: ["RESOLU", "CLOTURE"] } },
          select: { createdAt: true, resolvedAt: true },
        }),
        prisma.feedback.aggregate({
          where: { ticket: { technicianId: user.id } },
          _avg: { rating: true },
          _count: { _all: true },
        }),
      ]);
      const urgentTickets = assignedTickets.filter(
        (t) => t.priorityLevel === "CRITIQUE" || t.priorityLevel === "HAUTE",
      );
      const overdueTickets = assignedTickets.filter((t) => isOverdue(t, now));
      res.json({
        role: user.role,
        assigned: assignedTickets.length,
        urgent: urgentTickets.length,
        overdue: overdueTickets.length,
        todayAppointments,
        workload: assignedTickets.length,
        unassigned,
        urgentTickets: urgentTickets.slice(0, 10),
        overdueTickets: overdueTickets.slice(0, 10),
        todayPlanning,
        workloadDetail: {
          openAssigned: assignedTickets.length,
          urgent: urgentTickets.length,
          overdue: overdueTickets.length,
          unassignedAvailable: unassigned,
        },
        performance: {
          resolvedCount: resolvedTickets.length,
          avgResolutionHours: avgResolutionHoursOf(resolvedTickets),
          satisfactionAvg: feedbackAgg._avg.rating
            ? Math.round(feedbackAgg._avg.rating * 10) / 10
            : null,
          feedbackCount: feedbackAgg._count._all,
        },
      });
      return;
    }
    // ADMIN
    const [totalTickets, openTickets, resolvedTickets, allResolved, byCategoryRaw, byStatusRaw, feedbackAgg, overdueCandidates, quotesAccepted, quotesRefused] =
      await Promise.all([
        prisma.ticket.count(),
        prisma.ticket.count({ where: { status: { in: [...OPEN_STATUSES] } } }),
        prisma.ticket.count({ where: { status: { in: ["RESOLU", "CLOTURE"] } } }),
        prisma.ticket.findMany({ where: { resolvedAt: { not: null } }, select: { createdAt: true, resolvedAt: true } }),
        prisma.ticket.groupBy({ by: ["categoryId"], _count: { _all: true } }),
        prisma.ticket.groupBy({ by: ["status"], _count: { _all: true } }),
        prisma.feedback.aggregate({ _avg: { rating: true }, _count: { _all: true } }),
        prisma.ticket.findMany({ where: { status: { in: [...OPEN_STATUSES] } }, select: { status: true, slaDueAt: true } }),
        prisma.partQuote.count({ where: { status: "ACCEPTED" } }),
        prisma.partQuote.count({ where: { status: "REFUSED" } }),
      ]);
    const categories = await prisma.category.findMany();
    const catName = new Map(categories.map((c) => [c.id, c.name]));
    const avgResolutionHours = avgResolutionHoursOf(allResolved) ?? 0;
    const overdueTickets = overdueCandidates.filter((t) => isOverdue(t, now)).length;
    const slaCompliance = totalTickets ? Math.round(((totalTickets - overdueTickets) / totalTickets) * 100) : 100;
    const satisfactionAvg = feedbackAgg._avg.rating ? Math.round(feedbackAgg._avg.rating * 10) / 10 : null;
    const byCategory = byCategoryRaw.map((r) => ({
      categoryId: r.categoryId,
      category: catName.get(r.categoryId) ?? `#${r.categoryId}`,
      count: r._count._all,
    }));
    const techs = await prisma.user.findMany({
      where: { role: "TECHNICIAN", isActive: true },
      select: { id: true, firstName: true, lastName: true, technicianProfile: true },
    });
    const technicianWorkload = await Promise.all(
      techs.map(async (t) => {
        const [openTicketsForTech, resolvedForTech] = await Promise.all([
          prisma.ticket.count({
            where: { technicianId: t.id, status: { in: [...OPEN_STATUSES] } },
          }),
          prisma.ticket.findMany({
            where: { technicianId: t.id, status: { in: ["RESOLU", "CLOTURE"] } },
            select: { createdAt: true, resolvedAt: true },
          }),
        ]);
        return {
          technicianId: t.id,
          name: `${t.firstName} ${t.lastName}`,
          isAvailable: t.technicianProfile?.isAvailable ?? false,
          openTickets: openTicketsForTech,
          resolvedTickets: resolvedForTech.length,
          avgResolutionHours: avgResolutionHoursOf(resolvedForTech),
        };
      }),
    );
    res.json({
      role: user.role,
      totalTickets,
      openTickets,
      resolvedTickets,
      avgResolutionHours,
      byCategory,
      statsByCategory: byCategory,
      byStatus: byStatusRaw.map((r) => ({ status: r.status, count: r._count._all })),
      satisfactionAvg,
      feedbackCount: feedbackAgg._count._all,
      technicianWorkload,
      overdueTickets,
      slaBreaches: overdueTickets,
      slaCompliance,
      slaCompliancePercent: slaCompliance,
      performance: {
        totalTickets,
        openTickets,
        resolvedTickets,
        avgResolutionHours,
        satisfactionAvg,
        feedbackCount: feedbackAgg._count._all,
        overdueTickets,
        slaCompliancePercent: slaCompliance,
      },
      aiResolutionRate: await (async () => {
        const [total, resolved] = await Promise.all([
          prisma.diagnosisSession.count(),
          prisma.diagnosisSession.count({ where: { status: "RESOLVED" } }),
        ]);
        return total ? Math.round((resolved / total) * 100) : 0;
      })(),
      quotesAccepted,
      quotesRefused,
    });
  }),
);

// ---------- Admin: users + priority rules ----------
coreRouter.get(
  "/admin/users",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const role = typeof req.query.role === "string" ? req.query.role : undefined;
    res.json(
      await prisma.user.findMany({
        where: role ? { role } : undefined,
        select: publicUserSelect,
        orderBy: { createdAt: "asc" },
      }),
    );
  }),
);

coreRouter.post(
  "/admin/users",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const body = parseBody(registerSchema.extend({ specialties: z.string().optional() }), req, res);
    if (!body) return;
    if (await prisma.user.findUnique({ where: { email: body.email.toLowerCase() } })) {
      res.status(409).json({ error: "Un compte existe déjà avec cet e-mail." });
      return;
    }
    const user = await createUser({ ...body, role: body.role ?? "STUDENT" });
    res.status(201).json(user);
  }),
);

coreRouter.patch(
  "/admin/users/:id",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(
      z.object({
        role: z.enum(["STUDENT", "TECHNICIAN", "ADMIN"]).optional(),
        isActive: z.boolean().optional(),
        specialties: z.string().optional(),
        isAvailable: z.boolean().optional(),
      }),
      req, res,
    );
    if (!body) return;
    if (!(await prisma.user.findUnique({ where: { id } }))) {
      res.status(404).json({ error: "Utilisateur introuvable." });
      return;
    }
    const { specialties, isAvailable, ...userFields } = body;
    await prisma.user.update({ where: { id }, data: userFields });
    if (body.role === "TECHNICIAN" || specialties !== undefined || isAvailable !== undefined) {
      await prisma.technicianProfile.upsert({
        where: { userId: id },
        update: { specialties, isAvailable },
        create: { userId: id, specialties: specialties ?? "", isAvailable: isAvailable ?? true },
      });
    }
    if (body.role === "STUDENT") {
      await prisma.studentProfile.upsert({
        where: { userId: id },
        update: {},
        create: { userId: id },
      });
    }
    res.json(await prisma.user.findUniqueOrThrow({ where: { id }, select: publicUserSelect }));
  }),
);

coreRouter.get(
  "/admin/priority-rules",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (_req, res) => {
    res.json(await getPriorityRule());
  }),
);

coreRouter.patch(
  "/admin/priority-rules",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        academicUrgency: z.number().min(0).max(100).optional(),
        studyImpact: z.number().min(0).max(100).optional(),
        severity: z.number().min(0).max(100).optional(),
        noAlternative: z.number().min(0).max(100).optional(),
        academicLevel: z.number().min(0).max(100).optional(),
        slaHoursCritical: z.number().int().min(1).optional(),
        slaHoursHigh: z.number().int().min(1).optional(),
        slaHoursMedium: z.number().int().min(1).optional(),
        slaHoursLow: z.number().int().min(1).optional(),
      }),
      req, res,
    );
    if (!body) return;
    const rule = await getPriorityRule();
    res.json(await prisma.priorityRule.update({ where: { id: rule.id }, data: body }));
  }),
);
