import React, { useMemo, useRef, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as ImagePicker from 'expo-image-picker';
import { api, asArray } from './api';
import { useAuth } from './store';
import { colors } from './theme';
import { Icon } from './icons';
import {
  APPT_TYPES, Avatar, Badge, BellButton, Btn, Card, Chip, Confirm, Empty, ErrorBox, Field,
  FreeBanner, GlobalSearch, KbFeedback, Loading, MiniStepper, Nav, PriorityBadge, Screen,
  SectionTitle, Stars, StatusBadge, Stepper, SuccessBox, TicketCard, TicketCodeOpener,
  TicketQrView, ToggleRow, apptTypeLabel, fmtDate, fullName, helpfulRateLabel,
  notifPriorityMeta, statusMeta, styles, timeAgo, useUnreadCount, useWide,
} from './components';
import { rtlAlign, useT } from './i18n';

const invalidate = (qc: any, keys: string[]) => keys.forEach((k) => qc.invalidateQueries({ queryKey: [k] }));

/* ---------------- AUTH ---------------- */
const DEMO = [
  { label: 'Étudiant', email: 'student@smarttech.local', password: 'Student123!' },
  { label: 'Technicien', email: 'tech@smarttech.local', password: 'Tech123!' },
  { label: 'Admin', email: 'admin@smarttech.local', password: 'Admin123!' },
];

export function AuthScreen() {
  const setSession = useAuth((s) => s.setSession);
  const sessionMessage = useAuth((s) => s.sessionMessage);
  const { t: tr } = useT();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  // 2FA : le serveur peut répondre { requires2fa: true } sans jeton.
  const [needs2fa, setNeeds2fa] = useState(false);
  const [code2fa, setCode2fa] = useState('');
  const [pendingCreds, setPendingCreds] = useState<{ email: string; password: string } | null>(null);
  const [pendingToken, setPendingToken] = useState<string | undefined>(undefined);
  const mut = useMutation({
    mutationFn: (creds?: { email: string; password: string }) => {
      if (needs2fa && pendingCreds) {
        return api.login({ ...pendingCreds, code: code2fa.trim(), ...(pendingToken ? { pendingToken } : {}) });
      }
      return mode === 'login' || creds
        ? api.login(creds || { email: email.trim(), password })
        : api.register({ email: email.trim(), password, firstName, lastName });
    },
    onSuccess: (d: any, creds) => {
      if (d?.requires2fa || d?.requiresTwoFactor) {
        setPendingCreds(creds || { email: email.trim(), password });
        setPendingToken(d.pendingToken || d.tempToken || undefined);
        setNeeds2fa(true);
        return;
      }
      if (d?.token && d?.user) setSession(d.token, d.user);
    },
  });
  return (
    <Screen>
      <View style={{ maxWidth: 460, width: '100%', alignSelf: 'center', marginTop: 24 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 8 }}>
          <View style={{ width: 52, height: 52, borderRadius: 14, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="wrench" size={26} color="#fff" />
          </View>
          <View>
            <Text style={{ fontSize: 24, fontWeight: '800', color: colors.heading }}>SmartTech Assist</Text>
            <Text style={styles.muted}>Support PC pour les étudiants EMSI</Text>
          </View>
        </View>
        <FreeBanner />
        <Card>
          <Text style={[styles.h2, { marginBottom: 16 }]}>{needs2fa ? tr('twoFactor') : mode === 'login' ? 'Connexion' : 'Créer un compte étudiant'}</Text>
          {sessionMessage && !needs2fa ? <ErrorBox error={new Error(sessionMessage)} /> : null}
          {mut.isError ? <ErrorBox error={mut.error} /> : null}
          {needs2fa ? (
            <>
              <Text style={[styles.muted, { marginBottom: 12 }]}>
                Entrez le code à 6 chiffres de votre application d’authentification pour terminer la connexion.
              </Text>
              <Field label="Code de vérification" value={code2fa} onChangeText={setCode2fa}
                placeholder="123456" keyboardType="number-pad" autoComplete="one-time-code" maxLength={8} />
              <Btn label={tr('login')} loading={mut.isPending} disabled={code2fa.trim().length < 6}
                onPress={() => mut.mutate(undefined)} />
              <Pressable onPress={() => { setNeeds2fa(false); setCode2fa(''); setPendingCreds(null); }}
                style={{ marginTop: 14, alignItems: 'center', paddingVertical: 6 }}>
                <Text style={{ color: colors.accent, fontWeight: '700' }}>Retour à la connexion</Text>
              </Pressable>
            </>
          ) : (
            <>
          {mode === 'register' && (
            <>
              <Field label={tr('firstName')} value={firstName} onChangeText={setFirstName} placeholder="Votre prénom" />
              <Field label={tr('lastName')} value={lastName} onChangeText={setLastName} placeholder="Votre nom" />
            </>
          )}
          <Field label={tr('email')} value={email} onChangeText={setEmail} placeholder="prenom.nom@emsi-edu.ma" autoCapitalize="none" keyboardType="email-address" />
          <Field label={tr('password')} value={password} onChangeText={setPassword} placeholder="••••••••" secureTextEntry />
          <Btn
            label={mode === 'login' ? tr('login') : tr('register')}
            loading={mut.isPending}
            disabled={!email || !password || (mode === 'register' && (!firstName || !lastName))}
            onPress={() => mut.mutate(undefined)}
          />
          <Pressable onPress={() => setMode(mode === 'login' ? 'register' : 'login')} style={{ marginTop: 14, alignItems: 'center', paddingVertical: 6 }}>
            <Text style={{ color: colors.accent, fontWeight: '700' }}>
              {mode === 'login' ? 'Pas encore de compte ? S’inscrire' : 'Déjà un compte ? Se connecter'}
            </Text>
          </Pressable>
            </>
          )}
        </Card>
        <Text style={[styles.label, { marginTop: 20 }]}>Comptes de démonstration (local)</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {DEMO.map((d) => (
            <Chip key={d.email} label={`${d.label} · ${d.email}`} icon="user" onPress={() => { setEmail(d.email); setPassword(d.password); mut.mutate({ email: d.email, password: d.password }); }} />
          ))}
        </View>
        <Text style={[styles.muted, { marginTop: 12, fontSize: 12 }]}>
          Vos fichiers personnels et mots de passe ne vous seront jamais demandés.
        </Text>
      </View>
    </Screen>
  );
}

/* --- Agrégats dashboard étudiant : lecture défensive (nouveau contrat
   role-aware comme ancien backend), repli sur tickets/notifications. --- */
const dashPick = (obj: any, keys: string[]) => {
  for (const k of keys) if (obj?.[k] != null) return obj[k];
  return undefined;
};
const dashList = (obj: any, keys: string[]): any[] => {
  const v = dashPick(obj, keys);
  if (Array.isArray(v)) return v;
  if (Array.isArray(v?.items)) return v.items;
  if (Array.isArray(v?.data)) return v.data;
  return [];
};
/** Compteurs par statut : objet, tableau {status,count}, ou clés groupées. */
function statusCountsOf(dash: any, tickets: any[]) {
  const groups = { open: 0, waiting: 0, resolved: 0, cancelled: 0 };
  const addStatus = (status: string, n: number) => {
    const s = String(status || '').toUpperCase();
    if (['NOUVEAU', 'EN_ANALYSE', 'ASSIGNE', 'EN_COURS', 'OPEN', 'OUVERT', 'ENCOURS'].includes(s)) groups.open += n;
    else if (s.startsWith('EN_ATTENTE') || ['WAITING', 'ENATTENTE'].includes(s)) groups.waiting += n;
    else if (['RESOLU', 'CLOTURE', 'RESOLVED', 'CLOSED'].includes(s)) groups.resolved += n;
    else if (['ANNULE', 'CANCELLED', 'CANCELED'].includes(s)) groups.cancelled += n;
  };
  const raw = dashPick(dash, ['statusCounts', 'ticketsByStatus', 'byStatus', 'statusSummary', 'ticketStatusCounts']);
  let found = false;
  if (Array.isArray(raw)) {
    raw.forEach((e: any) => { const n = Number(e?.count ?? e?.value ?? e?.total); if (Number.isFinite(n)) { found = true; addStatus(e?.status || e?.key || e?.label, n); } });
  } else if (raw && typeof raw === 'object') {
    Object.entries(raw).forEach(([k, v]) => { const n = Number(v); if (Number.isFinite(n)) { found = true; addStatus(k, n); } });
  }
  if (!found) {
    const grouped: Array<[keyof typeof groups, string[]]> = [
      ['open', ['openTickets', 'openCount', 'ticketsOpen']],
      ['waiting', ['waitingTickets', 'waitingCount', 'pendingTickets']],
      ['resolved', ['resolvedTickets', 'resolvedCount', 'closedTickets']],
      ['cancelled', ['cancelledTickets', 'cancelledCount']],
    ];
    grouped.forEach(([g, keys]) => {
      const v = dashPick(dash, keys) ?? dashPick(dash?.stats, keys) ?? dashPick(dash?.summary, keys);
      if (v != null && Number.isFinite(Number(v))) { found = true; groups[g] = Number(v); }
    });
  }
  if (!found) tickets.forEach((t: any) => addStatus(t.status, 1));
  return groups;
}
function alertText(a: any): string {
  if (typeof a === 'string') return a;
  const device = a?.device ? [a.device.brand, a.device.model].filter(Boolean).join(' ') : a?.deviceName;
  const main = a?.message || a?.title || a?.warning || a?.detail || a?.label || 'Alerte santé du PC';
  return device ? `${device} : ${main}` : String(main);
}
function notifText(n: any): { title: string; body?: string } {
  return {
    title: String(n?.title || n?.message || n?.body || 'Notification'),
    body: n?.title && (n?.body || n?.message) ? String(n.body || n.message) : undefined,
  };
}

/* ---------------- HOME (étudiant) — forme approuvée par Fahmi ---------------- */
export function HomeScreen({ nav }: { nav: Nav }) {
  const { lang, t: tr } = useT();
  const user = useAuth((s) => s.user)!;
  const [q, setQ] = useState('');
  const ticketsQ = useQuery({ queryKey: ['tickets'], queryFn: () => api.tickets() });
  const notifQ = useQuery({ queryKey: ['notifications'], queryFn: () => api.notifications() });
  const incidentsQ = useQuery({ queryKey: ['incidents-available'], queryFn: () => api.incidentsAvailable() });
  const dashQ = useQuery({ queryKey: ['dashboard'], queryFn: () => api.dashboard() });
  const dash: any = dashQ.data || {};
  const dashNextAppt = dashPick(dash, ['nextAppointment', 'nextIntervention', 'upcomingAppointment', 'appointment']);
  // Repli ancien backend : ne charger les RDV que si le dashboard ne les donne pas.
  const apptsQ = useQuery({
    queryKey: ['appointments'], queryFn: () => api.appointments(),
    enabled: dashQ.isFetched && !dashNextAppt,
  });
  const incident = asArray(incidentsQ.data)[0];
  const tickets = asArray(ticketsQ.data);
  const { data: unread = 0 } = useUnreadCount();
  const latest = tickets[0];
  const pendingQuote = tickets.flatMap((t: any) => (t.quotes || []).filter((x: any) => ['PENDING', 'EN_ATTENTE'].includes(String(x.status || '').toUpperCase())).map((x: any) => ({ t, x })))[0]
    || tickets.find((t: any) => t.status === 'EN_ATTENTE_APPROBATION');
  const wide = useWide();
  const openCount = tickets.filter((t: any) => !['RESOLU', 'CLOTURE', 'ANNULE'].includes(t.status)).length;
  const counts = statusCountsOf(dash, tickets);
  const statusChips = [
    { label: statusMeta('EN_COURS').label, value: counts.open, color: colors.teal, bg: colors.tealSoft },
    { label: tr('waiting'), value: counts.waiting, color: colors.purple, bg: colors.purpleSoft },
    { label: tr('resolved'), value: counts.resolved, color: colors.green, bg: colors.greenSoft },
    ...(counts.cancelled > 0 ? [{ label: 'Annulés', value: counts.cancelled, color: colors.slate, bg: colors.slateSoft }] : []),
  ];
  const nextAppt = dashNextAppt || asArray(apptsQ.data)
    .filter((a: any) => !['ANNULE', 'CANCELLED'].includes(String(a.status || '').toUpperCase())
      && new Date(a.startsAt || a.startAt || a.date).getTime() > Date.now() - 3600_000)
    .sort((a: any, b: any) => new Date(a.startsAt || a.startAt || a.date).getTime() - new Date(b.startsAt || b.startAt || b.date).getTime())[0];
  const repairsRaw = dashPick(dash, ['repairHistory', 'repairs', 'recentRepairs']);
  const repairsList: any[] = Array.isArray(repairsRaw) ? repairsRaw
    : Array.isArray(repairsRaw?.items) ? repairsRaw.items
    : repairsRaw?.latest ? [repairsRaw.latest] : [];
  const resolvedTickets = tickets.filter((t: any) => ['RESOLU', 'CLOTURE'].includes(t.status));
  const repairCount = Number(repairsRaw?.count ?? dashPick(dash, ['repairCount', 'repairsCount'])
    ?? (repairsList.length || resolvedTickets.length));
  const latestRepair = repairsList[0] || (resolvedTickets[0]
    ? { summary: resolvedTickets[0].title, createdAt: resolvedTickets[0].updatedAt || resolvedTickets[0].createdAt }
    : null);
  const healthAlerts: any[] = dashList(dash, ['healthAlerts', 'pcHealthAlerts', 'healthWarnings'])
    .concat(dashList(dash?.health, ['alerts', 'warnings']))
    .filter((a: any, i: number, arr: any[]) => arr.findIndex((x: any) => alertText(x) === alertText(a)) === i);
  const unreadSorted = (list: any[]) => list
    .filter((n: any) => !n.readAt && !n.isRead)
    .sort((a: any, b: any) =>
      notifPriorityMeta(a).rank - notifPriorityMeta(b).rank
      || new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  const dashNotifs = unreadSorted(dashList(dash, ['importantNotifications', 'notifications']));
  const importantNotifs = dashNotifs.length ? dashNotifs : unreadSorted(asArray(notifQ.data));
  const quick = [
    { icon: 'ticket', label: tr('myTickets'), meta: `${openCount} ${tr('inProgress')}`, go: () => nav.setTab('tickets') },
    { icon: 'calendar', label: tr('appointments'), meta: tr('bookSlot'), go: () => nav.go('appointments') },
    { icon: 'help', label: tr('helpCenter'), meta: tr('stepGuides'), go: () => nav.go('help') },
    { icon: 'laptop', label: tr('myPc'), meta: tr('repairHistory'), go: () => nav.go('mypc') },
  ];
  return (
    <Screen>
      <View style={{ flexDirection: 'row', alignItems: 'flex-start', marginBottom: 22 }}>
        <View style={{ flex: 1 }}>
          <Text style={[{ color: colors.muted, fontSize: 14 }, rtlAlign(lang)]}>{tr('hello')}</Text>
          <Text style={{ fontSize: 26, fontWeight: '800', color: colors.heading }}>{user.firstName}</Text>
        </View>
        <BellButton nav={nav} />
      </View>

      <Text style={[{ fontSize: 30, lineHeight: 36, fontWeight: '800', color: colors.heading, marginBottom: 16 }, rtlAlign(lang)]}>
        {tr('whatProblem')}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 16, paddingHorizontal: 16, marginBottom: 16 }}>
        <Pressable onPress={() => nav.go('help', { q })} accessibilityLabel="Rechercher">
          <Icon name="search" size={18} color={colors.muted} />
        </Pressable>
        <TextInput
          value={q} onChangeText={setQ} placeholder={tr('searchProblem')}
          placeholderTextColor={colors.placeholder} style={{ flex: 1, paddingVertical: 15, fontSize: 15, color: colors.text }}
          onSubmitEditing={() => nav.go('help', { q })}
          returnKeyType="search"
        />
      </View>

      <View style={{ backgroundColor: colors.navy, borderRadius: 24, padding: 22, marginBottom: 16 }}>
        <View style={{ alignSelf: 'flex-start', backgroundColor: colors.accentSolid, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 }}>
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800', letterSpacing: 0.6 }}>{tr('aiAssistant')}</Text>
        </View>
        <Text style={{ color: '#fff', fontSize: 23, fontWeight: '800', marginTop: 14 }}>{tr('smartDiagnosis')}</Text>
        <Text style={{ color: colors.onNavySoft, marginTop: 6, marginBottom: 18, lineHeight: 21, fontSize: 15 }}>
          Décrivez le problème, l’IA vous guide étape par étape avant de déranger un technicien.
        </Text>
        <Pressable onPress={() => nav.setTab('ai')} style={({ pressed }) => [{ backgroundColor: colors.pearl, borderRadius: 14, paddingVertical: 15, alignItems: 'center' }, pressed && { opacity: 0.85, transform: [{ scale: 0.98 }] }]}>
          <Text style={{ color: '#0B3048', fontWeight: '800', fontSize: 15 }}>{tr('startDiagnosis')}</Text>
        </Pressable>
      </View>

      {pendingQuote && (
        <Pressable onPress={() => nav.go('ticket', { id: (pendingQuote as any).t?.id || (pendingQuote as any).id })} style={{ backgroundColor: colors.quoteAmber, borderWidth: 1, borderColor: colors.amberBorder, borderRadius: 20, padding: 16, marginBottom: 16, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Icon name="alert-circle" size={22} color={colors.orange} />
          <Text style={{ flex: 1, color: colors.amberText }}>
            <Text style={{ fontWeight: '800' }}>Un devis de pièce attend votre décision.</Text> Aucune pièce ne sera remplacée sans votre accord explicite.
          </Text>
          <Icon name="chevron-right" size={20} color={colors.orange} />
        </Pressable>
      )}

      {incident && (
        <Pressable onPress={() => nav.go('incidents')} style={{ backgroundColor: colors.orangeSoft, borderWidth: 1, borderColor: colors.amberBorder, borderRadius: 20, padding: 16, marginBottom: 16, flexDirection: 'row', gap: 10, alignItems: 'center' }}>
          <Icon name="users-round" size={24} color={colors.orange} />
          <Text style={{ flex: 1, color: colors.amberText, lineHeight: 20 }}>
            <Text style={{ fontWeight: '800' }}>{incident.affectedCount} étudiant(s) concernés</Text> par un problème similaire au vôtre ?
            Signalez-vous en un geste, sans ticket en double.
          </Text>
          <Icon name="chevron-right" size={20} color={colors.orange} />
        </Pressable>
      )}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14, marginBottom: 16 }}>
        {quick.map((c) => (
          <Card key={c.label} onPress={c.go} style={{ width: wide ? '23.5%' : '47.5%', flexGrow: 1, borderRadius: 20, padding: 18 }}>
            <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: colors.tealSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 14 }}>
              <Icon name={c.icon} size={21} color={colors.teal} />
            </View>
            <Text style={{ fontSize: 16, fontWeight: '800', color: colors.heading }}>{c.label}</Text>
            <Text style={[styles.muted, { fontSize: 13, marginTop: 3 }]}>{c.meta}</Text>
          </Card>
        ))}
      </View>

      {ticketsQ.isLoading ? <Loading /> : ticketsQ.isError ? <ErrorBox error={ticketsQ.error} retry={() => ticketsQ.refetch()} />
        : !latest ? (
          <Empty icon="ticket" title="Aucune demande pour le moment" text="Décrivez votre problème à l’assistant IA ou créez un ticket : c’est gratuit."
            action={<Btn label="Créer un ticket" icon="plus" onPress={() => nav.go('createTicket')} />} />
        ) : (
          <Card onPress={() => nav.go('ticket', { id: latest.id })} style={{ borderRadius: 20, padding: 20, marginBottom: 16 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start' }}>
              <Text style={{ flex: 1, fontSize: 17, fontWeight: '800', color: colors.heading }} numberOfLines={2}>{latest.title}</Text>
              <StatusBadge status={latest.status} />
            </View>
            <Text style={[styles.muted, { fontSize: 13, marginTop: 6 }]}>
              Ticket {latest.code ? `#${String(latest.code).replace(/^#/, '')}` : ''} · {latest.technician ? 'Technicien assigné' : 'En attente d’assignation'} · {timeAgo(latest.updatedAt || latest.createdAt)}
            </Text>
            <MiniStepper status={latest.status} />
          </Card>
        )}
      {/* --- Sections décisionnelles (dashboard role-aware, replis locaux) --- */}
      <SectionTitle>{tr('overviewSection')}</SectionTitle>
      <Card style={{ borderRadius: 20, padding: 18, marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {statusChips.map((c) => (
            <Pressable key={c.label} onPress={() => nav.setTab('tickets')}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: c.bg, borderRadius: 999, paddingHorizontal: 13, paddingVertical: 8 }}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.color }} />
              <Text style={{ color: colors.heading, fontWeight: '700', fontSize: 13 }}>{c.label} · {c.value}</Text>
            </Pressable>
          ))}
        </View>
        <Text style={[styles.muted, { fontSize: 12, marginTop: 10 }]}>
          {counts.waiting > 0
            ? 'Un ticket attend votre réponse ou votre décision : ouvrez-le pour débloquer la suite.'
            : counts.open > 0
              ? 'Vos demandes en cours sont suivies par les techniciens, sans frais.'
              : 'Rien en cours : décrivez un problème à l’assistant IA quand vous en avez un.'}
        </Text>
      </Card>

      <Card onPress={() => nav.go('appointments')} style={{ borderRadius: 20, padding: 18, marginBottom: 12 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: colors.tealSoft, alignItems: 'center', justifyContent: 'center' }}>
            <Icon name="calendar" size={21} color={colors.teal} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 16, fontWeight: '800', color: colors.heading }}>{tr('nextIntervention')}</Text>
            {nextAppt ? (
              <Text style={[styles.muted, { fontSize: 13, marginTop: 3, lineHeight: 19 }]}>
                {fmtDate(nextAppt.startsAt || nextAppt.startAt || nextAppt.date)}
                {nextAppt.technician ? ` · ${fullName(nextAppt.technician)}` : ''}
                {nextAppt.ticket?.code ? ` · Ticket ${nextAppt.ticket.code}` : nextAppt.ticket?.title ? ` · ${nextAppt.ticket.title}` : ''}
                {nextAppt.location ? ` · ${nextAppt.location}` : ''}
              </Text>
            ) : (
              <Text style={[styles.muted, { fontSize: 13, marginTop: 3 }]}>
                Aucun rendez-vous à venir. Réservez un créneau gratuit si vous préférez voir un technicien.
              </Text>
            )}
          </View>
          <Icon name="chevron-right" size={20} color={colors.muted} />
        </View>
      </Card>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12, marginBottom: 12 }}>
        <Card onPress={() => nav.go('mypc')} style={{ flexGrow: 1, flexBasis: '46%', minWidth: 150, borderRadius: 20, padding: 18 }}>
          <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: colors.tealSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
            <Icon name="wrench" size={21} color={colors.teal} />
          </View>
          <Text style={{ fontSize: 16, fontWeight: '800', color: colors.heading }}>{tr('repairHistory')}</Text>
          <Text style={[styles.muted, { fontSize: 13, marginTop: 3, lineHeight: 19 }]}>
            {repairCount > 0
              ? `${repairCount} réparation(s)${latestRepair ? ` · dernière : ${latestRepair.summary || latestRepair.title || latestRepair.ticket?.title || fmtDate(latestRepair.createdAt || latestRepair.date)}` : ''}`
              : 'Aucune réparation pour le moment.'}
          </Text>
        </Card>
        <Card onPress={() => nav.go('mypc')} style={{ flexGrow: 1, flexBasis: '46%', minWidth: 150, borderRadius: 20, padding: 18 }}>
          <View style={{ width: 42, height: 42, borderRadius: 12, backgroundColor: healthAlerts.length ? colors.orangeSoft : colors.tealSoft, alignItems: 'center', justifyContent: 'center', marginBottom: 12 }}>
            <Icon name="heart-pulse" size={21} color={healthAlerts.length ? colors.orange : colors.teal} />
          </View>
          <Text style={{ fontSize: 16, fontWeight: '800', color: colors.heading }}>{tr('pcHealth')}</Text>
          {healthAlerts.length > 0 ? (
            <View style={{ marginTop: 4, gap: 4 }}>
              {healthAlerts.slice(0, 3).map((a: any, i: number) => (
                <Text key={a?.id || i} style={{ color: colors.orange, fontSize: 13, lineHeight: 18 }}>⚠ {alertText(a)}</Text>
              ))}
              {healthAlerts.length > 3 ? <Text style={[styles.muted, { fontSize: 12 }]}>+ {healthAlerts.length - 3} autre(s) alerte(s)</Text> : null}
            </View>
          ) : (
            <Text style={[styles.muted, { fontSize: 13, marginTop: 3, lineHeight: 19 }]}>
              Aucune alerte. Lancez un contrôle depuis Mon PC pour prévenir les pannes.
            </Text>
          )}
        </Card>
      </View>

      <Card style={{ borderRadius: 20, padding: 18, marginBottom: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: importantNotifs.length ? 8 : 0 }}>
          <Icon name="bell" size={19} color={colors.teal} />
          <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: colors.heading }}>{tr('importantNotifs')}{unread > 0 ? ` · ${unread}` : ''}</Text>
          <Pressable onPress={() => nav.go('notifications')}>
            <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>{tr('seeAll')}</Text>
          </Pressable>
        </View>
        {importantNotifs.length === 0 ? (
          <Text style={[styles.muted, { fontSize: 13, marginTop: 6 }]}>Rien d’important à signaler pour le moment.</Text>
        ) : importantNotifs.slice(0, 3).map((n: any, i: number) => {
          const { title, body } = notifText(n);
          const ticketId = n.ticketId || n.ticket?.id;
          return (
            <Pressable key={n.id || i} onPress={() => (ticketId ? nav.go('ticket', { id: ticketId }) : nav.go('notifications'))}
              style={{ paddingVertical: 9, borderTopWidth: i > 0 ? 1 : 0, borderTopColor: colors.border }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text style={{ flex: 1, color: colors.text, fontWeight: '700', lineHeight: 20 }} numberOfLines={2}>{title}</Text>
                {String(n.priority || '').toUpperCase() === 'HIGH'
                  ? <Badge label={notifPriorityMeta(n).label} color={colors.red} bg={colors.redSoft} /> : null}
              </View>
              {body ? <Text style={[styles.muted, { fontSize: 13, marginTop: 2 }]} numberOfLines={2}>{body}</Text> : null}
              <Text style={[styles.muted, { fontSize: 12, marginTop: 2 }]}>{fmtDate(n.createdAt)}{ticketId ? ' · ouvrir le ticket' : ''}</Text>
            </Pressable>
          );
        })}
      </Card>

      <FreeBanner />
    </Screen>
  );
}

