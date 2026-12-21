import { Router } from "express";
import multer from "multer";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireRole } from "../auth";
import { addHistory, asyncHandler, notify, paramId, parseBody, presentTicket, presentTicketDetail } from "../helpers";
import { canAccessTicket, createTicket, ticketInclude, ticketListInclude } from "../ticketHelpers";
import { notifyIncidentStudents } from "../incidents";
import { APPOINTMENT_TYPES } from "../appointments";

export const ticketsRouter = Router();

const STATUSES = [
  "NOUVEAU", "EN_COURS", "EN_ATTENTE_ETUDIANT",
  "EN_ATTENTE_APPROBATION", "RESOLU", "CLOTURE", "ANNULE",
] as const;

async function loadTicket(id: number) {
  return prisma.ticket.findUnique({ where: { id }, include: ticketInclude });
}

// ---------- Tickets CRUD ----------
ticketsRouter.post(
  "/tickets",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        title: z.string().min(3),
        description: z.string().min(5),
        categoryId: z.number().int().positive(),
        deviceId: z.number().int().positive().nullable().optional(),
        severity: z.number().int().min(1).max(5),
        academicUrgency: z.number().int().min(1).max(5),
        studyImpact: z.number().int().min(1).max(5),
        hasAlternative: z.boolean(),
        deadlineAt: z.string().datetime().nullable().optional(),
      }),
      req, res,
    );
    if (!body) return;
    try {
      const ticket = await createTicket({
        studentId: req.user!.id,
        title: body.title,
        description: body.description,
        categoryId: body.categoryId,
        deviceId: body.deviceId ?? null,
        severity: body.severity,
        academicUrgency: body.academicUrgency,
        studyImpact: body.studyImpact,
        hasAlternative: body.hasAlternative,
        deadlineAt: body.deadlineAt ? new Date(body.deadlineAt) : null,
      });
      res.status(201).json(presentTicketDetail(ticket));
    } catch (err) {
      const e = err as Error & { status?: number };
      res.status(e.status ?? 500).json({ error: e.message });
    }
  }),
);

ticketsRouter.get(
  "/tickets",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const status = typeof req.query.status === "string" ? req.query.status : undefined;
    const search = typeof req.query.search === "string" ? req.query.search : undefined;
    const roleWhere =
      user.role === "ADMIN"
        ? {}
        : user.role === "STUDENT"
          ? { studentId: user.id }
          : { OR: [{ technicianId: user.id }, { technicianId: null }] };
    const tickets = await prisma.ticket.findMany({
      where: {
        ...roleWhere,
        ...(status ? { status } : {}),
        ...(search
          ? {
              OR: [
                { title: { contains: search } },
                { description: { contains: search } },
                { code: { contains: search } },
              ],
            }
          : {}),
      },
      include: ticketListInclude,
      orderBy: [{ priorityScore: "desc" }, { createdAt: "desc" }],
      take: 200,
    });
    res.json(tickets.map(presentTicket));
  }),
);

ticketsRouter.get(
  "/tickets/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const ticket = await loadTicket(id);
    if (!ticket) { res.status(404).json({ error: "Ticket introuvable." }); return; }
    if (!canAccessTicket(req.user!, ticket)) {
      res.status(403).json({ error: "Accès refusé à ce ticket." });
      return;
    }
    res.json(presentTicketDetail(ticket));
  }),
);

