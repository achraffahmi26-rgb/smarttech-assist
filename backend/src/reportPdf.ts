/**
 * PDF repair report, generated server-side with pdfkit.
 * Branding matches the approved design: pearl #F2F0E9, deep blue #0B3048,
 * teal accent #0E7C86. Labor is always shown as 0 MAD (free support);
 * only an explicitly accepted part quote has a price.
 */
import PDFDocument from "pdfkit";
import fs from "fs";
import path from "path";

export interface RepairReportData {
  ticket: {
    code: string;
    title: string;
    description: string;
    status: string;
    classification: string;
    priorityLevel: string;
    priorityScore: number;
    diagnosisReport?: string | null;
    createdAt: Date;
    resolvedAt?: Date | null;
    category?: { name: string } | null;
    device?: { brand: string; model: string; os: string } | null;
  };
  student: { firstName: string; lastName: string; email: string };
  technician?: { firstName: string; lastName: string } | null;
  quotes: {
    partName: string;
    description: string;
    priceMad: number;
    isEstimate: boolean;
    status: string;
    decisionAt?: Date | null;
    createdAt: Date;
  }[];
  repairs: { summary: string; partReplaced?: string | null; createdAt: Date }[];
  history: { action: string; detail: string; createdAt: Date }[];
  feedback?: { rating: number; comment: string } | null;
}

const NAVY = "#0B3D2E";
const TEAL = "#D81B6A";
const PEARL = "#EEF6F1";
const MUTED = "#4A6B5D";