/* ---------------- TICKETS LIST ---------------- */
const FILTERS = [
  { key: 'all', label: 'Tous', match: (_: any) => true },
  { key: 'open', label: 'En cours', match: (t: any) => ['NOUVEAU', 'EN_ANALYSE', 'ASSIGNE', 'EN_COURS'].includes(t.status) },
  { key: 'waiting', label: 'En attente', match: (t: any) => ['EN_ATTENTE_ETUDIANT', 'EN_ATTENTE_APPROBATION'].includes(t.status) },
  { key: 'done', label: 'Résolus', match: (t: any) => ['RESOLU', 'CLOTURE'].includes(t.status) },
];
export function TicketsScreen({ nav, title }: { nav: Nav; title?: string }) {
  const { t: tr } = useT();
  const [filter, setFilter] = useState('all');
  const [search, setSearch] = useState('');
  const q = useQuery({ queryKey: ['tickets'], queryFn: () => api.tickets() });
  const all = asArray(q.data);
  const list = all.filter(FILTERS.find((f) => f.key === filter)!.match)
    .filter((t: any) => !search || `${t.title} ${t.code || ''} ${t.category?.name || ''}`.toLowerCase().includes(search.toLowerCase()));
  return (
    <Screen title={title || tr('myTickets')} subtitle="Suivez l’avancement de vos demandes, en langage simple.">
      <View style={{ flexDirection: 'row', gap: 8, marginBottom: 12 }}>
        <View style={{ flex: 1 }}><Field placeholder="Rechercher un ticket…" value={search} onChangeText={setSearch} /></View>
        <Btn label="Nouveau" icon="plus" onPress={() => nav.go('createTicket')} style={{ alignSelf: 'flex-start' }} />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
        {FILTERS.map((f) => <Chip key={f.key} label={`${f.label} (${all.filter(f.match).length})`} active={filter === f.key} onPress={() => setFilter(f.key)} />)}
      </ScrollView>
      <TicketCodeOpener nav={nav} />
      {q.isLoading ? <Loading /> : q.isError ? <ErrorBox error={q.error} retry={() => q.refetch()} />
        : list.length === 0 ? <Empty icon="ticket" title="Aucun ticket ici" text="Rien dans cette catégorie pour le moment." action={<Btn label="Créer un ticket" icon="plus" onPress={() => nav.go('createTicket')} />} />
        : list.map((t: any) => <TicketCard key={t.id} ticket={t} onPress={() => nav.go('ticket', { id: t.id })} />)}
    </Screen>
  );
}

/* ---------------- CREATE TICKET ---------------- */
export function CreateTicketScreen({ nav }: { nav: Nav }) {
  const qc = useQueryClient();
  const catsQ = useQuery({ queryKey: ['categories'], queryFn: () => api.categories() });
  const devQ = useQuery({ queryKey: ['devices'], queryFn: () => api.devices() });
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [deviceId, setDeviceId] = useState<string | null>(null);
  const [severity, setSeverity] = useState(3);
  const [urgency, setUrgency] = useState(3);
  const [impact, setImpact] = useState(3);
  const [hasAlternative, setHasAlternative] = useState(false);
  const [deadline, setDeadline] = useState('');
  const [image, setImage] = useState<any>(null);
  const [result, setResult] = useState<any>(null);
  const [warn, setWarn] = useState('');
  const [ocr, setOcr] = useState<any>(null);
  const analyze = useMutation({
    mutationFn: () => api.analyzeScreenshot(image, description),
    onSuccess: (d: any) => {
      setOcr(d);
      if (d.ocr?.status === 'OK') {
        if (!title.trim() && d.ticketPrefill?.title) setTitle(d.ticketPrefill.title);
        if (d.ticketPrefill?.description) setDescription(d.ticketPrefill.description);
        const kind = d.ticketPrefill?.kind;
        const match = asArray(catsQ.data).find((c: any) => c.kind === kind);
        if (match && !categoryId) setCategoryId(match.id);
      }
    },
  });

  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!r.canceled && r.assets?.[0]) setImage(r.assets[0]);
  };
  const mut = useMutation({
    mutationFn: async () => {
      const t: any = await api.createTicket({
        title, description, categoryId, deviceId: deviceId || undefined,
        severity, academicUrgency: urgency, studyImpact: impact, hasAlternative,
        deadlineAt: deadline ? new Date(deadline).toISOString() : undefined,
      });
      const ticket = t.ticket || t;
      if (image && ticket?.id) {
        try { await api.uploadAttachment(ticket.id, image); }
        catch { setWarn('Ticket créé, mais la capture n’a pas pu être jointe. Vous pourrez la renvoyer au technicien.'); }
      }
      return ticket;
    },
    onSuccess: (t) => { setResult(t); invalidate(qc, ['tickets', 'dashboard']); },
  });

  if (result) {
    return (
      <Screen title="Demande envoyée ✓" nav={nav}>
        <SuccessBox text="Votre ticket est créé. Un technicien va l’analyser : le diagnostic et la main-d’œuvre sont gratuits." />
        <Card>
          <Text style={styles.cardTitle}>{result.title || title}</Text>
          <View style={styles.badgeRow}>
            <StatusBadge status={result.status || 'NOUVEAU'} />
            <PriorityBadge ticket={result} />
          </View>
          {result.priorityJustification ? <Text style={[styles.muted, { marginTop: 10 }]}>{result.priorityJustification}</Text> : null}
          {warn ? <Text style={{ color: colors.orange, marginTop: 8 }}>{warn}</Text> : null}
        </Card>
        <View style={{ gap: 10, marginTop: 16 }}>
          <Btn label="Voir mon ticket" icon="ticket" onPress={() => nav.go('ticket', { id: result.id })} />
          <Btn label="Retour à l’accueil" variant="ghost" onPress={() => { nav.back(); nav.setTab('home'); }} />
        </View>
      </Screen>
    );
  }
  return (
    <Screen title="Nouveau ticket" subtitle="Décrivez le problème de votre PC personnel. Réponse d’un technicien, sans frais." nav={nav}>
      <FreeBanner />
      {mut.isError ? <ErrorBox error={mut.error} /> : null}
      <Card>
        <Field label="Titre du problème *" value={title} onChangeText={setTitle} placeholder="Ex. : Mon PC ne démarre plus" />
        <Field label="Description *" value={description} onChangeText={setDescription} multiline placeholder="Depuis quand ? Que se passe-t-il exactement ? Message d’erreur éventuel…" />
        <Text style={styles.label}>Catégorie *</Text>
        {catsQ.isLoading ? <Loading /> : catsQ.isError ? <ErrorBox error={catsQ.error} retry={() => catsQ.refetch()} /> : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            {asArray(catsQ.data).map((c: any) => <Chip key={c.id} label={c.name} active={categoryId === c.id} onPress={() => setCategoryId(c.id)} />)}
          </View>
        )}
        <Text style={styles.label}>Mon PC concerné (optionnel)</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          <Chip label="Aucun / non précisé" active={!deviceId} onPress={() => setDeviceId(null)} />
          {asArray(devQ.data).map((d: any) => <Chip key={d.id} label={`${d.brand || ''} ${d.model || d.name || 'PC'}`.trim()} active={deviceId === d.id} onPress={() => setDeviceId(d.id)} />)}
        </View>
        <Stepper label="Gravité du problème" hint="1 = gêne légère · 5 = PC inutilisable" value={severity} onChange={setSeverity} />
        <Stepper label="Urgence académique" hint="Examen, rendu ou soutenance proche ?" value={urgency} onChange={setUrgency} />
        <Stepper label="Impact sur vos études" hint="1 = faible · 5 = je ne peux plus travailler" value={impact} onChange={setImpact} />
        <ToggleRow label="J’ai un autre moyen de travailler" hint="Autre PC, salle informatique, etc." value={hasAlternative} onChange={setHasAlternative} />
        <View style={{ height: 12 }} />
        <Field label="Échéance (optionnel, AAAA-MM-JJ)" value={deadline} onChangeText={setDeadline} placeholder="2026-12-30" />
        <Btn label={image ? `Capture jointe : ${image.fileName || 'image'}` : 'Joindre une capture d’écran'} variant="ghost" icon="image" onPress={pick} />
        {image ? <Image source={{ uri: image.uri }} style={{ width: '100%', height: 180, borderRadius: 12, marginTop: 12 }} resizeMode="cover" /> : null}
        {image ? (
          <View style={{ marginTop: 12 }}>
            <Btn label="Analyser la capture (lire le texte d’erreur)" variant="accent" icon="scan" loading={analyze.isPending} onPress={() => analyze.mutate()} />
            {analyze.isError ? <ErrorBox error={analyze.error} /> : null}
            {ocr?.ocr?.status === 'OK' ? (
              <View style={{ marginTop: 12, backgroundColor: colors.tealSoft, borderRadius: 14, padding: 14 }}>
                <Text style={{ color: colors.teal, fontWeight: '800', fontSize: 12, letterSpacing: 0.5 }}>
                  TEXTE LU DANS LA CAPTURE · CONFIANCE {ocr.ocr.confidence} %
                </Text>
                <Text style={{ color: colors.text, marginTop: 6, lineHeight: 20 }}>{ocr.ocr.text}</Text>
                {ocr.article ? <Text style={[styles.muted, { marginTop: 8 }]}>Solution validée proche : {ocr.article.title} — le ticket est pré-rempli, vérifiez avant d’envoyer.</Text> : null}
              </View>
            ) : ocr ? (
              <Text style={{ color: colors.orange, marginTop: 10, lineHeight: 20 }}>{ocr.ocr.message}</Text>
            ) : null}
          </View>
        ) : null}
        <View style={{ height: 16 }} />
        <Btn label="Envoyer ma demande" icon="send" loading={mut.isPending} disabled={!title.trim() || !description.trim() || !categoryId} onPress={() => mut.mutate()} />
      </Card>
    </Screen>
  );
}

/* ---------------- TICKET DETAIL ---------------- */
const ALL_STATUSES = Object.keys(statusMeta('NOUVEAU') ? {
  NOUVEAU: 1, EN_ANALYSE: 1, ASSIGNE: 1, EN_COURS: 1, EN_ATTENTE_ETUDIANT: 1,
  EN_ATTENTE_APPROBATION: 1, RESOLU: 1, CLOTURE: 1, ANNULE: 1,
} : {});

/* --- Chronologie du ticket : timeline backend, repli history, puis
   événement de création synthétisé depuis le ticket lui-même. --- */
const ROLE_FR: Record<string, string> = {
  STUDENT: 'Étudiant', TECHNICIAN: 'Technicien', ADMIN: 'Administrateur', SYSTEM: 'Système',
};
function timelineMeta(actionRaw: any, item: any): { label: string; icon: string; color: string; bg: string } {
  const a = String(actionRaw || '').toUpperCase();
  if (item?.toStatus && (a.includes('STATUS') || !a)) {
    const m = statusMeta(item.toStatus);
    return { label: m.label, icon: 'refresh', color: m.color, bg: m.bg };
  }
  if (/QUOTE.*(ACCEPT|APPROV)|ACCEPT.*QUOTE|DEVIS.*ACCEPT/.test(a))
    return { label: 'Devis accepté par l’étudiant', icon: 'check-circle', color: colors.green, bg: colors.greenSoft };
  if (/QUOTE.*(REFUS|REJECT|DECLIN)|REFUS.*DEVIS/.test(a))
    return { label: 'Devis refusé par l’étudiant', icon: 'x', color: colors.red, bg: colors.redSoft };
  if (/QUOTE|DEVIS/.test(a))
    return { label: 'Devis de pièce proposé', icon: 'file', color: colors.orange, bg: colors.orangeSoft };
  if (/REPAIR|REPARATION|INTERVENTION/.test(a))
    return { label: 'Réparation effectuée', icon: 'wrench', color: colors.teal, bg: colors.tealSoft };
  if (/RESOLV|RESOLU/.test(a))
    return { label: 'Problème résolu', icon: 'check-circle', color: colors.green, bg: colors.greenSoft };
  if (/CLOS|CLOTUR/.test(a))
    return { label: 'Ticket clôturé', icon: 'check', color: colors.slate, bg: colors.slateSoft };
  if (/CANCEL|ANNUL/.test(a))
    return { label: 'Ticket annulé', icon: 'x', color: colors.slate, bg: colors.slateSoft };
  if (/ASSIGN|CLAIM|PRIS|ATTRIBU/.test(a))
    return { label: 'Technicien assigné', icon: 'user', color: colors.blue, bg: colors.blueSoft };
  if (/APPOINTMENT|RENDEZ|RDV/.test(a))
    return { label: 'Rendez-vous', icon: 'calendar', color: colors.teal, bg: colors.tealSoft };
  if (/MESSAGE|COMMENT|REPONSE/.test(a))
    return { label: 'Message', icon: 'message', color: colors.accent, bg: colors.accentSoft };
  if (/REMOTE|DISTANCE/.test(a))
    return { label: 'Assistance à distance', icon: 'monitor', color: colors.purple, bg: colors.purpleSoft };
  if (/AI|DIAGNOS|ESCALAD|TRANSFERT/.test(a))
    return { label: 'Diagnostic IA / transfert', icon: 'sparkles', color: colors.teal, bg: colors.tealSoft };
  if (/FEEDBACK|AVIS|EVALUATION|RATING/.test(a))
    return { label: 'Avis de l’étudiant', icon: 'star', color: colors.orange, bg: colors.orangeSoft };
  if (/ATTACH|PIECE_JOINTE|UPLOAD|FICHIER/.test(a))
    return { label: 'Pièce jointe ajoutée', icon: 'paperclip', color: colors.slate, bg: colors.slateSoft };
  if (/CREAT|OUVERT|SOUMIS/.test(a))
    return { label: 'Ticket créé', icon: 'ticket', color: colors.heading, bg: colors.accentSoft };
  if (/STATUS|STATUT/.test(a))
    return { label: 'Statut mis à jour', icon: 'refresh', color: colors.accent, bg: colors.accentSoft };
  return { label: 'Mise à jour', icon: 'clock', color: colors.accent, bg: colors.accentSoft };
}
function timelineDetail(item: any, actionRaw: any): string | undefined {
  const a = String(actionRaw || '').toUpperCase();
  let detail = String(item?.detail || item?.note || item?.description || '').trim();
  const price = item?.priceMad ?? item?.quote?.priceMad ?? item?.amountMad;
  const part = item?.partName || item?.quote?.partName;
  if (/QUOTE|DEVIS/.test(a)) {
    const bits: string[] = [];
    if (part && !detail.includes(String(part))) bits.push(String(part));
    if (price != null && !detail.includes(String(price))) bits.push(`${price} MAD`);
    if (!/0\s*MAD/.test(detail)) bits.push('main-d’œuvre 0 MAD');
    if (/ACCEPT|APPROV/.test(a) && !/explicite/i.test(detail)) bits.push('acceptation explicite de l’étudiant');
    if (bits.length) detail = [detail, bits.join(' · ')].filter(Boolean).join(' · ');
  } else if (/REPAIR|REPARATION/.test(a) && detail && !/0\s*MAD/.test(detail)) {
    detail = `${detail} · main-d’œuvre 0 MAD`;
  }
  if (!detail && item?.fromStatus && item?.toStatus) {
    detail = `${statusMeta(item.fromStatus).label} → ${statusMeta(item.toStatus).label}`;
  }
  return detail || undefined;
}
function timelineActor(item: any): string | undefined {
  const actor = item?.actor;
  const name = typeof actor === 'string' ? actor
    : actor ? fullName(actor) : item?.actorName || undefined;
  const roleRaw = (typeof actor === 'object' && actor?.role) || item?.actorRole;
  const role = roleRaw ? ROLE_FR[String(roleRaw).toUpperCase()] || String(roleRaw) : undefined;
  if (name && name !== '—') return role ? `${name} (${role})` : name;
  return role;
}
function buildTimeline(t: any): any[] {
  const raw: any[] = Array.isArray(t.timeline) && t.timeline.length ? t.timeline
    : Array.isArray(t.history) ? t.history : [];
  const items = raw.filter(Boolean).map((item: any, i: number) => {
    const action = item.action || item.type || item.event;
    const meta = timelineMeta(action, item);
    return {
      id: item.id || `tl-${i}`,
      label: item.label || meta.label,
      icon: meta.icon, color: meta.color, bg: meta.bg,
      detail: timelineDetail(item, action),
      actor: timelineActor(item),
      createdAt: item.createdAt || item.date || item.at,
      order: i,
    };
  });
  if (items.length === 0 && t.createdAt) {
    items.push({
      id: 'tl-created', label: 'Ticket créé', icon: 'ticket',
      color: colors.heading, bg: colors.accentSoft,
      detail: t.title || undefined,
      actor: t.student ? `${fullName(t.student)} (Étudiant)` : undefined,
      createdAt: t.createdAt, order: 0,
    });
  }
  // Chronologique croissant ; à date égale/absente, ordre d'origine conservé.
  return items.sort((x, y) => {
    const dx = new Date(x.createdAt || 0).getTime();
    const dy = new Date(y.createdAt || 0).getTime();
    if (Number.isFinite(dx) && Number.isFinite(dy) && dx !== dy) return dx - dy;
    return x.order - y.order;
  });
}
function TicketTimeline({ ticket }: { ticket: any }) {
  const items = buildTimeline(ticket);
  if (items.length === 0) return null;
  return (
    <>
      <SectionTitle>Chronologie du ticket</SectionTitle>
      <Card>
        {items.map((item: any, i: number) => (
          <View key={item.id} style={{ flexDirection: 'row', gap: 12 }}>
            <View style={{ alignItems: 'center', width: 34 }}>
              <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: item.bg, alignItems: 'center', justifyContent: 'center' }}>
                <Icon name={item.icon} size={17} color={item.color} />
              </View>
              {i < items.length - 1 ? (
                <View style={{ width: 2, flex: 1, minHeight: 22, backgroundColor: colors.border, marginVertical: 4 }} />
              ) : null}
            </View>
            <View style={{ flex: 1, paddingBottom: i < items.length - 1 ? 18 : 2 }}>
              <Text style={{ color: colors.heading, fontWeight: '800', lineHeight: 20 }}>{item.label}</Text>
              {item.detail ? <Text style={[styles.muted, { marginTop: 2, lineHeight: 20 }]}>{item.detail}</Text> : null}
              <Text style={[styles.muted, { fontSize: 12, marginTop: 3 }]}>
                {[item.actor, item.createdAt ? fmtDate(item.createdAt) : null].filter(Boolean).join(' · ')}
              </Text>
            </View>
          </View>
        ))}
      </Card>
    </>
  );
}