ticketsRouter.patch(
  "/tickets/:id/status",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(
      z.object({ status: z.enum(STATUSES), note: z.string().optional() }),
      req, res,
    );
    if (!body) return;
    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket) { res.status(404).json({ error: "Ticket introuvable." }); return; }
    const user = req.user!;

    if (user.role === "STUDENT") {
      if (ticket.studentId !== user.id) {
        res.status(403).json({ error: "Accès refusé à ce ticket." });
        return;
      }
      // Students may only cancel their own open ticket (with a reason) or
      // close a resolved one.
      if (body.status === "ANNULE") {
        if (["RESOLU", "CLOTURE", "ANNULE"].includes(ticket.status)) {
          res.status(400).json({ error: "Ce ticket ne peut plus être annulé." });
          return;
        }
        if (!body.note) {
          res.status(400).json({ error: "Un motif d'annulation est requis." });
          return;
        }
      } else if (body.status === "CLOTURE") {
        if (ticket.status !== "RESOLU") {
          res.status(400).json({ error: "Seul un ticket résolu peut être clôturé." });
          return;
        }
      } else {
        res.status(403).json({ error: "Les étudiants ne peuvent qu'annuler ou clôturer leur ticket." });
        return;
      }
    } else {
      // Technician / admin drive the workflow.
      if (user.role === "TECHNICIAN" && ticket.technicianId !== user.id && ticket.technicianId !== null) {
        res.status(403).json({ error: "Ce ticket est assigné à un autre technicien." });
        return;
      }
      if (ticket.status === "CLOTURE" || ticket.status === "ANNULE") {
        res.status(400).json({ error: "Ce ticket est fermé." });
        return;
      }
      // A pending part quote blocks moving on: the student must decide first.
      if (body.status === "EN_COURS") {
        const pending = await prisma.partQuote.count({ where: { ticketId: id, status: "PENDING" } });
        if (pending > 0) {
          res.status(400).json({
            error: "Un devis de pièce est en attente de la décision de l'étudiant.",
          });
          return;
        }
      }
    }

    const updated = await prisma.ticket.update({
      where: { id },
      data: {
        status: body.status,
        ...(body.status === "ANNULE" ? { cancelReason: body.note ?? null } : {}),
        ...(body.status === "RESOLU" ? { resolvedAt: new Date() } : {}),
        ...(body.status === "EN_COURS" && user.role === "TECHNICIAN" && ticket.technicianId === null
          ? { technicianId: user.id }
          : {}),
      },
      include: ticketInclude,
    });
    await addHistory(id, user.id, "STATUS_CHANGED", `${ticket.status} → ${body.status}${body.note ? ` : ${body.note}` : ""}`);
    if (body.status === "EN_COURS" && user.role === "TECHNICIAN" && ticket.technicianId === null) {
      await addHistory(id, user.id, "CLAIMED", "Ticket pris en charge par le technicien.");
    }
    if (body.status === "RESOLU" && ticket.status !== "RESOLU") {
      await addHistory(id, user.id, "REPORT_AVAILABLE",
        "Problème résolu : le rapport de réparation PDF est disponible (main-d'œuvre 0 MAD).");
    }
    const otherId = user.id === ticket.studentId ? ticket.technicianId : ticket.studentId;
    if (otherId) {
      const pcReady = body.status === "RESOLU" && otherId === ticket.studentId;
      await notify(
        otherId,
        pcReady ? "PC_READY" : "TICKET_STATUS",
        pcReady
          ? `PC prêt (${ticket.code})`
          : `Ticket ${ticket.code} : ${body.status}`,
        body.note ||
          (pcReady
            ? "Votre PC est réparé et prêt. Le rapport PDF est disponible."
            : `Le statut du ticket est passé à ${body.status}.`),
        id,
      );
    }
    // "Moi aussi" members follow the group: tell them when a grouped
    // ticket is resolved (the collective problem may be fixed).
    if (body.status === "RESOLU") {
      const links = await prisma.incidentTicket.findMany({ where: { ticketId: id } });
      for (const link of links) {
        await notifyIncidentStudents(
          link.groupId, "INCIDENT_UPDATE", "Incident collectif : un ticket est résolu",
          `Le ticket ${ticket.code} de l'incident collectif est résolu. ` +
            "Si votre PC a toujours le problème, créez un ticket (gratuit).",
          ticket.studentId,
        );
      }
    }
    res.json(presentTicketDetail(await loadTicket(id).then((t) => t ?? updated)));
  }),
);

