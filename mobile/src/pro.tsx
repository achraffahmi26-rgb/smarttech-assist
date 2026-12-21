import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, asArray } from './api';
import { useAuth } from './store';
import { colors } from './theme';
import { Icon } from './icons';
import {
  Avatar, Badge, Btn, Card, Chip, Confirm, CsvExportButtons, Empty, ErrorBox, Field,
  GlobalSearch, Loading, Nav, PriorityBadge, Screen, SectionTitle, Stars, StatusBadge,
  SuccessBox, TicketCard, ToggleRow, fmtDate, fullName, helpfulRateLabel, timeAgo,
  statusMeta, styles, useWide,
} from './components';
import { useT } from './i18n';

function Bars({ items }: { items: { label: string; value: number; color?: string }[] }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <Text style={styles.muted}>Aucune donnée.</Text>;
  return (
    <View style={{ gap: 10 }}>
      {items.map((i) => (
        <View key={i.label}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginBottom: 4 }}>
            <Text style={{ color: colors.text, fontSize: 13 }}>{i.label}</Text>
            <Text style={{ fontWeight: '700', color: colors.text, fontSize: 13 }}>{i.value}</Text>
          </View>
          <View style={{ height: 10, borderRadius: 5, backgroundColor: colors.slateSoft, overflow: 'hidden' }}>
            <View style={{ height: '100%', width: `${Math.max(3, (i.value / max) * 100)}%`, backgroundColor: i.color || colors.accent, borderRadius: 5 }} />
          </View>
        </View>
      ))}
    </View>
  );
}
function StatusDonut({ tickets }: { tickets: any[] }) {
  const counts = useMemo(() => {
    const m: Record<string, number> = {};
    tickets.forEach((t) => { m[t.status] = (m[t.status] || 0) + 1; });
    return Object.entries(m).map(([s, v]) => ({ status: s, value: v, meta: statusMeta(s) }));
  }, [tickets]);
  const total = Math.max(1, tickets.length);
  return (
    <View>
      <View style={{ flexDirection: 'row', height: 18, borderRadius: 9, overflow: 'hidden', backgroundColor: colors.slateSoft }}>
        {counts.map((c) => <View key={c.status} style={{ width: `${(c.value / total) * 100}%`, backgroundColor: c.meta.color }} />)}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginTop: 12 }}>
        {counts.map((c) => (
          <View key={c.status} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.meta.color }} />
            <Text style={{ fontSize: 13, color: colors.text }}>{c.meta.label} · {c.value}</Text>
          </View>
        ))}
        {counts.length === 0 ? <Text style={styles.muted}>Aucun ticket.</Text> : null}
      </View>
    </View>
  );
}

/* --- Lecture défensive des agrégats dashboard (nouveau contrat comme ancien) --- */
const pick = (obj: any, keys: string[]) => {
  for (const k of keys) if (obj?.[k] != null) return obj[k];
  return undefined;
};
const pickList = (obj: any, keys: string[]): any[] => {
  const v = pick(obj, keys);
  if (Array.isArray(v)) return v;
  if (Array.isArray(v?.items)) return v.items;
  if (Array.isArray(v?.data)) return v.data;
  return [];
};
const pickNum = (obj: any, keys: string[]): number | null => {
  const v = pick(obj, keys);
  if (v != null && typeof v === 'object') return pickNum(v, ['value', 'count', 'average', 'avg', 'rate', 'total']);
  const n = Number(v);
  return v != null && v !== '' && Number.isFinite(n) ? n : null;
};
const isClosedTicket = (t: any) => ['RESOLU', 'CLOTURE', 'ANNULE'].includes(String(t?.status || '').toUpperCase());
const isUrgentTicket = (t: any) => !isClosedTicket(t)
  && (Number(t?.priorityScore) >= 70 || /URGENT|CRIT|HAUT|HIGH/.test(String(t?.priorityLevel || '').toUpperCase()));