export function TicketDetailScreen({ nav, params }: { nav: Nav; params: any }) {
  const qc = useQueryClient();
  const user = useAuth((s) => s.user)!;
  const isStaff = user.role !== 'STUDENT';
  const id = params.id;
  const { t: tr } = useT();
  const q = useQuery({ queryKey: ['ticket', id], queryFn: () => api.ticket(id) });
  const qrQ = useQuery({ queryKey: ['ticket-qr', id], queryFn: () => api.ticketQr(id), retry: 0 });
  const techsQ = useQuery({ queryKey: ['technicians'], queryFn: () => api.technicians(), enabled: user.role === 'ADMIN' });
  const [msg, setMsg] = useState('');
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState('');
  const [confirm, setConfirm] = useState<any>(null);
  const [quote, setQuote] = useState({ partName: '', description: '', priceMad: '', isEstimate: true });
  const [repair, setRepair] = useState({ summary: '', partReplaced: '' });
  const [notice, setNotice] = useState('');
  const refresh = () => { qc.invalidateQueries({ queryKey: ['ticket', id] }); invalidate(qc, ['tickets', 'dashboard', 'notifications']); };
  const act = useMutation({ mutationFn: (fn: () => Promise<any>) => fn(), onSuccess: () => { setConfirm(null); setNotice('Action enregistrée ✓'); refresh(); } });
  const pdf = useMutation({
    mutationFn: () => api.downloadReportPdf(id, q.data?.code || (q.data as any)?.ticket?.code),
    onSuccess: (name: string) => setNotice(`Rapport PDF téléchargé : ${name}`),
  });

  if (q.isLoading) return <Screen title="Ticket" nav={nav}><Loading /></Screen>;
  if (q.isError) return <Screen title="Ticket" nav={nav}><ErrorBox error={q.error} retry={() => q.refetch()} /></Screen>;
  const t: any = q.data?.ticket || q.data;
  const meta = statusMeta(t.status);
  const quotes = t.quotes || t.partQuotes || [];
  const messages = t.messages || [];
  const closed = ['CLOTURE', 'ANNULE'].includes(t.status);

  return (
    <Screen nav={nav} title={t.code || 'Ticket'} subtitle={t.title}>
      {notice ? <SuccessBox text={notice} /> : null}
      {act.isError ? <ErrorBox error={act.error} /> : null}
      <Card>
        <View style={styles.badgeRow}>
          <StatusBadge status={t.status} />
          <PriorityBadge ticket={t} />
          {t.category?.name ? <Badge label={t.category.name} color={colors.heading} bg={colors.accentSoft} /> : null}
          {t.isOverdue ? <Badge label="⚠ Délai dépassé" color="#fff" bg={colors.redSolid} /> : null}
        </View>
        <MiniStepper status={t.status} />
        <Text style={{ marginTop: 12, color: colors.text, lineHeight: 21 }}>{meta.explain}</Text>
        <Text style={[styles.muted, { marginTop: 4 }]}><Text style={{ fontWeight: '700', color: colors.text }}>Ce qui se passe ensuite : </Text>{meta.next}</Text>
        <Text style={[styles.muted, { marginTop: 10 }]}>{t.description}</Text>
        {t.priorityJustification ? <Text style={[styles.muted, { marginTop: 8, fontSize: 13 }]}>Priorité : {t.priorityJustification}</Text> : null}
        <View style={{ marginTop: 10, gap: 2 }}>
          {t.student ? <Text style={styles.muted}>Étudiant : {fullName(t.student)}{t.student.email ? ` · ${t.student.email}` : ''}</Text> : null}
          <Text style={styles.muted}>Technicien : {t.technician ? fullName(t.technician) : 'pas encore assigné'}</Text>
          {t.device ? <Text style={styles.muted}>PC : {[t.device.brand, t.device.model, t.device.os].filter(Boolean).join(' · ')}</Text> : null}
          <Text style={styles.muted}>Créé le {fmtDate(t.createdAt)}</Text>
        </View>
        {(t.attachments || []).length > 0 && (
          <View style={{ marginTop: 10, gap: 4 }}>
            <Text style={styles.label}>Pièces jointes</Text>
            {t.attachments.map((a: any, i: number) => (
              <Text key={a.id || i} style={styles.muted}>📎 {a.fileName || a.name || a.url || `Fichier ${i + 1}`}</Text>
            ))}
          </View>
        )}
      </Card>

      <Card style={{ marginTop: 16 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
          <Icon name="scan" size={20} color={colors.teal} />
          <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: colors.heading }}>{tr('ticketQr')}</Text>
        </View>
        <TicketQrView
          code={String(qrQ.data?.code || t.code || '').replace(/^#/, '') || undefined}
          payload={qrQ.data?.payload || `smarttech://ticket/${String(t.code || id).replace(/^#/, '')}`}
        />
        <Text style={[styles.muted, { fontSize: 12, textAlign: 'center', marginTop: 10 }]}>
          Montrez ce code au technicien : il l’ouvre en le scannant ou en saisissant le code.
        </Text>
      </Card>

      {(t.incidents || []).map((link: any) => {
        const g = link.group || link;
        const affected = new Set([
          ...(g.tickets || []).map((x: any) => x.ticket?.studentId),
          ...(g.members || []).map((m: any) => m.studentId),
        ].filter(Boolean)).size;
        return (
          <Card key={g.id} style={{ marginTop: 16, borderLeftWidth: 4, borderLeftColor: colors.orange }}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
              <Icon name="users-round" size={22} color={colors.orange} />
              <Text style={{ flex: 1, fontWeight: '800', color: colors.heading }}>{g.title}</Text>
              <Badge label={`${affected} concerné(s)`} color={colors.orange} bg={colors.orangeSoft} />
            </View>
            <Text style={[styles.muted, { marginTop: 8, lineHeight: 20 }]}>
              Ce ticket fait partie d’un incident collectif : d’autres étudiants ont le même problème et se sont signalés sans créer de ticket en double.
            </Text>
          </Card>
        );
      })}

      {(t.repairs || []).length > 0 && (
        <Card style={{ marginTop: 16 }}>
          <Text style={styles.h2}>Réparations effectuées</Text>
          {(t.repairs || []).map((r: any) => (
            <View key={r.id} style={{ marginTop: 10 }}>
              <Text style={{ color: colors.text, lineHeight: 20 }}>{r.summary}</Text>
              {r.partReplaced ? <Text style={styles.muted}>Pièce remplacée : {r.partReplaced} · main-d’œuvre 0 MAD</Text> : null}
              <Text style={[styles.muted, { fontSize: 12 }]}>{fmtDate(r.createdAt)}</Text>
            </View>
          ))}
        </Card>
      )}

      {['RESOLU', 'CLOTURE'].includes(t.status) && (
        <View style={{ marginTop: 16 }}>
          {pdf.isError ? <ErrorBox error={pdf.error} /> : null}
          <Btn label="Télécharger le rapport de réparation (PDF)" icon="download" variant="accent"
            loading={pdf.isPending} onPress={() => pdf.mutate()} />
          <Text style={[styles.muted, { fontSize: 12, marginTop: 6, textAlign: 'center' }]}>
            Diagnostic, pièce éventuelle, accord et coûts : main-d’œuvre toujours 0 MAD.
          </Text>
        </View>
      )}

      {quotes.map((quoteItem: any) => {
        const pending = ['PENDING', 'EN_ATTENTE'].includes(String(quoteItem.status || '').toUpperCase());
        return (
          <View key={quoteItem.id} style={{ marginTop: 16, backgroundColor: colors.navy, borderRadius: 24, padding: 22 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ flex: 1, color: '#fff', fontSize: 17, fontWeight: '800' }}>
                {user.role === 'STUDENT' ? "Devis pièce — vu par l'étudiant" : 'Devis pièce'}
              </Text>
              <Badge label={pending ? 'EN ATTENTE' : String(quoteItem.status || '').toUpperCase()} color="#fff" bg={pending ? colors.orangeSolid : colors.accentSolid} />
            </View>
            {quoteItem.description ? <Text style={{ color: colors.onNavySoft, marginTop: 8, lineHeight: 20 }}>{quoteItem.description}</Text> : null}
            <View style={{ marginTop: 16, gap: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <Text style={{ color: colors.onNavyMid, flex: 1 }}>{quoteItem.partName}{quoteItem.isEstimate ? ' (estimatif)' : ''}</Text>
                <Text style={{ color: '#fff', fontWeight: '800' }}>{quoteItem.priceMad} MAD</Text>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <Text style={{ color: colors.onNavyMid, flex: 1 }}>Diagnostic + main-d’œuvre</Text>
                <Text style={{ color: '#fff', fontWeight: '800' }}>0 MAD</Text>
              </View>
              <View style={{ borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.22)', paddingTop: 12, flexDirection: 'row', justifyContent: 'space-between', gap: 12 }}>
                <Text style={{ color: '#fff', fontWeight: '800' }}>Total à payer</Text>
                <Text style={{ color: '#fff', fontWeight: '800' }}>{quoteItem.priceMad} MAD</Text>
              </View>
            </View>
            {pending && user.role === 'STUDENT' && (
              <View style={{ flexDirection: 'row', gap: 12, marginTop: 18 }}>
                <Pressable style={{ flex: 1, backgroundColor: colors.accentSolid, borderRadius: 14, paddingVertical: 14, alignItems: 'center' }}
                  onPress={() => setConfirm({
                    title: 'Accepter ce devis ?', text: `Vous acceptez le remplacement de « ${quoteItem.partName} » pour ${quoteItem.priceMad} MAD (main-d’œuvre : 0 MAD, gratuite).`,
                    confirmLabel: 'Oui, j’accepte', run: () => act.mutate(() => api.quoteDecision(quoteItem.id, 'ACCEPTED')),
                  })}>
                  <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15 }}>Accepter</Text>
                </Pressable>
                <Pressable style={{ flex: 1, borderWidth: 1, borderColor: 'rgba(255,255,255,0.45)', borderRadius: 14, paddingVertical: 14, alignItems: 'center' }}
                  onPress={() => setConfirm({
                    title: 'Refuser ce devis ?', text: 'La pièce ne sera pas remplacée. Le diagnostic et l’aide logicielle restent gratuits.',
                    confirmLabel: 'Oui, refuser', danger: true, run: () => act.mutate(() => api.quoteDecision(quoteItem.id, 'REJECTED')),
                  })}>
                  <Text style={{ color: '#fff', fontWeight: '700', fontSize: 15 }}>Refuser</Text>
                </Pressable>
              </View>
            )}
            <Text style={{ color: colors.onNavyFaint, fontSize: 13, lineHeight: 19, marginTop: 16 }}>
              Aucun remplacement sans l’accord explicite de l’étudiant.
              {quoteItem.isEstimate ? ' Prix estimatif confirmé par le technicien avant tout remplacement.' : ''}
              {' '}Main-d’œuvre : 0 MAD (gratuite).
            </Text>
          </View>
        );
      })}

      {isStaff && !closed && (
        <Card style={{ marginTop: 16 }}>
          <Text style={styles.h2}>Actions technicien</Text>
          <Text style={[styles.label, { marginTop: 12 }]}>Changer le statut</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {ALL_STATUSES.map((s) => (
              <Chip key={s} label={statusMeta(s).label} active={t.status === s} onPress={() => t.status !== s && act.mutate(() => api.ticketStatus(id, s))} />
            ))}
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
            {!t.technician && user.role === 'TECHNICIAN' ? <Btn label="Prendre ce ticket" icon="check" loading={act.isPending} onPress={() => act.mutate(() => api.claim(id))} /> : null}
            <Btn label="Demander une session à distance" variant="ghost" icon="monitor" onPress={() => setConfirm({
              title: 'Assistance à distance', text: 'Une demande sera envoyée à l’étudiant. La session n’a lieu qu’avec son accord explicite.',
              confirmLabel: 'Envoyer la demande', run: () => act.mutate(() => api.remoteSession(id)),
            })} />
          </View>
          {user.role === 'ADMIN' && (
            <>
              <Text style={[styles.label, { marginTop: 14 }]}>Assigner à un technicien</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {asArray(techsQ.data).map((tech: any) => (
                  <Chip key={tech.id} label={`${fullName(tech)}${tech.isAvailable === false ? ' (indisponible)' : ''}`} active={t.technician?.id === tech.id}
                    onPress={() => act.mutate(() => api.assign(id, tech.id))} />
                ))}
              </View>
            </>
          )}
          <Text style={[styles.h2, { marginTop: 20, marginBottom: 10 }]}>Proposer un devis de pièce</Text>
          <Field label="Nom de la pièce" value={quote.partName} onChangeText={(v: string) => setQuote({ ...quote, partName: v })} placeholder="Ex. : SSD 512 Go" />
          <Field label="Description" value={quote.description} onChangeText={(v: string) => setQuote({ ...quote, description: v })} placeholder="Pourquoi cette pièce ?" />
          <Field label="Prix de la pièce (MAD)" value={quote.priceMad} onChangeText={(v: string) => setQuote({ ...quote, priceMad: v })} keyboardType="numeric" placeholder="450" />
          <ToggleRow label="Prix estimatif" hint="À confirmer avant remplacement" value={quote.isEstimate} onChange={(v: boolean) => setQuote({ ...quote, isEstimate: v })} />
          <Text style={[styles.muted, { marginVertical: 8 }]}>Main-d’œuvre : 0 MAD (gratuite) — l’étudiant doit accepter avant tout remplacement.</Text>
          <Btn label="Envoyer le devis" icon="send" loading={act.isPending} disabled={!quote.partName || !quote.priceMad}
            onPress={() => act.mutate(() => api.createQuote(id, { partName: quote.partName, description: quote.description, priceMad: Number(quote.priceMad), isEstimate: quote.isEstimate }))} />
          <Text style={[styles.h2, { marginTop: 20, marginBottom: 10 }]}>Enregistrer la réparation</Text>
          <Field label="Résumé de l’intervention" value={repair.summary} onChangeText={(v: string) => setRepair({ ...repair, summary: v })} multiline placeholder="Ce qui a été fait…" />
          <Field label="Pièce remplacée (si applicable)" value={repair.partReplaced} onChangeText={(v: string) => setRepair({ ...repair, partReplaced: v })} placeholder="Optionnel" />
          <Btn label="Enregistrer la réparation" icon="wrench" variant="accent" loading={act.isPending} disabled={!repair.summary}
            onPress={() => act.mutate(() => api.repair(id, { summary: repair.summary, partReplaced: repair.partReplaced || undefined }))} />
        </Card>
      )}

      <SectionTitle>Messages</SectionTitle>
      {messages.length === 0 ? <Empty icon="message" title="Aucun message" text={isStaff ? 'Écrivez la première note / réponse.' : 'Le technicien vous écrira ici. Vous pouvez aussi poser une question.'} /> : (
        <View style={{ gap: 10 }}>
          {messages.map((m: any) => {
            const mine = m.author?.id === user.id || m.authorId === user.id || m.senderId === user.id;
            const authorRole = m.author?.role || m.authorRole;
            const isTech = authorRole === 'TECHNICIAN' || authorRole === 'ADMIN';
            return (
              <View key={m.id} style={{ flexDirection: mine ? 'row-reverse' : 'row', gap: 8, alignItems: 'flex-end' }}>
                <Avatar user={m.author || (mine ? user : { firstName: 'S', lastName: 'T' })} size={30} />
                <View style={{
                  maxWidth: '82%', padding: 12, borderWidth: 1,
                  backgroundColor: mine ? colors.navy : colors.card,
                  borderColor: mine ? colors.navy : colors.cardBorder,
                  borderRadius: 16,
                  borderBottomRightRadius: mine ? 4 : 16,
                  borderBottomLeftRadius: mine ? 16 : 4,
                }}>
                  <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center', marginBottom: 4, flexWrap: 'wrap' }}>
                    <Text style={{ fontWeight: '700', fontSize: 12, color: mine ? colors.bubbleMineMeta : colors.muted }}>
                      {mine ? 'Vous' : m.author ? fullName(m.author) : 'SmartTech'}
                    </Text>
                    {isTech && !mine ? (
                      <Badge label={authorRole === 'ADMIN' ? 'Administrateur' : 'Technicien'} color={colors.accent} bg={colors.accentSoft} />
                    ) : null}
                    {authorRole === 'STUDENT' && !mine ? <Badge label="Étudiant" color={colors.slate} bg={colors.slateSoft} /> : null}
                  </View>
                  <Text selectable style={{ color: mine ? '#fff' : colors.text, lineHeight: 20 }}>{m.body || m.content}</Text>
                  <Text style={{ fontSize: 11, color: mine ? colors.onNavySoft : colors.muted, marginTop: 6, textAlign: mine ? 'right' : 'left' }}>
                    {timeAgo(m.createdAt)} · {fmtDate(m.createdAt)}
                  </Text>
                </View>
              </View>
            );
          })}
        </View>
      )}
      {!closed && (
        <View style={{ flexDirection: 'row', gap: 8, marginTop: 12, alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}><Field placeholder={isStaff ? 'Note / réponse à l’étudiant…' : 'Écrire au technicien…'} value={msg} onChangeText={setMsg} multiline /></View>
          <Btn label="Envoyer" icon="send" loading={act.isPending} disabled={!msg.trim()}
            onPress={() => act.mutate(async () => { const r = await api.ticketMessage(id, msg.trim()); setMsg(''); return r; })} />
        </View>
      )}

      {t.status === 'RESOLU' && user.role === 'STUDENT' && !t.feedback && (
        <Card style={{ marginTop: 16 }}>
          <Text style={styles.h2}>Tout fonctionne ?</Text>
          <Text style={[styles.muted, { marginVertical: 8 }]}>Votre avis aide à améliorer le service (gratuit, toujours).</Text>
          <Stars value={rating} onChange={setRating} />
          <View style={{ height: 12 }} />
          <Field label="Commentaire (optionnel)" value={comment} onChangeText={setComment} placeholder="Merci !" />
          <Btn label="Envoyer mon avis" disabled={!rating} loading={act.isPending}
            onPress={() => act.mutate(() => api.feedback(id, rating, comment || undefined))} />
        </Card>
      )}
      {t.feedback ? (
        <Card style={{ marginTop: 16 }}>
          <Text style={styles.h2}>Avis de l’étudiant</Text>
          <View style={{ marginVertical: 8 }}><Stars value={t.feedback.rating || 0} /></View>
          {t.feedback.comment ? <Text style={styles.muted}>{t.feedback.comment}</Text> : null}
        </Card>
      ) : null}

      <TicketTimeline ticket={t} />

      {!closed && user.role === 'STUDENT' && (
        <View style={{ marginTop: 20 }}>
          <Btn label="Annuler ce ticket" variant="ghost" icon="x" onPress={() => setConfirm({
            title: 'Annuler ce ticket ?', text: 'La demande sera fermée. Vous pourrez en créer une nouvelle à tout moment.',
            confirmLabel: 'Oui, annuler', danger: true, run: () => act.mutate(() => api.ticketStatus(id, 'ANNULE')),
          })} />
        </View>
      )}
      <Confirm visible={!!confirm} title={confirm?.title} text={confirm?.text} confirmLabel={confirm?.confirmLabel}
        danger={confirm?.danger} loading={act.isPending} onCancel={() => setConfirm(null)} onConfirm={() => confirm?.run()} />
    </Screen>
  );
}

/* ---------------- ASSISTANT IA ---------------- */
interface AiMsg {
  from: 'user' | 'ai';
  text: string;
  article?: any;
  confidence?: number;
  confidenceExplanation?: string;
  classification?: string;
  steps?: string[];
  questions?: Array<string | { text?: string }>;
  nextQuestion?: { id?: string; text: string; options: string[] } | null;
  solutions?: any[];
  sources?: Array<{ id?: string; title: string; slug?: string }>;
  currentSolutionIndex?: number;
  exhausted?: boolean;
  ocr?: any;
}

/** 0..1 (ou déjà 0..100 côté ancien backend) -> pourcentage entier, ou null. */
function pctOf(v: any): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.round(n <= 1 ? n * 100 : n);
}

function questionText(q: any): string {
  return typeof q === 'string' ? q : String(q?.text || q?.label || '');
}

/**
 * Normalise une réponse de diagnostic, nouveau contrat comme ancien :
 * - solutions classées (à défaut, l'article courant devient la solution n°1,
 *   sans probabilité inventée) ;
 * - sources validées (à défaut, déduites des solutions / de l'article) ;
 * - une seule question suivante (nextQuestion, sinon 1re question legacy) ;
 * - index de la solution en cours (session, sinon correspondance article).
 */
function normalizeDiagnosis(d: any, fallbackText: string): AiMsg {
  const article = d?.article || null;
  let solutions: any[] = Array.isArray(d?.solutions) ? d.solutions.filter(Boolean) : [];
  if (solutions.length === 0 && article) {
    solutions = [{
      rank: 1,
      articleId: article.id,
      title: article.title,
      slug: article.slug,
      stepsList: article.stepsList || [],
      source: { id: article.id, title: article.title, slug: article.slug },
    }];
  }
  solutions = solutions.map((s: any, i: number) => ({ ...s, rank: s.rank ?? i + 1 }));

  const seen = new Set<string>();
  const sources: AiMsg['sources'] = [];
  const addSource = (s: any) => {
    const title = s?.title || s?.name;
    if (!title) return;
    const key = String(s.id || title).toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    sources.push({ id: s.id, title: String(title), slug: s.slug });
  };
  (Array.isArray(d?.sources) ? d.sources : []).forEach(addSource);
  solutions.forEach((s: any) => addSource(s.source || (s.title ? { id: s.articleId, title: s.title, slug: s.slug } : null)));
  if (article) addSource(article);

  let currentSolutionIndex: number | undefined =
    d?.session?.currentSolutionIndex ?? d?.currentSolutionIndex ?? undefined;
  if (currentSolutionIndex == null && solutions.length > 0) {
    const idx = article
      ? solutions.findIndex((s: any) =>
          (s.articleId && article.id && s.articleId === article.id) ||
          (s.slug && article.slug && s.slug === article.slug) ||
          (s.title && article.title && s.title === article.title))
      : -1;
    currentSolutionIndex = idx >= 0 ? idx : 0;
  }
  if (currentSolutionIndex != null && solutions.length > 0) {
    currentSolutionIndex = Math.min(Math.max(0, currentSolutionIndex), solutions.length - 1);
  }

  const rawNext = d?.nextQuestion;
  const legacyQuestions: any[] = Array.isArray(d?.questions) ? d.questions.filter((q: any) => questionText(q)) : [];
  let nextQuestion: AiMsg['nextQuestion'] = null;
  if (rawNext && questionText(rawNext)) {
    const options = (Array.isArray(rawNext.options) ? rawNext.options : [])
      .map((o: any) => (typeof o === 'string' ? o : String(o?.label || o?.value || o?.text || '')))
      .filter(Boolean);
    nextQuestion = { id: rawNext.id, text: questionText(rawNext), options };
  } else if (legacyQuestions.length > 0) {
    // Ancien contrat : une seule question à la fois, jamais toute la liste.
    nextQuestion = { text: questionText(legacyQuestions[0]), options: [] };
  }

  const current = currentSolutionIndex != null ? solutions[currentSolutionIndex] : undefined;
  return {
    from: 'ai',
    text: d?.message || d?.reply || fallbackText,
    article,
    confidence: d?.session?.confidence ?? d?.confidence,
    confidenceExplanation: d?.confidenceExplanation || d?.session?.confidenceExplanation,
    classification: d?.session?.classification ?? d?.classification,
    steps: current?.stepsList || article?.stepsList || [],
    questions: legacyQuestions,
    nextQuestion,
    solutions,
    sources,
    currentSolutionIndex,
    exhausted: !!d?.exhausted,
    ocr: d?.ocr,
  };
}

// Libellés seuls au niveau module ; couleurs lues dans la palette active
// à chaque appel (sinon le mode sombre garderait les couleurs claires).
const DIAGNOSIS_STATUS_FR: Record<string, { label: string; tone: 'teal' | 'green' | 'orange' | 'slate' }> = {
  EN_COURS: { label: 'En cours', tone: 'teal' },
  IN_PROGRESS: { label: 'En cours', tone: 'teal' },
  ACTIVE: { label: 'En cours', tone: 'teal' },
  OUVERTE: { label: 'En cours', tone: 'teal' },
  RESOLU: { label: 'Résolu', tone: 'green' },
  RESOLUE: { label: 'Résolu', tone: 'green' },
  RESOLVED: { label: 'Résolu', tone: 'green' },
  ESCALADE: { label: 'Transféré à un technicien', tone: 'orange' },
  ESCALATED: { label: 'Transféré à un technicien', tone: 'orange' },
  TRANSFERE: { label: 'Transféré à un technicien', tone: 'orange' },
  EXHAUSTED: { label: 'Solutions épuisées', tone: 'orange' },
  EPUISE: { label: 'Solutions épuisées', tone: 'orange' },
  ABANDONNE: { label: 'Abandonné', tone: 'slate' },
  CLOTURE: { label: 'Clôturé', tone: 'slate' },
};
function diagnosisStatusMeta(status?: string) {
  const key = String(status || '').toUpperCase();
  const m = DIAGNOSIS_STATUS_FR[key];
  if (!m) {
    return {
      label: status ? String(status).replace(/_/g, ' ').toLowerCase() : 'Statut inconnu',
      color: colors.muted, bg: colors.slateSoft,
    };
  }
  const tones = {
    teal: { color: colors.teal, bg: colors.tealSoft },
    green: { color: colors.green, bg: colors.greenSoft },
    orange: { color: colors.orange, bg: colors.orangeSoft },
    slate: { color: colors.slate, bg: colors.slateSoft },
  };
  return { label: m.label, ...tones[m.tone] };
}

export function AiScreen({ nav }: { nav: Nav }) {
  const qc = useQueryClient();
  const [msgs, setMsgs] = useState<AiMsg[]>([{ from: 'ai', text: 'Bonjour ! Décrivez le problème de votre PC (ou joignez une capture). Je vous guide étape par étape, gratuitement.' }]);
  const [input, setInput] = useState('');
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [image, setImage] = useState<any>(null);
  const [doneSteps, setDoneSteps] = useState<Record<string, boolean>>({});
  const [voiceNote, setVoiceNote] = useState('');
  const [ended, setEnded] = useState<'' | 'resolved' | 'escalated'>('');
  const [exhausted, setExhausted] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const scrollRef = useRef<any>(null);
  const push = (m: AiMsg) => setMsgs((prev) => [...prev, m]);
  const refreshHistory = () => qc.invalidateQueries({ queryKey: ['ai-diagnosis-history'] });

  const historyQ = useQuery({
    queryKey: ['ai-diagnosis-history'],
    queryFn: () => api.aiDiagnosisHistory(),
    enabled: showHistory,
  });
  const history = asArray(historyQ.data)
    .slice()
    .sort((a: any, b: any) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());

  const start = useMutation({
    mutationFn: (problem: string) => (image ? api.aiDiagnosisScreenshot(image, problem) : api.aiDiagnosis(problem)),
    onSuccess: (d: any) => {
      setSessionId(d.session?.id || d.id);
      push(normalizeDiagnosis(d, 'Voici ce que je propose.'));
      refreshHistory();
    },
    onError: (e: any) => push({ from: 'ai', text: `Je n’ai pas pu analyser (${e.message}). Vous pouvez créer un ticket directement : un technicien prendra le relais.` }),
  });
  const answer = useMutation({
    mutationFn: (a: string) => api.aiAnswer(sessionId!, a),
    onSuccess: (d: any) => { push(normalizeDiagnosis(d, 'Merci pour la précision. Voici la suite.')); refreshHistory(); },
    onError: (e: any) => push({ from: 'ai', text: `Réponse non enregistrée (${e.message}). Continuez les étapes ou transférez à un technicien.` }),
  });
  const resolve = useMutation({
    mutationFn: () => (sessionId ? api.aiAnswer(sessionId, 'Problème résolu grâce au guide', true) : Promise.resolve(null)),
    onSuccess: () => { setEnded('resolved'); push({ from: 'ai', text: 'Parfait, problème résolu sans ticket 🎉 Si ça réapparaît, revenez me voir.' }); refreshHistory(); },
    onError: () => { setEnded('resolved'); push({ from: 'ai', text: 'Parfait, problème résolu 🎉' }); },
  });
  // « Ça a marché » / « Ça n'a pas marché » sur la solution en cours.
  const solutionResult = useMutation({
    mutationFn: async (result: 'RESOLVED' | 'FAILED') => {
      if (!sessionId) throw new Error('Commencez d’abord le diagnostic.');
      try {
        return { result, data: await api.aiSolutionResult(sessionId, result) };
      } catch (e: any) {
        // Ancien backend sans l'endpoint : repli honnête, sans inventer de suite.
        if (result === 'RESOLVED') {
          await api.aiAnswer(sessionId, 'Problème résolu grâce au guide', true).catch(() => null);
          return { result, data: null };
        }
        throw e;
      }
    },
    onSuccess: ({ result, data }: any) => {
      refreshHistory();
      if (result === 'RESOLVED') {
        setEnded('resolved');
        push({ from: 'ai', text: data?.message || 'Parfait, problème résolu sans ticket 🎉 Si ça réapparaît, revenez me voir.' });
        return;
      }
      const msg = normalizeDiagnosis(data || {}, 'Cette solution n’a pas suffi, on essaie la suivante.');
      if (data?.exhausted || (!data?.article && !(data?.solutions || []).length)) {
        setExhausted(true);
        push({
          ...msg,
          exhausted: true,
          text: data?.message || 'On a essayé toutes les solutions validées pour ce problème. Le mieux maintenant : transférer à un technicien avec tout le diagnostic, gratuitement.',
        });
      } else {
        push(msg);
      }
    },
    onError: (e: any) => push({ from: 'ai', text: `Je n’ai pas pu enregistrer le résultat (${e.message}). Vous pouvez transférer à un technicien avec tout le contexte.` }),
  });
  const escalate = useMutation({
    mutationFn: async () => {
      if (!sessionId) throw new Error('Commencez d’abord le diagnostic.');
      const d: any = await api.aiEscalate(sessionId);
      const ticket = d.ticket || d;
      if (image && ticket?.id) { try { await api.uploadAttachment(ticket.id, image); } catch { /* capture optionnelle */ } }
      return ticket;
    },
    onSuccess: (ticket: any) => {
      setEnded('escalated'); invalidate(qc, ['tickets', 'notifications']); refreshHistory();
      push({ from: 'ai', text: 'C’est transféré à un technicien avec tout le contexte du diagnostic. Vous suivez l’avancement dans votre ticket.' });
      if (ticket?.id) nav.go('ticket', { id: ticket.id });
    },
    onError: (e: any) => push({ from: 'ai', text: `Transfert impossible (${e.message}). Créez un ticket manuellement, c’est gratuit.` }),
  });

  const send = (text?: string) => {
    const problem = (text ?? input).trim();
    if (!problem && !(image && !sessionId)) return;
    push({ from: 'user', text: image && !sessionId ? `${problem || 'Analyse cette capture'} 📎 ${image.fileName || 'image'}` : problem });
    setInput('');
    if (!sessionId) start.mutate(problem);
    else answer.mutate(problem);
  };
  const pick = async () => {
    const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
    if (!r.canceled && r.assets?.[0]) setImage(r.assets[0]);
  };
  const voice = () => {
    const SR = Platform.OS === 'web' ? ((globalThis as any).SpeechRecognition || (globalThis as any).webkitSpeechRecognition) : null;
    if (!SR) { setVoiceNote('Dictée vocale non disponible sur cet appareil/navigateur — écrivez le problème, c’est aussi efficace.'); return; }
    const rec = new SR();
    rec.lang = 'fr-FR';
    rec.onresult = (e: any) => setInput(e.results[0][0].transcript);
    rec.onerror = () => setVoiceNote('Dictée interrompue, réessayez ou écrivez le problème.');
    rec.start();
    setVoiceNote('🎙️ Écoute en cours… parlez maintenant.');
  };
  const busy = start.isPending || answer.isPending || solutionResult.isPending;

  const renderSteps = (steps: any[], msgIndex: number, scope: string) => (
    <View style={{ marginTop: 12, gap: 8 }}>
      {steps.map((s: any, si: number) => {
        const key = `${msgIndex}-${scope}-${si}`;
        const done = !!doneSteps[key];
        const label = typeof s === 'string' ? s : s?.text || JSON.stringify(s);
        return (
          <View key={key} style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.cardBorder, borderLeftWidth: 4, borderLeftColor: colors.teal, borderRadius: 16, padding: 16 }}>
            <Text style={{ fontWeight: '800', color: colors.heading, fontSize: 15, marginBottom: 6 }}>Étape {si + 1}</Text>
            <Text style={{ color: colors.text, lineHeight: 21, textDecorationLine: done ? 'line-through' : 'none' }}>{label}</Text>
            <Pressable onPress={() => setDoneSteps({ ...doneSteps, [key]: !done })}
              style={{ alignSelf: 'flex-start', marginTop: 12, backgroundColor: done ? colors.navy : colors.accentSolid, borderRadius: 10, paddingHorizontal: 18, paddingVertical: 9 }}>
              <Text style={{ color: '#fff', fontWeight: '800' }}>{done ? 'Fait ✓' : 'Fait'}</Text>
            </Pressable>
          </View>
        );
      })}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <ScrollView ref={scrollRef} onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: true })}
        contentContainerStyle={{ padding: 20, width: '100%', maxWidth: 860, alignSelf: 'center' }}>
        <Text style={styles.h1}>Assistant IA</Text>
        <Text style={styles.subtitle}>Diagnostic guidé · réponses issues de la base de connaissances validée</Text>

        <View style={{ flexDirection: 'row', marginBottom: 14 }}>
          <Chip label={showHistory ? 'Masquer l’historique de mes diagnostics' : 'Historique de mes diagnostics'}
            icon="clock" active={showHistory} onPress={() => setShowHistory(!showHistory)} />
        </View>
        {showHistory && (
          <Card style={{ marginBottom: 16 }}>
            <Text style={[styles.h2, { marginBottom: 10 }]}>Mes diagnostics passés</Text>
            {historyQ.isLoading ? <Loading />
              : historyQ.isError ? <ErrorBox error={historyQ.error} retry={() => historyQ.refetch()} />
              : history.length === 0 ? (
                <Text style={[styles.muted, { lineHeight: 20 }]}>
                  Aucun diagnostic pour le moment. Décrivez un problème ci-dessous : il apparaîtra ici avec sa source et son résultat.
                </Text>
              ) : history.map((h: any, i: number) => {
                const meta = diagnosisStatusMeta(h.status);
                const conf = pctOf(h.confidence);
                const sourceTitle = h.article?.title || h.source?.title || h.sources?.[0]?.title;
                const tried = h.triedCount ?? h.triedSolutionsCount ?? h.attempts;
                return (
                  <View key={h.id || i} style={{ paddingVertical: 10, borderBottomWidth: i < history.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
                    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                      <Text style={{ flex: 1, color: colors.text, fontWeight: '700', lineHeight: 20 }}>
                        {h.problem || h.title || h.description || 'Problème non précisé'}
                      </Text>
                      <Badge label={meta.label} color={meta.color} bg={meta.bg} />
                    </View>
                    <Text style={[styles.muted, { fontSize: 13, marginTop: 4, lineHeight: 19 }]}>
                      {fmtDate(h.createdAt)}
                      {h.classification ? ` · Classification : ${h.classification}` : ''}
                      {conf != null ? ` · Confiance : ${conf} %` : ''}
                      {tried != null ? ` · Solutions essayées : ${tried}` : ''}
                    </Text>
                    {sourceTitle ? (
                      <Text style={[styles.muted, { fontSize: 13, marginTop: 2 }]}>Source validée : {sourceTitle}</Text>
                    ) : null}
                    {h.ticket?.id || h.ticketId ? (
                      <Pressable onPress={() => nav.go('ticket', { id: h.ticket?.id || h.ticketId })} style={{ marginTop: 4 }}>
                        <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 13 }}>
                          Ticket lié{h.ticket?.code ? ` : ${h.ticket.code}` : ''} →
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                );
              })}
          </Card>
        )}

        <View style={{ gap: 12 }}>
          {msgs.map((m, i) => {
            if (m.from === 'user') {
              return (
                <View key={i} style={{ alignSelf: 'flex-end', maxWidth: '85%', backgroundColor: colors.navy, borderRadius: 20, borderBottomRightRadius: 6, padding: 16 }}>
                  <Text style={{ color: '#fff', lineHeight: 20 }}>{m.text}</Text>
                </View>
              );
            }
            const isLast = i === msgs.length - 1;
            const conf = pctOf(m.confidence);
            const isSuggestion = !!(m.article || m.solutions?.length || m.classification || conf != null || m.exhausted);
            const hasSolutions = (m.solutions || []).length > 0;
            const currentSteps = hasSolutions
              ? (m.solutions![m.currentSolutionIndex ?? 0]?.stepsList || [])
              : (m.steps || []);
            const showResultButtons = isLast && !!sessionId && !ended && !m.exhausted && currentSteps.length > 0;
            return (
              <View key={i} style={{ alignSelf: 'flex-start', maxWidth: '92%', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 20, padding: 18, width: currentSteps.length || hasSolutions ? '92%' : undefined }}>
                <Text style={{ color: colors.teal, fontSize: 11, fontWeight: '800', letterSpacing: 0.6, marginBottom: 8 }}>
                  {m.article ? `IA · SOURCE : ${String(m.article.title || 'BASE VALIDÉE').toUpperCase()}` : 'IA'}
                </Text>
                <Text style={{ color: colors.text, lineHeight: 21, fontSize: 15 }}>{m.text}</Text>

                {conf != null || m.confidenceExplanation ? (
                  <View style={{ marginTop: 10, backgroundColor: colors.tealSoft, borderRadius: 14, padding: 12 }}>
                    {conf != null ? (
                      <Text style={{ color: colors.heading, fontWeight: '800' }}>
                        Confiance du diagnostic : {conf} %
                        {conf >= 70 ? ' (élevée)' : conf >= 40 ? ' (moyenne)' : ' (faible)'}
                      </Text>
                    ) : null}
                    <Text style={{ color: colors.text, marginTop: conf != null ? 4 : 0, lineHeight: 20 }}>
                      {m.confidenceExplanation || ((m.sources || []).length > 0
                        ? 'Estimation basée sur la correspondance entre votre description et les articles validés ci-dessous — ce n’est pas une certitude.'
                        : 'Estimation basée sur les informations fournies, sans article validé correspondant pour le moment — à vérifier avec un technicien.')}
                    </Text>
                  </View>
                ) : null}
                {m.classification ? <Text style={{ color: colors.muted, fontSize: 12, marginTop: 8 }}>Classification : {String(m.classification)}</Text> : null}

                {isSuggestion && (
                  (m.sources || []).length > 0 ? (
                    <View style={{ marginTop: 12 }}>
                      <Text style={{ color: colors.green, fontWeight: '800', fontSize: 13 }}>✓ Sources validées par les techniciens</Text>
                      {(m.sources || []).map((s, si) => (
                        <Text key={s.id || si} style={{ color: colors.text, marginTop: 3, lineHeight: 20 }}>• {s.title}</Text>
                      ))}
                    </View>
                  ) : (
                    <Text style={[styles.muted, { fontSize: 12, marginTop: 10, lineHeight: 18 }]}>
                      Aucune source validée pour cette suggestion : vérifiez avant d’appliquer, ou transférez à un technicien.
                    </Text>
                  )
                )}

                {m.ocr?.status === 'OK' ? (
                  <View style={{ marginTop: 12, backgroundColor: colors.tealSoft, borderRadius: 14, padding: 12 }}>
                    <Text style={{ color: colors.teal, fontWeight: '800', fontSize: 11, letterSpacing: 0.5 }}>
                      TEXTE LU DANS VOTRE CAPTURE · CONFIANCE {m.ocr.confidence} %
                    </Text>
                    <Text style={{ color: colors.text, marginTop: 6, lineHeight: 20 }}>{m.ocr.text}</Text>
                  </View>
                ) : m.ocr ? (
                  <Text style={{ color: colors.orange, marginTop: 10, lineHeight: 20 }}>{m.ocr.message}</Text>
                ) : null}

                {m.article ? (
                  <Pressable onPress={() => nav.go('article', { article: m.article })} style={{ marginTop: 12, backgroundColor: colors.greenSoft, borderRadius: 14, padding: 12 }}>
                    <Text style={{ color: colors.green, fontWeight: '800', fontSize: 13 }}>✓ Solution validée par un technicien</Text>
                    <Text style={{ color: colors.text, marginTop: 2 }}>Source : {m.article.title}</Text>
                  </Pressable>
                ) : null}

                {hasSolutions && (
                  <View style={{ marginTop: 14 }}>
                    <Text style={{ fontWeight: '800', color: colors.heading, fontSize: 15, marginBottom: 8 }}>
                      Solutions proposées, par ordre de pertinence
                    </Text>
                    <View style={{ gap: 8 }}>
                      {m.solutions!.map((s: any, si: number) => {
                        const isCurrent = si === (m.currentSolutionIndex ?? 0) && !m.exhausted;
                        const prob = pctOf(s.successProbability);
                        const steps: any[] = s.stepsList || [];
                        return (
                          <View key={s.articleId || s.slug || si}
                            style={{
                              borderWidth: isCurrent ? 2 : 1,
                              borderColor: isCurrent ? colors.teal : colors.border,
                              backgroundColor: isCurrent ? colors.tealSoft : colors.card,
                              borderRadius: 16, padding: 14,
                            }}>
                            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
                              <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: isCurrent ? colors.accentSolid : colors.slateSoft, alignItems: 'center', justifyContent: 'center' }}>
                                <Text style={{ color: isCurrent ? '#fff' : colors.muted, fontWeight: '800', fontSize: 13 }}>{s.rank ?? si + 1}</Text>
                              </View>
                              <Text style={{ flex: 1, fontWeight: '700', color: colors.heading, lineHeight: 20 }}>
                                {s.title || s.source?.title || 'Solution validée'}
                              </Text>
                              {isCurrent ? <Badge label="EN COURS" color="#fff" bg={colors.accentSolid} /> : null}
                            </View>
                            {prob != null ? (
                              <Text style={{ color: colors.text, marginTop: 8, lineHeight: 20 }}>
                                Réussite estimée : <Text style={{ fontWeight: '800' }}>{prob} %</Text> (estimation, pas une garantie)
                                {s.probabilityBasis ? `\nBase de l’estimation : ${s.probabilityBasis}` : ''}
                              </Text>
                            ) : s.probabilityBasis ? (
                              <Text style={[styles.muted, { marginTop: 8, lineHeight: 20 }]}>Base de l’estimation : {s.probabilityBasis}</Text>
                            ) : null}
                            {(s.matchedKeywords || []).length > 0 ? (
                              <Text style={[styles.muted, { fontSize: 12, marginTop: 4 }]}>
                                Mots-clés correspondants : {(s.matchedKeywords || []).join(', ')}
                              </Text>
                            ) : null}
                            {(s.source?.title || s.title) ? (
                              <Text style={[styles.muted, { fontSize: 13, marginTop: 4 }]}>
                                Source : {s.source?.title || s.title}
                              </Text>
                            ) : null}
                            {isCurrent && steps.length > 0 ? renderSteps(steps, i, `sol-${si}`) : null}
                            {isCurrent ? (
                              <KbFeedback articleId={s.articleId || s.source?.id} article={s} />
                            ) : helpfulRateLabel(s) ? (
                              <Text style={{ color: colors.green, fontSize: 12, fontWeight: '700', marginTop: 8 }}>{helpfulRateLabel(s)}</Text>
                            ) : null}
                          </View>
                        );
                      })}
                    </View>
                  </View>
                )}
                {!hasSolutions && currentSteps.length > 0 ? renderSteps(currentSteps, i, 'steps') : null}

                {showResultButtons && (
                  <View style={{ marginTop: 14 }}>
                    <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 8 }}>
                      Après ces étapes, est-ce que ça a marché ?
                    </Text>
                    <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
                      <Btn label="Ça a marché" variant="success" icon="check-circle" loading={solutionResult.isPending}
                        onPress={() => solutionResult.mutate('RESOLVED')} style={{ flex: 1, minWidth: 160 }} />
                      <Btn label="Ça n’a pas marché" variant="ghost" icon="x" loading={solutionResult.isPending}
                        onPress={() => solutionResult.mutate('FAILED')} style={{ flex: 1, minWidth: 180 }} />
                    </View>
                    <Text style={[styles.muted, { fontSize: 12, marginTop: 6 }]}>
                      Si ça n’a pas marché, je vous propose la solution suivante sans répéter celle-ci.
                    </Text>
                  </View>
                )}

                {m.exhausted && isLast && !ended && (
                  <View style={{ marginTop: 14, backgroundColor: colors.orangeSoft, borderRadius: 14, padding: 14 }}>
                    <Text style={{ color: colors.orange, fontWeight: '800', marginBottom: 6 }}>Solutions validées épuisées</Text>
                    <Text style={{ color: colors.text, lineHeight: 20, marginBottom: 12 }}>
                      Un technicien peut prendre le relais gratuitement, avec tout ce qui a déjà été essayé.
                    </Text>
                    <Btn label="Transférer à un technicien" icon="users" loading={escalate.isPending} onPress={() => escalate.mutate()} />
                  </View>
                )}

                {m.nextQuestion && isLast && !ended && !m.exhausted && (
                  <View style={{ marginTop: 14 }}>
                    <Text style={{ color: colors.text, fontWeight: '700', marginBottom: 8, lineHeight: 20 }}>{m.nextQuestion.text}</Text>
                    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                      {(m.nextQuestion.options.length > 0 ? m.nextQuestion.options : ['Oui', 'Non', 'Je ne sais pas'])
                        .map((a) => (
                          <Chip key={a} label={a} onPress={() => send(`${m.nextQuestion!.text} → ${a}`)} />
                        ))}
                    </View>
                  </View>
                )}
              </View>
            );
          })}
          {busy && <Text style={styles.muted}>L’assistant analyse…</Text>}
        </View>

        {sessionId && !ended && (
          <View style={{ backgroundColor: colors.card, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 20, padding: 18, marginTop: 16, maxWidth: '92%' }}>
            <Text style={{ color: colors.teal, fontSize: 11, fontWeight: '800', letterSpacing: 0.6, marginBottom: 8 }}>IA</Text>
            <Text style={{ color: colors.text, lineHeight: 21, fontSize: 15 }}>
              {exhausted
                ? 'Toutes les solutions validées ont été essayées. Je crée le ticket avec tout le diagnostic et je le transfère à un technicien — vous n’aurez rien à réexpliquer.'
                : 'Si le problème persiste, je crée le ticket avec tout le diagnostic et je le transfère à un technicien — vous n’aurez rien à réexpliquer.'}
            </Text>
          </View>
        )}
        {sessionId && !ended && (
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 14, flexWrap: 'wrap' }}>
            <Btn label="Problème résolu" variant="success" icon="check-circle" loading={resolve.isPending} onPress={() => resolve.mutate()} style={{ flex: 1, minWidth: 180 }} />
            <Btn label="Transférer à un technicien" icon="users" loading={escalate.isPending} onPress={() => escalate.mutate()} style={{ flex: 1, minWidth: 200 }} />
          </View>
        )}
        {ended === 'resolved' && <View style={{ marginTop: 16 }}><Btn label="Retour à l’accueil" variant="ghost" onPress={() => nav.setTab('home')} /></View>}
        {!sessionId && (
          <Pressable onPress={() => nav.go('createTicket')} style={{ marginTop: 16, alignItems: 'center' }}>
            <Text style={{ color: colors.accent, fontWeight: '700' }}>Je préfère créer un ticket directement</Text>
          </Pressable>
        )}
        <View style={{ height: 16 }} />
      </ScrollView>

      <View style={{ backgroundColor: colors.bg, paddingHorizontal: 16, paddingBottom: 16, paddingTop: 6 }}>
        <View style={{ width: '100%', maxWidth: 860, alignSelf: 'center' }}>
          {image ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 }}>
              <Image source={{ uri: image.uri }} style={{ width: 44, height: 44, borderRadius: 8 }} />
              <Text style={[styles.muted, { flex: 1 }]} numberOfLines={1}>{image.fileName || 'Capture jointe'} — appuyez sur envoyer : je lis le texte d’erreur, puis je cherche une solution validée</Text>
              <Pressable onPress={() => setImage(null)}><Icon name="x" size={18} color={colors.muted} /></Pressable>
            </View>
          ) : null}
          {voiceNote ? <Text style={[styles.muted, { fontSize: 12, marginBottom: 6 }]}>{voiceNote}</Text> : null}
          <View style={{ flexDirection: 'row', gap: 4, alignItems: 'center', backgroundColor: colors.card, borderWidth: 1, borderColor: colors.cardBorder, borderRadius: 999, paddingLeft: 10, paddingRight: 6, paddingVertical: 6 }}>
            <Pressable onPress={pick} accessibilityLabel="Joindre une capture" style={{ padding: 8 }}><Icon name="plus" size={22} color={colors.muted} /></Pressable>
            <Pressable onPress={voice} accessibilityLabel="Dictée vocale" style={{ padding: 8 }}><Icon name="mic" size={20} color={colors.muted} /></Pressable>
            <TextInput value={input} onChangeText={setInput} placeholder="Décrivez votre problème…"
              placeholderTextColor={colors.placeholder} multiline
              style={{ flex: 1, paddingHorizontal: 6, paddingVertical: 10, fontSize: 15, color: colors.text, maxHeight: 110 }}
              onSubmitEditing={() => send()} />
            <Pressable onPress={() => send()} disabled={(!input.trim() && !image) || busy} accessibilityLabel="Envoyer"
              style={{ backgroundColor: colors.navy, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', opacity: input.trim() || image ? 1 : 0.55 }}>
              <Icon name="send" size={18} color="#fff" />
            </Pressable>
          </View>
        </View>
      </View>
    </View>
  );
}