// ---------- Assignment ----------
ticketsRouter.post(
  "/tickets/:id/assign",
  requireAuth,
  requireRole("ADMIN"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(z.object({ technicianId: z.number().int().positive() }), req, res);
    if (!body) return;
    const [ticket, tech] = await Promise.all([
      prisma.ticket.findUnique({ where: { id } }),
      prisma.user.findFirst({ where: { id: body.technicianId, role: "TECHNICIAN", isActive: true } }),
    ]);
    if (!ticket) { res.status(404).json({ error: "Ticket introuvable." }); return; }
    if (!tech) { res.status(400).json({ error: "Technicien introuvable." }); return; }
    await prisma.ticket.update({ where: { id }, data: { technicianId: tech.id } });
    await addHistory(id, req.user!.id, "ASSIGNED", `Assigné à ${tech.firstName} ${tech.lastName}.`);
    await notify(tech.id, "TICKET_ASSIGNED", `Ticket ${ticket.code} assigné`,
      `${ticket.title} — priorité ${ticket.priorityLevel}.`, id, undefined,
      { urgent: ticket.priorityLevel === "CRITIQUE" || ticket.priorityLevel === "HAUTE" });
    await notify(ticket.studentId, "TICKET_ASSIGNED", `Technicien assigné (${ticket.code})`,
      `${tech.firstName} ${tech.lastName} prend en charge votre demande.`, id);
    res.json(presentTicketDetail((await loadTicket(id))!));
  }),
);

ticketsRouter.post(
  "/tickets/:id/claim",
  requireAuth,
  requireRole("TECHNICIAN"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket) { res.status(404).json({ error: "Ticket introuvable." }); return; }
    if (ticket.technicianId !== null && ticket.technicianId !== req.user!.id) {
      res.status(409).json({ error: "Ticket déjà assigné à un autre technicien." });
      return;
    }
    await prisma.ticket.update({
      where: { id },
      data: { technicianId: req.user!.id, status: ticket.status === "NOUVEAU" ? "EN_COURS" : ticket.status },
    });
    await addHistory(id, req.user!.id, "CLAIMED", "Ticket pris en charge par le technicien.");
    await notify(ticket.studentId, "TICKET_ASSIGNED", `Technicien assigné (${ticket.code})`,
      `${req.user!.firstName} ${req.user!.lastName} prend en charge votre demande.`, id);
    res.json(presentTicketDetail((await loadTicket(id))!));
  }),
);

// ---------- Messages ----------
ticketsRouter.post(
  "/tickets/:id/messages",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(z.object({ body: z.string().min(1) }), req, res);
    if (!body) return;
    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket) { res.status(404).json({ error: "Ticket introuvable." }); return; }
    if (!canAccessTicket(req.user!, ticket)) {
      res.status(403).json({ error: "Accès refusé à ce ticket." });
      return;
    }
    const message = await prisma.ticketMessage.create({
      data: { ticketId: id, authorId: req.user!.id, body: body.body },
      include: { author: { select: { id: true, firstName: true, lastName: true, role: true } } },
    });
    await addHistory(id, req.user!.id, "MESSAGE_SENT", body.body.slice(0, 200));
    const otherId = req.user!.id === ticket.studentId ? ticket.technicianId : ticket.studentId;
    if (otherId) {
      await notify(otherId, "TICKET_MESSAGE", `Nouveau message sur ${ticket.code}`,
        body.body.slice(0, 140), id);
    } else {
      // No technician assigned yet: admins see the student's message.
      const admins = await prisma.user.findMany({
        where: { role: "ADMIN", isActive: true }, select: { id: true },
      });
      for (const admin of admins) {
        await notify(admin.id, "TICKET_MESSAGE", `Nouveau message sur ${ticket.code}`,
          body.body.slice(0, 140), id);
      }
    }
    res.status(201).json(message);
  }),
);

// ---------- Attachments ----------
const uploadDir = process.env.UPLOAD_DIR || path.join(process.cwd(), "uploads");
fs.mkdirSync(uploadDir, { recursive: true });
const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).slice(0, 10);
      cb(null, `${Date.now()}-${crypto.randomBytes(6).toString("hex")}${ext}`);
    },
  }),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok = file.mimetype.startsWith("image/") || file.mimetype === "application/pdf";
    if (ok) cb(null, true); else cb(new Error("Seules les images et les PDF sont acceptés."));
  },
});

ticketsRouter.post(
  "/tickets/:id/attachments",
  requireAuth,
  (req, res, next) => {
    upload.single("file")(req, res, (err: unknown) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : "Upload invalide (image/PDF, 5 Mo max)." });
        return;
      }
      next();
    });
  },
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket || !canAccessTicket(req.user!, ticket)) {
      if (req.file) fs.unlink(req.file.path, () => undefined);
      res.status(ticket ? 403 : 404).json({ error: ticket ? "Accès refusé." : "Ticket introuvable." });
      return;
    }
    if (!req.file) { res.status(400).json({ error: "Aucun fichier reçu (champ « file »)." }); return; }
    const attachment = await prisma.ticketAttachment.create({
      data: {
        ticketId: id,
        fileName: req.file.originalname,
        storedName: req.file.filename,
        mimeType: req.file.mimetype,
        size: req.file.size,
      },
    });
    await addHistory(id, req.user!.id, "ATTACHMENT_ADDED", req.file.originalname);
    res.status(201).json(attachment);
  }),
);

