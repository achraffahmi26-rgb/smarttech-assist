# SmartTech Assist

Application mobile intelligente de support informatique pour les étudiants de
l'EMSI, dédiée aux problèmes de leur **PC personnel**. Trois espaces —
Étudiant, Technicien, Administrateur — diagnostic IA guidé à partir d'une base
de connaissances validée, tickets priorisés automatiquement, rendez-vous,
devis de pièces et suivi complet des réparations.

> **Règle métier fondamentale** : le diagnostic, le support logiciel et la
> main-d'œuvre sont **gratuits**. L'étudiant ne paie que le prix d'une pièce
> de remplacement, après présentation d'un devis et accord explicite. Aucune
> pièce n'est remplacée sans son approbation.

## Vidéo de démonstration

[▶ Voir la démo complète (78 secondes)](docs/demo.mp4) — parcours étudiant
(connexion, diagnostic IA, capture d'écran OCR, ticket priorisé, devis,
rendez-vous, santé du PC), espace technicien et tableau de bord administrateur.

## Captures d'écran

| | |
|---|---|
| ![Connexion](docs/screenshots/01-login.jpg) | ![Accueil étudiant](docs/screenshots/02-student-home.jpg) |
| *Connexion et comptes de démonstration* | *Accueil étudiant : recherche, diagnostic IA, accès rapides* |
| ![Mes tickets](docs/screenshots/03-student-tickets.jpg) | ![Détail ticket](docs/screenshots/04-ticket-detail.jpg) |
| *Mes tickets avec statuts clairs* | *Détail : prochaine étape, priorité expliquée, messages* |
| ![Assistant IA](docs/screenshots/05-ai-diagnosis.jpg) | ![Devis pièce](docs/screenshots/13-quote-approval.jpg) |
| *Diagnostic IA : étapes validées, questions guidées* | *Devis pièce : main-d'œuvre 0 MAD, accord explicite* |
| ![Rendez-vous](docs/screenshots/06-appointments.jpg) | ![Centre d'aide](docs/screenshots/07-help-center.jpg) |
| *Rendez-vous : créneaux disponibles* | *Centre d'aide : articles validés et FAQ* |
| ![Profil étudiant](docs/screenshots/08-student-profile.jpg) | ![Tableau de bord technicien](docs/screenshots/09-technician-dashboard.jpg) |
| *Profil, Mon PC, préférences* | *Espace technicien : urgences et retards* |
| ![File technicien](docs/screenshots/10-technician-queue.jpg) | ![Vue d'ensemble admin](docs/screenshots/11-admin-dashboard.jpg) |
| *File triée par priorité et délai SLA* | *Admin : KPI, statuts, volume, charge* |
| ![Incidents similaires](docs/screenshots/12-admin-incidents.jpg) | ![Diagnostic par capture](docs/screenshots/14-screenshot-diagnosis.jpg) |
| *Incidents similaires regroupés* | *Diagnostic par capture : texte lu par OCR, source validée* |
| ![Moi aussi](docs/screenshots/15-incident-moi-aussi.jpg) | ![Santé du PC](docs/screenshots/16-pc-health.jpg) |
| *« Moi aussi, je suis concerné » sans ticket en double* | *Santé du PC : score, tendance, source des mesures* |
| ![Rapport PDF](docs/screenshots/17-pdf-report.jpg) | ![Aperçu PDF](docs/screenshots/18-pdf-report-preview.jpg) |
| *Ticket résolu : téléchargement du rapport PDF* | *Rapport de réparation PDF (main-d'œuvre 0 MAD)* |
| ![Tableau de bord étudiant](docs/screenshots/19-student-dashboard.jpg) | ![Diagnostic classé](docs/screenshots/20-diagnostic-ranked.jpg) |
| *Décisions étudiant : statuts, prochaine intervention, santé, notifications* | *Diagnostic multi-étapes : « Ça n'a pas marché » → solution suivante* |
| ![Santé du PC dashboard](docs/screenshots/21-pc-health-dashboard.jpg) | ![Chronologie ticket](docs/screenshots/22-ticket-timeline.jpg) |
| *Santé du PC : CPU/RAM/disque/batterie/température/Windows, source par mesure* | *Chronologie du ticket : qui a fait quoi, quand* |
| ![Tableau de bord technicien](docs/screenshots/23-technician-dashboard.jpg) | ![Notifications intelligentes](docs/screenshots/24-notifications.jpg) |
| *Décisions technicien : urgents, retards SLA, planning, charge, performance* | *Notifications priorisées, non-lues, historique* |
| ![Rendez-vous intelligents](docs/screenshots/25-appointments.jpg) | ![Devis et chat ticket](docs/screenshots/26-ticket-qr-chat.jpg) |
| *Rendez-vous : types, disponibilités, déplacement/annulation* | *Devis explicite, chat étudiant-technicien, chronologie* |
| ![Mode sombre](docs/screenshots/27-dark-mode.jpg) | ![Admin bureau](docs/screenshots/28-admin-desktop.jpg) |
| *Mode sombre dérivé de la palette approuvée* | *Admin bureau : KPI, SLA, satisfaction, catégories, charge* |

## Fonctionnalités

### Étudiant
- Inscription, connexion, profil, fiche PC personnelle facultative
  (marque, modèle, CPU, RAM, stockage, OS) avec historique de réparation.
- Création et suivi de tickets (catégorie, gravité, urgence académique,
  impact, alternative, échéance, capture d'écran jointe), statuts en langage
  clair, messages avec le technicien, annulation motivée, évaluation.
- **Assistant IA** conversationnel **multi-étapes** : classification logiciel /
  matériel / connectivité, **une question intelligente à la fois** (arbre de
  décision selon le type de problème et les réponses), étapes issues
  uniquement d'articles **validés**, **score de confiance avec explication**
  (mots-clés, signaux de catégorie, réponses), **sources techniques
  affichées** sur chaque suggestion, **solutions classées par probabilité de
  réussite estimée** (estimation étiquetée, base affichée : correspondance,
  cohérence de catégorie, résultats passés), dictée vocale si supportée.
  **Chaîne de repli** : « Ça n'a pas marché » passe automatiquement à la
  solution suivante **sans répéter les étapes déjà essayées** ; solutions
  épuisées → escalade technicien avec rapport complet (réponses, sources,
  solutions essayées et leurs étapes). **Historique des diagnostics** :
  sessions passées, résultats et tickets liés.
- **Diagnostic par capture d'écran** : l'étudiant joint une capture/photo
  d'erreur (assistant IA ou création de ticket), le serveur en lit le texte
  par **OCR local (tesseract.js)**, affiche le texte extrait et sa confiance,
  classe le problème, cherche une solution validée et pré-remplit le ticket.
  Si la capture est illisible, l'application le dit clairement et retombe sur
  la description manuelle — elle n'invente jamais le contenu de l'image.
- **« Moi aussi, je suis concerné »** (أنا متضرر حتى أنا) : quand un incident
  collectif est détecté, l'étudiant se signale en un geste au lieu de créer un
  ticket en double. Compteur d'étudiants concernés, notifications à chaque
  mise à jour/résolution, possibilité de quitter le groupe.
- **Santé du PC** (optionnel, avec consentement explicite) : **dashboard de
  mesures** — utilisation CPU, RAM, disque, santé batterie, température,
  Windows Update — score 0–100, avertissements en langage simple,
  recommandations, historique et tendance. **Chaque mesure affiche sa
  source** : détectée (uniquement ce que l'appareil/navigateur expose
  réellement), saisie manuelle, ou **« Non disponible »**. Température,
  santé batterie et Windows Update ne sont jamais affichés sans valeur
  réelle ou saisie manuelle étiquetée ; aucune valeur d'exemple n'est
  présentée comme une mesure. Aucun fichier personnel ni mot de passe
  n'est collecté.
- **Rapport de réparation PDF** téléchargeable depuis le ticket résolu :
  diagnostic, interventions, pièce remplacée, prix de la pièce,
  main-d'œuvre 0 MAD, accord de l'étudiant, dates, technicien, évaluation.
- Rendez-vous sur créneaux disponibles, notifications in-app, centre d'aide
  recherchable, acceptation/refus de devis de pièce.
- **Tableau de bord de décision** : résumé des statuts, prochaine
  intervention, historique de réparations, alertes santé du PC,
  notifications importantes.
- **Chronologie du ticket** : demande enregistrée, problème identifié,
  diagnostic, technicien assigné, prise en charge, devis envoyé (pièce ·
  main-d'œuvre 0 MAD), acceptation explicite, réparation, rapport PDF —
  chaque événement avec acteur et date/heure.

### Technicien
- **Tableau de bord de décision** : tickets urgents, retards SLA, planning
  du jour, charge de travail, performance personnelle (résolus, résolution
  moyenne, satisfaction).
- File de tickets triée par score de priorité et SLA, filtres
  (non assignés / mes tickets / urgents / en retard), recherche.
- Prise en charge, statuts, notes/messages, rapport de diagnostic IA,
  devis de pièce, enregistrement de réparation (bloqué sans devis accepté),
  demande d'assistance à distance avec consentement, planning,
  contribution à la base de connaissances.
- Incidents collectifs : nombre d'étudiants concernés, liste des concernés
  (« moi aussi » inclus), confirmation/résolution du groupe avec notification
  automatique de tous les étudiants concernés.

### Administrateur
- KPI (tickets ouverts, résolution moyenne, résolution IA %, satisfaction,
  SLA respecté %), graphiques statuts/volume/catégories/charge.
- Utilisateurs et rôles, catégories, pondérations de priorité et délais SLA
  configurables, supervision de la base de connaissances, incidents similaires.

### Système
- **Priorité automatique 0–100** : urgence académique 30 %, impact études
  25 %, gravité 20 %, absence d'alternative 15 %, niveau académique 10 %,
  avec justification lisible et délais SLA par niveau.
- **Affectation intelligente** : spécialité, disponibilité, charge de travail.
- **Incidents similaires** : même catégorie + mots-clés partagés sous 72 h,
  groupes persistés, adhésion « moi aussi » sans ticket en double
  (double adhésion refusée, sortie possible), notifications aux concernés.
- **OCR local** (tesseract.js, modèle anglais téléchargé une fois puis mis en
  cache dans `uploads/ocr-cache`) : aucun service externe d'IA/OCR, aucune
  clé. Désactivable par `OCR_DISABLED=1` ; en cas d'échec, repli honnête sur
  la description manuelle.
- **Diagnostic Gemini optionnel** : si `GEMINI_API_KEY` est défini côté
  serveur (jamais commité, jamais envoyé au client), Gemini reformule le
  diagnostic et pose des questions de suivi en s'appuyant **uniquement**
  sur les articles validés de la base de connaissances ; les étapes
  affichées viennent toujours de l'article validé. Sans clé, ou en cas
  d'erreur/timeout/réponse non fondée, repli automatique et honnête sur
  le diagnostic par règles. Modèle configurable par `GEMINI_MODEL`.
- **Rapport PDF** généré côté serveur (pdfkit), accès réservé à l'étudiant
  propriétaire, au technicien assigné et à l'admin, uniquement après
  résolution.
- **Notifications intelligentes** événementielles (ticket créé, technicien
  assigné, devis à approuver, rendez-vous confirmé, réparation terminée /
  PC prêt, incident collectif résolu) avec **priorité** haute/normale/basse,
  état non-lu, historique, marquer lu (une ou toutes) et compteur. Interface
  FCM documentée dans `docs/NOTIFICATIONS.md` (push réel nécessite des
  identifiants Firebase, non fournis).
- **Rendez-vous intelligents** : calendrier, disponibilités réelles du
  technicien, types (diagnostic physique, remplacement de pièce,
  vérification post-réparation), réservation/déplacement/annulation,
  **double réservation refusée** (technicien et étudiant).
- **QR par ticket** (affichage + scan caméra ou saisie du code, accès
  autorisé uniquement), **chat étudiant-technicien** dans le ticket,
  **analytique de satisfaction** (moyenne, distribution, par technicien),
  **feedback base de connaissances** (« cette solution m'a aidé ») intégré
  au classement du diagnostic, **export CSV** tickets/utilisateurs
  (périmètre par rôle, anti-injection de formule), **recherche avancée**
  tickets/utilisateurs/connaissances.
- **Design system** : mode clair approuvé inchangé + **mode sombre** dérivé
  (bleu nuit/perle/turquoise), squelettes de chargement, états
  vide/erreur soignés, responsive téléphone/bureau, micro-interactions,
  expériences par rôle (étudiant simple, technicien rapide, admin analytique).
- **Multilingue FR/AR/EN** sur les chaînes cœur de l'interface (navigation,
  accueil, statuts, notifications, rendez-vous, profil) ; le contenu long
  reste dans la langue du serveur, RTL natif complet après redémarrage.
- **Sécurité/qualité** : **2FA TOTP optionnelle** par utilisateur, rate
  limiting API/auth, gestion d'erreurs centralisée, journalisation sans
  secrets, index base de données, transactions devis/réparation, validation
  Zod unifiée, script de **sauvegarde base** (`scripts/backup-db.sh`,
  `docs/BACKUP.md`), cache hors-ligne web et session expirée propre.
  Limites honnêtes : secret TOTP stocké en base sans chiffrement au repos,
  rate-limit en mémoire par instance, caméra QR en Expo Go/web (plugin
  configuré pour build de développement), pas de push FCM réel sans
  identifiants, pas de déploiement production (usage local).
- Assistance à distance : demande + consentement explicite et révocable +
  compte rendu (pas de partage d'écran intégré).

Hors périmètre (conforme au cahier des charges révisé) : inventaire des
équipements de l'école, QR codes d'inventaire, prêt de matériel institutionnel,
géolocalisation des PC personnels, facturation du diagnostic ou de la
main-d'œuvre.

## Architecture

```
smarttech-assist/
├── mobile/     Expo + React Native + TypeScript (TanStack Query, Zustand, Lucide, Inter)
├── backend/    Node.js + Express + TypeScript, Prisma, JWT, bcrypt, Swagger/OpenAPI
│   └── prisma/ schema.prisma (MySQL 8) · schema.dev.prisma (SQLite dev) · seed.ts
├── docs/       UX-DESIGN.md · DESIGN-RESEARCH.md · screenshots/
├── docker-compose.yml   MySQL 8 + backend
└── .github/workflows/ci.yml
```

L'assistant IA est un moteur de **recherche guidée sur la base validée**
(classification par mots-clés + correspondance d'articles), sans clé d'IA
externe : il n'invente aucune solution, affiche sa source et son incertitude,
et escalade vers un technicien avec le contexte complet.

## Démarrage rapide (développement local, SQLite)

```bash
# Backend
cd backend
npm install
npm run db:generate && npm run db:push && npm run db:seed
npm run dev            # http://localhost:4000 — docs Swagger sur /api/docs

# Mobile (autre terminal)
cd mobile
npm install
EXPO_PUBLIC_API_URL=http://localhost:4000 npx expo start        # Expo Go
EXPO_PUBLIC_API_URL=http://localhost:4000 npx expo start --web  # navigateur
```

Sur téléphone physique, remplacez `localhost` par l'IP LAN de la machine qui
héberge le backend.

## Web public (PWA) + Expo Go

### Version web / PWA (iPhone : « Ajouter à l'écran d'accueil »)

Le dépôt est prêt à déployer sur Vercel (`vercel.json` +
`scripts/build-vercel.sh` + `api/index.js`) : l'export web Expo (avec
`manifest.json`, icônes et métas Apple, donc installable sur l'écran
d'accueil iOS comme une app) est servi en statique, et le backend Express
tourne en fonction serverless sur `/api/*` avec une base SQLite de
démonstration **éphémère** (seedée au build, copiée dans `/tmp` à chaque
démarrage à froid : les données de démo se réinitialisent). Sans
`GEMINI_API_KEY` dans l'environnement d'hébergement, le diagnostic reste
en mode règles (repli honnête). Déploiement : importer le dépôt dans
Vercel (aucune variable requise pour la démo ; `JWT_SECRET` et
`GEMINI_API_KEY` optionnels, côté serveur uniquement).

### Expo Go (test sur téléphone, sans build natif)

1. Installez **Expo Go** (App Store / Google Play).
2. Démarrez le backend (ci-dessus), puis exposez-le au téléphone :
   même Wi-Fi → IP LAN ; sinon un tunnel (ex. `npx localtunnel --port 4000`).
3. Lancez Metro en tunnel avec l'URL publique du backend :

```bash
cd mobile
EXPO_PUBLIC_API_URL=https://VOTRE-TUNNEL-BACKEND npx expo start --tunnel
```

4. Scannez le QR code affiché avec l'appareil photo (iOS) ou Expo Go
   (Android). La session tunnel est temporaire : elle vit tant que la
   commande tourne.

`mobile/eas.json` contient les profils EAS (development/preview/
production). Pour EAS Update / builds cloud : `npx eas login` (compte Expo
personnel), puis `npx eas init` pour lier le projet, et remplacez
`REPLACE_WITH_YOUR_API_DOMAIN` par le domaine réel de l'API.

### Comptes de démonstration (seed local uniquement)

| Rôle | E-mail | Mot de passe |
|---|---|---|
| Administrateur | `admin@smarttech.local` | `Admin123!` |
| Technicien | `tech@smarttech.local` | `Tech123!` |
| Étudiant | `student@smarttech.local` | `Student123!` |

Ces comptes n'existent qu'après le seed de développement ; il n'y a aucun
compte par défaut en production.

## Production (MySQL 8)

```bash
docker compose up -d   # MySQL 8 + backend sur :4000
```

Ou manuellement : définissez `DATABASE_URL=mysql://…` et `JWT_SECRET` dans
`backend/.env` (voir `backend/.env.example`), puis
`npm run db:generate:mysql && npm run db:push:mysql && npm run build && npm start`.

## Tests

```bash
cd backend && npm run typecheck && npm test   # 70 tests : priorité, diagnostic, Gemini, OCR, incidents, santé PC, PDF, chronologie, tableaux de bord, notifications, rendez-vous, QR, satisfaction, CSV, recherche, 2FA, API
cd mobile && npx tsc --noEmit && npx expo export --platform web
```

La CI GitHub Actions exécute typecheck + tests backend et typecheck mobile.

## Documentation

- [Conception UX](docs/UX-DESIGN.md) — personas, parcours, architecture
  d'information, écrans par rôle, design system, responsive, checklist.
- [Recherche design](docs/DESIGN-RESEARCH.md) — références et forme retenue.
- API : Swagger UI sur `/api/docs`, OpenAPI JSON sur `/api/openapi.json`.
