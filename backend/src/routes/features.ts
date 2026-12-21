/**
 * Features added 2026-12-21 (Fahmi's picks 2, 3, 5, 6):
 *  2. Screenshot diagnosis (local OCR -> validated KB, honest fallback)
 *  3. "Moi aussi, je suis concerné" incident membership
 *  5. PC health check (consent, manual/detected values labelled)
 *  6. PDF repair report
 */
import { Router } from "express";
import multer from "multer";
import { z } from "zod";
import { prisma } from "../prisma";
import { requireAuth, requireRole } from "../auth";
import { asyncHandler, notify, paramId, parseBody } from "../helpers";
import { diagnose, kindForClassification } from "../diagnosis";
import { extractTextFromImage } from "../ocr";
import {
  assessHealth, buildHealthMetrics, healthLabel, normalizeMetricSources,
  type MetricSourcesInput,
} from "../health";
import {
  createDiagnosisSession, getArticleOutcomeStats, presentArticle,
  presentSolutions, toStoredSolutions,
} from "../diagnosisSessions";
import { buildRepairReportPdf } from "../reportPdf";
import { canAccessTicket, ticketInclude } from "../ticketHelpers";
import {
  ensureIncidentGroups, incidentGroupInclude, presentIncidentGroup,
} from "../incidents";

export const featuresRouter = Router();

const imageUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith("image/")) cb(null, true);
    else cb(new Error("Seules les images (capture d'écran / photo) sont acceptées."));
  },
});

function imageMiddleware() {
  return (
    req: import("express").Request,
    res: import("express").Response,
    next: import("express").NextFunction,
  ) => {
    imageUpload.single("file")(req, res, (err: unknown) => {
      if (err) {
        res.status(400).json({
          error: err instanceof Error ? err.message : "Upload invalide (image, 5 Mo max).",
        });
        return;
      }
      next();
    });
  };
}

async function analyzeScreenshot(image: Buffer, problemText: string) {
  const ocr = await extractTextFromImage(image);
  const combined = [problemText.trim(), ocr.ok ? ocr.text : ""].filter(Boolean).join("\n");
  const [articles, stats] = await Promise.all([
    prisma.knowledgeArticle.findMany({ where: { status: "VALIDATED" } }),
    getArticleOutcomeStats(),
  ]);
  const outcome = combined ? diagnose(combined, articles, { stats }) : null;
  return { ocr, combined, outcome };
}

function screenshotPayload(
  ocr: { ok: boolean; text: string; confidence: number; error?: string },
  outcome: ReturnType<typeof diagnose> | null,
  problemText: string,
) {
  const ocrBlock = ocr.ok
    ? {
        status: "OK" as const,
        text: ocr.text,
        confidence: ocr.confidence,
        message: `Texte lu dans la capture (confiance OCR ${ocr.confidence} %). Vérifiez-le avant de l'envoyer.`,
      }
    : {
        status: "FAILED" as const,
        text: "",
        confidence: ocr.confidence,
        message:
          "Je n'ai pas pu lire le texte de cette capture" +
          (ocr.error ? ` (${ocr.error})` : "") +
          ". Décrivez le problème avec vos mots : je ne vais pas inventer ce que montre l'image.",
      };
  const titleSource = (problemText.trim() || ocr.text.split("\n").find((l) => l.trim().length >= 8) || "").trim();
  return {
    ocr: ocrBlock,
    classification: outcome?.classification ?? "AUTRE",
    confidence: outcome?.confidence ?? 0,
    confidenceExplanation: outcome?.confidenceExplanation ?? "",
    article: presentArticle(outcome?.article),
    solutions: outcome ? presentSolutions(toStoredSolutions(outcome.solutions)) : [],
    sources: outcome?.sources ?? [],
    nextQuestion: outcome?.nextQuestion ?? null,
    questions: outcome?.questions ?? [],
    aiProvider: "rules",
    message: outcome
      ? outcome.message
      : "Décrivez le problème pour que je cherche une solution validée.",
    ticketPrefill: {
      title: titleSource.slice(0, 90) || "Problème signalé par capture d'écran",
      description: [problemText.trim(), ocr.ok ? `Texte lu sur la capture :\n${ocr.text}` : ""]
        .filter(Boolean)
        .join("\n\n"),
      classification: outcome?.classification ?? "AUTRE",
      kind: kindForClassification(outcome?.classification ?? "AUTRE"),
    },
  };
}