ticketsRouter.get(
  "/attachments/:id/download",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const attachment = await prisma.ticketAttachment.findUnique({
      where: { id },
      include: { ticket: true },
    });
    if (!attachment) { res.status(404).json({ error: "Pièce jointe introuvable." }); return; }
    if (!canAccessTicket(req.user!, attachment.ticket)) {
      res.status(403).json({ error: "Accès refusé." });
      return;
    }
    const filePath = path.join(uploadDir, path.basename(attachment.storedName));
    if (!fs.existsSync(filePath)) {
      res.status(404).json({ error: "Fichier absent du serveur." });
      return;
    }
    res.download(filePath, attachment.fileName);
  }),
);

// ---------- Part quotes (student pays the part only, labor is free) ----------
ticketsRouter.post(
  "/tickets/:id/part-quotes",
  requireAuth,
  requireRole("TECHNICIAN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(
      z.object({
        partName: z.string().min(2),
        description: z.string().optional(),
        priceMad: z.number().min(0),
        isEstimate: z.boolean().optional(),
      }),
      req, res,
    );
    if (!body) return;
    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket) { res.status(404).json({ error: "Ticket introuvable." }); return; }
    if (["RESOLU", "CLOTURE", "ANNULE"].includes(ticket.status)) {
      res.status(400).json({ error: "Ticket fermé, devis impossible." });
      return;
    }
    const quote = await prisma.partQuote.create({
      data: {
        ticketId: id,
        technicianId: req.user!.id,
        partName: body.partName,
        description: body.description ?? "",
        priceMad: body.priceMad,
        isEstimate: body.isEstimate ?? true,
        status: "PENDING",
      },
    });
    await prisma.ticket.update({ where: { id }, data: { status: "EN_ATTENTE_APPROBATION" } });
    await addHistory(id, req.user!.id, "QUOTE_CREATED",
      `Devis envoyé : ${body.partName} · pièce ${body.priceMad} MAD${quote.isEstimate ? " (estimation)" : ""} · main-d'œuvre 0 MAD. En attente de l'accord explicite de l'étudiant.`);
    await notify(ticket.studentId, "QUOTE_PENDING", `Devis à approuver (${ticket.code})`,
      `${body.partName} : ${body.priceMad} MAD. Diagnostic et main-d'œuvre gratuits, vous ne payez que la pièce après votre accord.`, id);
    res.status(201).json({ ...quote, laborMad: 0, totalMad: quote.priceMad });
  }),
);

ticketsRouter.post(
  "/part-quotes/:id/decision",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(z.object({ decision: z.enum(["ACCEPTED", "REFUSED"]) }), req, res);
    if (!body) return;
    const quote = await prisma.partQuote.findUnique({ where: { id }, include: { ticket: true } });
    if (!quote) { res.status(404).json({ error: "Devis introuvable." }); return; }
    if (quote.ticket.studentId !== req.user!.id) {
      res.status(403).json({ error: "Seul l'étudiant propriétaire du ticket peut décider." });
      return;
    }
    if (quote.status !== "PENDING") {
      res.status(400).json({ error: "Ce devis a déjà été tranché." });
      return;
    }
    const newStatus = body.decision === "ACCEPTED" ? "EN_COURS" : "EN_ATTENTE_ETUDIANT";
    // Quote decision, ticket status, history and notification commit together.
    const updated = await prisma.$transaction(async (tx) => {
      const decided = await tx.partQuote.update({
        where: { id },
        data: { status: body.decision, decisionAt: new Date() },
      });
      await tx.ticket.update({ where: { id: quote.ticketId }, data: { status: newStatus } });
      await addHistory(quote.ticketId, req.user!.id,
        body.decision === "ACCEPTED" ? "QUOTE_ACCEPTED" : "QUOTE_REFUSED",
        `Devis ${quote.partName} · pièce ${quote.priceMad} MAD · main-d'œuvre 0 MAD : ${body.decision === "ACCEPTED" ? "accepté explicitement" : "refusé"} par l'étudiant.`,
        tx);
      if (quote.ticket.technicianId) {
        await notify(quote.ticket.technicianId, "QUOTE_DECISION",
          `Devis ${body.decision === "ACCEPTED" ? "accepté" : "refusé"} (${quote.ticket.code})`,
          `${quote.partName} : ${quote.priceMad} MAD.`, quote.ticketId, undefined,
          { db: tx });
      }
      return decided;
    });
    res.json({ ...updated, laborMad: 0, totalMad: updated.priceMad, ticketStatus: newStatus });
  }),
);