const fmtHours = (h: number | null): string => {
  if (h == null) return '—';
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${Number.isInteger(h) ? h : h.toFixed(1)} h`;
  return `${(h / 24).toFixed(1)} j`;
};
function PerfCard({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card style={{ flexGrow: 1, flexBasis: '30%', minWidth: 140 }}>
      <Text style={{ fontSize: 26, fontWeight: '800', color: colors.heading }}>{value}</Text>
      <Text style={[styles.muted, { fontSize: 12, marginTop: 2 }]}>{label}</Text>
      {hint ? <Text style={[styles.muted, { fontSize: 11, marginTop: 2 }]}>{hint}</Text> : null}
    </Card>
  );
}

/* ---------------- TECHNICIEN ---------------- */
export function TechDashboard({ nav }: { nav: Nav }) {
  const user = useAuth((s) => s.user)!;
  const dashQ = useQuery({ queryKey: ['dashboard'], queryFn: () => api.dashboard() });
  const ticketsQ = useQuery({ queryKey: ['tickets'], queryFn: () => api.tickets() });
  const dash: any = dashQ.data || {};
  const dashPlanning = pickList(dash, ['todayPlanning', 'planningToday', 'todayAppointments', 'planning', 'schedule', 'appointments']);
  const apptsQ = useQuery({
    queryKey: ['appointments'], queryFn: () => api.appointments(),
    enabled: dashQ.isFetched && dashPlanning.length === 0,
  });
  const tickets = asArray(ticketsQ.data);
  const byPriority = (a: any, b: any) => Number(b.priorityScore || 0) - Number(a.priorityScore || 0);

  const urgentFromDash = pickList(dash, ['urgentTickets', 'urgent']);
  const urgent = (urgentFromDash.length ? urgentFromDash : tickets.filter(isUrgentTicket))
    .filter((t: any) => !isClosedTicket(t)).slice().sort(byPriority);
  const overdueFromDash = pickList(dash, ['overdueTickets', 'overdue', 'slaBreachesList']);
  const overdue = (overdueFromDash.length ? overdueFromDash
    : tickets.filter((t: any) => t.isOverdue && !isClosedTicket(t)))
    .filter((t: any) => !isClosedTicket(t)).slice().sort(byPriority);

  const today = new Date().toDateString();
  const planning = (dashPlanning.length ? dashPlanning : asArray(apptsQ.data))
    .filter((a: any) => !['ANNULE', 'CANCELLED'].includes(String(a.status || '').toUpperCase()))
    .filter((a: any) => {
      const d = new Date(a.startsAt || a.startAt || a.date);
      return isNaN(d.getTime()) || d.toDateString() === today;
    })
    .sort((a: any, b: any) => new Date(a.startsAt || a.startAt || a.date).getTime() - new Date(b.startsAt || b.startAt || b.date).getTime());

  const mine = tickets.filter((t: any) => t.technician?.id === user.id || t.technicianId === user.id);
  const mineOpen = mine.filter((t: any) => !isClosedTicket(t));
  const workloadRaw = pick(dash, ['workload', 'charge', 'myWorkload']);
  const workloadItems: { label: string; value: number; color?: string }[] = (() => {
    if (Array.isArray(workloadRaw)) {
      return workloadRaw.map((w: any) => ({
        label: String(w.label || w.name || w.status || 'Charge'),
        value: Number(w.value ?? w.count ?? w.openTickets ?? 0),
        color: colors.teal,
      })).filter((w) => Number.isFinite(w.value));
    }
    if (workloadRaw && typeof workloadRaw === 'object') {
      const entries: Array<[string, string[]]> = [
        ['Tickets ouverts (moi)', ['openTickets', 'open', 'assignedOpen']],
        ['En cours', ['inProgress', 'enCours']],
        ['En attente de l’étudiant', ['waitingStudent', 'waiting', 'enAttente']],
        ['Non assignés (file)', ['unassignedTickets', 'unassigned']],
      ];
      const items = entries
        .map(([label, keys]) => ({ label, value: pickNum(workloadRaw, keys), color: colors.teal }))
        .filter((w) => w.value != null) as { label: string; value: number; color: string }[];
      if (items.length) return items;
    }
    return [
      { label: 'Assignés à moi (ouverts)', value: mineOpen.length, color: colors.teal },
      { label: 'En cours (moi)', value: mineOpen.filter((t: any) => t.status === 'EN_COURS').length, color: colors.accent },
      { label: 'En attente de l’étudiant', value: mineOpen.filter((t: any) => String(t.status).startsWith('EN_ATTENTE')).length, color: colors.purple },
      { label: 'Non assignés (file)', value: tickets.filter((t: any) => !t.technician && !t.technicianId && !isClosedTicket(t)).length, color: colors.orange },
    ];
  })();

  const perfRaw = pick(dash, ['performance', 'personalPerformance', 'myPerformance', 'technicianPerformance']) || {};
  const myResolved = mine.filter((t: any) => ['RESOLU', 'CLOTURE'].includes(t.status));
  const resolvedCount = pickNum(perfRaw, ['resolvedTickets', 'resolvedCount', 'resolved', 'ticketsResolved'])
    ?? pickNum(dash, ['myResolvedTickets', 'resolvedByMe'])
    ?? (ticketsQ.data ? myResolved.length : null);
  const derivedAvgHours = (() => {
    const spans = myResolved
      .map((t: any) => {
        const end = new Date(t.resolvedAt || t.closedAt || t.updatedAt).getTime();
        const start = new Date(t.createdAt).getTime();
        return Number.isFinite(end) && Number.isFinite(start) && end > start ? (end - start) / 3600000 : null;
      })
      .filter((v: any) => v != null) as number[];
    return spans.length ? spans.reduce((a, b) => a + b, 0) / spans.length : null;
  })();
  const avgHours = pickNum(perfRaw, ['avgResolutionHours', 'averageResolutionHours', 'avgResolutionTimeHours', 'meanResolutionHours'])
    ?? (() => {
      const days = pickNum(perfRaw, ['avgResolutionDays', 'averageResolutionDays']);
      return days != null ? days * 24 : null;
    })()
    ?? derivedAvgHours;
  const myRatings = mine.map((t: any) => Number(t.feedback?.rating)).filter((v: number) => Number.isFinite(v) && v > 0);
  const satisfaction = pickNum(perfRaw, ['satisfaction', 'avgSatisfaction', 'satisfactionAvg', 'averageRating'])
    ?? (myRatings.length ? myRatings.reduce((a, b) => a + b, 0) / myRatings.length : null);
  const feedbackCount = pickNum(perfRaw, ['feedbackCount', 'ratingsCount', 'reviewsCount']) ?? (myRatings.length || null);

  const ticketSection = (title: string, list: any[], emptyTitle: string, emptyText: string) => (
    <>
      <SectionTitle action={<Pressable onPress={() => nav.setTab('tickets')}><Text style={{ color: colors.accent, fontWeight: '700' }}>Toute la file →</Text></Pressable>}>
        {title} ({list.length})
      </SectionTitle>
      {ticketsQ.isLoading && !list.length ? <Loading /> : ticketsQ.isError && !list.length ? <ErrorBox error={ticketsQ.error} retry={() => ticketsQ.refetch()} />
        : list.length === 0 ? <Empty icon="check-circle" title={emptyTitle} text={emptyText} />
        : list.slice(0, 4).map((t: any) => <TicketCard key={t.id} ticket={t} showStudent onPress={() => nav.go('ticket', { id: t.id })} />)}
    </>
  );

  return (
    <Screen title={`Bonjour, ${user.firstName}`} subtitle="Décisions du jour : urgents et retards SLA d’abord, puis planning et charge.">
      {dashQ.isError ? <ErrorBox error={dashQ.error} retry={() => dashQ.refetch()} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <PerfCard label="Tickets urgents" value={String(urgent.length)} />
        <PerfCard label="En retard (SLA)" value={String(overdue.length)} />
        <PerfCard label="Rendez-vous aujourd’hui" value={String(planning.length)} />
        <PerfCard label="Mes tickets ouverts" value={String(mineOpen.length)} />
      </View>

      {ticketSection('⚠ Urgents', urgent, 'Rien d’urgent', 'Aucun ticket urgent pour le moment. Beau travail.')}
      {ticketSection('⏰ En retard (SLA dépassé)', overdue, 'Aucun retard', 'Aucun ticket ne dépasse son délai SLA.')}

      <SectionTitle action={<Pressable onPress={() => nav.go('appointments')}><Text style={{ color: colors.accent, fontWeight: '700' }}>Tous les RDV →</Text></Pressable>}>
        Planning du jour ({planning.length})
      </SectionTitle>
      {apptsQ.isLoading && !planning.length ? <Loading />
        : planning.length === 0 ? <Empty icon="calendar" title="Aucun rendez-vous aujourd’hui" text="Votre journée est libre pour la file de tickets." />
        : (
          <Card>
            {planning.map((a: any, i: number) => (
              <Pressable key={a.id || i} onPress={() => (a.ticket?.id || a.ticketId ? nav.go('ticket', { id: a.ticket?.id || a.ticketId }) : nav.go('appointments'))}
                style={{ flexDirection: 'row', gap: 12, paddingVertical: 10, borderBottomWidth: i < planning.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
                <Icon name="calendar" size={20} color={colors.teal} />
                <View style={{ flex: 1 }}>
                  <Text style={{ color: colors.text, fontWeight: '700' }}>
                    {fmtDate(a.startsAt || a.startAt || a.date)}{a.endsAt ? ` → ${fmtDate(a.endsAt)}` : ''}
                  </Text>
                  <Text style={[styles.muted, { fontSize: 13, marginTop: 2 }]}>
                    {[a.student ? fullName(a.student) : null,
                      a.ticket?.code ? `Ticket ${a.ticket.code}` : a.ticket?.title,
                      a.location].filter(Boolean).join(' · ') || 'Intervention'}
                  </Text>
                </View>
                <Icon name="chevron-right" size={18} color={colors.muted} />
              </Pressable>
            ))}
          </Card>
        )}

      <SectionTitle>Ma charge de travail</SectionTitle>
      <Card><Bars items={workloadItems} /></Card>

      <SectionTitle>Ma performance</SectionTitle>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        <PerfCard label="Tickets résolus (perso)" value={resolvedCount != null ? String(resolvedCount) : '—'} />
        <PerfCard label="Résolution moyenne" value={fmtHours(avgHours)} hint={avgHours == null ? 'Pas encore de ticket résolu' : undefined} />
        <PerfCard label="Satisfaction /5"
          value={satisfaction != null ? satisfaction.toFixed(1) : '—'}
          hint={feedbackCount ? `${feedbackCount} avis étudiant(s)` : 'Pas encore d’avis'} />
      </View>
      <SectionTitle>Exports</SectionTitle>
      <Card><CsvExportButtons kinds={['tickets']} /></Card>
    </Screen>
  );
}

const TECH_FILTERS = [
  { key: 'all', label: 'Tous' }, { key: 'urgent', label: 'Urgents' }, { key: 'mine', label: 'Assignés à moi' },
  { key: 'unassigned', label: 'Non assignés' }, { key: 'overdue', label: 'En retard' },
];
function slaLine(t: any): { text: string; urgent: boolean } {
  const due = t.slaDueAt || t.slaDeadline || t.dueAt || t.deadlineAt;
  if (due) {
    const diff = new Date(due).getTime() - Date.now();
    if (diff <= 0 || t.isOverdue) return { text: 'SLA : dépassé', urgent: true };
    const h = Math.floor(diff / 3600000); const m = Math.floor((diff % 3600000) / 60000);
    const label = h >= 48 ? `${Math.floor(h / 24)} j` : h >= 1 ? `${h} h ${String(m).padStart(2, '0')}` : `${m} min`;
    return { text: `SLA : reste ${label}`, urgent: diff < 2 * 3600000 };
  }
  return { text: t.isOverdue ? 'SLA : dépassé' : `Créé ${timeAgo(t.createdAt)}`, urgent: !!t.isOverdue };
}
function QueueCard({ ticket, onPress }: any) {
  const sla = slaLine(ticket);
  const sp = ticket.student?.studentProfile || {};
  const meta = [
    fullName(ticket.student),
    sp.yearLevel ? `${sp.yearLevel}e année${sp.filiere ? ` ${sp.filiere}` : ''}` : sp.filiere,
    ticket.category?.name,
    ticket.classification || ticket.aiDiagnosis || ticket.diagnosisSessionId ? 'diagnostic IA joint' : null,
  ].filter(Boolean).join(' · ');
  return (
    <Card onPress={onPress} style={{ marginBottom: 14, borderRadius: 20, padding: 20 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
        <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: colors.heading }} numberOfLines={2}>{ticket.title}</Text>
        <PriorityBadge ticket={ticket} />
      </View>
      <Text style={[styles.muted, { fontSize: 13, marginTop: 6 }]}>{meta}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 }}>
        <Icon name="clock" size={15} color={sla.urgent ? colors.red : colors.teal} />
        <Text style={{ color: sla.urgent ? colors.red : colors.teal, fontWeight: '700', fontSize: 13 }}>{sla.text}</Text>
        <Text style={[styles.muted, { fontSize: 12 }]}>· {statusMeta(ticket.status).label}</Text>
      </View>
    </Card>
  );
}
export function TechTickets({ nav }: { nav: Nav }) {
  const user = useAuth((s) => s.user)!;
  const qc = useQueryClient();
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<any>(null);
  const wide = useWide();
  const q = useQuery({ queryKey: ['tickets'], queryFn: () => api.tickets() });
  const claim = useMutation({ mutationFn: (id: string) => api.claim(id), onSuccess: () => qc.invalidateQueries({ queryKey: ['tickets'] }) });
  const all = asArray(q.data).sort((a: any, b: any) => Number(b.priorityScore || 0) - Number(a.priorityScore || 0));
  const matchKey = (key: string) => (t: any) =>
    key === 'all' ? true
    : key === 'unassigned' ? !t.technician && !['RESOLU', 'CLOTURE', 'ANNULE'].includes(t.status)
    : key === 'mine' ? (t.technician?.id === user.id || t.technicianId === user.id)
    : key === 'urgent' ? Number(t.priorityScore) >= 70 || t.isOverdue
    : !!t.isOverdue;
  const list = all.filter(matchKey(filter)).filter((t: any) => !search || `${t.title} ${t.code || ''} ${fullName(t.student)}`.toLowerCase().includes(search.toLowerCase()));

  const queue = (
    <View style={wide ? { flex: 1.2 } : undefined}>
      <Field placeholder="Rechercher (titre, code, étudiant)…" value={search} onChangeText={setSearch} />
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
        {TECH_FILTERS.map((f) => <Chip key={f.key} label={`${f.label} · ${all.filter(matchKey(f.key)).length}`} active={filter === f.key} onPress={() => setFilter(f.key)} />)}
      </ScrollView>
      {claim.isError ? <ErrorBox error={claim.error} /> : null}
      {q.isLoading ? <Loading /> : q.isError ? <ErrorBox error={q.error} retry={() => q.refetch()} />
        : list.length === 0 ? <Empty icon="inbox" title="File vide" text="Aucun ticket dans ce filtre." />
        : list.map((t: any) => (
          <View key={t.id}>
            <QueueCard ticket={t} onPress={() => (wide ? setSelected(t) : nav.go('ticket', { id: t.id }))} />
            {!t.technician && user.role === 'TECHNICIAN' && (
              <Btn label="Prendre ce ticket" icon="check" variant="accent" loading={claim.isPending}
                onPress={() => claim.mutate(t.id)} style={{ marginTop: -6, marginBottom: 14 }} />
            )}
          </View>
        ))}
    </View>
  );
  return (
    <Screen title="File technicien" subtitle="Triée par priorité et délai SLA">
      {wide ? (
        <View style={{ flexDirection: 'row', gap: 16, alignItems: 'flex-start' }}>
          {queue}
          <View style={{ flex: 1, position: 'sticky' as any, top: 16 }}>
            {selected ? (
              <Card>
                <Text style={styles.h2}>{selected.title}</Text>
                <View style={styles.badgeRow}><StatusBadge status={selected.status} /><PriorityBadge ticket={selected} />
                  {selected.isOverdue ? <Badge label="⚠ SLA dépassé" color="#fff" bg={colors.redSolid} /> : null}</View>
                <Text style={[styles.muted, { marginTop: 10 }]}>{selected.description}</Text>
                <View style={{ marginTop: 10, gap: 3 }}>
                  <Text style={styles.muted}>Étudiant : {fullName(selected.student)}</Text>
                  <Text style={styles.muted}>Catégorie : {selected.category?.name || '—'}</Text>
                  <Text style={styles.muted}>Créé : {fmtDate(selected.createdAt)}</Text>
                  {selected.priorityJustification ? <Text style={styles.muted}>Priorité : {selected.priorityJustification}</Text> : null}
                </View>
                <View style={{ marginTop: 14, gap: 10 }}>
                  <Btn label="Ouvrir la conversation" icon="message" onPress={() => nav.go('ticket', { id: selected.id })} />
                  {!selected.technician && user.role === 'TECHNICIAN' ? <Btn label="Prendre ce ticket" variant="accent" icon="check" onPress={() => claim.mutate(selected.id)} /> : null}
                </View>
              </Card>
            ) : <Empty icon="ticket" title="Sélectionnez un ticket" text="Le détail et les propriétés s’affichent ici (vue 3 panneaux)." />}
          </View>
        </View>
      ) : queue}
    </Screen>
  );
}

export function KnowledgeScreen({ nav }: { nav: Nav }) {
  const qc = useQueryClient();
  const [form, setForm] = useState({ title: '', content: '' });
  const [notice, setNotice] = useState('');
  const q = useQuery({ queryKey: ['knowledge'], queryFn: () => api.knowledge() });
  const create = useMutation({
    mutationFn: () => api.createKnowledge(form),
    onSuccess: () => { setNotice('Article créé ✓ Il pourra être validé pour le centre d’aide.'); setForm({ title: '', content: '' }); qc.invalidateQueries({ queryKey: ['knowledge'] }); },
  });
  const validate = useMutation({
    mutationFn: (a: any) => api.updateKnowledge(a.id, { isValidated: !(a.isValidated || a.validated), status: a.isValidated || a.validated ? 'DRAFT' : 'VALIDATED' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['knowledge'] }),
  });
  return (
    <Screen title="Base de connaissances" subtitle="Articles validés = solutions de confiance pour les étudiants et l’IA.">
      {notice ? <SuccessBox text={notice} /> : null}
      {validate.isError ? <ErrorBox error={validate.error} /> : null}
      {q.isLoading ? <Loading /> : q.isError ? <ErrorBox error={q.error} retry={() => q.refetch()} />
        : asArray(q.data).length === 0 ? <Empty icon="book" title="Aucun article" text="Créez le premier guide ci-dessous." />
        : asArray(q.data).map((a: any) => {
          const ok = a.isValidated || a.validated || a.status === 'VALIDATED';
          return (
            <Card key={a.id} style={{ marginBottom: 12 }}>
              <Text style={[styles.cardTitle, { marginTop: 0 }]}>{a.title}</Text>
              <Text style={styles.muted} numberOfLines={3}>{String(a.content || a.body || '')}</Text>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', marginTop: 12, flexWrap: 'wrap' }}>
                <Badge label={ok ? '✓ Validé' : 'À valider'} color={ok ? colors.green : colors.orange} bg={ok ? colors.greenSoft : colors.orangeSoft} />
                {helpfulRateLabel(a) ? <Badge label={helpfulRateLabel(a)!} color={colors.green} bg={colors.greenSoft} /> : null}
                <Btn label={ok ? 'Retirer la validation' : 'Valider'} variant={ok ? 'ghost' : 'success'} icon="check-circle"
                  loading={validate.isPending} onPress={() => validate.mutate(a)} style={{ paddingVertical: 9 }} />
                <Btn label="Aperçu" variant="ghost" icon="eye" onPress={() => nav.go('article', { article: a })} style={{ paddingVertical: 9 }} />
              </View>
            </Card>
          );
        })}
      <SectionTitle>Nouvel article</SectionTitle>
      <Card>
        {create.isError ? <ErrorBox error={create.error} /> : null}
        <Field label="Titre" value={form.title} onChangeText={(v: string) => setForm({ ...form, title: v })} placeholder="Ex. : Réparer le Wi-Fi sous Windows 11" />
        <Field label="Étapes (une par ligne)" value={form.content} onChangeText={(v: string) => setForm({ ...form, content: v })} multiline
          placeholder={'1. Ouvrez les paramètres…\n2. …'} />
        <Btn label="Créer l’article" icon="plus" loading={create.isPending} disabled={!form.title || !form.content} onPress={() => create.mutate()} />
      </Card>
    </Screen>
  );
}

/* --- Satisfaction étudiants : endpoint dédié, repli calcul local --- */
function SatisfactionSection({ tickets }: { tickets: any[] }) {
  const { t: tr } = useT();
  const q = useQuery({ queryKey: ['admin-satisfaction'], queryFn: () => api.adminSatisfaction(), retry: 0 });
  const d: any = q.data || {};
  const ratingsFromTickets = tickets
    .map((x: any) => ({ rating: Number(x.feedback?.rating), tech: x.technician }))
    .filter((x: any) => Number.isFinite(x.rating) && x.rating > 0);
  const localAvg = ratingsFromTickets.length
    ? ratingsFromTickets.reduce((a: number, x: any) => a + x.rating, 0) / ratingsFromTickets.length : null;
  const average = pickNum(d, ['average', 'avg', 'averageRating', 'avgSatisfaction', 'satisfaction']) ?? localAvg;
  const count = pickNum(d, ['count', 'total', 'feedbackCount', 'reviewsCount']) ?? (ratingsFromTickets.length || null);
  // Distribution : {1:n,...5:n} ou [{rating,count}]
  const distRaw = d.distribution || d.ratings || d.byRating;
  const distribution = [5, 4, 3, 2, 1].map((star) => {
    let value: number | null = null;
    if (Array.isArray(distRaw)) {
      const e = distRaw.find((x: any) => Number(x.rating ?? x.stars ?? x.value) === star);
      value = e ? Number(e.count ?? e.total ?? 0) : null;
    } else if (distRaw && typeof distRaw === 'object') {
      const v = Number(distRaw[star] ?? distRaw[String(star)]);
      value = Number.isFinite(v) ? v : null;
    }
    if (value == null && ratingsFromTickets.length) {
      value = ratingsFromTickets.filter((x: any) => Math.round(x.rating) === star).length;
    }
    return { label: `${star} ★`, value: value ?? 0, color: star >= 4 ? colors.green : star === 3 ? colors.orange : colors.red };
  });
  const hasDist = distribution.some((x) => x.value > 0);
  // Par technicien : endpoint ou regroupement local
  const byTechRaw = pickList(d, ['byTechnician', 'technicians', 'perTechnician']);
  const byTech = byTechRaw.length
    ? byTechRaw.map((x: any) => ({
        name: x.name || (x.technician ? fullName(x.technician) : fullName(x)),
        average: pickNum(x, ['average', 'avg', 'averageRating', 'satisfaction']),
        count: pickNum(x, ['count', 'feedbackCount', 'total']),
      })).filter((x: any) => x.average != null)
    : (() => {
        const m = new Map<string, { name: string; sum: number; n: number }>();
        ratingsFromTickets.forEach((x: any) => {
          if (!x.tech) return;
          const key = x.tech.id || fullName(x.tech);
          const e = m.get(key) || { name: fullName(x.tech), sum: 0, n: 0 };
          e.sum += x.rating; e.n += 1; m.set(key, e);
        });
        return [...m.values()].map((e) => ({ name: e.name, average: e.sum / e.n, count: e.n }));
      })();
  return (
    <>
      <SectionTitle>{tr('satisfaction')}</SectionTitle>
      <Card>
        {q.isLoading && average == null ? <Loading /> : average == null ? (
          <Text style={styles.muted}>Aucun avis étudiant pour le moment : la satisfaction apparaîtra dès les premiers retours.</Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, flexWrap: 'wrap', marginBottom: 14 }}>
              <Text style={{ fontSize: 36, fontWeight: '800', color: colors.heading }}>{average.toFixed(1)}<Text style={{ fontSize: 16, color: colors.muted }}> /5</Text></Text>
              <View>
                <Stars value={Math.round(average)} />
                <Text style={[styles.muted, { fontSize: 12, marginTop: 4 }]}>
                  {tr('average')}{count ? ` · ${count} ${tr('reviews')}` : ''}
                  {q.isError ? ' · calcul local (endpoint indisponible)' : ''}
                </Text>
              </View>
            </View>
            {hasDist ? (
              <>
                <Text style={[styles.label, { marginBottom: 8 }]}>{tr('distribution')}</Text>
                <Bars items={distribution} />
              </>
            ) : null}
            {byTech.length > 0 ? (
              <>
                <Text style={[styles.label, { marginTop: 16, marginBottom: 8 }]}>{tr('byTechnician')}</Text>
                {byTech.slice().sort((a: any, b: any) => (b.average || 0) - (a.average || 0)).map((x: any) => (
                  <View key={x.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
                    <Text style={{ flex: 1, color: colors.text, fontWeight: '600' }}>{x.name}</Text>
                    <Stars value={Math.round(x.average || 0)} />
                    <Text style={{ fontWeight: '800', color: colors.heading }}>{Number(x.average).toFixed(1)}</Text>
                    {x.count ? <Text style={[styles.muted, { fontSize: 12 }]}>({x.count})</Text> : null}
                  </View>
                ))}
              </>
            ) : null}
          </>
        )}
      </Card>
    </>
  );
}

/* ---------------- ADMIN ---------------- */
export function AdminDashboard({ nav }: { nav: Nav }) {
  const dashQ = useQuery({ queryKey: ['dashboard'], queryFn: () => api.dashboard() });
  const ticketsQ = useQuery({ queryKey: ['tickets'], queryFn: () => api.tickets() });
  const techsQ = useQuery({ queryKey: ['technicians'], queryFn: () => api.technicians() });
  const incidentsQ = useQuery({ queryKey: ['incidents'], queryFn: () => api.incidents() });
  const tickets = asArray(ticketsQ.data);
  const d: any = dashQ.data || {};
  const byCat = useMemo(() => {
    const fromDash = pickList(d, ['ticketsByCategory', 'byCategory', 'categories', 'categoryCounts']);
    if (fromDash.length) {
      return fromDash.map((c: any) => ({
        label: String(c.label || c.name || c.category?.name || c.categoryName || c.category || 'Autre'),
        value: Number(c.value ?? c.count ?? c.total ?? 0),
      })).filter((c: any) => Number.isFinite(c.value)).sort((a: any, b: any) => b.value - a.value);
    }
    if (d.categoryCounts && typeof d.categoryCounts === 'object') {
      return Object.entries(d.categoryCounts)
        .map(([label, value]) => ({ label, value: Number(value) }))
        .filter((c) => Number.isFinite(c.value)).sort((a, b) => b.value - a.value);
    }
    const m: Record<string, number> = {};
    tickets.forEach((t: any) => { const k = t.category?.name || 'Autre'; m[k] = (m[k] || 0) + 1; });
    return Object.entries(m).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  }, [tickets, dashQ.data]);
  const volume = useMemo(() => {
    const days = [...Array(7)].map((_, i) => { const dt = new Date(); dt.setDate(dt.getDate() - (6 - i)); return dt; });
    return days.map((dt) => ({
      label: dt.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }),
      value: tickets.filter((t: any) => new Date(t.createdAt).toDateString() === dt.toDateString()).length,
      color: colors.blue,
    }));
  }, [tickets]);
  // KPI admin : agrégats plats ou imbriqués (kpis/stats/sla/satisfaction),
  // « — » quand la donnée est absente, jamais un 0 inventé.
  const nested = [d, d.kpis, d.stats, d.summary].filter(Boolean);
  const kpiNum = (keys: string[]) => {
    for (const src of nested) { const v = pickNum(src, keys); if (v != null) return v; }
    return null;
  };
  const slaRate = kpiNum(['slaRate', 'slaCompliance', 'slaComplianceRate']) ?? pickNum(d.sla, ['rate', 'compliance', 'respectedPercent', 'percent']);
  const slaBreaches = kpiNum(['slaBreaches', 'overdueTickets', 'overdueCount'])
    ?? pickNum(d.sla, ['breaches', 'breached', 'overdue'])
    ?? (ticketsQ.data ? tickets.filter((t: any) => t.isOverdue && !isClosedTicket(t)).length : null);
  const satisfaction = kpiNum(['satisfaction', 'avgSatisfaction', 'satisfactionAvg', 'averageRating'])
    ?? pickNum(d.satisfaction, ['average', 'avg', 'value']);
  const feedbackCount = kpiNum(['feedbackCount', 'ratingsCount']) ?? pickNum(d.satisfaction, ['count', 'feedbackCount']);
  const fmtKpi = (v: number | null, suffix = '') =>
    v == null ? '—' : `${Number.isInteger(v) ? v : v.toFixed(1)}${suffix}`;
  const kpis = [
    { label: 'Tickets ouverts', value: fmtKpi(kpiNum(['openTickets', 'openCount']) ?? (ticketsQ.data ? tickets.filter((t: any) => !isClosedTicket(t)).length : null)) },
    { label: 'SLA respecté', value: fmtKpi(slaRate, ' %') },
    { label: 'Dépassements SLA', value: fmtKpi(slaBreaches) },
    { label: 'Satisfaction /5', value: fmtKpi(satisfaction), hint: feedbackCount ? `${feedbackCount} avis` : undefined },
    { label: 'Résolution moy.', value: fmtHours(kpiNum(['avgResolutionHours', 'averageResolutionHours'])) },
    { label: 'Résolution IA', value: fmtKpi(kpiNum(['aiResolutionRate', 'aiResolutionPercent']), ' %') },
  ];
  const workloadFromDash = pickList(d, ['technicianWorkload', 'workloadByTechnician', 'workload']);
  if (!workloadFromDash.length && d.workload && typeof d.workload === 'object' && !Array.isArray(d.workload)) {
    Object.entries(d.workload).forEach(([label, value]) => {
      if (Number.isFinite(Number(value))) workloadFromDash.push({ label, value: Number(value) });
    });
  }
  const workloadItems = workloadFromDash.length
    ? workloadFromDash.map((w: any) => ({
        label: `${w.label || w.name || (w.technician ? fullName(w.technician) : fullName(w))}${w.isAvailable === false ? ' (indispo.)' : ''}`,
        value: Number(w.value ?? w.count ?? w.openTickets ?? w.assignedTickets ?? 0),
        color: colors.teal,
      })).filter((w: any) => Number.isFinite(w.value))
    : asArray(techsQ.data).map((t: any) => ({
        label: `${fullName(t)}${t.isAvailable === false ? ' (indispo.)' : ''}`,
        value: Number(t.openTickets ?? t.assignedTickets ?? t.ticketCount ?? 0),
        color: colors.teal,
      }));
  return (
    <Screen title="Vue d’ensemble" subtitle="Activité du support PC étudiant en un coup d’œil.">
      {dashQ.isError ? <ErrorBox error={dashQ.error} retry={() => dashQ.refetch()} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {kpis.map((k) => (
          <Card key={k.label} style={{ flexGrow: 1, flexBasis: '18%', minWidth: 150 }}>
            <Text style={{ fontSize: 26, fontWeight: '800', color: colors.heading }}>{k.value}</Text>
            <Text style={[styles.muted, { fontSize: 12 }]}>{k.label}</Text>
            {(k as any).hint ? <Text style={[styles.muted, { fontSize: 11 }]}>{(k as any).hint}</Text> : null}
          </Card>
        ))}
      </View>
      {dashQ.isLoading ? <Loading /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16, marginTop: 8 }}>
        <View style={{ flexGrow: 1, flexBasis: 320 }}>
          <SectionTitle>Tickets par statut</SectionTitle>
          <Card>{ticketsQ.isLoading ? <Loading /> : <StatusDonut tickets={tickets} />}</Card>
          <SectionTitle>Volume (7 derniers jours)</SectionTitle>
          <Card><Bars items={volume} /></Card>
        </View>
        <View style={{ flexGrow: 1, flexBasis: 320 }}>
          <SectionTitle>Tickets par catégorie</SectionTitle>
          <Card>{ticketsQ.isLoading ? <Loading /> : <Bars items={byCat} />}</Card>
          <SectionTitle>Charge des techniciens</SectionTitle>
          <Card>
            {techsQ.isLoading && !workloadItems.length ? <Loading />
              : techsQ.isError && !workloadItems.length ? <ErrorBox error={techsQ.error} retry={() => techsQ.refetch()} />
              : <Bars items={workloadItems} />}
          </Card>
        </View>
      </View>
      <SectionTitle action={<Pressable onPress={() => nav.setTab('incidents')}><Text style={{ color: colors.accent, fontWeight: '700' }}>Voir les incidents →</Text></Pressable>}>
        Incidents similaires
      </SectionTitle>
      {incidentsQ.isLoading ? <Loading /> : incidentsQ.isError ? <ErrorBox error={incidentsQ.error} retry={() => incidentsQ.refetch()} />
        : (incidentsQ.data?.groups || asArray(incidentsQ.data)).length === 0 ? <Empty icon="layers" title="Aucun incident groupé" text="Lancez une détection depuis l’onglet Incidents." />
        : (incidentsQ.data?.groups || asArray(incidentsQ.data)).slice(0, 4).map((g: any, i: number) => <IncidentCard key={g.id || i} group={g} nav={nav} />)}
      <SatisfactionSection tickets={tickets} />
      <SectionTitle>Exports</SectionTitle>
      <Card><CsvExportButtons kinds={['tickets', 'users']} /></Card>
      <View style={{ height: 16 }} />
      <GlobalSearch nav={nav} />
      <View style={{ marginTop: 4 }}>
        <Btn label="Base de connaissances" variant="ghost" icon="book" onPress={() => nav.go('knowledge')} />
      </View>
    </Screen>
  );
}

export function IncidentCard({ group, nav }: any) {
  const qc = useQueryClient();
  const items = group.tickets || group.items || [];
  const affected = group.affectedCount ?? items.length;
  const setStatus = useMutation({
    mutationFn: (status: string) => api.incidentStatus(group.id, status),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['incidents'] }),
  });
  return (
    <Card style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
        <Icon name="users-round" size={22} color={colors.orange} />
        <Text style={[styles.cardTitle, { flex: 1, marginVertical: 0 }]}>{group.title || group.label || group.category?.name || group.categoryName || 'Problèmes similaires'}</Text>
        <Badge label={`${affected} concerné(s)`} color={colors.orange} bg={colors.orangeSoft} />
      </View>
      <Text style={[styles.muted, { marginTop: 8 }]}>
        {group.ticketCount ?? items.length} ticket(s) · {group.memberCount ?? 0} « moi aussi » · statut {group.status || '—'}
      </Text>
      {group.description || group.summary ? <Text style={[styles.muted, { marginTop: 8 }]}>{group.description || group.summary}</Text> : null}
      {items.slice(0, 5).map((t: any) => {
        const ticket = t.ticket || t;
        return (
          <Pressable key={ticket.id} onPress={() => nav.go('ticket', { id: ticket.id })} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 7 }}>
            <Text style={{ color: colors.text, flex: 1 }} numberOfLines={1}>{ticket.code ? `${ticket.code} · ` : ''}{ticket.title}{ticket.student ? ` — ${fullName(ticket.student)}` : ''}</Text>
            <StatusBadge status={ticket.status} />
          </Pressable>
        );
      })}
      {(group.affectedStudents || []).length > 0 && (
        <View style={{ marginTop: 10 }}>
          <Text style={styles.label}>Étudiants concernés</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {group.affectedStudents.map((st: any) => (
              <Chip key={st.id} label={fullName(st)} icon="user" />
            ))}
          </View>
        </View>
      )}
      {group.id && group.status !== 'RESOLVED' && (
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
          {group.status === 'PROPOSED' ? (
            <Btn label="Confirmer l’incident" variant="accent" icon="check" loading={setStatus.isPending}
              onPress={() => setStatus.mutate('VALIDATED')} style={{ paddingVertical: 9 }} />
          ) : null}
          <Btn label="Marquer résolu (prévenir les étudiants)" variant="success" icon="check-circle" loading={setStatus.isPending}
            onPress={() => setStatus.mutate('RESOLVED')} style={{ paddingVertical: 9 }} />
        </View>
      )}
      {setStatus.isError ? <ErrorBox error={setStatus.error} /> : null}
    </Card>
  );
}

export function IncidentsScreen({ nav }: { nav: Nav }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['incidents'], queryFn: () => api.incidents() });
  const detect = useMutation({
    mutationFn: () => api.detectIncidents(),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['incidents'] }),
  });
  return (
    <Screen title="Incidents" subtitle="Groupes de tickets similaires : un même problème peut toucher plusieurs étudiants.">
      <Btn label="Lancer la détection" icon="search" loading={detect.isPending} onPress={() => detect.mutate()} />
      <View style={{ height: 16 }} />
      {detect.isError ? <ErrorBox error={detect.error} /> : null}
      {detect.isSuccess ? <SuccessBox text="Détection terminée ✓" /> : null}
      {q.isLoading ? <Loading /> : q.isError ? <ErrorBox error={q.error} retry={() => q.refetch()} />
        : (q.data?.groups || asArray(q.data)).length === 0 ? <Empty icon="layers" title="Aucun incident détecté" text="Lancez la détection pour regrouper les problèmes similaires." />
        : (q.data?.groups || asArray(q.data)).map((g: any, i: number) => <IncidentCard key={g.id || i} group={g} nav={nav} />)}
    </Screen>
  );
}

export function AdminUsers({ nav }: { nav: Nav }) {
  const qc = useQueryClient();
  const [search, setSearch] = useState('');
  const [form, setForm] = useState({ firstName: '', lastName: '', email: '', password: '', role: 'STUDENT' });
  const [notice, setNotice] = useState('');
  const q = useQuery({ queryKey: ['admin-users'], queryFn: () => api.adminUsers() });
  const create = useMutation({
    mutationFn: () => api.adminCreateUser(form),
    onSuccess: () => { setNotice('Utilisateur créé ✓'); setForm({ firstName: '', lastName: '', email: '', password: '', role: 'STUDENT' }); qc.invalidateQueries({ queryKey: ['admin-users'] }); },
  });
  const toggle = useMutation({
    mutationFn: (u: any) => api.adminUpdateUser(u.id, { isActive: u.isActive === false }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-users'] }),
  });
  const users = asArray(q.data).filter((u: any) => !search || `${fullName(u)} ${u.email} ${u.role}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <Screen title="Utilisateurs" subtitle="Étudiants, techniciens et administrateurs.">
      {notice ? <SuccessBox text={notice} /> : null}
      <Field placeholder="Rechercher un utilisateur…" value={search} onChangeText={setSearch} />
      {q.isLoading ? <Loading /> : q.isError ? <ErrorBox error={q.error} retry={() => q.refetch()} />
        : users.length === 0 ? <Empty icon="users" title="Aucun utilisateur" />
        : users.map((u: any) => (
          <Card key={u.id} style={{ marginBottom: 10 }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <Avatar user={u} size={42} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.text }}>{fullName(u)}</Text>
                <Text style={[styles.muted, { fontSize: 13 }]}>{u.email}</Text>
              </View>
              <Badge label={u.role === 'STUDENT' ? 'Étudiant' : u.role === 'TECHNICIAN' ? 'Technicien' : 'Admin'}
                color={u.role === 'ADMIN' ? colors.purple : colors.accent} bg={u.role === 'ADMIN' ? colors.purpleSoft : colors.accentSoft} />
            </View>
            <View style={{ marginTop: 6 }}>
              <ToggleRow label={u.isActive === false ? 'Compte désactivé' : 'Compte actif'} value={u.isActive !== false} onChange={() => toggle.mutate(u)} />
            </View>
          </Card>
        ))}
      <SectionTitle>Créer un utilisateur</SectionTitle>
      <Card>
        {create.isError ? <ErrorBox error={create.error} /> : null}
        <Field label="Prénom" value={form.firstName} onChangeText={(v: string) => setForm({ ...form, firstName: v })} />
        <Field label="Nom" value={form.lastName} onChangeText={(v: string) => setForm({ ...form, lastName: v })} />
        <Field label="E-mail" value={form.email} onChangeText={(v: string) => setForm({ ...form, email: v })} autoCapitalize="none" keyboardType="email-address" />
        <Field label="Mot de passe initial" value={form.password} onChangeText={(v: string) => setForm({ ...form, password: v })} secureTextEntry />
        <Text style={styles.label}>Rôle</Text>
        <View style={{ flexDirection: 'row', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
          {[['STUDENT', 'Étudiant'], ['TECHNICIAN', 'Technicien'], ['ADMIN', 'Admin']].map(([r, l]) => (
            <Chip key={r} label={l} active={form.role === r} onPress={() => setForm({ ...form, role: r })} />
          ))}
        </View>
        <Btn label="Créer l’utilisateur" icon="plus" loading={create.isPending}
          disabled={!form.firstName || !form.email || !form.password} onPress={() => create.mutate()} />
      </Card>
    </Screen>
  );
}

