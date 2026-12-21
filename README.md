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
| ![Incidents similaires](docs/screenshots/12-admin-incidents.jpg) | |
| *Incidents similaires regroupés* | |

## Fonctionnalités

### Étudiant
- Inscription, connexion, profil, fiche PC personnelle facultative
  (marque, modèle, CPU, RAM, stockage, OS) avec historique de réparation.
- Création et suivi de tickets (catégorie, gravité, urgence académique,
  impact, alternative, échéance, capture d'écran jointe), statuts en langage
  clair, messages avec le technicien, annulation motivée, évaluation.
- **Assistant IA** conversationnel : classification logiciel / matériel /
  connectivité, questions guidées, étapes issues uniquement d'articles
  **validés**, source et confiance affichées, dictée vocale si supportée,
  capture d'écran jointe, escalade en ticket avec rapport de diagnostic.
- Rendez-vous sur créneaux disponibles, notifications in-app, centre d'aide
  recherchable, acceptation/refus de devis de pièce.

### Technicien
- File de tickets triée par score de priorité et SLA, filtres
  (non assignés / mes tickets / urgents / en retard), recherche.
- Prise en charge, statuts, notes/messages, rapport de diagnostic IA,
  devis de pièce, enregistrement de réparation (bloqué sans devis accepté),
  demande d'assistance à distance avec consentement, planning,
  contribution à la base de connaissances.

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
- **Incidents similaires** : même catégorie + mots-clés partagés sous 72 h.
- Notifications in-app à chaque événement ; interface FCM documentée
  (push réel nécessite des identifiants Firebase, non fournis).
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
cd backend && npm run typecheck && npm test   # 22 tests : priorité, diagnostic, API
cd mobile && npx tsc --noEmit && npx expo export --platform web
```

La CI GitHub Actions exécute typecheck + tests backend et typecheck mobile.

## Documentation

- [Conception UX](docs/UX-DESIGN.md) — personas, parcours, architecture
  d'information, écrans par rôle, design system, responsive, checklist.
- [Recherche design](docs/DESIGN-RESEARCH.md) — références et forme retenue.
- API : Swagger UI sur `/api/docs`, OpenAPI JSON sur `/api/openapi.json`.