// ---------- Repair record ----------
ticketsRouter.post(
  "/tickets/:id/repair",
  requireAuth,
  requireRole("TECHNICIAN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(
      z.object({ summary: z.string().min(3), partReplaced: z.string().nullable().optional() }),
      req, res,
    );
    if (!body) return;
    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket) { res.status(404).json({ error: "Ticket introuvable." }); return; }
    if (body.partReplaced) {
      // No part is replaced (and billed) without the student's explicit
      // acceptance of a quote first.
      const accepted = await prisma.partQuote.count({ where: { ticketId: id, status: "ACCEPTED" } });
      if (accepted === 0) {
        res.status(400).json({
          error: "Remplacement de pièce impossible sans devis accepté par l'étudiant.",
        });
        return;
      }
    }
    // Repair record, history and notification commit together.
    const repair = await prisma.$transaction(async (tx) => {
      const created = await tx.repairRecord.create({
        data: {
          ticketId: id,
          technicianId: req.user!.id,
          summary: body.summary,
          partReplaced: body.partReplaced ?? null,
        },
      });
      await addHistory(id, req.user!.id, "REPAIR_DONE",
        body.partReplaced ? `${body.summary} (pièce remplacée : ${body.partReplaced})` : body.summary,
        tx);
      await notify(ticket.studentId, "REPAIR_DONE",
        `Réparation terminée, PC prêt (${ticket.code})`, body.summary, id,
        undefined, { db: tx });
      return created;
    });
    res.status(201).json(repair);
  }),
);

// ---------- Feedback ----------
ticketsRouter.post(
  "/tickets/:id/feedback",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(
      z.object({ rating: z.number().int().min(1).max(5), comment: z.string().optional() }),
      req, res,
    );
    if (!body) return;
    const ticket = await prisma.ticket.findUnique({ where: { id } });
    if (!ticket) { res.status(404).json({ error: "Ticket introuvable." }); return; }
    if (ticket.studentId !== req.user!.id) {
      res.status(403).json({ error: "Accès refusé à ce ticket." });
      return;
    }
    if (!["RESOLU", "CLOTURE"].includes(ticket.status)) {
      res.status(400).json({ error: "Le feedback est possible une fois le ticket résolu." });
      return;
    }
    if (await prisma.feedback.findUnique({ where: { ticketId: id } })) {
      res.status(409).json({ error: "Feedback déjà envoyé pour ce ticket." });
      return;
    }
    const feedback = await prisma.feedback.create({
      data: { ticketId: id, studentId: req.user!.id, rating: body.rating, comment: body.comment ?? "" },
    });
    await addHistory(id, req.user!.id, "FEEDBACK_SENT",
      `Note ${body.rating}/5${body.comment ? ` : ${body.comment}` : ""}`);
    if (ticket.technicianId) {
      await notify(ticket.technicianId, "FEEDBACK_RECEIVED",
        `Avis reçu (${ticket.code}) : ${body.rating}/5`,
        body.comment || "L'étudiant a évalué la réparation.", id);
    }
    res.status(201).json(feedback);
  }),
);

// ---------- Appointments ----------
ticketsRouter.get(
  "/appointments",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = req.user!;
    const where =
      user.role === "ADMIN"
        ? {}
        : user.role === "STUDENT"
          ? { studentId: user.id }
          : { technicianId: user.id };
    res.json(
      await prisma.appointment.findMany({
        where,
        include: {
          ticket: { select: { id: true, code: true, title: true } },
          student: { select: { id: true, firstName: true, lastName: true } },
          technician: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { startsAt: "asc" },
      }),
    );
  }),
);