/* ---------------- RENDEZ-VOUS ---------------- */
const SLOT_HOURS = [9, 10, 11, 14, 15, 16];
function nextDays(n: number) {
  const days: Date[] = [];
  const d = new Date(); d.setHours(0, 0, 0, 0);
  days.push(new Date(d));
  while (days.length < n) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0) days.push(new Date(d)); }
  return days;
}
const dayKey = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/** Normalise la réponse disponibilités : [{startsAt,endsAt,available}],
 *  {slots:[...]}, ["09:00"], [{time:"09:00"}]… -> dates de début libres. */
function parseAvailability(data: any, day: Date): Date[] | null {
  const raw: any[] | null = Array.isArray(data) ? data
    : Array.isArray(data?.slots) ? data.slots
    : Array.isArray(data?.availability) ? data.availability
    : Array.isArray(data?.freeSlots) ? data.freeSlots
    : null;
  if (!raw) return null;
  const out: Date[] = [];
  raw.forEach((entry: any) => {
    if (entry && typeof entry === 'object' && (entry.available === false || entry.isAvailable === false || entry.booked)) return;
    const value = typeof entry === 'string' ? entry : entry?.startsAt || entry?.startAt || entry?.time || entry?.hour;
    if (value == null) return;
    const asTime = String(value).match(/^(\d{1,2})(?::(\d{2}))?$/);
    if (asTime) {
      const d = new Date(day); d.setHours(Number(asTime[1]), Number(asTime[2] || 0), 0, 0);
      out.push(d);
      return;
    }
    const d = new Date(value);
    if (!isNaN(d.getTime())) out.push(d);
  });
  return out.sort((a, b) => a.getTime() - b.getTime());
}