function fmtDate(d?: Date | null): string {
  if (!d) return "—";
  return new Date(d).toLocaleString("fr-FR", {
    day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

export function buildRepairReportPdf(data: RepairReportData): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48 });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    const { ticket } = data;
    const acceptedQuotes = data.quotes.filter((q) => q.status === "ACCEPTED");
    const partsTotal = acceptedQuotes.reduce((s, q) => s + q.priceMad, 0);

    // Header: logo EMSI officiel + titre, imprimable
    const logoPath = [path.join(__dirname, "../assets/logo-emsi.png"),
      path.join(process.cwd(), "assets/logo-emsi.png"),
      path.join(process.cwd(), "backend/assets/logo-emsi.png")].find((p) => fs.existsSync(p));
    if (logoPath) { try { doc.image(logoPath, 48, 30, { width: 210 }); } catch { /* logo optionnel */ } }
    doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(19)
      .text("SmartTech Assist", 300, 38, { width: doc.page.width - 348, align: "right" });
    doc.font("Helvetica").fontSize(10.5).fillColor(MUTED)
      .text("Support PC personnel des étudiants EMSI", 300, 62, { width: doc.page.width - 348, align: "right" })
      .text("Diagnostic et main-d'œuvre gratuits", 300, 78, { width: doc.page.width - 348, align: "right" });
    doc.fillColor(TEAL).rect(48, 108, doc.page.width - 96, 3).fill();
    doc.y = 126;
    const section = (title: string) => {
      doc.x = 48;
      doc.moveDown(0.9);
      doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(13).text(title);
      doc.fillColor(TEAL).rect(doc.x, doc.y + 2, 36, 2.5).fill();
      doc.moveDown(0.55);
      doc.fillColor("#14232E").font("Helvetica").fontSize(10.5);
    };
    const line = (label: string, value: string) => {
      doc.font("Helvetica-Bold").fillColor(NAVY).text(`${label} : `, { continued: true });
      doc.font("Helvetica").fillColor("#14232E").text(value);
    };

    doc.x = 48;
    doc.fillColor(NAVY).font("Helvetica-Bold").fontSize(16)
      .text(`Demande ${ticket.code} — ${ticket.title}`, 48, doc.y, { width: doc.page.width - 96 });
    doc.moveDown(0.4);
    doc.font("Helvetica").fontSize(10.5).fillColor(MUTED)
      .text(
        `Créé le ${fmtDate(ticket.createdAt)}${ticket.resolvedAt ? ` · Résolu le ${fmtDate(ticket.resolvedAt)}` : ` · Statut : ${ticket.status}`} · ` +
          `Priorité ${ticket.priorityLevel} (${ticket.priorityScore}/100)`,
      );

    section("Étudiant et appareil");
    line("Étudiant", `${data.student.firstName} ${data.student.lastName} (${data.student.email})`);
    if (ticket.device) {
      line("PC personnel", [ticket.device.brand, ticket.device.model, ticket.device.os].filter(Boolean).join(" · "));
    }
    line("Technicien", data.technician ? `${data.technician.firstName} ${data.technician.lastName}` : "—");
    if (ticket.category) line("Catégorie", ticket.category.name);
    line("Classification", ticket.classification);

    section("Problème signalé");
    doc.text(ticket.description);

    if (ticket.diagnosisReport) {
      section("Diagnostic");
      doc.text(ticket.diagnosisReport);
    }

    section("Interventions réalisées");
    if (data.repairs.length === 0) {
      doc.text("Aucune réparation matérielle enregistrée (résolution logicielle / guidage).");
    } else {
      for (const repair of data.repairs) {
        doc.font("Helvetica-Bold").fillColor(NAVY)
          .text(`• ${fmtDate(repair.createdAt)}`, { continued: true });
        doc.font("Helvetica").fillColor("#14232E")
          .text(` — ${repair.summary}${repair.partReplaced ? ` (pièce remplacée : ${repair.partReplaced})` : ""}`);
      }
    }

    section("Pièces et coûts");
    // Pearl summary box
    const boxY = doc.y + 2;
    const rows: [string, string][] = [];
    if (acceptedQuotes.length === 0) {
      rows.push(["Pièce de remplacement", "Aucune"]);
    } else {
      for (const q of acceptedQuotes) {
        rows.push([
          `${q.partName}${q.isEstimate ? " (prix estimatif confirmé avant remplacement)" : ""}`,
          `${q.priceMad} MAD`,
        ]);
      }
    }
    rows.push(["Diagnostic", "0 MAD (gratuit)"]);
    rows.push(["Main-d'œuvre / assistance", "0 MAD (gratuite)"]);
    rows.push(["Total payé par l'étudiant", `${partsTotal} MAD`]);
    const boxHeight = rows.length * 20 + 18;
    doc.roundedRect(48, boxY, doc.page.width - 96, boxHeight, 10).fill(PEARL);
    let rowY = boxY + 10;
    rows.forEach(([label, value], idx) => {
      const last = idx === rows.length - 1;
      doc.font(last ? "Helvetica-Bold" : "Helvetica").fontSize(10.5)
        .fillColor(last ? NAVY : "#14232E")
        .text(label, 64, rowY, { width: doc.page.width - 220 });
      doc.font("Helvetica-Bold").fillColor(NAVY)
        .text(value, doc.page.width - 190, rowY, { width: 126, align: "right" });
      rowY += 20;
    });
    doc.x = 48;
    doc.y = boxY + boxHeight + 8;
    doc.font("Helvetica").fontSize(9.5).fillColor(MUTED)
      .text("Le diagnostic, le support logiciel et la main-d'œuvre sont gratuits. " +
        "L'étudiant ne paie que la pièce de remplacement, après devis et accord explicite.");

    const decidedQuotes = data.quotes.filter((q) => q.status !== "PENDING");
    if (decidedQuotes.length > 0) {
      section("Accord de l'étudiant (devis)");
      for (const q of decidedQuotes) {
        doc.text(
          `• Devis « ${q.partName} » — ${q.priceMad} MAD : ` +
            `${q.status === "ACCEPTED" ? "ACCEPTÉ" : "REFUSÉ"} par l'étudiant le ${fmtDate(q.decisionAt)}.`,
        );
        if (q.description) doc.fillColor(MUTED).text(`  ${q.description}`).fillColor("#14232E");
      }
    }

    if (data.history.length > 0) {
      section("Historique du ticket");
      for (const h of data.history) {
        doc.fontSize(9.5).fillColor(MUTED)
          .text(`${fmtDate(h.createdAt)} — ${h.action}${h.detail ? ` : ${h.detail}` : ""}`);
      }
      doc.fontSize(10.5).fillColor("#14232E");
    }

    if (data.feedback) {
      section("Évaluation de l'étudiant");
      doc.text(`Note : ${data.feedback.rating}/5${data.feedback.comment ? ` — « ${data.feedback.comment} »` : ""}`);
    }

    doc.moveDown(1.4);
    doc.fontSize(9).fillColor(MUTED)
      .text(`Document généré le ${fmtDate(new Date())} par SmartTech Assist. ` +
        "Aucun fichier personnel ni mot de passe n'a été collecté pour cette intervention.");

    doc.end();
  });
}