// ---------- 2. Screenshot diagnosis ----------
featuresRouter.post(
  "/ai/ocr",
  requireAuth,
  requireRole("STUDENT"),
  imageMiddleware(),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: "Aucune capture reçue (champ « file »)." });
      return;
    }
    const problemText = typeof req.body?.problem === "string" ? req.body.problem : "";
    const { ocr, outcome } = await analyzeScreenshot(req.file.buffer, problemText);
    res.json(screenshotPayload(ocr, outcome, problemText));
  }),
);

featuresRouter.post(
  "/ai/diagnosis/screenshot",
  requireAuth,
  requireRole("STUDENT"),
  imageMiddleware(),
  asyncHandler(async (req, res) => {
    if (!req.file) {
      res.status(400).json({ error: "Aucune capture reçue (champ « file »)." });
      return;
    }
    const problemText = typeof req.body?.problem === "string" ? req.body.problem : "";
    const { ocr, combined, outcome } = await analyzeScreenshot(req.file.buffer, problemText);
    const payload = screenshotPayload(ocr, outcome, problemText);
    if (!outcome) {
      // Nothing readable and no description: no session, honest fallback.
      res.status(422).json({
        ...payload,
        error: "Capture illisible et aucune description : décrivez le problème avec vos mots.",
      });
      return;
    }
    const { session, steps } = await createDiagnosisSession({
      studentId: req.user!.id,
      problem: combined,
      outcome,
      source: "SCREENSHOT",
      ocrText: ocr.ok ? ocr.text : null,
      ocrConfidence: ocr.confidence,
      imageName: req.file.originalname,
    });
    res.status(201).json({ session, steps, ...payload });
  }),
);

// ---------- 3. "Moi aussi, je suis concerné" ----------
featuresRouter.get(
  "/incidents/available",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    // Make sure freshly detected similar tickets exist as joinable groups.
    await ensureIncidentGroups();
    const groups = await prisma.incidentGroup.findMany({
      where: { status: { in: ["PROPOSED", "VALIDATED"] } },
      include: incidentGroupInclude,
      orderBy: { createdAt: "desc" },
    });
    res.json(groups.map((g) => presentIncidentGroup(g, req.user!)));
  }),
);

featuresRouter.get(
  "/incidents/mine",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const groups = await prisma.incidentGroup.findMany({
      where: {
        OR: [
          { members: { some: { studentId: req.user!.id } } },
          { tickets: { some: { ticket: { studentId: req.user!.id } } } },
        ],
      },
      include: incidentGroupInclude,
      orderBy: { createdAt: "desc" },
    });
    res.json(groups.map((g) => presentIncidentGroup(g, req.user!)));
  }),
);

featuresRouter.get(
  "/incidents/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const group = await prisma.incidentGroup.findUnique({
      where: { id },
      include: incidentGroupInclude,
    });
    if (!group) { res.status(404).json({ error: "Incident introuvable." }); return; }
    res.json(presentIncidentGroup(group, req.user!));
  }),
);

featuresRouter.post(
  "/incidents/:id/join",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(z.object({ note: z.string().max(500).optional() }), req, res);
    if (!body) return;
    const group = await prisma.incidentGroup.findUnique({
      where: { id },
      include: incidentGroupInclude,
    });
    if (!group) { res.status(404).json({ error: "Incident introuvable." }); return; }
    if (group.status === "RESOLVED") {
      res.status(400).json({ error: "Cet incident est déjà résolu." });
      return;
    }
    if (group.members.some((m) => m.studentId === req.user!.id)) {
      res.status(409).json({ error: "Vous êtes déjà compté comme concerné par cet incident." });
      return;
    }
    if (group.tickets.some((t) => t.ticket.studentId === req.user!.id)) {
      res.status(409).json({
        error: "Vous avez déjà un ticket dans ce groupe : vous êtes déjà compté comme concerné.",
      });
      return;
    }
    await prisma.incidentMember.create({
      data: { groupId: id, studentId: req.user!.id, note: body.note ?? "" },
    });
    // Let the technicians/admins see the growing impact.
    const staff = await prisma.user.findMany({
      where: { role: { in: ["TECHNICIAN", "ADMIN"] }, isActive: true },
      select: { id: true },
    });
    const affected = new Set([
      ...group.tickets.map((t) => t.ticket.studentId),
      ...group.members.map((m) => m.studentId),
      req.user!.id,
    ]).size;
    for (const member of staff) {
      await notify(
        member.id, "INCIDENT_JOINED", "Un étudiant de plus est concerné",
        `« ${group.title} » concerne maintenant ${affected} étudiant(s).`,
        undefined, id,
      );
    }
    const updated = await prisma.incidentGroup.findUniqueOrThrow({
      where: { id },
      include: incidentGroupInclude,
    });
    res.status(201).json(presentIncidentGroup(updated, req.user!));
  }),
);

