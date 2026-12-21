# Notifications — priorités, événements et push (FCM)

## État actuel (honnête)

Les notifications sont **in-app uniquement** : elles sont persistées en base
(`Notification`) et lues via l'API. Le push Firebase Cloud Messaging (FCM)
n'est **pas branché** : aucun credential Firebase, aucun stockage de device
tokens, aucune dépendance `firebase-admin`. Seule l'interface d'envoi existe
(`PushProvider` dans `backend/src/notifications.ts`), avec une implémentation
no-op. Rien ne simule un envoi push.

## Priorités

Chaque notification porte `priority` : `HIGH` | `NORMAL` | `LOW`, dérivée du
type d'événement par `notificationPriorityForType()` (un ticket CRITIQUE/HAUTE
force `HIGH`). Les listes sont triées : non lues d'abord, puis
HIGH > NORMAL > LOW, puis plus récentes d'abord.

| Priorité | Types |
|---|---|
| HIGH | `QUOTE_PENDING` (devis à approuver), `REPAIR_DONE`, `PC_READY`, `INCIDENT_RESOLVED`, `REMOTE_REQUEST`, ticket urgent |
| NORMAL | `TICKET_CREATED`, `TICKET_ASSIGNED`, `TICKET_STATUS`, `TICKET_MESSAGE`, `QUOTE_DECISION`, `APPOINTMENT`, `APPOINTMENT_CONFIRMED`, `APPOINTMENT_RESCHEDULED`, `APPOINTMENT_CANCELLED`, `INCIDENT`, `INCIDENT_UPDATE`, `REMOTE_CONSENT` |
| LOW | `INFO`, `INCIDENT_JOINED`, `FEEDBACK_RECEIVED` |

## Événements émis

- Ticket créé → étudiant (confirmation) + technicien auto-assigné.
- Technicien assigné (admin, auto-assignation ou claim) → technicien + étudiant.
- Devis disponible / approbation requise → étudiant (`QUOTE_PENDING`, HIGH) ;
  décision → technicien.
- Rendez-vous créé confirmé / confirmé / reporté / annulé → l'autre partie.
- Réparation terminée → étudiant (`REPAIR_DONE`, HIGH) ; ticket résolu →
  étudiant (`PC_READY`, HIGH).
- Incident collectif résolu → tous les étudiants concernés (propriétaires de
  tickets + membres « moi aussi »).
- Message de chat → l'autre partie (admins si aucun technicien assigné).
- Feedback étudiant → technicien (LOW).

## API

- `GET /api/notifications?unread=1` — historique trié (non lues, priorité,
  récence), `unreadCount` total.
- `GET /api/notifications/unread-count` — `{ unreadCount }`.
- `PATCH /api/notifications/:id/read` — marquer une notification lue.
- `PATCH /api/notifications/read-all` — tout marquer lu.

## Brancher FCM plus tard (interface documentée)

1. Créer un projet Firebase, générer un compte de service, le fournir au
   serveur via variables d'environnement secrètes (jamais dans le repo,
   jamais côté mobile au-delà de la config publique de l'app).
2. Ajouter un modèle `DeviceToken { userId, token, platform, createdAt }`
   et `POST /api/devices/push-token` (authentifié) ; le mobile enregistre
   son token Expo/FCM après consentement aux notifications.
3. Implémenter `PushProvider.send()` avec l'API FCM HTTP v1 :
   payload `{ notification: { title, body }, data: { type, priority,
   relatedTicketId, relatedIncidentGroupId } }`, priorité Android
   `high` pour `HIGH`, sinon `normal`. Supprimer les tokens invalides
   (`UNREGISTERED`) en base.
4. L'envoi push reste best-effort : la notification in-app persistée est la
   source de vérité, un échec FCM ne doit jamais faire échouer la requête.