export function AdminSettings({ nav }: { nav: Nav }) {
  const qc = useQueryClient();
  const rulesQ = useQuery({ queryKey: ['priority-rules'], queryFn: () => api.priorityRules() });
  const catsQ = useQuery({ queryKey: ['categories'], queryFn: () => api.categories() });
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [catName, setCatName] = useState('');
  const [notice, setNotice] = useState('');
  const save = useMutation({
    mutationFn: () => {
      const payload: any = {};
      Object.entries(edits).forEach(([k, v]) => { payload[k] = Number(v); });
      return api.updatePriorityRules(payload);
    },
    onSuccess: () => { setNotice('Règles de priorité enregistrées ✓'); setEdits({}); qc.invalidateQueries({ queryKey: ['priority-rules'] }); },
  });
  const addCat = useMutation({
    mutationFn: () => api.createCategory({ name: catName, slug: catName.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-') }),
    onSuccess: () => { setNotice('Catégorie ajoutée ✓'); setCatName(''); qc.invalidateQueries({ queryKey: ['categories'] }); },
  });
  const rules: any = rulesQ.data?.rules || rulesQ.data || {};
  const numericKeys = Object.keys(rules).filter((k) => typeof rules[k] === 'number');
  return (
    <Screen title="Paramètres" subtitle="Pondérations de priorité, délais SLA et catégories.">
      {notice ? <SuccessBox text={notice} /> : null}
      <SectionTitle>Priorité & SLA</SectionTitle>
      <Card>
        {rulesQ.isLoading ? <Loading /> : rulesQ.isError ? <ErrorBox error={rulesQ.error} retry={() => rulesQ.refetch()} />
          : numericKeys.length === 0 ? <Text style={styles.muted}>Aucune règle numérique renvoyée par le serveur.</Text>
          : numericKeys.map((k) => (
            <Field key={k} label={k} keyboardType="numeric"
              value={edits[k] ?? String(rules[k])}
              onChangeText={(v: string) => setEdits({ ...edits, [k]: v })} />
          ))}
        {save.isError ? <ErrorBox error={save.error} /> : null}
        <Btn label="Enregistrer les règles" icon="check" loading={save.isPending} disabled={Object.keys(edits).length === 0} onPress={() => save.mutate()} />
      </Card>
      <SectionTitle>Catégories</SectionTitle>
      <Card>
        {catsQ.isLoading ? <Loading /> : catsQ.isError ? <ErrorBox error={catsQ.error} retry={() => catsQ.refetch()} /> : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            {asArray(catsQ.data).map((c: any) => <Chip key={c.id} label={`${c.name}${c.kind ? ` · ${c.kind}` : ''}`} />)}
          </View>
        )}
        {addCat.isError ? <ErrorBox error={addCat.error} /> : null}
        <Field label="Nouvelle catégorie" value={catName} onChangeText={setCatName} placeholder="Ex. : Imprimantes" />
        <Btn label="Ajouter la catégorie" icon="plus" variant="accent" loading={addCat.isPending} disabled={!catName.trim()} onPress={() => addCat.mutate()} />
      </Card>
      <SectionTitle>Supervision</SectionTitle>
      <View style={{ gap: 10 }}>
        <Btn label="Base de connaissances (validation)" variant="ghost" icon="book" onPress={() => nav.go('knowledge')} />
        <Btn label="Incidents similaires" variant="ghost" icon="layers" onPress={() => nav.setTab('incidents')} />
        <Btn label="Rendez-vous" variant="ghost" icon="calendar" onPress={() => nav.go('appointments')} />
      </View>
    </Screen>
  );
}