featuresRouter.delete(
  "/incidents/:id/join",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const member = await prisma.incidentMember.findUnique({
      where: { groupId_studentId: { groupId: id, studentId: req.user!.id } },
    });
    if (!member) {
      res.status(404).json({ error: "Vous n'êtes pas inscrit à cet incident." });
      return;
    }
    await prisma.incidentMember.delete({ where: { id: member.id } });
    const updated = await prisma.incidentGroup.findUniqueOrThrow({
      where: { id },
      include: incidentGroupInclude,
    });
    res.json(presentIncidentGroup(updated, req.user!));
  }),
);

// ---------- 5. PC health check ----------
const metricSourceEnum = z.enum(["DETECTED", "MANUAL", "UNAVAILABLE"]);
const healthSchema = z.object({
  consent: z.literal(true),
  cpuUsagePercent: z.number().int().min(0).max(100).nullable().optional(),
  metricSources: z
    .object({
      cpu: metricSourceEnum.optional(),
      ram: metricSourceEnum.optional(),
      disk: metricSourceEnum.optional(),
      battery: metricSourceEnum.optional(),
      temperature: metricSourceEnum.optional(),
      windowsUpdate: metricSourceEnum.optional(),
    })
    .optional(),
  storageTotalGb: z.number().min(0).max(100_000).nullable().optional(),
  storageFreeGb: z.number().min(0).max(100_000).nullable().optional(),
  ramTotalGb: z.number().min(0).max(10_000).nullable().optional(),
  ramUsedGb: z.number().min(0).max(10_000).nullable().optional(),
  batteryHealthPercent: z.number().int().min(0).max(100).nullable().optional(),
  batteryCycles: z.number().int().min(0).max(100_000).nullable().optional(),
  temperatureC: z.number().min(0).max(150).nullable().optional(),
  osUpdateStatus: z
    .enum(["UP_TO_DATE", "UPDATE_AVAILABLE", "OUTDATED", "UNKNOWN"])
    .optional(),
  source: z.enum(["MANUAL", "DETECTED", "MIXED"]).optional(),
});

function presentSnapshot<
  T extends {
    warnings: string;
    recommendations: string;
    score: number;
    metricSourcesJson?: string;
    cpuUsagePercent?: number | null;
    storageTotalGb?: number | null;
    storageFreeGb?: number | null;
    ramTotalGb?: number | null;
    ramUsedGb?: number | null;
    batteryHealthPercent?: number | null;
    temperatureC?: number | null;
    osUpdateStatus?: string;
  },
>(s: T) {
  const parse = (v: string) => {
    try { return JSON.parse(v) as string[]; } catch { return []; }
  };
  let claimed: MetricSourcesInput = {};
  try {
    claimed = JSON.parse(s.metricSourcesJson || "{}") as MetricSourcesInput;
  } catch {
    claimed = {};
  }
  // Re-normalize on read too: legacy rows without sources get MANUAL for
  // present values and UNAVAILABLE for missing ones, never DETECTED.
  const metricSources = normalizeMetricSources({ ...s, metricSources: claimed });
  return {
    ...s,
    warnings: parse(s.warnings),
    recommendations: parse(s.recommendations),
    label: healthLabel(s.score),
    metricSources,
    metrics: buildHealthMetrics({ ...s, metricSources }),
  };
}

