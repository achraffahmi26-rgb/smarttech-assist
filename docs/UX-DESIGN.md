# SmartTech Assist — UX Design Document

UX first, UI second. This document describes the experience design of the
SmartTech Assist mobile app (Expo / React Native, French UI) for EMSI students'
personal-PC support. High-fidelity results are shown as screenshots in the root
README.

## 1. Personas

### Yasmine — Étudiante (primary)
- 3rd year IIR student, laptop is her only computer; a breakdown before a TP or
  exam is a crisis.
- Not a hardware expert; describes symptoms ("écran noir", "Wi-Fi coupé"), not
  causes.
- Needs: fast help, clear status, zero surprise costs. Software help and labor
  are free; she only pays for a replacement part after approving a quote.
- Phone-first, often on campus Wi-Fi.

### Karim — Technicien support
- Handles dozens of tickets; needs triage speed: priority, classification,
  diagnostic context, attachments, history — without asking the student twice.
- Proposes part quotes, tracks approvals, records repairs.
- Needs: dense but scannable lists, search/filter, one-tap status changes.

### Salma — Administratrice
- Oversees users, technicians, categories, knowledge base, SLA and satisfaction.
- Needs: volumes, overdue tickets, workload balance, recurring incidents,
  configurable priority weights — aggregated, privacy-respecting statistics.

## 2. Journey maps

### Student: problem → resolution
1. Opens app → Home asks "De quoi avez-vous besoin ?"
2. Searches the problem or taps the prominent **Diagnostic IA** card.
3. AI classifies (Logiciel / Matériel / Connectivité), asks guided questions,
   proposes steps from the **validated** knowledge base, clearly labeled.
4. Solved → session recorded as autonomous resolution.
5. Not solved → one tap escalates: ticket created pre-filled with the diagnosis
   report; student adds urgency/impact; priority score computed and explained.
6. Ticket assigned to a technician (specialty + availability + workload).
7. Student books an appointment from available slots; gets notifications on
   every status change.
8. If a part must be replaced: quote arrives (part, price, estimate flag,
   labor 0 MAD). Student accepts or refuses — nothing is replaced before
   explicit approval.
9. Resolved → student rates the service; history stays on the ticket and PC.

### Technician: inbox → repair
1. Dashboard: urgent, overdue, today's appointments, workload.
2. Inbox filtered by status/priority/search; claims or is assigned a ticket.
3. Detail: problem, attachments, AI diagnosis report, device, history.
4. Messages the student, updates status, schedules appointment.
5. Hardware case: creates part quote, waits for approval tracking state.
6. Records repair (part replacement blocked without accepted quote), resolves.
7. Contributes validated solutions back to the knowledge base.

### Admin: oversight
1. Dashboard: volumes, avg resolution, SLA breaches, satisfaction, workload.
2. Manages users/roles, categories, priority weights, SLA targets.
3. Reviews similar-incident groups, validates knowledge articles.

## 3. Information architecture

```
Student (bottom nav, 4 items)
├── Accueil
│   ├── Search (→ Centre d'aide results)
│   ├── Diagnostic IA (prominent)
│   ├── Quick cards: Mes tickets · Rendez-vous · Centre d'aide · Mon PC
│   ├── Latest request + status
│   └── Notifications (bell)
├── Tickets
│   ├── List + status filters → Ticket detail (timeline, messages, quote, rating)
│   └── Nouveau ticket
├── Assistant IA (conversation, image, voice where supported, escalation)
└── Profil (info, Mon PC, rendez-vous, notifications, préférences, langue, confidentialité, déconnexion)

Technician (bottom nav, 5 items)
├── Tableau de bord · Tickets (inbox/assigned) · Planning · Connaissances · Profil

Admin (bottom nav, 5 items)
├── Dashboard · Tickets · Utilisateurs · Incidents · Paramètres
```

Rules: important features within 1–2 taps; one canonical path per task; visible
Back on every stack screen; AI reachable from Home and its own tab; ticket
status always shown with a plain-language explanation.

## 4. Screen list per role

| Role | Screens |
|---|---|
| Common | Login (demo chips local), Register |
| Student | Home, Tickets list, Create ticket, Ticket detail, AI Assistant, Appointments (slots/book/upcoming), Help Center (search/categories/FAQ/article), My PC (CRUD + repair history), Notifications, Profile/settings |
| Technician | Dashboard, Ticket inbox, Ticket detail (status/messages/quote/repair/remote request), Planning, Knowledge base (create/validate), Profile |
| Admin | Dashboard/analytics, All tickets, Users (create/role/active), Incidents (similar groups), Settings (priority weights, SLA, categories) |

## 5. Design system

- **Identity** (from `docs/DESIGN-RESEARCH.md`): quiet professional SaaS —
  pearl background `#F2F0E9`, deep-blue ink `#0B3048`, white surfaces, teal
  accent `#0E7C86` under 5% of pixels, grey-green `#A9B7B5` secondary,
  muted text `#5B6B73`, borders `#E3E7E5`; status colors per research report;
  free-service green tint `#E7F6EC`, quote amber tint `#FFF4E0`. No gradients
  in product chrome, no mascots, no glassmorphism.
