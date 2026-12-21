/**
 * Smart notifications: priority is derived from the event type so callers
 * cannot forget it, and push delivery goes through a provider interface.
 *
 * FCM is DOCUMENTED ONLY (docs/NOTIFICATIONS.md): no Firebase credentials,
 * no device-token storage and no firebase-admin dependency exist yet, so
 * the active provider is a no-op and notifications are in-app only.
 */

export type NotificationPriority = "HIGH" | "NORMAL" | "LOW";

const HIGH_TYPES = new Set([
  "QUOTE_PENDING", // student must approve/refuse the part quote
  "REPAIR_DONE", // repair finished
  "PC_READY", // PC ready to collect
  "INCIDENT_RESOLVED", // collective incident resolved
  "REMOTE_REQUEST", // explicit student consent requested
  "TICKET_URGENT",
]);

const LOW_TYPES = new Set([
  "INFO",
  "INCIDENT_JOINED", // staff FYI: one more affected student
  "FEEDBACK_RECEIVED",
]);

/**
 * Priority for an event type. `urgent` (critical/high ticket priority)
 * upgrades any event to HIGH. Unknown types default to NORMAL.
 */
export function notificationPriorityForType(
  type: string,
  options: { urgent?: boolean } = {},
): NotificationPriority {
  if (options.urgent) return "HIGH";
  if (HIGH_TYPES.has(type)) return "HIGH";
  if (LOW_TYPES.has(type)) return "LOW";
  return "NORMAL";
}

export const PRIORITY_RANK: Record<NotificationPriority, number> = {
  HIGH: 0,
  NORMAL: 1,
  LOW: 2,
};

/** Unread first, then HIGH > NORMAL > LOW, then newest first. */
export function sortNotifications<
  T extends { isRead: boolean; priority: string; createdAt: Date | string },
>(notifications: T[]): T[] {
  return [...notifications].sort((a, b) => {
    if (a.isRead !== b.isRead) return a.isRead ? 1 : -1;
    const rank = (p: string) => PRIORITY_RANK[p as NotificationPriority] ?? 1;
    if (rank(a.priority) !== rank(b.priority)) return rank(a.priority) - rank(b.priority);
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

export interface PushNotification {
  userId: number;
  type: string;
  priority: NotificationPriority;
  title: string;
  body: string;
  relatedTicketId?: number | null;
  relatedIncidentGroupId?: number | null;
}

/**
 * Push delivery contract. A real FCM implementation would look up the
 * user's registered device tokens and call the FCM HTTP v1 API with a
 * service-account credential supplied via secret env vars — see
 * docs/NOTIFICATIONS.md. Implementations must never throw into the
 * request path: in-app notification persistence is the source of truth.
 */
export interface PushProvider {
  readonly name: string;
  send(notification: PushNotification): Promise<void>;
}

export const noopPushProvider: PushProvider = {
  name: "none (in-app only; FCM documented in docs/NOTIFICATIONS.md)",
  async send(): Promise<void> {
    // Intentionally empty: no push credentials configured.
  },
};

export const pushProvider: PushProvider = noopPushProvider;
