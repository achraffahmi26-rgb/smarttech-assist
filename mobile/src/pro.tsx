import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, asArray } from './api';
import { useAuth } from './store';
import { colors } from './theme';
import { Icon } from './icons';
import {
  Avatar, Badge, Btn, Card, Chip, Confirm, Empty, ErrorBox, Field, Loading, Nav, PriorityBadge,
  Screen, SectionTitle, StatusBadge, SuccessBox, TicketCard, ToggleRow, fmtDate, fullName, timeAgo,
  statusMeta, styles, useWide,
} from './components';

const num = (obj: any, keys: string[], fallback = 0) => {
  for (const k of keys) { const v = obj?.[k]; if (v != null && !isNaN(Number(v))) return Number(v); }
  return fallback;
};
const statEntries = (d: any): [string, number][] => {
  if (!d || typeof d !== 'object') return [];
  const src = d.stats || d.summary || d;
  return Object.entries(src).filter(([, v]) => typeof v === 'number') as [string, number][];
};
const LABELS: Record<string, string> = {
  totalTickets: 'Tickets au total', openTickets: 'Tickets ouverts', resolvedTickets: 'Résolus',
  overdueTickets: 'En retard (SLA)', urgentTickets: 'Urgents', myTickets: 'Mes tickets',
  unassignedTickets: 'Non assignés', avgResolutionHours: 'Résolution moy. (h)',
  satisfaction: 'Satisfaction /5', aiResolutionRate: 'Résolution IA %', slaRate: 'SLA respecté %',
  totalUsers: 'Utilisateurs', totalStudents: 'Étudiants', totalTechnicians: 'Techniciens',
  pendingQuotes: 'Devis en attente', appointmentsToday: "RDV aujourd'hui",
  satisfactionAvg: 'Satisfaction /5', feedbackCount: 'Évaluations', slaBreaches: 'Dépassements SLA',
  quotesAccepted: 'Devis acceptés', quotesRefused: 'Devis refusés',
};
function KpiGrid({ data }: { data: any }) {
  const entries = statEntries(data);
  if (!entries.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {entries.slice(0, 8).map(([k, v]) => (
        <Card key={k} style={{ flexGrow: 1, flexBasis: '22%', minWidth: 140 }}>
          <Text style={{ fontSize: 26, fontWeight: '800', color: colors.navy }}>{Number.isInteger(v) ? v : v.toFixed(1)}</Text>
          <Text style={[styles.muted, { fontSize: 12 }]}>{LABELS[k] || k}</Text>
        </Card>
      ))}
    </View>
  );
}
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

/* ---------------- TECHNICIEN ---------------- */
export function TechDashboard({ nav }: { nav: Nav }) {
  const user = useAuth((s) => s.user)!;
  const dashQ = useQuery({ queryKey: ['dashboard'], queryFn: () => api.dashboard() });
  const ticketsQ = useQuery({ queryKey: ['tickets'], queryFn: () => api.tickets() });
  const tickets = asArray(ticketsQ.data);
  const urgent = tickets.filter((t: any) => t.isOverdue || Number(t.priorityScore) >= 70)
    .sort((a: any, b: any) => Number(b.priorityScore || 0) - Number(a.priorityScore || 0));
  return (
    <Screen title={`Bonjour, ${user.firstName}`} subtitle="File prioritaire : urgents et retards SLA d’abord.">
      {dashQ.isLoading ? <Loading /> : dashQ.isError ? <ErrorBox error={dashQ.error} retry={() => dashQ.refetch()} /> : <KpiGrid data={dashQ.data} />}
      <SectionTitle action={<Pressable onPress={() => nav.setTab('tickets')}><Text style={{ color: colors.accent, fontWeight: '700' }}>Toute la file →</Text></Pressable>}>
        ⚠ Urgents / en retard ({urgent.length})
      </SectionTitle>
      {ticketsQ.isLoading ? <Loading /> : ticketsQ.isError ? <ErrorBox error={ticketsQ.error} retry={() => ticketsQ.refetch()} />
        : urgent.length === 0 ? <Empty icon="check-circle" title="Rien d’urgent" text="Aucun ticket urgent ou en retard. Beau travail." />
        : urgent.slice(0, 6).map((t: any) => <TicketCard key={t.id} ticket={t} showStudent onPress={() => nav.go('ticket', { id: t.id })} />)}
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
        <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: colors.navy }} numberOfLines={2}>{ticket.title}</Text>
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
                  {selected.isOverdue ? <Badge label="⚠ SLA dépassé" color="#fff" bg={colors.red} /> : null}</View>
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

