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

[▶ Voir la démo complète (enregistrement réel)](docs/demo.mp4) —
parcours complet au rythme calme : étudiant (logiciel ou matériel avec
exemples, assistant IA, demandes), technicien (aujourd'hui, scan QR, file
priorisée), administrateur (graphiques, assignation, utilisateurs par rôle),
déconnexion pour chaque rôle. Design final vert profond
`#0B3D2E` / rose vif `#D81B6A` sur fond pâle `#EEF6F1`.

## Captures d'écran

Design approuvé : vert profond `#0B3D2E`, rose vif `#D81B6A`, fond pâle
`#EEF6F1` — interface simplifiée : 3 entrées de navigation par rôle, une
action principale claire par écran, langage simple (« demande » plutôt que
« ticket »), déconnexion visible dans le compte de chaque rôle.

### Étudiant

[▶ Vidéo de l'espace étudiant (enregistrement réel)](docs/videos/01-student.mp4)
— logiciel ou matériel avec exemples, assistant IA (problème simple : les
étapes tout de suite ; problème fréquent : la solution commune ; sinon le
ticket est créé depuis la conversation), mes demandes, déconnexion.

| | |
|---|---|
| ![Accueil étudiant](docs/screenshots/student/01-home.png) | ![Logiciel ou matériel](docs/screenshots/student/02-software-or-hardware.png) |
| *Accueil : un bouton pour commencer, ou l'assistant IA* | *Étape 1 : logiciel ou matériel, avec exemples* |
| ![Exemples logiciels](docs/screenshots/student/03-software-examples.png) | ![Assistant IA](docs/screenshots/student/04-chatbot.png) |
| *Étape 2 : touchez l'exemple le plus proche (ou photo / description)* | *Assistant IA : étapes immédiates pour les problèmes simples* |
| ![Mes demandes](docs/screenshots/student/05-requests.png) | ![Compte étudiant](docs/screenshots/student/06-account-logout.png) |
| *Mes demandes en langage simple* | *Compte et déconnexion* |

### Technicien

[▶ Vidéo de l'espace technicien (enregistrement réel)](docs/videos/02-technician.mp4)
— aujourd'hui (urgent / en retard), scan du QR de la demande pour vérifier
date et problème, file priorisée, déconnexion.

| | |
|---|---|
| ![Aujourd'hui technicien](docs/screenshots/technician/01-today-scan.png) | ![File technicien](docs/screenshots/technician/02-queue.png) |
| *Aujourd'hui : urgent, retard, scan QR* | *File triée par priorité et délai* |
| ![Compte technicien](docs/screenshots/technician/03-account-logout.png) | |
| *Compte et déconnexion* | |

### Administrateur

[▶ Vidéo de l'espace administrateur (enregistrement réel)](docs/videos/03-admin.mp4)
— tableau de bord avec graphiques, assignation d'un technicien à chaque
étudiant, utilisateurs par rôle, déconnexion. Exports PDF/CSV organisés et
imprimables avec le logo EMSI.

| | |
|---|---|
| ![Tableau de bord admin](docs/screenshots/admin/01-dashboard-charts.png) | ![Graphiques admin](docs/screenshots/admin/02-dashboard-more.png) |
| *Tableau de bord : chiffres et graphiques* | *Logiciel / matériel, charge par technicien* |
| ![Demandes admin](docs/screenshots/admin/03-tickets-assign.png) | ![Utilisateurs admin](docs/screenshots/admin/05-users-by-role.png) |
| *Demandes : assigner un technicien* | *Utilisateurs classés par rôle* |
| ![Compte admin](docs/screenshots/admin/04-account-logout.png) | |
| *Compte et déconnexion* | |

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
- **Design system** : palette approuvée 60/30/10 — fond pâle `#EEF6F1`
  (60 %), vert profond `#0B3D2E` (30 %), rose vif `#D81B6A` en accent
  seulement (10 %) — interface épurée, une action principale par écran,
  mode sombre dérivé, squelettes de chargement, états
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

## Lancer le projet (commandes terminal)

### Prérequis

- **Node.js 20 ou plus** (développé et testé avec Node 24) et npm.
- Git. Aucun MySQL requis en développement : SQLite suffit.

### 1. Cloner et installer

```bash
git clone https://github.com/achraffahmi26-rgb/smarttech-assist.git
cd smarttech-assist
```

### 2. Backend (terminal 1) — http://localhost:4000

```bash
cd backend
npm install
cp .env.example .env  # configuration locale SQLite (Windows PowerShell : Copy-Item .env.example .env)
npm run db:generate   # client Prisma (schéma SQLite de développement)
npm run db:push       # crée les tables dans la base SQLite locale
npm run db:seed       # données de démonstration + comptes démo ci-dessous
npm run dev           # API sur http://localhost:4000 — Swagger : http://localhost:4000/api/docs
```

Vérification rapide : `curl http://localhost:4000/api/health` doit répondre
`{"status":"ok",...}`. Arrêt : `Ctrl+C` dans le terminal.

### 3. Mobile / web (terminal 2)

```bash
cd mobile
npm install
EXPO_PUBLIC_API_URL=http://localhost:4000 npx expo start        # Expo Go (QR code)
EXPO_PUBLIC_API_URL=http://localhost:4000 npx expo start --web  # navigateur
```

- **Téléphone physique (même Wi-Fi)** : remplacez `localhost` par l'IP LAN
  de la machine qui héberge le backend, par exemple
  `EXPO_PUBLIC_API_URL=http://192.168.1.10:4000 npx expo start`.
- **Windows PowerShell** : la variable se définit ainsi avant la commande :

```powershell
$env:EXPO_PUBLIC_API_URL="http://localhost:4000"
npx expo start
```

- **Tunnel** (réseaux différents) : exposez le backend
  (ex. `npx localtunnel --port 4000`), puis
  `EXPO_PUBLIC_API_URL=https://VOTRE-TUNNEL-BACKEND npx expo start --tunnel`.

Arrêt : `Ctrl+C` dans chaque terminal.

> **« Erreur serveur » à la connexion ?** Vérifiez d'abord
> `http://localhost:4000/api/health` : s'il répond `{"status":"ok"}`,
> le backend tourne — relancez alors le mobile avec
> `EXPO_PUBLIC_API_URL` défini **avant** `npx expo start`, dans le même
> terminal (sur le web local, l'app vise `http://localhost:4000` par
> défaut). Si le port 4000 est déjà pris (`EADDRINUSE`), un backend
> tourne déjà : ne le relancez pas. Aucun XAMPP/MySQL n'est requis en
> local : la base de développement est SQLite.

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