export function AppointmentsScreen({ nav }: { nav: Nav }) {
  const { lang, t: tr } = useT();
  const qc = useQueryClient();
  const user = useAuth((s) => s.user)!;
  const apptsQ = useQuery({ queryKey: ['appointments'], queryFn: () => api.appointments() });
  const techsQ = useQuery({ queryKey: ['technicians'], queryFn: () => api.technicians() });
  const ticketsQ = useQuery({ queryKey: ['tickets'], queryFn: () => api.tickets(), enabled: user.role === 'STUDENT' });
  const [techId, setTechId] = useState<string | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);
  const [apptType, setApptType] = useState<string>('DIAGNOSTIC_PHYSIQUE');
  const days = nextDays(14);
  const [day, setDay] = useState<Date>(days[0]);
  const [slot, setSlot] = useState<Date | null>(null);
  const [confirm, setConfirm] = useState<any>(null);
  const [confirmBook, setConfirmBook] = useState(false);
  const [rescheduleId, setRescheduleId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [conflict, setConflict] = useState('');
  const refresh = () => {
    invalidate(qc, ['appointments', 'notifications', 'notifications-unread-count']);
    qc.invalidateQueries({ queryKey: ['availability'] });
  };

  // Disponibilités serveur pour le technicien + jour choisis.
  const availQ = useQuery({
    queryKey: ['availability', techId, dayKey(day)],
    queryFn: () => api.appointmentAvailability(techId!, dayKey(day)),
    enabled: !!techId,
    retry: 0,
  });
  const serverSlots = availQ.data ? parseAvailability(availQ.data, day) : null;
  const appts = asArray(apptsQ.data).sort((a: any, b: any) => new Date(a.startsAt).getTime() - new Date(b.startsAt).getTime());
  const upcoming = appts.filter((a: any) => !['ANNULE', 'CANCELLED'].includes(String(a.status || '').toUpperCase()) && new Date(a.startsAt).getTime() > Date.now() - 3600_000);
  // Repli local honnête : heures fixes moins les RDV déjà connus ce jour-là.
  const localSlots = SLOT_HOURS.map((h) => { const d = new Date(day); d.setHours(h, 0, 0, 0); return d; })
    .filter((d) => !upcoming.some((a: any) =>
      (a.technicianId === techId || a.technician?.id === techId)
      && Math.abs(new Date(a.startsAt).getTime() - d.getTime()) < 3600_000
      && a.id !== rescheduleId));
  const slots = (serverSlots ?? localSlots).filter((d) => d.getTime() > Date.now());
  const usingFallback = !!techId && !availQ.isLoading && serverSlots === null;

  const book = useMutation({
    mutationFn: async () => {
      const startsAt = slot!.toISOString();
      const endsAt = new Date(slot!.getTime() + 3600_000).toISOString();
      if (rescheduleId) {
        return api.rescheduleAppointment(rescheduleId, { startsAt, endsAt, type: apptType });
      }
      return api.createAppointment({ technicianId: techId, ticketId: ticketId || undefined, startsAt, endsAt, type: apptType });
    },
    onSuccess: () => {
      setNotice(rescheduleId ? 'Rendez-vous déplacé ✓' : 'Rendez-vous réservé ✓ Vous recevrez une notification de rappel.');
      setSlot(null); setRescheduleId(null); setConfirmBook(false); setConflict('');
      refresh();
    },
    onError: (e: any) => {
      setConfirmBook(false);
      if (e?.status === 409) {
        setConflict('Ce créneau vient d’être pris par un autre étudiant (conflit de réservation). Choisissez un autre créneau ci-dessous : la liste a été rafraîchie.');
        setSlot(null);
        refresh();
      }
    },
  });
  const cancel = useMutation({
    mutationFn: (id: string) => api.cancelAppointment(id),
    onSuccess: () => { setConfirm(null); setNotice('Rendez-vous annulé.'); refresh(); },
  });
  const techName = fullName(asArray(techsQ.data).find((x: any) => x.id === techId));
  const locale = lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR';

  return (
    <Screen title={tr('appointments')} subtitle="Rencontrez un technicien (gratuit). Choisissez un technicien, un jour, puis un créneau libre." nav={nav}>
      {notice ? <SuccessBox text={notice} /> : null}
      {conflict ? (
        <View style={[styles.errorBox, { backgroundColor: colors.orangeSoft, borderColor: colors.amberBorder }]}>
          <Icon name="alert-circle" size={20} color={colors.orange} />
          <Text style={{ flex: 1, color: colors.amberText }}>{conflict}</Text>
        </View>
      ) : null}
      {book.isError && (book.error as any)?.status !== 409 ? <ErrorBox error={book.error} /> : null}
      {cancel.isError ? <ErrorBox error={cancel.error} /> : null}
      <SectionTitle>{tr('upcomingAppts')}</SectionTitle>
      {apptsQ.isLoading ? <Loading /> : apptsQ.isError ? <ErrorBox error={apptsQ.error} retry={() => apptsQ.refetch()} />
        : upcoming.length === 0 ? <Empty icon="calendar" title="Aucun rendez-vous" text="Réservez un créneau ci-dessous si vous préférez voir un technicien en personne." />
        : upcoming.map((a: any) => (
          <Card key={a.id} style={{ marginBottom: 12 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Icon name="calendar" size={22} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: '700', color: colors.text }}>{fmtDate(a.startsAt)} → {fmtDate(a.endsAt)}</Text>
                <Text style={styles.muted}>
                  {a.technician ? `Technicien : ${fullName(a.technician)}` : ''}{a.student && user.role !== 'STUDENT' ? ` · Étudiant : ${fullName(a.student)}` : ''}{a.ticket?.code ? ` · Ticket ${a.ticket.code}` : ''}
                </Text>
                {apptTypeLabel(a.type) ? (
                  <View style={{ marginTop: 6, alignSelf: 'flex-start' }}>
                    <Badge label={apptTypeLabel(a.type)!} color={colors.accent} bg={colors.accentSoft} />
                  </View>
                ) : null}
              </View>
              <Badge label={String(a.status || 'Confirmé')} color={colors.green} bg={colors.greenSoft} />
            </View>
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
              <Btn label={tr('reschedule')} variant="ghost" icon="refresh" style={{ flex: 1 }} onPress={() => {
                setRescheduleId(a.id);
                setTechId(a.technicianId || a.technician?.id || techId);
                if (a.type) setApptType(String(a.type).toUpperCase());
                setSlot(null); setConflict('');
                setNotice('Choisissez un nouveau créneau ci-dessous, puis confirmez le déplacement.');
              }} />
              <Btn label={tr('cancel')} variant="ghost" icon="x" style={{ flex: 1 }} onPress={() => setConfirm(a)} />
            </View>
          </Card>
        ))}

      <SectionTitle>{rescheduleId ? 'Nouveau créneau' : tr('bookSlot')}</SectionTitle>
      <Card>
        <Text style={styles.label}>{tr('apptType')}</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
          {APPT_TYPES.map((x) => (
            <Chip key={x.key} icon={x.icon} label={tr(x.labelKey)} active={apptType === x.key} onPress={() => setApptType(x.key)} />
          ))}
        </View>
        <Text style={styles.label}>{tr('technician')}</Text>
        {techsQ.isLoading ? <Loading /> : techsQ.isError ? <ErrorBox error={techsQ.error} retry={() => techsQ.refetch()} /> : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            {asArray(techsQ.data).map((t: any) => (
              <Chip key={t.id} label={`${fullName(t)}${t.isAvailable === false ? ' · indisponible' : ''}${t.openTickets != null ? ` · ${t.openTickets} tickets` : ''}`}
                active={techId === t.id} onPress={() => { setTechId(t.id); setSlot(null); setConflict(''); }} />
            ))}
          </View>
        )}
        {user.role === 'STUDENT' && asArray(ticketsQ.data).length > 0 && (
          <>
            <Text style={styles.label}>Ticket lié (optionnel)</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              <Chip label="Aucun" active={!ticketId} onPress={() => setTicketId(null)} />
              {asArray(ticketsQ.data).filter((t: any) => !['CLOTURE', 'ANNULE', 'RESOLU'].includes(t.status)).map((t: any) => (
                <Chip key={t.id} label={t.code || t.title} active={ticketId === t.id} onPress={() => setTicketId(t.id)} />
              ))}
            </View>
          </>
        )}
        <Text style={styles.label}>{tr('chooseDay')}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 14 }}>
          {days.map((d) => {
            const active = dayKey(d) === dayKey(day);
            return (
              <Pressable key={dayKey(d)} onPress={() => { setDay(d); setSlot(null); setConflict(''); }}
                accessibilityLabel={d.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })}
                style={({ pressed }) => [{
                  width: 56, minHeight: 64, borderRadius: 16, borderWidth: 1, alignItems: 'center', justifyContent: 'center', gap: 2,
                  borderColor: active ? colors.primary : colors.border,
                  backgroundColor: active ? colors.primary : colors.card,
                }, pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] }]}>
                <Text style={{ color: active ? '#fff' : colors.muted, fontSize: 11, fontWeight: '700', textTransform: 'capitalize' }}>
                  {d.toLocaleDateString(locale, { weekday: 'short' }).replace('.', '')}
                </Text>
                <Text style={{ color: active ? '#fff' : colors.heading, fontSize: 18, fontWeight: '800' }}>{d.getDate()}</Text>
                <Text style={{ color: active ? '#fff' : colors.muted, fontSize: 11, textTransform: 'capitalize' }}>
                  {d.toLocaleDateString(locale, { month: 'short' }).replace('.', '')}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
        <Text style={styles.label}>{tr('availableSlots')}</Text>
        {!techId ? (
          <Text style={[styles.muted, { marginBottom: 12 }]}>Choisissez d’abord un technicien pour voir ses créneaux libres.</Text>
        ) : availQ.isLoading ? (
          <Text style={[styles.muted, { marginBottom: 12 }]}>Chargement des disponibilités…</Text>
        ) : slots.length === 0 ? (
          <Text style={[styles.muted, { marginBottom: 12 }]}>Aucun créneau libre ce jour-là pour ce technicien. Essayez un autre jour.</Text>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
            {slots.map((d) => {
              const active = slot?.getTime() === d.getTime();
              return (
                <Pressable key={d.toISOString()} onPress={() => setSlot(d)}
                  style={({ pressed }) => [{
                    paddingHorizontal: 16, minHeight: 44, justifyContent: 'center', borderRadius: 999, borderWidth: 1,
                    borderColor: active ? colors.primary : colors.border,
                    backgroundColor: active ? colors.primary : colors.card,
                  }, pressed && { opacity: 0.85, transform: [{ scale: 0.97 }] }]}>
                  <Text style={{ color: active ? '#fff' : colors.heading, fontWeight: '600' }}>
                    {String(d.getHours()).padStart(2, '0')}:{String(d.getMinutes()).padStart(2, '0')}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {usingFallback ? (
          <Text style={[styles.muted, { fontSize: 12, marginBottom: 8 }]}>
            Disponibilités serveur indisponibles : créneaux indicatifs affichés, la réservation reste confirmée par le serveur.
          </Text>
        ) : null}
        <Btn label={rescheduleId ? tr('confirmMove') : tr('bookThisSlot')} icon="calendar" loading={book.isPending}
          disabled={!techId || !slot} onPress={() => setConfirmBook(true)} />
        <Text style={[styles.muted, { fontSize: 12, marginTop: 8 }]}>Si le créneau vient d’être pris, un message vous l’indiquera et vous pourrez en choisir un autre.</Text>
      </Card>
      <Confirm visible={confirmBook} title={rescheduleId ? 'Déplacer ce rendez-vous ?' : 'Confirmer ce rendez-vous ?'}
        text={slot ? `${apptTypeLabel(apptType)} avec ${techName}, le ${slot.toLocaleDateString(locale, { weekday: 'long', day: 'numeric', month: 'long' })} à ${String(slot.getHours()).padStart(2, '0')}:${String(slot.getMinutes()).padStart(2, '0')} (1 h, gratuit).` : ''}
        confirmLabel={rescheduleId ? 'Oui, déplacer' : 'Oui, réserver'} loading={book.isPending}
        onCancel={() => setConfirmBook(false)} onConfirm={() => book.mutate()} />
      <Confirm visible={!!confirm} title="Annuler ce rendez-vous ?" text={confirm ? `Rendez-vous du ${fmtDate(confirm.startsAt)}. Le technicien sera prévenu.` : ''}
        confirmLabel="Oui, annuler" danger loading={cancel.isPending} onCancel={() => setConfirm(null)} onConfirm={() => cancel.mutate(confirm.id)} />
    </Screen>
  );
}

/* ---------------- CENTRE D'AIDE ---------------- */
const HELP_CATS = ['Tous', 'Windows', 'Logiciels', 'Pilotes', 'Connectivité', 'Matériel'];
const FAQ = [
  { q: 'Le support est-il vraiment gratuit ?', a: 'Oui : diagnostic, aide logicielle et main-d’œuvre sont gratuits. Vous ne payez que le prix d’une pièce, et uniquement après avoir accepté le devis.' },
  { q: 'Dois-je donner mon mot de passe ?', a: 'Jamais. Aucun technicien ne vous demandera votre mot de passe ni vos fichiers personnels.' },
  { q: 'Que se passe-t-il si je refuse un devis ?', a: 'La pièce n’est pas remplacée et le support gratuit continue. Aucune pénalité.' },
  { q: 'L’assistance à distance est-elle obligatoire ?', a: 'Non, elle est optionnelle et n’a lieu qu’avec votre accord explicite.' },
];
export function HelpScreen({ nav, params }: { nav: Nav; params?: any }) {
  const { t: tr } = useT();
  const [q, setQ] = useState(params?.q || '');
  const [cat, setCat] = useState('Tous');
  const kbQ = useQuery({ queryKey: ['knowledge'], queryFn: () => api.knowledge() });
  const articles = asArray(kbQ.data).filter((a: any) => {
    const hay = `${a.title} ${a.content || a.body || ''} ${a.category?.name || a.categoryName || a.tags || ''}`.toLowerCase();
    const catOk = cat === 'Tous' || hay.includes(cat.toLowerCase()) || (cat === 'Connectivité' && /wi-?fi|réseau|internet|ethernet/.test(hay)) || (cat === 'Matériel' && /ssd|ram|batterie|écran|disque|ventilateur/.test(hay));
    return catOk && (!q || hay.includes(q.toLowerCase()));
  });
  return (
    <Screen title={tr('helpCenter')} subtitle="Guides pas à pas, validés par les techniciens." nav={nav}>
      <GlobalSearch nav={nav} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, marginBottom: 12 }}>
        <Icon name="search" size={18} color={colors.muted} />
        <TextInput value={q} onChangeText={setQ} placeholder="Rechercher un problème…" placeholderTextColor={colors.placeholder}
          style={{ flex: 1, paddingVertical: 12, fontSize: 15, color: colors.text }} />
        {q ? <Pressable onPress={() => setQ('')}><Icon name="x" size={18} color={colors.muted} /></Pressable> : null}
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 12 }}>
        {HELP_CATS.map((c) => <Chip key={c} label={c} active={cat === c} onPress={() => setCat(c)} />)}
      </ScrollView>
      {kbQ.isLoading ? <Loading /> : kbQ.isError ? <ErrorBox error={kbQ.error} retry={() => kbQ.refetch()} />
        : articles.length === 0 ? (
          <Empty icon="book" title="Aucun guide trouvé" text="Essayez d’autres mots, ou demandez à l’assistant IA."
            action={<Btn label="Demander à l’assistant IA" icon="sparkles" onPress={() => nav.setTab('ai')} />} />
        ) : articles.map((a: any) => (
          <Card key={a.id} onPress={() => nav.go('article', { article: a })} style={{ marginBottom: 12 }}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <Icon name="book" size={22} color={colors.accent} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.cardTitle, { marginTop: 0 }]}>{a.title}</Text>
                <Text style={styles.muted} numberOfLines={2}>{String(a.content || a.body || '').replace(/\s+/g, ' ')}</Text>
                <View style={styles.badgeRow}>
                  {a.isValidated || a.validated || a.status === 'VALIDATED'
                    ? <Badge label="✓ Validé par un technicien" color={colors.green} bg={colors.greenSoft} />
                    : <Badge label="En cours de validation" color={colors.orange} bg={colors.orangeSoft} />}
                  {a.category?.name ? <Badge label={a.category.name} color={colors.heading} bg={colors.accentSoft} /> : null}
                  {helpfulRateLabel(a) ? <Badge label={helpfulRateLabel(a)!} color={colors.green} bg={colors.greenSoft} /> : null}
                </View>
              </View>
              <Icon name="chevron-right" size={20} color={colors.muted} />
            </View>
          </Card>
        ))}
      <SectionTitle>Questions fréquentes</SectionTitle>
      <Card>
        {FAQ.map((f, i) => (
          <View key={f.q} style={{ paddingVertical: 10, borderBottomWidth: i < FAQ.length - 1 ? 1 : 0, borderBottomColor: colors.border }}>
            <Text style={{ fontWeight: '700', color: colors.text }}>{f.q}</Text>
            <Text style={[styles.muted, { marginTop: 4 }]}>{f.a}</Text>
          </View>
        ))}
      </Card>
    </Screen>
  );
}