/** Overlap check for technician AND student (double-booking prevention). */
async function appointmentConflict(input: {
  technicianId: number;
  studentId: number;
  startsAt: Date;
  endsAt: Date;
  excludeId?: number;
}): Promise<"technician" | "student" | null> {
  const overlap = {
    status: { in: ["PENDING", "CONFIRMED"] },
    startsAt: { lt: input.endsAt },
    endsAt: { gt: input.startsAt },
    ...(input.excludeId ? { id: { not: input.excludeId } } : {}),
  };
  if (await prisma.appointment.findFirst({
    where: { ...overlap, technicianId: input.technicianId },
  })) return "technician";
  if (await prisma.appointment.findFirst({
    where: { ...overlap, studentId: input.studentId },
  })) return "student";
  return null;
}

const appointmentTypeSchema = z.enum(APPOINTMENT_TYPES);

ticketsRouter.post(
  "/appointments",
  requireAuth,
  asyncHandler(async (req, res) => {
    const body = parseBody(
      z.object({
        ticketId: z.number().int().positive().nullable().optional(),
        technicianId: z.number().int().positive(),
        studentId: z.number().int().positive().optional(),
        startsAt: z.string().datetime(),
        endsAt: z.string().datetime(),
        type: appointmentTypeSchema.optional(),
        note: z.string().optional(),
      }),
      req, res,
    );
    if (!body) return;
    const startsAt = new Date(body.startsAt);
    const endsAt = new Date(body.endsAt);
    if (endsAt <= startsAt) {
      res.status(400).json({ error: "La fin doit être après le début." });
      return;
    }
    const user = req.user!;
    const studentId = user.role === "STUDENT" ? user.id : body.studentId;
    if (!studentId) {
      res.status(400).json({ error: "studentId requis." });
      return;
    }
    const tech = await prisma.user.findFirst({
      where: { id: body.technicianId, role: "TECHNICIAN", isActive: true },
    });
    if (!tech) { res.status(400).json({ error: "Technicien introuvable." }); return; }
    if (body.ticketId) {
      const ticket = await prisma.ticket.findUnique({ where: { id: body.ticketId } });
      if (!ticket || (user.role === "STUDENT" && ticket.studentId !== user.id)) {
        res.status(404).json({ error: "Ticket introuvable." });
        return;
      }
    }
    const conflict = await appointmentConflict({
      technicianId: body.technicianId, studentId, startsAt, endsAt,
    });
    if (conflict) {
      res.status(409).json({
        error: conflict === "technician"
          ? "Le technicien a déjà un rendez-vous sur ce créneau."
          : "L'étudiant a déjà un rendez-vous sur ce créneau.",
      });
      return;
    }
    const status = user.role === "STUDENT" ? "PENDING" : "CONFIRMED";
    const appointment = await prisma.appointment.create({
      data: {
        ticketId: body.ticketId ?? null,
        studentId,
        technicianId: body.technicianId,
        startsAt,
        endsAt,
        type: body.type ?? "DIAGNOSTIC_PHYSIQUE",
        note: body.note ?? "",
        status,
      },
    });
    if (body.ticketId) {
      await addHistory(body.ticketId, user.id, "APPOINTMENT_CREATED",
        `Rendez-vous ${appointment.type} le ${startsAt.toLocaleString("fr-FR")} avec le technicien.`);
    }
    const otherId = user.id === studentId ? body.technicianId : studentId;
    await notify(
      otherId,
      status === "CONFIRMED" ? "APPOINTMENT_CONFIRMED" : "APPOINTMENT",
      status === "CONFIRMED" ? "Rendez-vous confirmé" : "Nouveau rendez-vous",
      `Rendez-vous ${appointment.type} le ${startsAt.toLocaleString("fr-FR")}.`,
      body.ticketId ?? undefined,
    );
    res.status(201).json(appointment);
  }),
);