/* ---------------- ADMIN ---------------- */
export function AdminDashboard({ nav }: { nav: Nav }) {
  const dashQ = useQuery({ queryKey: ['dashboard'], queryFn: () => api.dashboard() });
  const ticketsQ = useQuery({ queryKey: ['tickets'], queryFn: () => api.tickets() });
  const techsQ = useQuery({ queryKey: ['technicians'], queryFn: () => api.technicians() });
  const incidentsQ = useQuery({ queryKey: ['incidents'], queryFn: () => api.incidents() });
  const tickets = asArray(ticketsQ.data);
  const d: any = dashQ.data || {};
  const byCat = useMemo(() => {
    const m: Record<string, number> = {};
    tickets.forEach((t: any) => { const k = t.category?.name || 'Autre'; m[k] = (m[k] || 0) + 1; });
    return Object.entries(m).map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
  }, [tickets]);
  const volume = useMemo(() => {
    const days = [...Array(7)].map((_, i) => { const dt = new Date(); dt.setDate(dt.getDate() - (6 - i)); return dt; });
    return days.map((dt) => ({
      label: dt.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' }),
      value: tickets.filter((t: any) => new Date(t.createdAt).toDateString() === dt.toDateString()).length,
      color: colors.blue,
    }));
  }, [tickets]);
  const kpis = [
    { label: 'Tickets ouverts', value: num(d, ['openTickets'], tickets.filter((t: any) => !['RESOLU', 'CLOTURE', 'ANNULE'].includes(t.status)).length) },
    { label: 'Résolution moy. (h)', value: num(d, ['avgResolutionHours', 'averageResolutionHours']) },
    { label: 'Résolution IA %', value: num(d, ['aiResolutionRate', 'aiResolutionPercent']) },
    { label: 'Satisfaction /5', value: num(d, ['satisfaction', 'avgSatisfaction', 'satisfactionAvg']) },
    { label: 'SLA respecté %', value: num(d, ['slaRate', 'slaCompliance']) },
  ];
  return (
    <Screen title="Vue d’ensemble" subtitle="Activité du support PC étudiant en un coup d’œil.">
      {dashQ.isError ? <ErrorBox error={dashQ.error} retry={() => dashQ.refetch()} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
        {kpis.map((k) => (
          <Card key={k.label} style={{ flexGrow: 1, flexBasis: '18%', minWidth: 150 }}>
            <Text style={{ fontSize: 26, fontWeight: '800', color: colors.navy }}>{Number.isInteger(k.value) ? k.value : k.value.toFixed(1)}</Text>
            <Text style={[styles.muted, { fontSize: 12 }]}>{k.label}</Text>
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
            {techsQ.isLoading ? <Loading /> : techsQ.isError ? <ErrorBox error={techsQ.error} retry={() => techsQ.refetch()} />
              : <Bars items={asArray(techsQ.data).map((t: any) => ({ label: `${fullName(t)}${t.isAvailable === false ? ' (indispo.)' : ''}`, value: Number(t.openTickets || 0), color: colors.teal }))} />}
          </Card>
        </View>
      </View>
      <SectionTitle action={<Pressable onPress={() => nav.setTab('incidents')}><Text style={{ color: colors.accent, fontWeight: '700' }}>Voir les incidents →</Text></Pressable>}>
        Incidents similaires
      </SectionTitle>
      {incidentsQ.isLoading ? <Loading /> : incidentsQ.isError ? <ErrorBox error={incidentsQ.error} retry={() => incidentsQ.refetch()} />
        : (incidentsQ.data?.groups || asArray(incidentsQ.data)).length === 0 ? <Empty icon="layers" title="Aucun incident groupé" text="Lancez une détection depuis l’onglet Incidents." />
        : (incidentsQ.data?.groups || asArray(incidentsQ.data)).slice(0, 4).map((g: any, i: number) => <IncidentCard key={g.id || i} group={g} nav={nav} />)}
      <View style={{ marginTop: 16 }}>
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