export function ArticleScreen({ nav, params }: { nav: Nav; params: any }) {
  const a = params.article || {};
  const lines = String(a.content || a.body || '').split(/\n+/).map((l: string) => l.trim()).filter(Boolean);
  return (
    <Screen title={a.title || 'Guide'} nav={nav}>
      <View style={styles.badgeRow}>
        {a.isValidated || a.validated || a.status === 'VALIDATED'
          ? <Badge label="✓ Solution validée par un technicien" color={colors.green} bg={colors.greenSoft} />
          : <Badge label="Article en cours de validation" color={colors.orange} bg={colors.orangeSoft} />}
        {a.category?.name ? <Badge label={a.category.name} color={colors.heading} bg={colors.accentSoft} /> : null}
      </View>
      <View style={{ height: 16 }} />
      <Card>
        {lines.length === 0 ? <Text style={styles.muted}>Contenu indisponible.</Text> : lines.map((l: string, i: number) => (
          <View key={i} style={{ flexDirection: 'row', gap: 12, marginBottom: 14 }}>
            <View style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
              <Text style={{ color: colors.accent, fontWeight: '800', fontSize: 12 }}>{i + 1}</Text>
            </View>
            <Text style={{ flex: 1, color: colors.text, lineHeight: 22 }}>{l.replace(/^\d+[.)]\s*/, '')}</Text>
          </View>
        ))}
        <KbFeedback articleId={a.id} article={a} />
      </Card>
      <View style={{ gap: 10, marginTop: 16 }}>
        <Btn label="Ça n’a pas marché : assistant IA" icon="sparkles" onPress={() => nav.setTab('ai')} />
        <Btn label="Créer un ticket gratuit" variant="ghost" icon="ticket" onPress={() => nav.go('createTicket')} />
      </View>
    </Screen>
  );
}

/* ---------------- MON PC ---------------- */

/* ---------------- SANTÉ DU PC ---------------- */
const OS_STATUS = [
  { key: 'UP_TO_DATE', label: 'À jour' },
  { key: 'UPDATE_AVAILABLE', label: 'Mise à jour dispo' },
  { key: 'OUTDATED', label: 'Pas à jour' },
  { key: 'UNKNOWN', label: 'Je ne sais pas' },
];
const OS_STATUS_LABEL: Record<string, string> = {
  UP_TO_DATE: 'À jour',
  UPDATE_AVAILABLE: 'Mise à jour disponible',
  OUTDATED: 'Pas à jour',
  UNKNOWN: 'Non disponible',
};
function scoreColor(score: number) {
  return score >= 85 ? colors.green : score >= 70 ? colors.teal : score >= 50 ? colors.orange : colors.red;
}

type MetricSourceKind = 'DETECTED' | 'MANUAL' | 'UNAVAILABLE' | 'MIXED' | 'UNKNOWN';
interface MetricCardData {
  key: string;
  label: string;
  icon: string;
  /** null = aucune valeur réelle connue : on affiche « Non disponible », jamais un exemple. */
  valueText: string | null;
  detail?: string;
  statusText?: string;
  source: MetricSourceKind;
  sourceLabel?: string;
}
function normalizeMetricSource(v: any): MetricSourceKind | null {
  const s = String(v || '').toUpperCase();
  if (!s) return null;
  if (s.includes('UNAVAILABLE') || s.includes('INDISPONIBLE') || s.includes('NON_DISPONIBLE')) return 'UNAVAILABLE';
  if (s.includes('MIXED') || s.includes('MIXTE')) return 'MIXED';
  if (s.includes('DETECT')) return 'DETECTED';
  if (s.includes('MANUAL') || s.includes('MANUEL')) return 'MANUAL';
  return null;
}
function metricSourceMeta(source: MetricSourceKind, sourceLabel?: string) {
  const base =
    source === 'DETECTED' ? { label: 'Détecté', color: colors.teal, bg: colors.tealSoft }
    : source === 'MANUAL' ? { label: 'Manuel', color: colors.blue, bg: colors.blueSoft }
    : source === 'MIXED' ? { label: 'Détecté + manuel', color: colors.teal, bg: colors.tealSoft }
    : source === 'UNAVAILABLE' ? { label: 'Non disponible', color: colors.muted, bg: colors.slateSoft }
    : { label: 'Source non précisée', color: colors.muted, bg: colors.slateSoft };
  const extra = sourceLabel && sourceLabel.trim() && !base.label.toLowerCase().includes(sourceLabel.trim().toLowerCase())
    && !sourceLabel.trim().toLowerCase().includes(base.label.toLowerCase())
    ? ` · ${sourceLabel.trim()}` : '';
  return { ...base, label: `${base.label}${extra}` };
}
function healthNum(v: any): number | null {
  if (v == null || v === '') return null;
  const n = Number(String(v).replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}
function fmtHealthNum(n: number): string {
  return Number.isInteger(n) ? String(n) : String(Math.round(n * 10) / 10).replace('.', ',');
}
function metricStatusText(status: any, valueText: string | null): string | undefined {
  const s = String(status || '').trim();
  if (!s || s.toUpperCase() === 'UNKNOWN') return undefined;
  const mapped: Record<string, string> = {
    GOOD: 'Bon état', OK: 'Bon état', NORMAL: 'Normal', HEALTHY: 'Bon état',
    WARNING: 'À surveiller', WARN: 'À surveiller', ATTENTION: 'À surveiller',
    CRITICAL: 'Critique', BAD: 'Critique', DANGER: 'Critique',
  };
  const text = mapped[s.toUpperCase()] || s;
  return valueText && text.toLowerCase() === valueText.toLowerCase() ? undefined : text;
}

/**
 * Cartes du tableau de bord : d'abord latest.metrics (nouveau contrat),
 * sinon calcul depuis les champs réels du snapshot (ancien contrat).
 * Une mesure absente donne « Non disponible » — aucun chiffre d'exemple.
 */
function buildMetricCards(latest: any): MetricCardData[] {
  const snap = latest || {};
  const metricSources: Record<string, any> = snap.metricSources || {};
  const sourceFrom = (aliases: string[], hasKnownValue: boolean): MetricSourceKind => {
    for (const a of aliases) {
      const found = normalizeMetricSource(metricSources[a]);
      if (found) return hasKnownValue ? found : 'UNAVAILABLE';
    }
    if (!hasKnownValue) return 'UNAVAILABLE';
    return normalizeMetricSource(snap.source) || 'UNKNOWN';
  };

  const cpu = healthNum(snap.cpuUsagePercent ?? snap.cpuUsage ?? snap.cpuPercent);
  const ramTotal = healthNum(snap.ramTotalGb);
  const ramUsed = healthNum(snap.ramUsedGb);
  const storageTotal = healthNum(snap.storageTotalGb);
  const storageFree = healthNum(snap.storageFreeGb);
  const batteryHealth = healthNum(snap.batteryHealthPercent);
  const batteryCycles = healthNum(snap.batteryCycles);
  const temperature = healthNum(snap.temperatureC ?? snap.temperature);
  const osStatus = String(snap.osUpdateStatus || '').toUpperCase();
  const osKnown = !!osStatus && osStatus !== 'UNKNOWN';

  const fallback: MetricCardData[] = [
    {
      key: 'cpu', label: 'Utilisation CPU', icon: 'cpu',
      valueText: cpu != null ? `${fmtHealthNum(cpu)} %` : null,
      source: sourceFrom(['cpu', 'cpuUsagePercent', 'cpuUsage'], cpu != null),
    },
    {
      key: 'ram', label: 'Utilisation RAM', icon: 'layers',
      valueText: ramUsed != null && ramTotal != null && ramTotal > 0
        ? `${Math.round((ramUsed / ramTotal) * 100)} %` : null,
      detail: ramUsed != null && ramTotal != null
        ? `${fmtHealthNum(ramUsed)} / ${fmtHealthNum(ramTotal)} Go utilisés`
        : ramTotal != null ? `RAM totale déclarée : ${fmtHealthNum(ramTotal)} Go (utilisation inconnue)`
        : ramUsed != null ? `RAM utilisée déclarée : ${fmtHealthNum(ramUsed)} Go (totale inconnue)` : undefined,
      source: sourceFrom(['ram', 'ramUsage', 'ramUsedGb', 'ramTotalGb'], ramUsed != null || ramTotal != null),
    },
    {
      key: 'disk', label: 'Utilisation du disque', icon: 'monitor',
      valueText: storageTotal != null && storageFree != null && storageTotal > 0 && storageFree <= storageTotal
        ? `${Math.round(((storageTotal - storageFree) / storageTotal) * 100)} %` : null,
      detail: storageTotal != null && storageFree != null
        ? storageFree <= storageTotal
          ? `${fmtHealthNum(storageFree)} Go libres sur ${fmtHealthNum(storageTotal)} Go`
          : 'Valeurs de stockage incohérentes (libre supérieur au total)'
        : storageTotal != null ? `Stockage total déclaré : ${fmtHealthNum(storageTotal)} Go (libre inconnu)`
        : storageFree != null ? `Stockage libre déclaré : ${fmtHealthNum(storageFree)} Go (total inconnu)` : undefined,
      source: sourceFrom(['disk', 'storage', 'diskUsage', 'storageUsage', 'storageTotalGb', 'storageFreeGb'],
        storageTotal != null || storageFree != null),
    },
    {
      key: 'battery', label: 'Santé de la batterie', icon: 'battery',
      valueText: batteryHealth != null ? `${fmtHealthNum(batteryHealth)} %` : null,
      detail: [
        batteryHealth != null ? 'de la capacité d’origine' : null,
        batteryCycles != null ? `${fmtHealthNum(batteryCycles)} cycles` : null,
        snap.batteryStatus ? String(snap.batteryStatus) : null,
      ].filter(Boolean).join(' · ') || undefined,
      source: sourceFrom(['battery', 'batteryHealth', 'batteryHealthPercent', 'batteryCycles'],
        batteryHealth != null || batteryCycles != null || !!snap.batteryStatus),
    },
    {
      key: 'temperature', label: 'Température', icon: 'thermometer',
      valueText: temperature != null ? `${fmtHealthNum(temperature)} °C` : null,
      source: sourceFrom(['temperature', 'temperatureC', 'temp'], temperature != null),
    },
    {
      key: 'windowsUpdate', label: 'Windows Update', icon: 'refresh',
      valueText: osKnown ? (OS_STATUS_LABEL[osStatus] || String(snap.osUpdateStatus)) : null,
      source: sourceFrom(['windowsUpdate', 'osUpdate', 'osUpdateStatus', 'windows'], osKnown),
    },
  ];

  const metrics: any[] = Array.isArray(snap.metrics) ? snap.metrics.filter(Boolean) : [];
  if (metrics.length === 0) return fallback;

  const matchers: Array<{ key: string; test: RegExp }> = [
    { key: 'windowsUpdate', test: /windows|osupdate|miseajour|update/ },
    { key: 'cpu', test: /cpu|processeur/ },
    { key: 'ram', test: /ram|memoire|memory/ },
    { key: 'disk', test: /disk|disque|storage|stockage/ },
    { key: 'battery', test: /batter/ },
    { key: 'temperature', test: /temp/ },
  ];
  const used = new Set<number>();
  const cardFromMetric = (m: any, base: MetricCardData): MetricCardData => {
    const raw = m.value;
    let valueText: string | null = null;
    if (raw != null && raw !== '' && String(raw).toUpperCase() !== 'UNKNOWN') {
      const asNum = typeof raw === 'number' ? raw : healthNum(raw);
      if (asNum != null && (typeof raw === 'number' || /^-?[\d.,]+$/.test(String(raw).trim()))) {
        valueText = `${fmtHealthNum(asNum)}${m.unit ? ` ${m.unit}` : ''}`;
      } else {
        valueText = OS_STATUS_LABEL[String(raw).toUpperCase()] || String(raw);
        if (m.unit && !valueText.includes(String(m.unit))) valueText = `${valueText} ${m.unit}`;
      }
    }
    const source = valueText == null
      ? 'UNAVAILABLE' as MetricSourceKind
      : normalizeMetricSource(m.source) || base.source;
    return {
      ...base,
      valueText,
      detail: m.detail || m.description || (valueText == null ? base.detail : undefined),
      statusText: metricStatusText(m.status, valueText),
      source,
      sourceLabel: m.sourceLabel,
    };
  };

  const cards = fallback.map((base) => {
    const matcher = matchers.find((x) => x.key === base.key)!;
    const idx = metrics.findIndex((m, i) => {
      if (used.has(i)) return false;
      const hay = `${m.key || ''} ${m.label || ''}`.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '');
      return matcher.test.test(hay);
    });
    if (idx < 0) return base;
    used.add(idx);
    return cardFromMetric(metrics[idx], base);
  });
  // Métriques supplémentaires du backend : affichées telles quelles, après les 6 principales.
  metrics.forEach((m, i) => {
    if (used.has(i)) return;
    cards.push(cardFromMetric(m, {
      key: String(m.key || `extra-${i}`),
      label: String(m.label || m.key || 'Mesure'),
      icon: 'activity',
      valueText: null,
      source: 'UNAVAILABLE',
    }));
  });
  return cards;
}