ticketsRouter.patch(
  "/appointments/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(
      z.object({
        status: z.enum(["PENDING", "CONFIRMED", "CANCELLED", "DONE"]).optional(),
        startsAt: z.string().datetime().optional(),
        endsAt: z.string().datetime().optional(),
        type: appointmentTypeSchema.optional(),
        note: z.string().optional(),
      }).refine((b) => Object.keys(b).length > 0, "Aucune modification fournie."),
      req, res,
    );
    if (!body) return;
    const appointment = await prisma.appointment.findUnique({ where: { id } });
    if (!appointment) { res.status(404).json({ error: "Rendez-vous introuvable." }); return; }
    const user = req.user!;
    if (user.role !== "ADMIN" && appointment.studentId !== user.id && appointment.technicianId !== user.id) {
      res.status(403).json({ error: "Accès refusé." });
      return;
    }
    if (user.role === "STUDENT" && body.status && body.status !== "CANCELLED") {
      res.status(403).json({
        error: "Un étudiant peut seulement annuler ou reporter son rendez-vous.",
      });
      return;
    }
    const rescheduling = body.startsAt !== undefined || body.endsAt !== undefined;
    if (rescheduling && ["CANCELLED", "DONE"].includes(appointment.status) && !body.status) {
      res.status(400).json({ error: "Un rendez-vous annulé ou terminé ne peut pas être reporté." });
      return;
    }
    const durationMs = appointment.endsAt.getTime() - appointment.startsAt.getTime();
    const startsAt = body.startsAt ? new Date(body.startsAt) : appointment.startsAt;
    const endsAt = body.endsAt
      ? new Date(body.endsAt)
      : body.startsAt
        ? new Date(startsAt.getTime() + durationMs)
        : appointment.endsAt;
    if (endsAt <= startsAt) {
      res.status(400).json({ error: "La fin doit être après le début." });
      return;
    }
    const nextStatus = body.status
      ?? (rescheduling && user.role === "STUDENT" ? "PENDING" : appointment.status);
    if (rescheduling && ["PENDING", "CONFIRMED"].includes(nextStatus)) {
      const conflict = await appointmentConflict({
        technicianId: appointment.technicianId,
        studentId: appointment.studentId,
        startsAt, endsAt, excludeId: id,
      });
      if (conflict) {
        res.status(409).json({
          error: conflict === "technician"
            ? "Le technicien a déjà un rendez-vous sur ce créneau."
            : "L'étudiant a déjà un rendez-vous sur ce créneau.",
        });
        return;
      }
    }
    const updated = await prisma.appointment.update({
      where: { id },
      data: {
        status: nextStatus,
        startsAt,
        endsAt,
        ...(body.type ? { type: body.type } : {}),
        ...(body.note !== undefined ? { note: body.note } : {}),
      },
    });
    if (appointment.ticketId) {
      await addHistory(
        appointment.ticketId, user.id,
        rescheduling
          ? "APPOINTMENT_RESCHEDULED"
          : nextStatus === "CANCELLED"
            ? "APPOINTMENT_CANCELLED"
            : "APPOINTMENT_STATUS",
        rescheduling
          ? `Rendez-vous reporté au ${startsAt.toLocaleString("fr-FR")} (${updated.type}, ${nextStatus}).`
          : `Rendez-vous du ${appointment.startsAt.toLocaleString("fr-FR")} : ${nextStatus}.`,
      );
    }
    const otherId = user.id === appointment.studentId ? appointment.technicianId : appointment.studentId;
    await notify(
      otherId,
      rescheduling
        ? "APPOINTMENT_RESCHEDULED"
        : nextStatus === "CONFIRMED"
          ? "APPOINTMENT_CONFIRMED"
          : nextStatus === "CANCELLED"
            ? "APPOINTMENT_CANCELLED"
            : "APPOINTMENT",
      rescheduling
        ? "Rendez-vous reporté"
        : nextStatus === "CONFIRMED"
          ? "Rendez-vous confirmé"
          : `Rendez-vous ${nextStatus}`,
      `Rendez-vous ${updated.type} le ${startsAt.toLocaleString("fr-FR")} : ${nextStatus}.`,
      appointment.ticketId ?? undefined,
    );
    res.json(updated);
  }),
);

