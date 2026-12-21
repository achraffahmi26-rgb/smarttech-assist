# SmartTech Assist — Design Research

Date: 2026-12-21. Sources: web search, Instagram (social search), Pinterest via image search.
Honest note: Instagram returned strong UI case studies. Pinterest direct web results were weak (mostly about Pinterest's own UI); image search returned a few Pinterest-hosted help-center/AI-chat mockups, useful for layout patterns only. No design below is copied; only patterns are borrowed.

## References (what to borrow)

1. **Intercom product UI teardown** — https://www.saasframe.io/blog/intercom-product-ui-teardown
   Borrow: two-level navigation (narrow icon rail + grey secondary sidebar on desktop), 4-column inbox (views / list / conversation / details), counts beside inbox views, black primary buttons, composer with one hint and everything else behind icons.
2. **Intercom Fin AI support UX** — https://www.aydesign.ai/blog/best-ai-customer-support-agent-ux-examples-2026
   Borrow: visible confidence/source per AI answer, one-click handoff to human with full conversation context preserved, admin view centred on resolution rate and low-confidence answers flagged for review.
3. **Freshdesk ticket details view** — https://support.freshdesk.com/support/solutions/articles/37588
   Borrow: quick list + conversation pane + properties pane (status/priority/assignee/SLA timers) + collapsible additional-info panel; AI summary expandable at top of ticket.
4. **Linear design breakdown** — https://www.925studios.co/blog/linear-design-breakdown-saas-ui-2026
   Borrow: 4px spacing grid, muted grey palette with one accent, high information density that stays clean, skeleton loading instead of spinners, optimistic UI, status/priority/assignee in one row.
5. **SaaS design system tokens (Stripe/Linear/Vercel lineage)** — https://skillbundle.dev/cloudflare/vibesdk/frontend-design-saas
   Borrow: brand colour under 5% of pixels, buttons/inputs radius 6–8px, cards 8–12px, tight shadows, neutral scale, one font, compact row heights 36–44px on desktop.
6. **AI chat interface anatomy** — https://www.setproduct.com/blog/ai-chat-interface-ui-design
   Borrow: docked composer, streamed reply with caret, citations/confidence cues, clear error states that say what happened and how to fix it, follow-up suggestion chips.
7. **Instagram — Ronas IT AI chatbot case study** — https://www.instagram.com/p/DJwkknchPrU/
   Borrow: home prompt "How can I help you today?" with clear entry options (talk / chat), clean phone mockup hierarchy, generous whitespace.
8. **Instagram — Orbix customer support dashboard** — https://www.instagram.com/p/Dc6aY_gE8mD/
   Borrow: dashboard framing around conversations + team collaboration + AI assistance in one view; restrained gradient only in presentation, not product chrome.
9. **Instagram — Exolimits helpdesk web app** — https://www.instagram.com/p/DbSz2ENF_1Y/
   Borrow: simple left nav (Dashboard, Tickets, Notifications, Helpdesk, Settings), one obvious primary action.
10. **Threads/Dribbble support-ticket kanban (Diana)** — https://www.threads.com/@lejdi.diana/post/DZTO4KoCBiz
    Borrow: status columns New/Open/Pending/Resolved, card = issue title + category label + priority icon + timestamp + assignee avatar; muted colours, whitespace.
11. **Pinterest-hosted help-center mockup (image search)** — https://i.pinimg.com/originals/52/9f/e3/529fe34b447dd0c5fff14b11f61f444d.jpg
    Borrow: "How can we help you today?" + search first, Top Articles cards, latest discussions list, avatar top-right.
12. **IT Assist student platform showcase (Facebook)** — https://www.facebook.com/groups/1182788719321634/permalink/2107380863529077/
    Borrow: mobile home = greeting + search + highlighted smart-assistant card + icon grid + recent tickets; dashboard KPI cards + status donut; ticket detail with status/priority/category header.

## Recommended shape for SmartTech Assist (one direction)

**Character:** quiet professional SaaS. Light pearl background, deep-blue ink, one teal accent used sparingly. No gradients in product chrome, no robot mascots, no glassmorphism. Density: comfortable on student mobile, compact on technician/admin desktop.

### Palette
- Ink / primary deep blue: `#0B3048` (spec deep blue, matches Fahmi's chosen palette)
- Background: `#F2F0E9` soft pearl (student app) / `#F7F8F8` neutral (admin desktop)
- Surface: `#FFFFFF`
- Muted text: `#5B6B73`; border: `#E3E7E5`
- Accent (interactive/active only, <5% of pixels): teal `#0E7C86`
- Grey-green support: `#A9B7B5` for secondary surfaces/chips
- Status: Submitted `#64748B`, Under Review `#B45309`, Assigned `#155EEF`, In Progress `#0E7C86`, Waiting for Student `#9333EA`, Resolved `#15803D`, Closed `#475569`
- Priority: Low grey, Medium amber, High orange, Critical red — icon + label, never colour alone
- Free-service green tint `#E7F6EC` for "support gratuit" banners; part-quote amber tint `#FFF4E0`

### Typography & shape
- One font: Inter (fallback system sans). Titles 20–24 semibold, body 15–16, meta 12–13 muted. Tight letter-spacing on headings only.
- Radius: buttons/inputs 10px mobile, 8px desktop; cards 14px mobile, 12px desktop; chips full pill.
- Spacing: 4px grid; screen padding 20px mobile; card padding 16px; section gaps 24px.
- Shadows: tight, low, single-direction; hierarchy mostly from 1px borders.
- Icons: Lucide outline, 1.75px stroke, 20–24px, always paired with labels in navigation.

### Student home (mobile)
Top bar: avatar + "Bonjour, {name}" left, notification bell with badge right.
Hero question: "Quel problème avez-vous ?" + search bar (searches help center + starts diagnosis).
Prominent AI card (deep blue surface, white text): "Assistant diagnostic IA — Décrivez le problème, on vous guide" + CTA "Commencer".
Quick cards 2×2: Mes tickets, Rendez-vous, Centre d'aide, Mon PC (icon, label, one-line meta).
Latest request card: title, status chip, progress stepper mini, technician name, next step sentence.
Free-support strip: "Diagnostic et main-d'œuvre gratuits. Vous ne payez que la pièce, après votre accord."
Bottom nav (4): Accueil, Tickets, Assistant IA (centre, slightly raised accent), Profil.

### AI chat
Full-screen conversation, docked composer with attach (screenshot) + mic + send.
AI messages: left, white card with small "IA" badge + source line ("Source : article validé — Wi-Fi EMSI") + confidence wording ("Solution probable") — visually distinct from technician messages (avatar + name + "Technicien" badge).
Guided question chips for answers; step cards with checkbox "Fait" per step; end states: "Problème résolu" (records autonomous resolution) or "Transférer à un technicien" (creates ticket with full report attached).

### Tickets list / detail (student)
List: filter chips (Tous, En cours, En attente, Résolus), cards with title, category icon, status chip, priority, updated time, technician avatar. FAB/button "Nouveau ticket".
Detail: header status chip + stepper (Soumis → En analyse → Assigné → En cours → Résolu), plain-language "prochaine étape", conversation thread, quote card when present (part, price, labor 0 DH, Accepter/Refuser with confirmation), appointment card, feedback stars after resolution.

### Technician inbox
Mobile: queue list sorted by priority score + SLA countdown, filter chips (Non assignés, Mes tickets, Urgents, En retard), swipe/tap to open; detail with student + PC info, AI diagnosis report summary, notes, status actions, quote builder.
Desktop: 3 panes — views/list, conversation, properties (status, priority, assignee, SLA timer, PC, history) like Freshdesk/Intercom pattern.

### Admin dashboard
Desktop sidebar (icon + label): Vue d'ensemble, Tickets, Techniciens, Utilisateurs, Base de connaissances, Catégories, Rendez-vous, Statistiques, Paramètres.
Overview: KPI row (tickets ouverts, temps moyen de résolution, résolution IA %, satisfaction, SLA respecté %), status donut, volume line chart, technician workload bars, similar-incident groups, low-confidence AI answers to review.
Tables: compact rows, status chips, search + filters above, bulk actions restrained.

### Responsive
Mobile bottom nav; tablet rail; desktop sidebar + multi-pane. Never stretch mobile: desktop gets panes and tables, mobile gets cards and steppers.