featuresRouter.post(
  "/devices/:id/health",
  requireAuth,
  requireRole("STUDENT"),
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const body = parseBody(healthSchema, req, res);
    if (!body) return;
    const device = await prisma.studentDevice.findFirst({
      where: { id, studentId: req.user!.id },
    });
    if (!device) { res.status(404).json({ error: "Appareil introuvable." }); return; }
    if (
      body.storageTotalGb != null && body.storageFreeGb != null &&
      body.storageFreeGb > body.storageTotalGb
    ) {
      res.status(400).json({ error: "L'espace libre ne peut pas dépasser l'espace total." });
      return;
    }
    if (body.ramTotalGb != null && body.ramUsedGb != null && body.ramUsedGb > body.ramTotalGb) {
      res.status(400).json({ error: "La RAM utilisée ne peut pas dépasser la RAM totale." });
      return;
    }
    const assessment = assessHealth(body);
    if (assessment.scoredFactors.length === 0) {
      res.status(400).json({
        error: "Renseignez au moins une mesure (processeur, stockage, RAM, batterie, température ou mises à jour).",
      });
      return;
    }
    const snapshot = await prisma.deviceHealthSnapshot.create({
      data: {
        deviceId: id,
        studentId: req.user!.id,
        consentAt: new Date(),
        storageTotalGb: body.storageTotalGb ?? null,
        storageFreeGb: body.storageFreeGb ?? null,
        ramTotalGb: body.ramTotalGb ?? null,
        ramUsedGb: body.ramUsedGb ?? null,
        batteryHealthPercent: body.batteryHealthPercent ?? null,
        batteryCycles: body.batteryCycles ?? null,
        temperatureC: body.temperatureC ?? null,
        cpuUsagePercent: body.cpuUsagePercent ?? null,
        metricSourcesJson: JSON.stringify(normalizeMetricSources(body)),
        osUpdateStatus: body.osUpdateStatus ?? "UNKNOWN",
        source: body.source ?? "MANUAL",
        score: assessment.score,
        warnings: JSON.stringify(assessment.warnings),
        recommendations: JSON.stringify(assessment.recommendations),
      },
    });
    res.status(201).json({
      ...presentSnapshot(snapshot),
      label: assessment.label,
      scoredFactors: assessment.scoredFactors,
    });
  }),
);

featuresRouter.get(
  "/devices/:id/health",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const device = await prisma.studentDevice.findUnique({ where: { id } });
    if (!device) { res.status(404).json({ error: "Appareil introuvable." }); return; }
    if (req.user!.role !== "ADMIN" && device.studentId !== req.user!.id) {
      res.status(403).json({ error: "Accès refusé." });
      return;
    }
    const snapshots = await prisma.deviceHealthSnapshot.findMany({
      where: { deviceId: id },
      orderBy: { createdAt: "desc" },
      take: 30,
    });
    const presented = snapshots.map(presentSnapshot);
    const latest = presented[0] ?? null;
    const previous = presented[1] ?? null;
    res.json({
      deviceId: id,
      latest,
      trend: latest && previous ? latest.score - previous.score : null,
      history: presented,
    });
  }),
);

// ---------- 6. PDF repair report ----------
featuresRouter.get(
  "/tickets/:id/report.pdf",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = paramId(req, res);
    if (!id) return;
    const ticket = await prisma.ticket.findUnique({ where: { id }, include: ticketInclude });
    if (!ticket) { res.status(404).json({ error: "Ticket introuvable." }); return; }
    if (!canAccessTicket(req.user!, ticket)) {
      res.status(403).json({ error: "Accès refusé à ce ticket." });
      return;
    }
    if (!["RESOLU", "CLOTURE"].includes(ticket.status)) {
      res.status(400).json({
        error: "Le rapport PDF est disponible une fois le ticket résolu.",
      });
      return;
    }
    const pdf = await buildRepairReportPdf({
      ticket,
      student: ticket.student,
      technician: ticket.technician,
      quotes: ticket.quotes,
      repairs: ticket.repairs,
      history: ticket.history,
      feedback: ticket.feedback,
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader(
      "Content-Disposition",
      `attachment; filename="rapport-reparation-${ticket.code}.pdf"`,
    );
    res.send(pdf);
  }),
);