// Cancel alias (soft: status CANCELLED, history preserved).
ticketsRouter.delete(
  "/appointments/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const appointment = await prisma.appointment.findUnique({ where: { id } });
    if (!appointment) { res.status(404).json({ error: "Rendez-vous introuvable." }); return; }
    const user = req.user!;
    if (user.role !== "ADMIN" && appointment.studentId !== user.id && appointment.technicianId !== user.id) {
      res.status(403).json({ error: "Accès refusé." });
      return;
    }
    if (appointment.status === "CANCELLED") {
      res.json(appointment);
      return;
    }
    const updated = await prisma.appointment.update({
      where: { id }, data: { status: "CANCELLED" },
    });
    if (appointment.ticketId) {
      await addHistory(appointment.ticketId, user.id, "APPOINTMENT_CANCELLED",
        `Rendez-vous du ${appointment.startsAt.toLocaleString("fr-FR")} annulé.`);
    }
    const otherId = user.id === appointment.studentId ? appointment.technicianId : appointment.studentId;
    await notify(otherId, "APPOINTMENT_CANCELLED", "Rendez-vous annulé",
      `Le rendez-vous du ${appointment.startsAt.toLocaleString("fr-FR")} est annulé.`,
      appointment.ticketId ?? undefined);
    res.json(updated);
  }),
);

// ---------- Remote sessions (explicit student consent required) ----------
ticketsRouter.post(
  "/remote-sessions",
  requireAuth,
  requireRole("TECHNICIAN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const body = parseBody(z.object({ ticketId: z.number().int().positive() }), req, res);
    if (!body) return;
    const ticket = await prisma.ticket.findUnique({ where: { id: body.ticketId } });
    if (!ticket) { res.status(404).json({ error: "Ticket introuvable." }); return; }
    const session = await prisma.remoteSession.create({
      data: {
        ticketId: ticket.id,
        technicianId: req.user!.id,
        studentId: ticket.studentId,
        status: "REQUESTED",
      },
    });
    await addHistory(ticket.id, req.user!.id, "REMOTE_REQUESTED", "Assistance à distance demandée (en attente du consentement de l'étudiant).");
    await notify(ticket.studentId, "REMOTE_REQUEST", `Assistance à distance demandée (${ticket.code})`,
      "Un technicien demande à intervenir à distance sur votre PC. Rien ne démarre sans votre accord explicite.", ticket.id);
    res.status(201).json(session);
  }),
);

ticketsRouter.post(
  "/remote-sessions/:id/consent",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(z.object({ consent: z.boolean() }), req, res);
    if (!body) return;
    const session = await prisma.remoteSession.findUnique({ where: { id } });
    if (!session) { res.status(404).json({ error: "Session introuvable." }); return; }
    if (session.studentId !== req.user!.id) {
      res.status(403).json({ error: "Accès refusé." });
      return;
    }
    if (session.status !== "REQUESTED") {
      res.status(400).json({ error: "Cette demande a déjà été traitée." });
      return;
    }
    const updated = await prisma.remoteSession.update({
      where: { id },
      data: body.consent
        ? { status: "CONSENTED", consentAt: new Date() }
        : { status: "REFUSED", endedAt: new Date() },
    });
    await addHistory(session.ticketId, req.user!.id,
      body.consent ? "REMOTE_CONSENTED" : "REMOTE_REFUSED",
      body.consent ? "L'étudiant a consenti à l'assistance à distance." : "L'étudiant a refusé l'assistance à distance.");
    await notify(session.technicianId, "REMOTE_CONSENT",
      body.consent ? "Assistance à distance acceptée" : "Assistance à distance refusée",
      body.consent ? "L'étudiant a donné son accord explicite." : "L'étudiant a refusé la session à distance.",
      session.ticketId);
    res.json(updated);
  }),
);

ticketsRouter.post(
  "/remote-sessions/:id/end",
  requireAuth,
  requireRole("TECHNICIAN", "ADMIN"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(z.object({ report: z.string().optional() }), req, res);
    if (!body) return;
    const session = await prisma.remoteSession.findUnique({ where: { id } });
    if (!session) { res.status(404).json({ error: "Session introuvable." }); return; }
    if (!["CONSENTED", "ACTIVE"].includes(session.status)) {
      res.status(400).json({ error: "Session non active (consentement étudiant requis avant démarrage)." });
      return;
    }
    const updated = await prisma.remoteSession.update({
      where: { id },
      data: { status: "ENDED", endedAt: new Date(), report: body.report ?? null },
    });
    await addHistory(session.ticketId, req.user!.id, "REMOTE_ENDED", body.report ?? "Session à distance terminée.");
    res.json(updated);
  }),
);