const EMPTY_HEALTH_FORM = {
  cpuUsagePercent: '', storageTotalGb: '', storageFreeGb: '', ramTotalGb: '', ramUsedGb: '',
  batteryHealthPercent: '', batteryCycles: '', temperatureC: '', osUpdateStatus: 'UNKNOWN',
};

function HealthSection({ device }: { device: any }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['health', device.id], queryFn: () => api.deviceHealth(device.id) });
  const [open, setOpen] = useState(false);
  const [consent, setConsent] = useState(false);
  const [detectedNote, setDetectedNote] = useState('');
  const [detectedFields, setDetectedFields] = useState<string[]>([]);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<any>({ ...EMPTY_HEALTH_FORM });

  // Modifier à la main une valeur détectée la fait repasser en « manuel ».
  const setField = (key: string, value: string) => {
    setForm({ ...form, [key]: value });
    if (detectedFields.includes(key)) setDetectedFields(detectedFields.filter((k) => k !== key));
    if (key === 'cpuUsagePercent') setFormError('');
  };
  const isEntered = (key: string) => String(form[key] ?? '').trim() !== '';
  const isManual = (key: string) => isEntered(key) && !detectedFields.includes(key);
  const isDetected = (key: string) => isEntered(key) && detectedFields.includes(key);

  const save = useMutation({
    mutationFn: () => {
      const num = (v: string) => (v === '' || v == null ? undefined : Number(String(v).replace(',', '.')));
      // Provenance par mesure : détecté uniquement pour le stockage / la RAM
      // réellement lus dans le navigateur et non modifiés ; manuel pour le
      // reste saisi ; non disponible pour ce qui est absent.
      const cpuSource = isEntered('cpuUsagePercent') ? 'MANUAL' : 'UNAVAILABLE';
      const ramSource = isManual('ramUsedGb') || isManual('ramTotalGb') ? 'MANUAL'
        : isDetected('ramTotalGb') ? 'DETECTED' : 'UNAVAILABLE';
      const diskSource = isManual('storageTotalGb') || isManual('storageFreeGb') ? 'MANUAL'
        : isDetected('storageTotalGb') || isDetected('storageFreeGb') ? 'DETECTED' : 'UNAVAILABLE';
      const batterySource = isEntered('batteryHealthPercent') || isEntered('batteryCycles') ? 'MANUAL' : 'UNAVAILABLE';
      const temperatureSource = isEntered('temperatureC') ? 'MANUAL' : 'UNAVAILABLE';
      const windowsSource = form.osUpdateStatus && form.osUpdateStatus !== 'UNKNOWN' ? 'MANUAL' : 'UNAVAILABLE';
      const canonical = {
        cpu: cpuSource, ram: ramSource, disk: diskSource,
        battery: batterySource, temperature: temperatureSource, windowsUpdate: windowsSource,
      };
      const metricSources = {
        ...canonical,
        cpuUsagePercent: cpuSource, ramUsage: ramSource,
        storage: diskSource, diskUsage: diskSource, storageUsage: diskSource,
        batteryHealth: batterySource, temperatureC: temperatureSource,
        osUpdate: windowsSource, osUpdateStatus: windowsSource,
      };
      const kinds = Object.values(canonical);
      const source = kinds.includes('DETECTED') && kinds.includes('MANUAL') ? 'MIXED'
        : kinds.includes('DETECTED') ? 'DETECTED' : 'MANUAL';
      return api.createHealthSnapshot(device.id, {
        consent: true, source, osUpdateStatus: form.osUpdateStatus,
        cpuUsagePercent: num(form.cpuUsagePercent),
        storageTotalGb: num(form.storageTotalGb), storageFreeGb: num(form.storageFreeGb),
        ramTotalGb: num(form.ramTotalGb), ramUsedGb: num(form.ramUsedGb),
        batteryHealthPercent: num(form.batteryHealthPercent), batteryCycles: num(form.batteryCycles),
        temperatureC: num(form.temperatureC),
        metricSources,
      });
    },
    onSuccess: () => {
      setOpen(false); setConsent(false); setDetectedFields([]); setDetectedNote('');
      setForm({ ...EMPTY_HEALTH_FORM }); setFormError('');
      qc.invalidateQueries({ queryKey: ['health', device.id] });
    },
  });
  const submit = () => {
    const cpu = healthNum(form.cpuUsagePercent);
    if (isEntered('cpuUsagePercent') && (cpu == null || cpu < 0 || cpu > 100)) {
      setFormError('Utilisation CPU : saisissez un pourcentage entre 0 et 100, ou laissez le champ vide si vous ne le connaissez pas.');
      return;
    }
    const battery = healthNum(form.batteryHealthPercent);
    if (isEntered('batteryHealthPercent') && (battery == null || battery < 0 || battery > 100)) {
      setFormError('Santé batterie : saisissez un pourcentage entre 0 et 100, ou laissez le champ vide si vous ne le connaissez pas.');
      return;
    }
    setFormError('');
    save.mutate();
  };
  const detect = async () => {
    // Only what the browser actually exposes; everything else stays manual.
    const found: string[] = [];
    const detectedKeys: string[] = [];
    const next = { ...form };
    try {
      const storage = (globalThis as any).navigator?.storage;
      if (storage?.estimate) {
        const est = await storage.estimate();
        if (est?.quota) {
          next.storageTotalGb = String(Math.round(est.quota / 1e9));
          next.storageFreeGb = String(Math.max(0, Math.round((est.quota - (est.usage || 0)) / 1e9)));
          detectedKeys.push('storageTotalGb', 'storageFreeGb');
          found.push('stockage du navigateur (quota web, pas tout le disque)');
        }
      }
      const mem = (globalThis as any).navigator?.deviceMemory;
      if (mem) { next.ramTotalGb = String(mem); detectedKeys.push('ramTotalGb'); found.push('RAM approximative'); }
      const battery = await (globalThis as any).navigator?.getBattery?.().catch(() => null);
      if (battery?.level != null) found.push(`niveau de batterie actuel ${Math.round(battery.level * 100)} % (pas la santé, non enregistré comme santé)`);
    } catch { /* détection optionnelle */ }
    if (found.length) {
      setForm(next);
      setDetectedFields(detectedKeys);
      setDetectedNote(`Détecté : ${found.join(', ')}. Vérifiez et complétez le reste à la main — rien n’est inventé. Si vous modifiez une valeur détectée, elle sera étiquetée « manuel ».`);
    } else {
      setDetectedFields([]);
      setDetectedNote('Rien de lisible sur cet appareil/navigateur (normal en Expo Go) : saisissez les valeurs à la main, elles seront étiquetées « manuel ».');
    }
  };
  const latest = q.data?.latest;
  const history = q.data?.history || [];
  const trend = q.data?.trend;
  const metricCards = buildMetricCards(latest);

  const renderMetricGrid = () => (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 14 }}>
      {metricCards.map((card) => {
        const meta = metricSourceMeta(card.source, card.sourceLabel);
        const unavailable = card.valueText == null;
        return (
          <View key={card.key} style={{
            flexGrow: 1, flexBasis: '46%', minWidth: 140,
            backgroundColor: colors.card, borderWidth: 1, borderColor: colors.cardBorder,
            borderRadius: 16, padding: 14,
          }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
              <Icon name={card.icon} size={17} color={unavailable ? colors.muted : colors.teal} />
              <Text style={{ flex: 1, color: colors.muted, fontSize: 12, fontWeight: '700' }}>{card.label}</Text>
            </View>
            <Text style={{
              color: unavailable ? colors.muted : colors.navy,
              fontSize: unavailable ? 15 : 20, fontWeight: '800', marginTop: 8,
            }}>
              {card.valueText ?? 'Non disponible'}
            </Text>
            {card.detail ? <Text style={[styles.muted, { fontSize: 12, marginTop: 3, lineHeight: 17 }]}>{card.detail}</Text> : null}
            {card.statusText ? <Text style={[styles.muted, { fontSize: 12, marginTop: 3 }]}>{card.statusText}</Text> : null}
            <View style={{ flexDirection: 'row', marginTop: 10 }}>
              <Badge label={meta.label} color={meta.color} bg={meta.bg} />
            </View>
          </View>
        );
      })}
    </View>
  );

  return (
    <View style={{ marginTop: 14, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Icon name="heart-pulse" size={20} color={colors.teal} />
        <Text style={{ flex: 1, fontWeight: '800', color: colors.heading }}>Santé du PC</Text>
        {latest && latest.score != null ? (
          <Badge label={`${latest.score}/100`} color="#fff" bg={scoreColor(latest.score)} />
        ) : null}
      </View>
      {q.isLoading ? <Loading /> : q.isError ? <ErrorBox error={q.error} retry={() => q.refetch()} />
        : !latest ? (
          <View style={{ marginTop: 8 }}>
            <Text style={[styles.muted, { lineHeight: 20 }]}>
              Aucun contrôle pour le moment : toutes les mesures sont donc « Non disponible ».
              Avec votre accord, on suit CPU, RAM, disque, batterie, température et mises à jour pour prévenir les pannes.
            </Text>
            {renderMetricGrid()}
          </View>
        ) : (
          <View style={{ marginTop: 10 }}>
            {latest.score != null ? (
              <View style={{ height: 10, borderRadius: 5, backgroundColor: colors.slateSoft, overflow: 'hidden' }}>
                <View style={{ height: '100%', width: `${Math.min(100, Math.max(0, latest.score))}%`, backgroundColor: scoreColor(latest.score), borderRadius: 5 }} />
              </View>
            ) : null}
            <Text style={[styles.muted, { fontSize: 12, marginTop: 6 }]}>
              Dernier contrôle le {fmtDate(latest.createdAt)} · source : {latest.source === 'MANUAL' ? 'saisie manuelle' : latest.source === 'DETECTED' ? 'valeurs détectées' : latest.source === 'MIXED' ? 'détecté + manuel' : 'non précisée'}
              {trend != null ? ` · ${trend >= 0 ? '+' : ''}${trend} pts depuis le précédent` : ''}
            </Text>
            {renderMetricGrid()}
            {(latest.warnings || []).map((w: string, i: number) => (
              <Text key={i} style={{ color: colors.orange, marginTop: 8, lineHeight: 20 }}>⚠ {w}</Text>
            ))}
            {(latest.recommendations || []).map((r: string, i: number) => (
              <Text key={i} style={[styles.muted, { marginTop: 6, lineHeight: 20 }]}>→ {r}</Text>
            ))}
            {history.length > 1 && (
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 6, marginTop: 14, height: 56 }}>
                {[...history].reverse().map((h: any) => (
                  <View key={h.id} style={{ alignItems: 'center', gap: 4 }}>
                    <View style={{ width: 22, height: Math.max(6, (h.score || 0) * 0.45), borderRadius: 6, backgroundColor: scoreColor(h.score || 0) }} />
                    <Text style={{ fontSize: 10, color: colors.muted }}>{h.score}</Text>
                  </View>
                ))}
                <Text style={[styles.muted, { fontSize: 11, marginLeft: 6 }]}>Historique des scores</Text>
              </View>
            )}
          </View>
        )}
      {!open ? (
        <View style={{ marginTop: 12 }}>
          <Btn label={latest ? 'Nouveau contrôle de santé' : 'Lancer un contrôle de santé'} variant="ghost" icon="activity" onPress={() => setOpen(true)} />
        </View>
      ) : (
        <View style={{ marginTop: 14 }}>
          <Text style={[styles.muted, { lineHeight: 20, marginBottom: 10 }]}>
            Confidentialité : seules les mesures ci-dessous sont enregistrées. Aucun fichier personnel, aucun mot de passe, aucune localisation.
          </Text>
          <ToggleRow label="J’accepte ce contrôle de santé" hint="Optionnel, révocable : ne lancez pas le contrôle si vous refusez" value={consent} onChange={setConsent} />
          <View style={{ height: 10 }} />
          <Btn label="Détecter ce qui est lisible" variant="ghost" icon="scan" onPress={detect} />
          {detectedNote ? <Text style={[styles.muted, { fontSize: 13, marginTop: 8, lineHeight: 19 }]}>{detectedNote}</Text> : null}
          <Text style={[styles.muted, { fontSize: 13, marginTop: 8, lineHeight: 19, marginBottom: 12 }]}>
            Chaque mesure sera étiquetée « Détecté », « Manuel » ou « Non disponible » selon son origine.
            Laissez vide ce que vous ne connaissez pas : aucune valeur d’exemple ne sera enregistrée ni affichée comme réelle.
          </Text>
          <Field label="Utilisation CPU (%) — saisie manuelle" value={form.cpuUsagePercent} onChangeText={(v: string) => setField('cpuUsagePercent', v)} keyboardType="numeric" placeholder="Valeur lue dans le Gestionnaire des tâches, si vous la connaissez" />
          <Field label="Stockage total (Go)" value={form.storageTotalGb} onChangeText={(v: string) => setField('storageTotalGb', v)} keyboardType="numeric" placeholder="Valeur lue sur votre PC, si vous la connaissez" />
          <Field label="Stockage libre (Go)" value={form.storageFreeGb} onChangeText={(v: string) => setField('storageFreeGb', v)} keyboardType="numeric" placeholder="Valeur lue sur votre PC, si vous la connaissez" />
          <Field label="RAM totale (Go)" value={form.ramTotalGb} onChangeText={(v: string) => setField('ramTotalGb', v)} keyboardType="numeric" placeholder="Valeur lue sur votre PC, si vous la connaissez" />
          <Field label="RAM utilisée (Go) — saisie manuelle" value={form.ramUsedGb} onChangeText={(v: string) => setField('ramUsedGb', v)} keyboardType="numeric" placeholder="Valeur lue dans le Gestionnaire des tâches, si vous la connaissez" />
          <Field label="Santé batterie (% de l’origine) — saisie manuelle" value={form.batteryHealthPercent} onChangeText={(v: string) => setField('batteryHealthPercent', v)} keyboardType="numeric" placeholder="Valeur lue sur votre PC, si vous la connaissez" />
          <Field label="Cycles de batterie — saisie manuelle" value={form.batteryCycles} onChangeText={(v: string) => setField('batteryCycles', v)} keyboardType="numeric" placeholder="Valeur lue sur votre PC, si vous la connaissez" />
          <Field label="Température (°C) — saisie manuelle" value={form.temperatureC} onChangeText={(v: string) => setField('temperatureC', v)} keyboardType="numeric" placeholder="Valeur lue sur votre PC, si vous la connaissez" />
          <Text style={styles.label}>Mises à jour du système (Windows Update)</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
            {OS_STATUS.map((o) => <Chip key={o.key} label={o.label} active={form.osUpdateStatus === o.key} onPress={() => setForm({ ...form, osUpdateStatus: o.key })} />)}
          </View>
          {formError ? <ErrorBox error={{ message: formError }} /> : null}
          {save.isError ? <ErrorBox error={save.error} /> : null}
          <Btn label="Enregistrer le contrôle" icon="heart-pulse" loading={save.isPending} disabled={!consent} onPress={submit} />
          <View style={{ marginTop: 10 }}>
            <Btn label="Annuler" variant="ghost" onPress={() => setOpen(false)} />
          </View>
        </View>
      )}
    </View>
  );
}

export function MyPcScreen({ nav }: { nav: Nav }) {
  const qc = useQueryClient();
  const devQ = useQuery({ queryKey: ['devices'], queryFn: () => api.devices() });
  const ticketsQ = useQuery({ queryKey: ['tickets'], queryFn: () => api.tickets() });
  const [form, setForm] = useState<any>({ brand: '', model: '', os: '', cpu: '', ram: '', storage: '' });
  const [editing, setEditing] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<any>(null);
  const [notice, setNotice] = useState('');
  const save = useMutation({
    mutationFn: () => editing ? api.updateDevice(editing, form) : api.createDevice(form),
    onSuccess: () => { setNotice(editing ? 'PC mis à jour ✓' : 'PC ajouté ✓'); setForm({ brand: '', model: '', os: '', cpu: '', ram: '', storage: '' }); setEditing(null); qc.invalidateQueries({ queryKey: ['devices'] }); },
  });
  const remove = useMutation({
    mutationFn: (id: string) => api.deleteDevice(id),
    onSuccess: () => { setConfirm(null); setNotice('PC supprimé.'); qc.invalidateQueries({ queryKey: ['devices'] }); },
  });
  const devices = asArray(devQ.data);
  const tickets = asArray(ticketsQ.data);
  return (
    <Screen title="Mon PC" subtitle="Optionnel : ces infos aident le technicien à préparer la réparation." nav={nav}>
      <View style={[styles.freeBanner, { backgroundColor: colors.accentSoft, borderColor: colors.freeBannerBorder }]}>
        <Icon name="lock" size={20} color={colors.accent} />
        <Text style={{ flex: 1, color: colors.heading, fontSize: 13 }}>
          Confidentialité : on ne vous demandera <Text style={{ fontWeight: '800' }}>jamais</Text> vos fichiers personnels ni vos mots de passe. Seules les caractéristiques du PC sont utiles.
        </Text>
      </View>
      {notice ? <SuccessBox text={notice} /> : null}
      {save.isError ? <ErrorBox error={save.error} /> : null}
      {devQ.isLoading ? <Loading /> : devQ.isError ? <ErrorBox error={devQ.error} retry={() => devQ.refetch()} />
        : devices.length === 0 ? <Empty icon="laptop" title="Aucun PC enregistré" text="Ajoutez votre PC ci-dessous (tout est optionnel sauf marque/modèle)." />
        : devices.map((d: any) => {
          const linked = tickets.filter((t: any) => t.deviceId === d.id || t.device?.id === d.id);
          return (
            <Card key={d.id} style={{ marginBottom: 12 }}>
              <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                <Icon name="laptop" size={26} color={colors.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.cardTitle, { marginVertical: 0 }]}>{[d.brand, d.model].filter(Boolean).join(' ') || d.name || 'Mon PC'}</Text>
                  <Text style={styles.muted}>{[d.os, d.cpu, d.ram || d.ramGb, d.storage || d.storageGb].filter(Boolean).join(' · ') || 'Caractéristiques non précisées'}</Text>
                </View>
                <Pressable onPress={() => { setEditing(d.id); setForm({ brand: d.brand || '', model: d.model || '', os: d.os || '', cpu: d.cpu || '', ram: String(d.ram || ''), storage: String(d.storage || '') }); }} style={{ padding: 8 }}>
                  <Icon name="pencil" size={18} color={colors.heading} />
                </Pressable>
                <Pressable onPress={() => setConfirm(d)} style={{ padding: 8 }}><Icon name="trash" size={18} color={colors.red} /></Pressable>
              </View>
              {linked.length > 0 && (
                <View style={{ marginTop: 12 }}>
                  <Text style={styles.label}>Historique de réparation</Text>
                  {linked.map((t: any) => (
                    <Pressable key={t.id} onPress={() => nav.go('ticket', { id: t.id })} style={{ flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 }}>
                      <Text style={{ color: colors.text, flex: 1 }} numberOfLines={1}>{t.title}</Text>
                      <StatusBadge status={t.status} />
                    </Pressable>
                  ))}
                </View>
              )}
              <HealthSection device={d} />
            </Card>
          );
        })}
      <SectionTitle>{editing ? 'Modifier ce PC' : 'Ajouter un PC'}</SectionTitle>
      <Card>
        <Field label="Marque" value={form.brand} onChangeText={(v: string) => setForm({ ...form, brand: v })} placeholder="Ex. : HP, Lenovo, Asus…" />
        <Field label="Modèle" value={form.model} onChangeText={(v: string) => setForm({ ...form, model: v })} placeholder="Ex. : Pavilion 15" />
        <Field label="Système (optionnel)" value={form.os} onChangeText={(v: string) => setForm({ ...form, os: v })} placeholder="Windows 11" />
        <Field label="Processeur (optionnel)" value={form.cpu} onChangeText={(v: string) => setForm({ ...form, cpu: v })} placeholder="Intel Core i5" />
        <Field label="RAM (optionnel)" value={form.ram} onChangeText={(v: string) => setForm({ ...form, ram: v })} placeholder="16 Go" />
        <Field label="Stockage (optionnel)" value={form.storage} onChangeText={(v: string) => setForm({ ...form, storage: v })} placeholder="SSD 512 Go" />
        <Btn label={editing ? 'Enregistrer' : 'Ajouter ce PC'} icon="plus" loading={save.isPending} disabled={!form.brand && !form.model} onPress={() => save.mutate()} />
        {editing ? <View style={{ marginTop: 10 }}><Btn label="Annuler la modification" variant="ghost" onPress={() => { setEditing(null); setForm({ brand: '', model: '', os: '', cpu: '', ram: '', storage: '' }); }} /></View> : null}
      </Card>
      <Confirm visible={!!confirm} title="Supprimer ce PC ?" text="L’appareil sera retiré de votre profil. L’historique des tickets reste conservé."
        confirmLabel="Oui, supprimer" danger loading={remove.isPending} onCancel={() => setConfirm(null)} onConfirm={() => remove.mutate(confirm.id)} />
    </Screen>
  );
}


