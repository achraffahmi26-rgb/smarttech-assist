/**
 * Ticket timeline / audit trail presentation (pure module).
 * History rows are persisted by addHistory() at each event; this maps the
 * action codes to plain-French labels for the student/technician/admin.
 */

export interface TimelineEntry {
  id: number;
  action: string;
  label: string;
  detail: string;
  actor: { id: number; firstName: string; lastName: string; role: string } | null;
  createdAt: Date | string;
}

const ACTION_LABELS: Record<string, string> = {
  CREATED: "Demande enregistrée",
  PROBLEM_IDENTIFIED: "Problème identifié",
  ESCALATED_FROM_DIAGNOSIS: "Diagnostic assisté terminé",
  DIAGNOSIS_DONE: "Diagnostic assisté terminé",
  AUTO_ASSIGNED: "Technicien assigné automatiquement",
  ASSIGNED: "Technicien assigné",
  CLAIMED: "Pris en charge par le technicien",
  STATUS_CHANGED: "Statut modifié",
  QUOTE_CREATED: "Devis envoyé",
  QUOTE_ACCEPTED: "Devis accepté par l'étudiant",
  QUOTE_REFUSED: "Devis refusé par l'étudiant",
  REPAIR_DONE: "Réparation terminée",
  REPORT_AVAILABLE: "Rapport PDF disponible",
  MESSAGE_SENT: "Message envoyé",
  ATTACHMENT_ADDED: "Pièce jointe ajoutée",
  FEEDBACK_SENT: "Avis de l'étudiant",
  APPOINTMENT_CREATED: "Rendez-vous planifié",
  APPOINTMENT_STATUS: "Rendez-vous mis à jour",
  APPOINTMENT_RESCHEDULED: "Rendez-vous reporté",
  APPOINTMENT_CANCELLED: "Rendez-vous annulé",
  REMOTE_REQUESTED: "Assistance à distance demandée",
  REMOTE_CONSENTED: "Assistance à distance acceptée par l'étudiant",
  REMOTE_REFUSED: "Assistance à distance refusée par l'étudiant",
  REMOTE_ENDED: "Assistance à distance terminée",
};

export function timelineLabel(action: string): string {
  return ACTION_LABELS[action] ?? action;
}

interface HistoryLike {
  id: number;
  action: string;
  detail: string;
  createdAt: Date | string;
  actor?: { id: number; firstName: string; lastName: string; role: string } | null;
}

/** Chronological timeline (oldest first), actor included when known. */
export function presentTimeline(history: HistoryLike[] = []): TimelineEntry[] {
  return [...history]
    .sort((a, b) => {
      const byDate =
        new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      return byDate !== 0 ? byDate : a.id - b.id;
    })
    .map((h) => ({
      id: h.id,
      action: h.action,
      label: timelineLabel(h.action),
      detail: h.detail,
      actor: h.actor
        ? {
            id: h.actor.id,
            firstName: h.actor.firstName,
            lastName: h.actor.lastName,
            role: h.actor.role,
          }
        : null,
      createdAt: h.createdAt,
    }));
}
