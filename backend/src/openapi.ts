/** OpenAPI 3 description served at /api/openapi.json and /api/docs (Swagger UI). */

const ok = (description: string) => ({ "200": { description } });
const created = (description: string) => ({ "201": { description } });
const jsonBody = (properties: Record<string, unknown>, required: string[] = []) => ({
  required: true,
  content: {
    "application/json": {
      schema: { type: "object", properties, required },
    },
  },
});
const s = { type: "string" };
const n = { type: "number" };
const i = { type: "integer" };
const b = { type: "boolean" };
const idParam = [{ name: "id", in: "path", required: true, schema: i }];

export const openApiDocument = {
  openapi: "3.0.3",
  info: {
    title: "SmartTech Assist API",
    version: "1.0.0",
    description:
      "Support informatique pour les PC personnels des étudiants EMSI. " +
      "Diagnostic, assistance et main-d'œuvre gratuits : l'étudiant ne paie que la pièce de remplacement, " +
      "après devis et accord explicite. Authentification Bearer JWT sauf register/login/health/docs. " +
      "Rate limiting en mémoire par IP (général + stricter sur login/register/2FA, 429 JSON). " +
      "Notifications in-app priorisées (HIGH/NORMAL/LOW); push FCM documenté seulement (docs/NOTIFICATIONS.md), pas branché.",
  },
  servers: [{ url: "http://localhost:4000" }],
  components: {
    securitySchemes: {
      bearerAuth: { type: "http", scheme: "bearer", bearerFormat: "JWT" },
    },
  },
  security: [{ bearerAuth: [] }],
  paths: {
    "/api/health": { get: { summary: "Health check", security: [], responses: ok("OK") } },
    "/api/auth/register": {
      post: {
        summary: "Inscription étudiant (self-register STUDENT uniquement)",
        security: [],
        requestBody: jsonBody(
          { email: s, password: s, firstName: s, lastName: s, filiere: s, yearLevel: i, phone: s },
          ["email", "password", "firstName", "lastName"],
        ),
        responses: created("{ token, user }"),
      },
    },
    "/api/auth/login": {
      post: {
        summary: "Connexion. Si la 2FA TOTP est activée: sans totpCode -> 401 { error, requires2fa: true }; code valide requis.",
        security: [],
        requestBody: jsonBody({ email: s, password: s, totpCode: s }, ["email", "password"]),
        responses: ok("{ token, user }"),
      },
    },
    "/api/auth/2fa/status": {
      get: { summary: "État 2FA du compte courant", responses: ok("{ totpEnabled }") },
    },
    "/api/auth/2fa/setup": {
      post: {
        summary: "Configurer la 2FA TOTP (RFC 6238): retourne secret + otpauthUrl, pas encore activée. 409 si déjà activée.",
        responses: ok("{ secret, otpauthUrl, issuer, account, totpEnabled: false }"),
      },
    },
    "/api/auth/2fa/enable": {
      post: {
        summary: "Activer la 2FA avec un code valide de l'application d'authentification",
        requestBody: jsonBody({ code: s }, ["code"]),
        responses: ok("{ ok, totpEnabled: true }"),
      },
    },
    "/api/auth/2fa/disable": {
      post: {
        summary: "Désactiver la 2FA (code valide requis, secret effacé)",
        requestBody: jsonBody({ code: s }, ["code"]),
        responses: ok("{ ok, totpEnabled: false }"),
      },
    },
    "/api/users/me": {
      get: { summary: "Profil courant", responses: ok("User + profil") },
      patch: {
        summary: "Mettre à jour son profil",
        requestBody: jsonBody({ firstName: s, lastName: s, phone: s, filiere: s, yearLevel: i, specialties: s, isAvailable: b }),
        responses: ok("User mis à jour"),
      },
    },
    "/api/devices": {
      get: { summary: "Mes appareils (étudiant)", responses: ok("Liste") },
      post: {
        summary: "Ajouter un appareil personnel",
        requestBody: jsonBody({ brand: s, model: s, cpu: s, ram: s, storage: s, os: s }, ["brand", "model"]),
        responses: created("Appareil"),
      },
    },
    "/api/devices/{id}": {
      patch: { summary: "Modifier un appareil", parameters: idParam, responses: ok("Appareil") },
      delete: { summary: "Supprimer un appareil", parameters: idParam, responses: ok("{ ok }") },
    },
    "/api/categories": {
      get: { summary: "Catégories", responses: ok("Liste") },
      post: {
        summary: "Créer une catégorie (admin)",
        requestBody: jsonBody({ name: s, slug: s, kind: { type: "string", enum: ["SOFTWARE", "HARDWARE", "CONNECTIVITY"] }, icon: s }, ["name", "kind"]),
        responses: created("Catégorie"),
      },
    },
    "/api/categories/{id}": {
      patch: { summary: "Modifier une catégorie (admin)", parameters: idParam, responses: ok("Catégorie") },
      delete: { summary: "Supprimer une catégorie (admin)", parameters: idParam, responses: ok("{ ok }") },
    },
    "/api/tickets": {
      get: {
        summary: "Tickets (étudiant: les siens; technicien: assignés + non assignés; admin: tous). Query: status, search",
        responses: ok("Liste avec isOverdue"),
      },
      post: {
        summary: "Créer un ticket (priorité calculée, technicien suggéré/assigné)",
        requestBody: jsonBody(
          {
            title: s, description: s, categoryId: i, deviceId: i,
            severity: i, academicUrgency: i, studyImpact: i,
            hasAlternative: b, deadlineAt: { type: "string", format: "date-time" },
          },
          ["title", "description", "categoryId", "severity", "academicUrgency", "studyImpact", "hasAlternative"],
        ),
        responses: created("Ticket complet"),
      },
    },
    "/api/tickets/{id}": {
      get: { summary: "Détail ticket (catégorie, étudiant, technicien, appareil, pièces jointes, historique, messages, devis, rendez-vous, feedback) + timeline chronologique d'audit [{id,action,label FR,detail,actor,createdAt}]", parameters: idParam, responses: ok("Ticket + timeline") },
    },
    "/api/tickets/{id}/status": {
      patch: {
        summary: "Changer le statut (technicien/admin: workflow; étudiant: annuler avec motif / clôturer un résolu)",
        parameters: idParam,
        requestBody: jsonBody(
          { status: { type: "string", enum: ["NOUVEAU", "EN_COURS", "EN_ATTENTE_ETUDIANT", "EN_ATTENTE_APPROBATION", "RESOLU", "CLOTURE", "ANNULE"] }, note: s },
          ["status"],
        ),
        responses: ok("Ticket"),
      },
    },
    "/api/tickets/{id}/assign": {
      post: { summary: "Assigner un technicien (admin)", parameters: idParam, requestBody: jsonBody({ technicianId: i }, ["technicianId"]), responses: ok("Ticket") },
    },
    "/api/tickets/{id}/claim": {
      post: { summary: "Prendre en charge (technicien)", parameters: idParam, responses: ok("Ticket") },
    },
    "/api/tickets/{id}/messages": {
      get: { summary: "Messages du ticket (chronologique; étudiant propriétaire, technicien assigné/non assigné, admin)", parameters: idParam, responses: ok("[Message + auteur]") },
      post: { summary: "Envoyer un message (notification à l'autre partie + événement timeline)", parameters: idParam, requestBody: jsonBody({ body: s }, ["body"]), responses: created("Message") },
    },
    "/api/tickets/{id}/qr": {
      get: {
        summary: "Payload QR du ticket (étudiant propriétaire, technicien assigné, admin). Le mobile rend l'image QR localement.",
        parameters: idParam,
        responses: ok("{ ticketId, code, payload: 'smarttech://ticket/<code>', url: '/api/tickets/by-code/<code>', path }"),
      },
    },
    "/api/tickets/by-code/{code}": {
      get: {
        summary: "Ticket par code (scan QR; étudiant propriétaire, technicien assigné, admin; sinon 403, inconnu 404)",
        parameters: [{ name: "code", in: "path", required: true, schema: s }],
        responses: ok("Ticket + timeline"),
      },
    },
    "/api/tickets/{id}/attachments": {
      post: {
        summary: "Pièce jointe multipart (champ file, image/PDF, 5 Mo max)",
        parameters: idParam,
        requestBody: { content: { "multipart/form-data": { schema: { type: "object", properties: { file: { type: "string", format: "binary" } } } } } },
        responses: created("Métadonnées"),
      },
    },
    "/api/attachments/{id}/download": {
      get: { summary: "Télécharger une pièce jointe (autorisé uniquement)", parameters: idParam, responses: ok("Fichier") },
    },
    "/api/technicians": {
      get: { summary: "Techniciens avec charge (openTickets), spécialités, disponibilité", responses: ok("Liste") },
    },
    "/api/appointments": {
      get: { summary: "Mes rendez-vous selon le rôle", responses: ok("Liste (avec type)") },
      post: {
        summary: "Créer un rendez-vous (type DIAGNOSTIC_PHYSIQUE par défaut; double réservation technicien OU étudiant → 409)",
        requestBody: jsonBody(
          { ticketId: i, technicianId: i, studentId: i, startsAt: { type: "string", format: "date-time" }, endsAt: { type: "string", format: "date-time" }, type: { type: "string", enum: ["DIAGNOSTIC_PHYSIQUE", "REMPLACEMENT_PIECE", "VERIFICATION_POST_REPARATION"] }, note: s },
          ["technicianId", "startsAt", "endsAt"],
        ),
        responses: created("Rendez-vous"),
      },
    },
    "/api/appointments/availability": {
      get: {
        summary: "Créneaux libres d'un technicien un jour donné (?technicianId&date=YYYY-MM-DD): horaires 9h-12h, 14h-17h, pas d'1h, réservés exclus de freeSlots",
        parameters: [
          { name: "technicianId", in: "query", required: true, schema: i },
          { name: "date", in: "query", required: true, schema: { type: "string", example: "2026-12-22" } },
        ],
        responses: ok("{ technicianId, date, workingHours, slots[{startsAt,endsAt,available}], freeSlots[] }"),
      },
    },
    "/api/appointments/{id}": {
      patch: {
        summary: "Modifier un rendez-vous: statut, report (startsAt/endsAt, conflit → 409; report étudiant -> PENDING), type, note. Étudiant: annuler/reporter seulement.",
        parameters: idParam,
        requestBody: jsonBody({
          status: { type: "string", enum: ["PENDING", "CONFIRMED", "CANCELLED", "DONE"] },
          startsAt: { type: "string", format: "date-time" },
          endsAt: { type: "string", format: "date-time" },
          type: { type: "string", enum: ["DIAGNOSTIC_PHYSIQUE", "REMPLACEMENT_PIECE", "VERIFICATION_POST_REPARATION"] },
          note: s,
        }),
        responses: ok("Rendez-vous"),
      },
      delete: { summary: "Annuler un rendez-vous (statut CANCELLED, historique conservé)", parameters: idParam, responses: ok("Rendez-vous annulé") },
    },
    "/api/knowledge": {
      get: { summary: "Base de connaissances (étudiant: VALIDATED uniquement; tech/admin: tout + ?status). Chaque article porte helpfulCount/notHelpfulCount/helpfulRate.", responses: ok("Liste + stats feedback") },
      post: {
        summary: "Créer un article (tech/admin; validation réservée à l'admin)",
        requestBody: jsonBody({ title: s, categoryKind: s, keywords: s, description: s, steps: s, difficulty: s }, ["title", "categoryKind"]),
        responses: created("Article"),
      },
    },
    "/api/knowledge/{id}": {
      get: { summary: "Article + stats feedback (étudiant: VALIDATED uniquement)", parameters: idParam, responses: ok("Article + helpfulCount/notHelpfulCount/helpfulRate") },
      patch: { summary: "Modifier / valider un article (validation: admin)", parameters: idParam, responses: ok("Article + stats feedback") },
      delete: { summary: "Supprimer un article", parameters: idParam, responses: ok("{ ok }") },
    },
    "/api/knowledge/{id}/feedback": {
      post: {
        summary: "Vote utile/pas utile sur un article (upsert: un vote par utilisateur; alimente le classement du diagnostic)",
        parameters: idParam,
        requestBody: jsonBody({ helpful: b, comment: s }, ["helpful"]),
        responses: created("{ feedback, articleId, helpfulCount, notHelpfulCount, helpfulRate }"),
      },
    },
    "/api/ai/diagnosis": {
      post: {
        summary: "Diagnostic assisté: classification + solutions validées classées par probabilité estimée de réussite (honnête si aucun article), explication de confiance, sources, une question intelligente à la fois (arbre de décision)",
        requestBody: jsonBody({ problem: s }, ["problem"]),
        responses: created("{ session, classification, confidence, confidenceExplanation, article|null, solutions[{rank,articleId,title,slug,stepsList,successProbability,probabilityBasis,matchedKeywords,source,tried}], sources[{id,title,slug}], nextQuestion{id,text,options}|null, questions, steps, message, aiProvider }"),
      },
    },
    "/api/ai/diagnosis/history": {
      get: {
        summary: "Historique de mes diagnostics (étudiant): sessions récentes avec article, ticket, statut, classification, confiance, solutions essayées",
        responses: ok("[{ id, problem, status, classification, confidence, articleTitle, ticketId, ticketCode, triedCount, createdAt }]"),
      },
    },
    "/api/ai/diagnosis/{id}/answer": {
      post: {
        summary: "Répondre à la question en cours (questionId optionnel) / marquer résolu: recalcule classification, confiance expliquée, solutions classées et question suivante branchée sur la réponse",
        parameters: idParam,
        requestBody: jsonBody({ answer: s, resolved: b, questionId: s }, ["answer"]),
        responses: ok("{ session, classification, confidence, confidenceExplanation, article, solutions, sources, nextQuestion|null, questions, steps, message }"),
      },
    },
    "/api/ai/diagnosis/{id}/solution-result": {
      post: {
        summary: "Résultat de la solution essayée: RESOLVED clôt la session; FAILED passe à la solution validée suivante sans répéter les étapes déjà essayées (exhausted=true si plus aucune)",
        parameters: idParam,
        requestBody: jsonBody({ result: { type: "string", enum: ["RESOLVED", "FAILED"] } }, ["result"]),
        responses: ok("{ session, exhausted, article|null, solutions, sources, message }"),
      },
    },
    "/api/ai/diagnosis/{id}/escalate": {
      post: {
        summary: "Escalader en ticket avec rapport complet: explication de confiance, sources, réponses, solutions essayées avec étapes et résultat",
        parameters: idParam,
        requestBody: jsonBody({ title: s, categoryId: i, deviceId: i, severity: i, academicUrgency: i, studyImpact: i, hasAlternative: b }),
        responses: created("{ ticket + timeline }"),
      },
    },
    "/api/tickets/{id}/part-quotes": {
      post: {
        summary: "Devis pièce (tech/admin). Main-d'œuvre toujours 0 MAD; ticket → EN_ATTENTE_APPROBATION",
        parameters: idParam,
        requestBody: jsonBody({ partName: s, description: s, priceMad: n, isEstimate: b }, ["partName", "priceMad"]),
        responses: created("Devis + laborMad=0"),
      },
    },
    "/api/part-quotes/{id}/decision": {
      post: {
        summary: "Décision de l'étudiant propriétaire (ACCEPTED → EN_COURS, REFUSED → EN_ATTENTE_ETUDIANT)",
        parameters: idParam,
        requestBody: jsonBody({ decision: { type: "string", enum: ["ACCEPTED", "REFUSED"] } }, ["decision"]),
        responses: ok("Devis + ticketStatus"),
      },
    },
    "/api/tickets/{id}/repair": {
      post: {
        summary: "Enregistrer une réparation (partReplaced exige un devis ACCEPTED)",
        parameters: idParam,
        requestBody: jsonBody({ summary: s, partReplaced: s }, ["summary"]),
        responses: created("Réparation"),
      },
    },
    "/api/tickets/{id}/feedback": {
      post: {
        summary: "Feedback étudiant (ticket RESOLU/CLOTURE)",
        parameters: idParam,
        requestBody: jsonBody({ rating: i, comment: s }, ["rating"]),
        responses: created("Feedback"),
      },
    },
    "/api/notifications": {
      get: {
        summary: "Historique de mes notifications trié non lues > priorité HIGH/NORMAL/LOW > récence (?unread=1 pour les non lues) + unreadCount",
        parameters: [{ name: "unread", in: "query", required: false, schema: { type: "string", enum: ["1"] } }],
        responses: ok("{ notifications[{...,priority}], unreadCount }"),
      },
    },
    "/api/notifications/unread-count": {
      get: { summary: "Nombre de notifications non lues", responses: ok("{ unreadCount }") },
    },
    "/api/notifications/read-all": { patch: { summary: "Tout marquer comme lu", responses: ok("{ ok }") } },
    "/api/notifications/{id}/read": {
      patch: { summary: "Marquer comme lue", parameters: idParam, responses: ok("Notification") },
    },
    "/api/dashboard": {
      get: {
        summary: "Tableau de bord décisionnel selon le rôle. Étudiant: ticketStatusCounts, nextAppointment, repairHistory, healthAlerts (score+alertes par appareil), importantNotifications. Technicien: urgentTickets, overdueTickets, todayPlanning, workloadDetail, performance{resolvedCount,avgResolutionHours,satisfactionAvg}. Admin: performance globale, slaCompliancePercent, technicianWorkload, statsByCategory. Champs historiques conservés.",
        responses: ok("Agrégats selon le rôle"),
      },
    },
    "/api/admin/users": {
      get: { summary: "Utilisateurs (admin)", responses: ok("Liste") },
      post: {
        summary: "Créer un utilisateur, y compris TECHNICIAN/ADMIN (admin)",
        requestBody: jsonBody({ email: s, password: s, firstName: s, lastName: s, role: s, specialties: s }, ["email", "password", "firstName", "lastName"]),
        responses: created("User"),
      },
    },
    "/api/admin/users/{id}": {
      patch: { summary: "Changer rôle / activation (admin)", parameters: idParam, requestBody: jsonBody({ role: s, isActive: b }), responses: ok("User") },
    },
    "/api/admin/priority-rules": {
      get: { summary: "Poids de priorité + SLA (admin)", responses: ok("Règle") },
      patch: {
        summary: "Mettre à jour poids / SLA (admin)",
        requestBody: jsonBody({
          academicUrgency: n, studyImpact: n, severity: n, noAlternative: n, academicLevel: n,
          slaHoursCritical: i, slaHoursHigh: i, slaHoursMedium: i, slaHoursLow: i,
        }),
        responses: ok("Règle"),
      },
    },
    "/api/admin/satisfaction": {
      get: {
        summary: "Satisfaction: moyenne, distribution 1-5, par technicien, commentaires récents. Admin: tous (?technicianId=); technicien: ses tickets (?mine, périmètre forcé); étudiant: 403.",
        responses: ok("{ scope, averageRating, count, distribution, byTechnician[], recentComments[] }"),
      },
    },
    "/api/export/tickets.csv": {
      get: {
        summary: "Export CSV des tickets (admin: tous; technicien: assignés; étudiant: les siens). UTF-8 BOM pour Excel.",
        responses: { "200": { description: "text/csv", content: { "text/csv": {} } } },
      },
    },
    "/api/export/users.csv": {
      get: {
        summary: "Export CSV des utilisateurs (admin uniquement, sans mot de passe ni secret 2FA). UTF-8 BOM.",
        responses: { "200": { description: "text/csv", content: { "text/csv": {} } } },
      },
    },
    "/api/search": {
      get: {
        summary: "Recherche avancée groupée (?q=&type=tickets|users|knowledge), périmètre selon le rôle: étudiant = ses tickets + articles validés (pas d'utilisateurs); technicien/admin plus large.",
        parameters: [
          { name: "q", in: "query", required: true, schema: s },
          { name: "type", in: "query", required: false, schema: { type: "string", enum: ["tickets", "users", "knowledge"] } },
        ],
        responses: ok("{ query, results{tickets,users,knowledge}, counts }"),
      },
    },
    "/api/incidents": {
      get: { summary: "Incidents collectifs: candidats détectés + groupes persistés (tech/admin)", responses: ok("{ candidates, groups }") },
    },
    "/api/incidents/detect": {
      post: { summary: "Créer les groupes PROPOSED détectés (tech/admin)", responses: created("{ created, candidates }") },
    },
    "/api/incidents/{id}": {
      get: { summary: "Détail d'un incident (étudiant: compteurs; tech/admin: liste des concernés)", parameters: idParam, responses: ok("Groupe + affectedCount") },
      patch: {
        summary: "Valider / résoudre un groupe (tech/admin); les étudiants concernés sont notifiés",
        parameters: idParam,
        requestBody: jsonBody({ status: { type: "string", enum: ["PROPOSED", "VALIDATED", "RESOLVED"] } }, ["status"]),
        responses: ok("Groupe"),
      },
    },
    "/api/ai/ocr": {
      post: {
        summary: "Analyser une capture d'écran (multipart file + problem optionnel): OCR local, classification, solutions validées classées, explication de confiance, sources, question suivante, pré-remplissage ticket. Échec OCR explicite, jamais inventé.",
        responses: ok("{ ocr{status,text,confidence,message}, classification, confidence, confidenceExplanation, article|null, solutions, sources, nextQuestion, ticketPrefill }"),
      },
    },
    "/api/ai/diagnosis/screenshot": {
      post: {
        summary: "Diagnostic depuis une capture d'écran (multipart): OCR + session de diagnostic avec solutions classées persistées",
        responses: created("{ session, steps, ocr, classification, confidence, confidenceExplanation, article|null, solutions, sources, nextQuestion, questions, ticketPrefill, aiProvider }"),
      },
    },
    "/api/incidents/available": {
      get: { summary: "Incidents collectifs ouverts joignables (étudiant)", responses: ok("Groupes + affectedCount + joinedByMe") },
    },
    "/api/incidents/mine": {
      get: { summary: "Incidents où je suis concerné (ticket ou « moi aussi »)", responses: ok("Groupes") },
    },
    "/api/incidents/{id}/join": {
      post: {
        summary: "« Moi aussi, je suis concerné » (étudiant): lien léger, pas de ticket en double; 409 si déjà compté",
        parameters: idParam,
        requestBody: jsonBody({ note: s }),
        responses: created("Groupe mis à jour"),
      },
      delete: { summary: "Quitter l'incident (étudiant)", parameters: idParam, responses: ok("Groupe mis à jour") },
    },
    "/api/devices/{id}/health": {
      get: { summary: "Historique santé du PC + dernier score + tendance (propriétaire/admin); chaque snapshot porte metrics[{key,label,value,unit,status,source,sourceLabel}] et metricSources", parameters: idParam, responses: ok("{ latest{...,metrics,metricSources}, trend, history[{...,metrics}] }") },
      post: {
        summary: "Contrôle de santé avec consentement explicite (consent=true). cpuUsagePercent optionnel. metricSources par métrique (cpu|ram|disk|battery|temperature|windowsUpdate: DETECTED|MANUAL|UNAVAILABLE) validé côté serveur: sans valeur = UNAVAILABLE, valeur sans source = MANUAL, jamais inventé.",
        parameters: idParam,
        requestBody: jsonBody({
          consent: b, cpuUsagePercent: i, storageTotalGb: n, storageFreeGb: n, ramTotalGb: n, ramUsedGb: n,
          batteryHealthPercent: i, batteryCycles: i, temperatureC: n,
          osUpdateStatus: { type: "string", enum: ["UP_TO_DATE", "UPDATE_AVAILABLE", "OUTDATED", "UNKNOWN"] },
          source: s,
          metricSources: {
            type: "object",
            properties: {
              cpu: s, ram: s, disk: s, battery: s, temperature: s, windowsUpdate: s,
            },
            description: "DETECTED | MANUAL | UNAVAILABLE par métrique",
          },
        }, ["consent"]),
        responses: created("Snapshot + score + label + warnings + recommendations + metrics + metricSources"),
      },
    },
    "/api/tickets/{id}/report.pdf": {
      get: {
        summary: "Rapport de réparation PDF (ticket RESOLU/CLOTURE; étudiant propriétaire, technicien assigné ou admin). Main-d'œuvre 0 MAD.",
        parameters: idParam,
        responses: { "200": { description: "application/pdf", content: { "application/pdf": {} } } },
      },
    },
    "/api/remote-sessions": {
      post: {
        summary: "Demander une assistance à distance (technicien; consentement étudiant requis)",
        requestBody: jsonBody({ ticketId: i }, ["ticketId"]),
        responses: created("Session REQUESTED"),
      },
    },
    "/api/remote-sessions/{id}/consent": {
      post: { summary: "Consentement explicite de l'étudiant", parameters: idParam, requestBody: jsonBody({ consent: b }, ["consent"]), responses: ok("Session") },
    },
    "/api/remote-sessions/{id}/end": {
      post: { summary: "Terminer la session avec rapport", parameters: idParam, requestBody: jsonBody({ report: s }), responses: ok("Session") },
    },
  },
};