/* ---------------- INCIDENTS COLLECTIFS (étudiant) ---------------- */
export function StudentIncidentsScreen({ nav }: { nav: Nav }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['incidents-available'], queryFn: () => api.incidentsAvailable() });
  const [notice, setNotice] = useState('');
  const refresh = () => { qc.invalidateQueries({ queryKey: ['incidents-available'] }); invalidate(qc, ['notifications']); };
  const join = useMutation({
    mutationFn: (id: string) => api.joinIncident(id),
    onSuccess: () => { setNotice('C’est noté : vous êtes compté comme concerné. Vous serez prévenu de l’avancement, sans ticket en double.'); refresh(); },
  });
  const leave = useMutation({
    mutationFn: (id: string) => api.leaveIncident(id),
    onSuccess: () => { setNotice('Vous n’êtes plus compté dans cet incident.'); refresh(); },
  });
  const groups = asArray(q.data);
  return (
    <Screen title="Problèmes collectifs" subtitle="Plusieurs étudiants, un même problème : signalez-vous en un geste." nav={nav}>
      {notice ? <SuccessBox text={notice} /> : null}
      {join.isError ? <ErrorBox error={join.error} /> : null}
      {leave.isError ? <ErrorBox error={leave.error} /> : null}
      {q.isLoading ? <Loading /> : q.isError ? <ErrorBox error={q.error} retry={() => q.refetch()} />
        : groups.length === 0 ? (
          <Empty icon="users-round" title="Aucun incident collectif en cours"
            text="Si votre problème est personnel, l’assistant IA ou un ticket gratuit reste le plus rapide."
            action={<Btn label="Assistant IA" icon="sparkles" onPress={() => nav.setTab('ai')} />} />
        ) : groups.map((g: any) => (
          <Card key={g.id} style={{ marginBottom: 14, borderRadius: 20, padding: 20 }}>
            <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
              <Icon name="users-round" size={24} color={colors.orange} />
              <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: colors.heading, lineHeight: 22 }}>{g.title}</Text>
              <Badge label={g.status === 'VALIDATED' ? 'Confirmé' : 'En vérification'} color={colors.orange} bg={colors.orangeSoft} />
            </View>
            <Text style={[styles.muted, { marginTop: 10 }]}>
              {g.category?.name ? `${g.category.name} · ` : ''}{g.ticketCount} ticket(s) · {g.affectedCount} étudiant(s) concerné(s)
            </Text>
            {(g.tickets || []).slice(0, 3).map((t: any) => (
              <Text key={t.id} style={[styles.muted, { fontSize: 13, marginTop: 4 }]} numberOfLines={1}>• {t.title}</Text>
            ))}
            <View style={{ marginTop: 16 }}>
              {g.hasTicketInGroup ? (
                <Text style={{ color: colors.teal, fontWeight: '700' }}>✓ Votre ticket fait déjà partie de ce groupe : vous êtes compté.</Text>
              ) : g.joinedByMe ? (
                <View style={{ gap: 10 }}>
                  <Text style={{ color: colors.teal, fontWeight: '700' }}>✓ Vous êtes compté comme concerné. Vous recevrez les mises à jour.</Text>
                  <Btn label="Je ne suis plus concerné" variant="ghost" icon="x" loading={leave.isPending} onPress={() => leave.mutate(g.id)} />
                </View>
              ) : (
                <Btn label="Moi aussi, je suis concerné" icon="user-plus" variant="accent" loading={join.isPending} onPress={() => join.mutate(g.id)} />
              )}
            </View>
          </Card>
        ))}
      <Text style={[styles.muted, { fontSize: 13, lineHeight: 19 }]}>
        Un seul geste suffit : pas de ticket en double, et vous êtes prévenu quand le problème collectif avance ou est résolu. (أنا متضرر حتى أنا)
      </Text>
    </Screen>
  );
}

/* ---------------- NOTIFICATIONS ---------------- */
export function NotificationsScreen({ nav }: { nav: Nav }) {
  const { t: tr } = useT();
  const qc = useQueryClient();
  const [filter, setFilter] = useState<'all' | 'unread' | 'high'>('all');
  const q = useQuery({
    queryKey: ['notifications', filter === 'unread' ? 'unread' : 'all'],
    queryFn: async () => {
      if (filter === 'unread') {
        try { return await api.notifications(true); }
        catch { return api.notifications(); } // ancien backend : filtrage local
      }
      return api.notifications();
    },
  });
  const { data: unreadCount = 0 } = useUnreadCount();
  const invalidateNotifs = () => {
    qc.invalidateQueries({ queryKey: ['notifications'] });
    qc.invalidateQueries({ queryKey: ['notifications-unread-count'] });
  };
  const readAll = useMutation({ mutationFn: () => api.readAllNotifications(), onSuccess: invalidateNotifs });
  const readOne = useMutation({
    mutationFn: (id: string) => api.markNotificationRead(id),
    onSuccess: invalidateNotifs,
  });
  const isUnread = (n: any) => !n.readAt && !n.isRead;
  const all = asArray(q.data)
    .slice()
    .sort((a: any, b: any) =>
      Number(isUnread(b)) - Number(isUnread(a))
      || notifPriorityMeta(a).rank - notifPriorityMeta(b).rank
      || new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  const list = filter === 'unread' ? all.filter(isUnread)
    : filter === 'high' ? all.filter((n: any) => notifPriorityMeta(n).key === 'HIGH')
    : all;
  const unreadList = list.filter(isUnread);
  const historyList = list.filter((n: any) => !isUnread(n));

  const renderItem = (n: any) => {
    const unread = isUnread(n);
    const prio = notifPriorityMeta(n);
    const ticketId = n.relatedTicketId || n.ticketId || n.ticket?.id;
    return (
      <Card key={n.id} style={{
        marginBottom: 10,
        borderLeftWidth: unread ? 4 : 1,
        borderLeftColor: unread ? (prio.key === 'HIGH' ? colors.red : colors.accent) : colors.cardBorder,
        backgroundColor: unread ? colors.card : colors.bg,
        opacity: unread ? 1 : 0.85,
      }}
        onPress={() => {
          if (unread && n.id) readOne.mutate(n.id);
          if (ticketId) nav.go('ticket', { id: ticketId });
          else if (n.relatedIncidentGroupId) nav.go('incidents');
        }}>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{
            width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center',
            backgroundColor: prio.bg,
          }}>
            <Icon name="bell" size={19} color={prio.color} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
              <Text style={{ flex: 1, fontWeight: unread ? '800' : '600', color: colors.text, lineHeight: 20 }}>
                {n.title || n.type || 'Notification'}
              </Text>
              <Badge label={prio.label} color={prio.color} bg={prio.bg} />
            </View>
            {n.body || n.message ? <Text style={[styles.muted, { marginTop: 2 }]}>{n.body || n.message}</Text> : null}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 6 }}>
              <Text style={[styles.muted, { fontSize: 12 }]}>{timeAgo(n.createdAt)} · {fmtDate(n.createdAt)}</Text>
              {unread ? (
                <Pressable
                  onPress={() => n.id && readOne.mutate(n.id)}
                  hitSlop={8}
                  style={({ pressed }) => [{ paddingVertical: 4 }, pressed && { opacity: 0.6 }]}
                  accessibilityLabel={tr('markRead')}
                >
                  <Text style={{ color: colors.accent, fontWeight: '700', fontSize: 12 }}>{tr('markRead')}</Text>
                </Pressable>
              ) : null}
            </View>
          </View>
          {unread ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: prio.key === 'HIGH' ? colors.red : colors.accent, marginTop: 6 }} /> : null}
        </View>
      </Card>
    );
  };

  return (
    <Screen title={`${tr('notifications')}${unreadCount > 0 ? ` (${unreadCount})` : ''}`} nav={nav}
      right={unreadCount > 0 ? (
        <Pressable onPress={() => readAll.mutate()} hitSlop={8}
          style={({ pressed }) => [{ paddingVertical: 6 }, pressed && { opacity: 0.6 }]}>
          <Text style={{ color: colors.accent, fontWeight: '700' }}>{tr('markAllRead')}</Text>
        </Pressable>
      ) : undefined}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingBottom: 14 }}>
        <Chip label={tr('all')} active={filter === 'all'} onPress={() => setFilter('all')} />
        <Chip label={`${tr('unread')}${unreadCount > 0 ? ` (${unreadCount})` : ''}`} active={filter === 'unread'} onPress={() => setFilter('unread')} />
        <Chip label={tr('prioHigh')} active={filter === 'high'} onPress={() => setFilter('high')} />
      </ScrollView>
      {readAll.isError ? <ErrorBox error={readAll.error} /> : null}
      {readOne.isError ? <ErrorBox error={readOne.error} /> : null}
      {q.isLoading ? <Loading /> : q.isError ? <ErrorBox error={q.error} retry={() => q.refetch()} />
        : list.length === 0 ? (
          <Empty icon="bell" title={filter === 'unread' ? 'Tout est lu ✓' : tr('noNotif')}
            text="Les réponses des techniciens, devis et rappels de rendez-vous apparaîtront ici, les plus importants d’abord." />
        ) : (
          <>
            {unreadList.length > 0 && filter === 'all' ? <SectionTitle>{tr('unread')} ({unreadList.length})</SectionTitle> : null}
            {unreadList.map(renderItem)}
            {historyList.length > 0 && filter === 'all' ? <SectionTitle>{tr('history')}</SectionTitle> : null}
            {historyList.map(renderItem)}
          </>
        )}
    </Screen>
  );
}

/* ---------------- PROFIL ---------------- */
export function ProfileScreen({ nav }: { nav: Nav }) {
  const { t: tr } = useT();
  const user = useAuth((s) => s.user)!;
  const themeMode = useAuth((s) => s.themeMode);
  const setThemeMode = useAuth((s) => s.setThemeMode);
  const { data: unreadCount = 0 } = useUnreadCount();
  // 2FA
  const [twoFa, setTwoFa] = useState<{ secret?: string; otpauth?: string } | null>(null);
  const [code2fa, setCode2fa] = useState('');
  const [twoFaNotice, setTwoFaNotice] = useState('');
  const setup2fa = useMutation({
    mutationFn: () => api.twoFactorSetup(),
    onSuccess: (d: any) => setTwoFa({ secret: d?.secret, otpauth: d?.otpauth || d?.otpauthUrl || d?.url }),
  });
  const enable2fa = useMutation({
    mutationFn: () => api.twoFactorEnable(code2fa.trim()),
    onSuccess: () => { setTwoFa(null); setCode2fa(''); setTwoFaNotice('Double authentification activée ✓'); },
  });
  const disable2fa = useMutation({
    mutationFn: () => api.twoFactorDisable(code2fa.trim()),
    onSuccess: () => { setCode2fa(''); setTwoFaNotice('Double authentification désactivée.'); },
  });
  const setUser = useAuth((s) => s.setUser);
  const logout = useAuth((s) => s.logout);
  const prefs = useAuth((s) => s.notifPrefs);
  const setPref = useAuth((s) => s.setNotifPref);
  const language = useAuth((s) => s.language);
  const setLanguage = useAuth((s) => s.setLanguage);
  const [form, setForm] = useState({ firstName: user.firstName, lastName: user.lastName, phone: user.phone || '' });
  const [confirmOut, setConfirmOut] = useState(false);
  const [notice, setNotice] = useState('');
  const save = useMutation({
    mutationFn: () => api.updateMe(form),
    onSuccess: (d: any) => { setUser(d.user || d); setNotice('Profil mis à jour ✓'); },
  });
  const roleLabel = user.role === 'STUDENT' ? 'Étudiant EMSI' : user.role === 'TECHNICIAN' ? 'Technicien' : 'Administrateur';
  return (
    <Screen title={tr('profile')}>
      {notice ? <SuccessBox text={notice} /> : null}
      {save.isError ? <ErrorBox error={save.error} /> : null}
      <Card>
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center', marginBottom: 16 }}>
          <Avatar user={user} size={56} />
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 18, fontWeight: '800', color: colors.heading }}>{fullName(user)}</Text>
            <Text style={styles.muted}>{user.email}</Text>
            <View style={{ marginTop: 6 }}><Badge label={roleLabel} color={colors.accent} bg={colors.accentSoft} /></View>
          </View>
        </View>
        {user.studentProfile?.filiere ? <Text style={styles.muted}>Filière : {user.studentProfile.filiere}{user.studentProfile.yearLevel ? ` · Année ${user.studentProfile.yearLevel}` : ''}</Text> : null}
        <View style={{ height: 12 }} />
        <Field label={tr('firstName')} value={form.firstName} onChangeText={(v: string) => setForm({ ...form, firstName: v })} />
        <Field label={tr('lastName')} value={form.lastName} onChangeText={(v: string) => setForm({ ...form, lastName: v })} />
        <Field label="Téléphone (optionnel)" value={form.phone} onChangeText={(v: string) => setForm({ ...form, phone: v })} keyboardType="phone-pad" placeholder="+212…" />
        <Btn label={tr('save')} loading={save.isPending} onPress={() => save.mutate()} />
      </Card>

      {user.role === 'STUDENT' && (
        <>
          <SectionTitle>Accès rapide</SectionTitle>
          <Card>
            {[
              { icon: 'laptop', label: tr('myPc'), go: () => nav.go('mypc'), badge: 0 },
              { icon: 'calendar', label: tr('appointments'), go: () => nav.go('appointments'), badge: 0 },
              { icon: 'book', label: tr('helpCenter'), go: () => nav.go('help'), badge: 0 },
              { icon: 'users-round', label: 'Problèmes collectifs', go: () => nav.go('incidents'), badge: 0 },
              { icon: 'bell', label: tr('notifications'), go: () => nav.go('notifications'), badge: unreadCount },
            ].map((r, i, arr) => (
              <Pressable key={r.label} onPress={r.go}
                style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, minHeight: 48, borderBottomWidth: i < arr.length - 1 ? 1 : 0, borderBottomColor: colors.border }, pressed && { opacity: 0.7 }]}>
                <Icon name={r.icon} size={20} color={colors.accent} />
                <Text style={{ flex: 1, color: colors.text, fontWeight: '600' }}>{r.label}</Text>
                {r.badge > 0 ? (
                  <View style={{ minWidth: 22, height: 22, borderRadius: 11, backgroundColor: colors.redSolid, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 }}>
                    <Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>{r.badge > 99 ? '99+' : r.badge}</Text>
                  </View>
                ) : null}
                <Icon name="chevron-right" size={18} color={colors.muted} />
              </Pressable>
            ))}
          </Card>
        </>
      )}

      <SectionTitle>{tr('notifications')}</SectionTitle>
      <Card>
        <ToggleRow label="Réponses sur mes tickets" value={prefs.tickets} onChange={(v: boolean) => setPref('tickets', v)} />
        <ToggleRow label="Rappels de rendez-vous" value={prefs.appointments} onChange={(v: boolean) => setPref('appointments', v)} />
        <ToggleRow label="Devis de pièces" hint="Important : aucun remplacement sans votre accord" value={prefs.quotes} onChange={(v: boolean) => setPref('quotes', v)} />
      </Card>

      <SectionTitle>{tr('appearance')}</SectionTitle>
      <Card>
        <ToggleRow label={tr('darkMode')} hint={tr('darkModeHint')}
          value={themeMode === 'dark'} onChange={(v: boolean) => setThemeMode(v ? 'dark' : 'light')} />
      </Card>

      <SectionTitle>{tr('language')}</SectionTitle>
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Chip label="Français" active={language === 'fr'} onPress={() => setLanguage('fr')} />
          <Chip label="العربية" active={language === 'ar'} onPress={() => setLanguage('ar')} />
          <Chip label="English" active={language === 'en'} onPress={() => setLanguage('en')} />
        </View>
        <Text style={[styles.muted, { marginTop: 10, fontSize: 12 }]}>
          {language === 'ar'
            ? 'تُترجم النصوص الرئيسية فوراً مع محاذاة لليمين. الاتجاه الكامل من اليمين لليسار في التطبيق الأصلي يتطلب إعادة التشغيل.'
            : language === 'en'
              ? 'Core interface texts switch immediately. Long content (guides, diagnosis) stays in the server language.'
              : 'Les textes principaux de l’interface changent immédiatement. Les contenus longs (guides, diagnostic) restent dans la langue du serveur.'}
        </Text>
      </Card>

      <SectionTitle>{tr('security')}</SectionTitle>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 8 }}>
          <Icon name="shield-check" size={22} color={colors.teal} />
          <Text style={{ flex: 1, fontWeight: '800', color: colors.heading }}>{tr('twoFactor')}</Text>
          {user.twoFactorEnabled ? <Badge label="ACTIVÉE" color={colors.green} bg={colors.greenSoft} /> : null}
        </View>
        <Text style={[styles.muted, { marginBottom: 12 }]}>
          Un code à 6 chiffres de votre application d’authentification, en plus du mot de passe, à chaque connexion.
        </Text>
        {twoFaNotice ? <SuccessBox text={twoFaNotice} /> : null}
        {setup2fa.isError ? <ErrorBox error={setup2fa.error} /> : null}
        {enable2fa.isError ? <ErrorBox error={enable2fa.error} /> : null}
        {disable2fa.isError ? <ErrorBox error={disable2fa.error} /> : null}
        {twoFa ? (
          <>
            <Text style={styles.label}>1. Ajoutez ce secret dans votre application d’authentification</Text>
            {twoFa.secret ? (
              <Text selectable style={{ color: colors.text, fontWeight: '700', letterSpacing: 1, marginBottom: 8 }}>{twoFa.secret}</Text>
            ) : null}
            {twoFa.otpauth ? (
              <Text selectable style={[styles.muted, { fontSize: 12, marginBottom: 12 }]}>{twoFa.otpauth}</Text>
            ) : null}
            <Field label="2. Entrez le code affiché pour activer" value={code2fa} onChangeText={setCode2fa}
              placeholder="123456" keyboardType="number-pad" maxLength={8} />
            <Btn label="Activer la double authentification" icon="shield-check" loading={enable2fa.isPending}
              disabled={code2fa.trim().length < 6} onPress={() => enable2fa.mutate()} />
          </>
        ) : (
          <>
            <Btn label="Configurer la double authentification" variant="ghost" icon="shield-check"
              loading={setup2fa.isPending} onPress={() => setup2fa.mutate()} />
            <View style={{ height: 14 }} />
            <Field label="Désactiver : entrez un code valide" value={code2fa} onChangeText={setCode2fa}
              placeholder="123456" keyboardType="number-pad" maxLength={8} />
            <Btn label="Désactiver" variant="danger" loading={disable2fa.isPending}
              disabled={code2fa.trim().length < 6} onPress={() => disable2fa.mutate()} />
          </>
        )}
      </Card>

      <SectionTitle>Confidentialité</SectionTitle>
      <Card>
        <Text style={[styles.muted, { lineHeight: 21 }]}>
          SmartTech Assist concerne uniquement votre PC personnel. On ne vous demandera jamais vos mots de passe ni vos fichiers personnels.
          L’assistance à distance est optionnelle et requiert votre accord explicite. Le diagnostic, l’aide logicielle et la main-d’œuvre sont gratuits ;
          seule une pièce acceptée par devis est payante.
        </Text>
      </Card>
      <View style={{ marginTop: 20 }}>
        <Btn label={tr('logout')} variant="ghost" icon="log-out" onPress={() => setConfirmOut(true)} />
      </View>
      <Confirm visible={confirmOut} title="Se déconnecter ?" text="Vous devrez vous reconnecter pour suivre vos tickets."
        confirmLabel="Oui, me déconnecter" danger onCancel={() => setConfirmOut(false)} onConfirm={() => logout()} />
    </Screen>
  );
}