- **Typography**: Inter (fallback system sans), titles 20–24 semibold,
  body 15–16, meta 12–13 muted.
- **Spacing/shape**: 4px grid, screen padding 20, card padding 16, section
  gaps 24; radius buttons/inputs 10 mobile / 8 desktop, cards 14/12, chips
  pill; border-led hierarchy, tight shadows, skeleton loading.
- **Components**: primary/secondary/danger buttons, status & priority badges
  (color + label, never color alone), stat cards, ticket cards, filter chips,
  steppers/sliders for 1–5 inputs, toggles, timeline, chat bubbles for AI,
  quote card with price breakdown, confirmation dialogs, toast/banner feedback,
  skeleton/loading, empty states with next action, error states with retry.
- **Icons**: Ionicons, one consistent set, labeled tabs.
- **Motion**: restrained; no decorative animation.
- **Trust copy at decision points**: "Support logiciel, diagnostic et
  main-d'œuvre : gratuits", "Vous ne payez que la pièce, après votre accord",
  estimate disclaimer on quotes, AI vs technician-validated labeling,
  privacy note on My PC (never personal files or passwords).

## 6. Responsive layout

- **Phone (<900px)**: bottom navigation (student max 4), single column,
  full-width cards, sticky primary actions where useful.
- **Tablet/desktop web (≥900px)**: left sidebar navigation replaces the bottom
  bar, content max-width ~1100px, two-column grids for cards/lists; the mobile
  layout is not simply stretched.
- Touch targets ≥44px; contrast-checked text on all surfaces.

## 7. Wireframes (structured)

```
HOME (student)                TICKET DETAIL                 AI ASSISTANT
┌────────────────────┐        ┌────────────────────┐        ┌────────────────────┐
│ Bonjour, Yasmine 🔔│        │ ← ST-2026-0007     │        │ Assistant IA       │
│ De quoi avez-vous  │        │ Écran noir au      │        │ [classification]   │
│ besoin ?           │        │ démarrage          │        │ Q: Le voyant       │
│ [🔍 Rechercher…]   │        │ ● En cours         │        │ s'allume-t-il ?    │
│ ┌────────────────┐ │        │ Priorité 82/100    │        │ ○ Oui  ○ Non       │
│ │ Diagnostic IA  │ │        │ Pourquoi : examen  │        │ Étapes validées ✓  │
│ └────────────────┘ │        │ demain, pas        │        │ 1… 2… 3…           │
│ [Tickets][RDV]     │        │ d'alternative…     │        │ [C'est résolu]     │
│ [Aide]  [Mon PC]   │        │ Timeline…          │        │ [Créer un ticket]  │
│ Dernière demande   │        │ Messages…          │        │ [🎤] [📷] [Envoyer]│
│ ● En analyse       │        │ [Devis pièce]      │        └────────────────────┘
└────────────────────┘        └────────────────────┘
```

## 8. UX validation checklist

- [ ] Student reaches AI diagnosis in 1 tap from Home; ticket creation in ≤2.
- [ ] Bottom nav: student 4 items, technician/admin ≤5, labels always visible.
- [ ] Every ticket shows status label + plain-language meaning + next step.
- [ ] Quote flow: price, estimate flag, labor 0 MAD, accept/refuse with
      confirmation; replacement impossible before approval (API-enforced).
- [ ] AI answers cite validated articles only; uncertainty + escalation shown.
- [ ] Loading, empty, error (with retry) and success states on every list/form.
- [ ] Confirmation dialogs: cancel ticket/appointment, quote decision, logout,
      delete device.
- [ ] Appointments: past slots disabled, conflicts explained, cancel/reschedule.
- [ ] Help Center search + categories return relevant validated articles.
- [ ] My PC privacy note visible; no personal-file/password collection.
- [ ] Wide web layout uses sidebar + constrained content, not stretched mobile.
- [ ] Contrast and touch targets checked; status never conveyed by color alone.

## Ajouts du 21/12/2026 (choix de Fahmi : 2, 3, 5, 6)

- **Diagnostic par capture d'écran** : dans l'assistant IA et la création de
  ticket, la capture est lue par OCR local ; le texte extrait et sa confiance
  sont montrés à l'étudiant avant tout envoi. Capture illisible = message
  honnête + description manuelle, jamais de contenu inventé.
- **« Moi aussi, je suis concerné »** : bannière sur l'accueil quand un
  incident collectif existe, écran « Problèmes collectifs » avec compteur de
  concernés et bouton en un geste ; aucun ticket en double. Technicien/admin
  voient le nombre et la liste des étudiants concernés.
- **Santé du PC** dans « Mon PC » : score, barre, avertissements en langage
  simple, recommandations, historique en mini-graphique et tendance.
  Consentement explicite avant chaque contrôle ; source des mesures étiquetée
  (manuel / détecté / mixte), aucune valeur inventée, aucun fichier collecté.
- **Rapport de réparation PDF** : bouton de téléchargement sur le ticket
  résolu (étudiant, technicien, admin), document aux couleurs de l'app avec
  pièce, prix, accord et main-d'œuvre 0 MAD bien visibles.
