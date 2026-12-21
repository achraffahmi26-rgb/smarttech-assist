import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator, Animated, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View,
  useWindowDimensions,
} from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import QRCode from 'react-native-qrcode-svg';
import { Icon } from './icons';
import { Palette, colors, darkColors, getThemeMode, lightColors, radius } from './theme';
import { QUERY_CACHE_KEY, useAuth } from './store';
import { rtlAlign, statusLabel, t, useT } from './i18n';
import { api, asArray } from './api';

export interface Nav {
  go: (screen: string, params?: any) => void;
  back: () => void;
  setTab: (tab: string) => void;
}
export const useWide = () => useWindowDimensions().width >= 900;

/* --- Statuts : couleurs lues dans la palette active, libellés traduits --- */
const STATUS_STYLE: Record<string, { color: (c: Palette) => string; bg: (c: Palette) => string; explain: string; next: string }> = {
  NOUVEAU: { color: (c) => c.slate, bg: (c) => c.slateSoft, explain: 'Votre demande est bien reçue.', next: 'Un technicien va l’analyser et vous répondra ici.' },
  EN_ANALYSE: { color: (c) => c.orange, bg: (c) => c.orangeSoft, explain: 'Un technicien examine votre problème.', next: 'Vous recevrez une réponse ou une demande de précision.' },
  ASSIGNE: { color: (c) => c.blue, bg: (c) => c.blueSoft, explain: 'Un technicien est responsable de votre demande.', next: 'Il prendra contact avec vous via les messages.' },
  EN_COURS: { color: (c) => c.teal, bg: (c) => c.tealSoft, explain: 'La réparation / résolution est en cours.', next: 'Suivez les messages du technicien.' },
  EN_ATTENTE_ETUDIANT: { color: (c) => c.purple, bg: (c) => c.purpleSoft, explain: 'Le technicien attend votre réponse.', next: 'Répondez dans les messages ci-dessous pour débloquer la demande.' },
  EN_ATTENTE_APPROBATION: { color: (c) => c.purple, bg: (c) => c.purpleSoft, explain: 'Un devis de pièce attend votre décision.', next: 'Acceptez ou refusez le devis : aucune pièce ne sera remplacée sans votre accord explicite.' },
  RESOLU: { color: (c) => c.green, bg: (c) => c.greenSoft, explain: 'Votre problème est résolu.', next: 'Dites-nous si tout fonctionne en laissant un avis.' },
  CLOTURE: { color: (c) => c.slateStrong, bg: (c) => c.slateSoft, explain: 'Cette demande est terminée.', next: 'Créez un nouveau ticket si le problème réapparaît.' },
  ANNULE: { color: (c) => c.slateStrong, bg: (c) => c.slateSoft, explain: 'Cette demande a été annulée.', next: 'Vous pouvez créer une nouvelle demande à tout moment.' },
};
export function statusMeta(s?: string) {
  const lang = useAuth.getState().language;
  const m = STATUS_STYLE[s || ''];
  if (!m) return { label: s || '—', color: colors.muted, bg: colors.slateSoft, explain: '', next: '' };
  return {
    label: statusLabel(s, lang) || s || '—',
    color: m.color(colors), bg: m.bg(colors), explain: m.explain, next: m.next,
  };
}

export function priorityMeta(tk: any): { label: string; color: string; bg: string } {
  const lang = useAuth.getState().language;
  const lvl = String(tk?.priorityLevel || '').toUpperCase();
  const score = Number(tk?.priorityScore ?? NaN);
  if (lvl.includes('CRIT') || lvl.includes('URGENT') || score >= 80) return { label: t(lang, 'prioUrgent'), color: colors.red, bg: colors.redSoft };
  if (lvl.includes('HAUT') || lvl.includes('HIGH') || score >= 60) return { label: t(lang, 'prioUrgent'), color: colors.red, bg: colors.redSoft };
  if (lvl.includes('MOY') || lvl.includes('MED') || score >= 35) return { label: t(lang, 'prioMedium'), color: colors.amberStrong, bg: colors.orangeSoft };
  return { label: t(lang, 'prioLowTicket'), color: colors.teal, bg: colors.tealSoft };
}

/** Priorité de notification HIGH/NORMAL/LOW (défaut NORMAL si absente). */
export function notifPriorityMeta(n: any): { key: string; label: string; color: string; bg: string; rank: number } {
  const lang = useAuth.getState().language;
  const p = String(n?.priority || 'NORMAL').toUpperCase();
  if (p === 'HIGH' || p === 'HAUTE' || p === 'URGENT') return { key: 'HIGH', label: t(lang, 'prioHigh'), color: colors.red, bg: colors.redSoft, rank: 0 };
  if (p === 'LOW' || p === 'BASSE') return { key: 'LOW', label: t(lang, 'prioLow'), color: colors.slate, bg: colors.slateSoft, rank: 2 };
  return { key: 'NORMAL', label: t(lang, 'prioNormal'), color: colors.teal, bg: colors.tealSoft, rank: 1 };
}

export const APPT_TYPES = [
  { key: 'DIAGNOSTIC_PHYSIQUE', labelKey: 'apptTypeDiagnostic' as const, icon: 'search' },
  { key: 'REMPLACEMENT_PIECE', labelKey: 'apptTypePart' as const, icon: 'wrench' },
  { key: 'VERIFICATION_POST_REPARATION', labelKey: 'apptTypeCheck' as const, icon: 'check-circle' },
];
export function apptTypeLabel(type?: string): string | null {
  const lang = useAuth.getState().language;
  const found = APPT_TYPES.find((x) => x.key === String(type || '').toUpperCase());
  return found ? t(lang, found.labelKey) : null;
}

export const fmtDate = (d?: string) => {
  if (!d) return '—';
  const dt = new Date(d);
  const lang = useAuth.getState().language;
  const locale = lang === 'ar' ? 'ar-MA' : lang === 'en' ? 'en-GB' : 'fr-FR';
  return isNaN(dt.getTime()) ? String(d) : dt.toLocaleString(locale, { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};
export const fullName = (u: any) => (u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email || '—' : '—');

/* --- Persistance du cache TanStack Query (web, localStorage) ---
   Les données réussies sont sauvegardées (par utilisateur) et réhydratées
   au prochain lancement : l'app affiche le cache puis rafraîchit en fond.
   Déconnexion = cache effacé (store.logout). Natif : pas de persistance
   (pas de stockage synchrone sans dépendance supplémentaire). */
let hydratedForUser: string | null = null;
function useQueryPersistence() {
  const qc = useQueryClient();
  const userId = useAuth((s) => s.user?.id);
  useEffect(() => {
    if (!userId || typeof localStorage === 'undefined') return;
    if (hydratedForUser !== userId) {
      const switchingUser = hydratedForUser !== null;
      hydratedForUser = userId;
      if (switchingUser) qc.clear(); // ne jamais montrer les données d'un autre compte
      try {
        const raw = localStorage.getItem(QUERY_CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed?.userId === userId && parsed.queries) {
            Object.entries(parsed.queries).forEach(([k, v]: [string, any]) => {
              try { qc.setQueryData(JSON.parse(k), v.data, { updatedAt: v.updatedAt }); } catch { /* clé illisible */ }
            });
          }
        }
      } catch { /* cache corrompu : on repart du réseau */ }
    }
    let timer: any = null;
    const unsub = qc.getQueryCache().subscribe(() => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        try {
          const queries: Record<string, any> = {};
          qc.getQueryCache().getAll().forEach((q) => {
            if (q.state.status === 'success' && q.state.data !== undefined) {
              const key = JSON.stringify(q.queryKey);
              if (key.length < 200) queries[key] = { data: q.state.data, updatedAt: q.state.dataUpdatedAt };
            }
          });
          const payload = JSON.stringify({ userId, savedAt: Date.now(), queries });
          if (payload.length < 1_500_000) localStorage.setItem(QUERY_CACHE_KEY, payload);
        } catch { /* quota plein : le cache mémoire suffit */ }
      }, 800);
    });
    return () => { clearTimeout(timer); unsub(); };
  }, [qc, userId]);
}

function useOnline(): boolean {
  const [online, setOnline] = useState(
    () => typeof navigator === 'undefined' || (navigator as any).onLine !== false,
  );
  useEffect(() => {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); };
  }, []);
  return online;
}

export function Screen({ children, title, subtitle, nav, right }: any) {
  const wide = useWide();
  // Abonnements thème + langue : tout l'arbre se re-rend au changement.
  useAuth((s) => s.themeMode);
  const { lang, t: tr } = useT();
  const online = useOnline();
  useQueryPersistence();
  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, wide && styles.contentWide]}>
      {(title || nav) && (
        <View style={styles.headerRow}>
          {nav ? (
            <Pressable onPress={nav.back} hitSlop={8} style={({ pressed }) => [styles.backBtn, pressed && { opacity: 0.6 }]} accessibilityLabel={tr('back')}>
              <Icon name="arrow-back" size={20} color={colors.heading} />
              <Text style={styles.backText}>{tr('back')}</Text>
            </Pressable>
          ) : <View />}
          {right}
        </View>
      )}
      {!online ? (
        <View style={[styles.errorBox, { backgroundColor: colors.orangeSoft, borderColor: colors.amberBorder }]}>
          <Icon name="wifi" size={20} color={colors.orange} />
          <Text style={{ flex: 1, color: colors.amberText }}>{tr('offline')}</Text>
        </View>
      ) : null}
      {title ? <Text style={[styles.h1, rtlAlign(lang)]}>{title}</Text> : null}
      {subtitle ? <Text style={[styles.subtitle, rtlAlign(lang)]}>{subtitle}</Text> : null}
      {children}
      <View style={{ height: 32 }} />
    </ScrollView>
  );
}

export const Card = ({ children, style, onPress }: any) =>
  onPress ? (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.card, style, pressed && { opacity: 0.92, transform: [{ scale: 0.995 }] }]}
    >
      {children}
    </Pressable>
  ) : (
    <View style={[styles.card, style]}>{children}</View>
  );

export function Btn({ label, onPress, variant = 'primary', icon, loading, disabled, style }: any) {
  const bg = variant === 'primary' ? colors.primary : variant === 'accent' ? colors.accentSolid : variant === 'danger' ? colors.redSolid : variant === 'success' ? colors.greenSolid : 'transparent';
  const fg = variant === 'ghost' ? colors.heading : '#fff';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: bg, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
        pressed && !disabled && { transform: [{ scale: 0.98 }] },
        variant === 'ghost' && styles.btnGhost,
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon name={icon} size={18} color={fg} /> : null}
      <Text style={[styles.btnText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: any) {
  const lang = useAuth((s) => s.language);
  return (
    <View style={{ marginBottom: 12 }}>
      {label ? <Text style={[styles.label, rtlAlign(lang)]}>{label}</Text> : null}
      <TextInput
        placeholderTextColor={colors.placeholder}
        style={[styles.input, props.multiline && { minHeight: 96, textAlignVertical: 'top' }, rtlAlign(lang)]}
        {...props}
      />
    </View>
  );
}

export const Chip = ({ label, active, onPress, icon }: any) => (
  <Pressable
    onPress={onPress}
    disabled={!onPress}
    hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
    style={({ pressed }) => [styles.chip, active && styles.chipActive, pressed && { opacity: 0.8, transform: [{ scale: 0.97 }] }]}
  >
    {icon ? <Icon name={icon} size={14} color={active ? '#fff' : colors.heading} /> : null}
    <Text style={[styles.chipText, active && { color: '#fff' }]}>{label}</Text>
  </Pressable>
);

export const Badge = ({ label, color, bg }: any) => (
  <View style={[styles.badge, { backgroundColor: bg }]}>
    <Text style={[styles.badgeText, { color }]}>{label}</Text>
  </View>
);
export const StatusBadge = ({ status }: any) => { const m = statusMeta(status); return <Badge label={m.label.toUpperCase()} color={m.color} bg={m.bg} />; };
export const PriorityBadge = ({ ticket }: any) => { const m = priorityMeta(ticket); return <Badge label={m.label} color={m.color} bg={m.bg} />; };

export const SectionTitle = ({ children, action }: any) => {
  const lang = useAuth((s) => s.language);
  return (
    <View style={styles.sectionRow}>
      <Text style={[styles.h2, rtlAlign(lang)]}>{children}</Text>
      {action}
    </View>
  );
};

/** Squelette de chargement pulsé (remplace le spinner plein écran). */
export function Loading({ label }: any) {
  const { t: tr } = useT();
  const pulse = useRef(new Animated.Value(0.45)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 650, useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0.45, duration: 650, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);
  const bar = (w: string) => (
    <Animated.View style={{ height: 14, width: w as any, borderRadius: 6, backgroundColor: colors.skeleton, opacity: pulse }} />
  );
  return (
    <View style={{ gap: 12, paddingVertical: 8 }} accessibilityLabel={label || tr('loading')}>
      {[0, 1, 2].map((i) => (
        <View key={i} style={[styles.card, { gap: 10 }]}>
          {bar('45%')}
          {bar('85%')}
          {bar('60%')}
        </View>
      ))}
      <Text style={[styles.muted, { textAlign: 'center' }]}>{label || tr('loading')}</Text>
    </View>
  );
}
export const Empty = ({ icon = 'file-tray-outline', title, text, action }: any) => (
  <Card style={styles.center}>
    <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: colors.slateSoft, alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={30} color={colors.muted} />
    </View>
    <Text style={styles.emptyTitle}>{title}</Text>
    {text ? <Text style={[styles.muted, { textAlign: 'center' }]}>{text}</Text> : null}
    {action}
  </Card>
);
export const ErrorBox = ({ error, retry }: any) => {
  const { t: tr } = useT();
  const status = (error as any)?.status;
  const offline = status === 0;
  return (
    <View style={styles.errorBox}>
      <Icon name={offline ? 'wifi' : 'alert-circle'} size={20} color={colors.red} />
      <Text style={{ flex: 1, color: colors.errorText }}>
        {offline
          ? 'Serveur injoignable : vérifiez votre connexion, les données en cache restent affichées.'
          : String(error?.message || error || 'Une erreur est survenue.')}
      </Text>
      {retry ? <Pressable onPress={retry} style={({ pressed }) => pressed && { opacity: 0.6 }}><Text style={{ color: colors.accent, fontWeight: '700' }}>{tr('retry')}</Text></Pressable> : null}
    </View>
  );
};
export const SuccessBox = ({ text }: any) => (
  <View style={[styles.errorBox, { backgroundColor: colors.greenSoft, borderColor: colors.successBorder }]}>
    <Icon name="check-circle" size={20} color={colors.green} />
    <Text style={{ flex: 1, color: colors.successText }}>{text}</Text>
  </View>
);

export function Confirm({ visible, title, text, confirmLabel, danger, onCancel, onConfirm, loading }: any) {
  const { t: tr } = useT();
  return (
    <Modal visible={!!visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.modalWrap}>
        <View style={styles.modalCard}>
          <Text style={styles.h2}>{title}</Text>
          <Text style={[styles.muted, { marginVertical: 8 }]}>{text}</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            <Btn label={tr('cancel')} variant="ghost" onPress={onCancel} style={{ flex: 1 }} />
            <Btn label={confirmLabel || tr('confirm')} variant={danger ? 'danger' : 'primary'} onPress={onConfirm} loading={loading} style={{ flex: 1 }} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function Stepper({ label, hint, value, onChange }: any) {
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{label} : {value}/5</Text>
      {hint ? <Text style={[styles.muted, { marginBottom: 6, fontSize: 12 }]}>{hint}</Text> : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Pressable
            key={n}
            onPress={() => onChange(n)}
            style={({ pressed }) => [
              styles.stepDot,
              n <= value && { backgroundColor: n >= 4 ? colors.redSolid : n === 3 ? colors.orangeSolid : colors.accentSolid },
              pressed && { transform: [{ scale: 0.92 }] },
            ]}
          >
            <Text style={{ color: n <= value ? '#fff' : colors.muted, fontWeight: '700' }}>{n}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

export function ToggleRow({ label, hint, value, onChange, disabled }: any) {
  return (
    <View style={styles.toggleRow}>
      <View style={{ flex: 1 }}>
        <Text style={{ color: colors.text, fontWeight: '600' }}>{label}</Text>
        {hint ? <Text style={[styles.muted, { fontSize: 12 }]}>{hint}</Text> : null}
      </View>
      <Switch value={!!value} onValueChange={onChange} disabled={disabled} trackColor={{ true: colors.accent, false: colors.trackOff }} />
    </View>
  );
}

export function Stars({ value, onChange }: any) {
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} onPress={() => onChange?.(n)} disabled={!onChange} hitSlop={7} accessibilityLabel={`${n} sur 5`} style={({ pressed }) => pressed && { transform: [{ scale: 0.88 }] }}>
          <Icon name="star" size={30} color={colors.orange} fill={n <= value ? colors.orange : 'none'} />
        </Pressable>
      ))}
    </View>
  );
}

export function TicketCard({ ticket, onPress, showStudent }: any) {
  return (
    <Card onPress={onPress} style={{ marginBottom: 12 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
        <Text style={{ color: colors.muted, fontSize: 12, fontWeight: '700' }}>{ticket.code || `#${String(ticket.id).slice(0, 8)}`}</Text>
        <Text style={{ color: colors.muted, fontSize: 12 }}>{fmtDate(ticket.createdAt)}</Text>
      </View>
      <Text style={styles.cardTitle} numberOfLines={2}>{ticket.title}</Text>
      <Text style={styles.muted} numberOfLines={2}>{ticket.description}</Text>
      <View style={styles.badgeRow}>
        <StatusBadge status={ticket.status} />
        <PriorityBadge ticket={ticket} />
        {ticket.category?.name ? <Badge label={ticket.category.name} color={colors.heading} bg={colors.accentSoft} /> : null}
        {ticket.isOverdue ? <Badge label="⚠ Délai dépassé" color="#fff" bg={colors.redSolid} /> : null}
      </View>
      {showStudent && ticket.student ? <Text style={[styles.muted, { marginTop: 8 }]}>Étudiant : {fullName(ticket.student)}</Text> : null}
      {ticket.technician ? <Text style={[styles.muted, { marginTop: 4 }]}>Technicien : {fullName(ticket.technician)}</Text> : null}
    </Card>
  );
}

export function FreeBanner() {
  return (
    <View style={[styles.freeBanner, { backgroundColor: colors.freeBannerBg, borderColor: 'transparent', borderRadius: 18, padding: 16 }]}>
      <Icon name="check" size={18} color={colors.teal} />
      <Text style={{ flex: 1, color: colors.heading, fontSize: 14, lineHeight: 20 }}>
        Support et main-d’œuvre <Text style={{ fontWeight: '800' }}>gratuits</Text> — vous ne payez que la pièce, après votre accord.
      </Text>
    </View>
  );
}

export function timeAgo(d?: string) {
  if (!d) return '';
  const diff = Date.now() - new Date(d).getTime();
  if (isNaN(diff)) return '';
  const lang = useAuth.getState().language;
  const min = Math.floor(diff / 60000);
  if (lang === 'en') {
    if (min < 1) return 'just now';
    if (min < 60) return `${min} min ago`;
    const h = Math.floor(min / 60);
    if (h < 24) return `${h} h ago`;
    const j = Math.floor(h / 24);
    return j === 1 ? '1 day ago' : `${j} days ago`;
  }
  if (lang === 'ar') {
    if (min < 1) return 'الآن';
    if (min < 60) return `قبل ${min} دقيقة`;
    const h = Math.floor(min / 60);
    if (h < 24) return `قبل ${h} ساعة`;
    const j = Math.floor(h / 24);
    return j === 1 ? 'قبل يوم' : `قبل ${j} أيام`;
  }
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const j = Math.floor(h / 24);
  return j === 1 ? 'il y a 1 j' : `il y a ${j} j`;
}

/* --- Cloche avec compteur de notifications non lues --- */
export function useUnreadCount() {
  return useQuery({
    queryKey: ['notifications-unread-count'],
    refetchInterval: 60_000,
    queryFn: async () => {
      try {
        const d: any = await api.unreadCount();
        const n = Number(d?.count ?? d?.unread ?? d?.unreadCount ?? d?.total ?? (typeof d === 'number' ? d : NaN));
        if (Number.isFinite(n)) return n;
        throw new Error('forme inattendue');
      } catch {
        // Ancien backend sans /unread-count : compter depuis la liste.
        const list = asArray(await api.notifications());
        return list.filter((n: any) => !n.readAt && !n.isRead).length;
      }
    },
  });
}
export function BellButton({ nav }: { nav: Nav }) {
  const { data: unread = 0 } = useUnreadCount();
  return (
    <Pressable
      onPress={() => nav.go('notifications')}
      accessibilityLabel={`Notifications${unread ? ` (${unread} non lues)` : ''}`}
      style={({ pressed }) => [
        {
          width: 46, height: 46, borderRadius: 23, backgroundColor: colors.card,
          alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: colors.cardBorder,
        },
        pressed && { opacity: 0.8, transform: [{ scale: 0.95 }] },
      ]}
    >
      <Icon name="bell" size={21} color={colors.heading} />
      {unread > 0 && (
        <View style={{
          position: 'absolute', top: -4, right: -4, minWidth: 20, height: 20, borderRadius: 10,
          backgroundColor: colors.redSolid, alignItems: 'center', justifyContent: 'center',
          paddingHorizontal: 5, borderWidth: 1.5, borderColor: colors.card,
        }}>
          <Text style={{ color: '#fff', fontSize: 11, fontWeight: '800' }}>{unread > 99 ? '99+' : unread}</Text>
        </View>
      )}
    </Pressable>
  );
}

/* --- QR ticket : affichage + ouverture par scan / code manuel --- */
export function TicketQrView({ payload, code }: { payload: string; code?: string }) {
  return (
    <View style={{ alignItems: 'center', gap: 10 }}>
      {/* Fond blanc toujours : un QR doit rester scannable, même en mode sombre. */}
      <View style={{ backgroundColor: '#fff', padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.cardBorder }}>
        <QRCode value={payload} size={168} color="#0B3048" backgroundColor="#fff" />
      </View>
      {code ? <Text selectable style={{ fontWeight: '800', color: colors.heading, fontSize: 16, letterSpacing: 0.5 }}>{code}</Text> : null}
      <Text selectable style={[styles.muted, { fontSize: 12, textAlign: 'center' }]}>{payload}</Text>
    </View>
  );
}

export function parseTicketCode(raw: string): string {
  return String(raw || '').trim()
    .replace(/^smarttech:\/\/ticket\//i, '')
    .replace(/^#/, '')
    .split(/[?#\s]/)[0]
    .trim();
}

export function TicketCodeOpener({ nav }: { nav: Nav }) {
  const { t: tr } = useT();
  const [code, setCode] = useState('');
  const [scanning, setScanning] = useState(false);
  const [cameraDenied, setCameraDenied] = useState(false);
  const [CameraComp, setCameraComp] = useState<any>(null);
  const scannedRef = useRef(false);

  const open = useMutation({
    mutationFn: async (raw: string) => {
      const parsed = parseTicketCode(raw);
      if (!parsed) throw new Error('Saisissez ou scannez un code de ticket.');
      try {
        const d: any = await api.ticketByCode(parsed);
        const ticket = d?.ticket || d;
        if (ticket?.id) return ticket;
        throw new Error('introuvable');
      } catch (e: any) {
        if (e?.status && e.status !== 404) throw e;
        // Repli ancien backend : chercher le code dans la liste des tickets.
        const list = asArray(await api.tickets());
        const found = list.find((x: any) =>
          String(x.code || '').toUpperCase() === parsed.toUpperCase()
          || String(x.code || '').replace(/^#/, '').toUpperCase() === parsed.replace(/^#/, '').toUpperCase());
        if (found?.id) return found;
        throw new Error(`Aucun ticket trouvé pour le code « ${parsed} ». Vérifiez le code affiché sur le ticket.`);
      }
    },
    onSuccess: (ticket: any) => { setScanning(false); setCode(''); nav.go('ticket', { id: ticket.id }); },
  });

  const startScan = async () => {
    scannedRef.current = false;
    try {
      // Chargement paresseux : expo-camera n'entre dans le bundle initial
      // ni au démarrage ; il ne sert qu'au moment du scan.
      const cam: any = await import('expo-camera');
      const res = await cam.requestCameraPermissionsAsync();
      if (!res?.granted) { setCameraDenied(true); return; }
      setCameraDenied(false);
      setCameraComp(() => cam.CameraView);
      setScanning(true);
    } catch {
      setCameraDenied(true); // caméra indisponible : saisie manuelle ci-dessus
    }
  };

  return (
    <Card style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 6 }}>
        <Icon name="scan" size={20} color={colors.teal} />
        <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: colors.heading }}>{tr('openByCode')}</Text>
      </View>
      <Text style={[styles.muted, { fontSize: 13, marginBottom: 12 }]}>
        Scannez le QR affiché sur le ticket (caméra), ou saisissez son code manuellement.
      </Text>
      {open.isError ? <ErrorBox error={open.error} /> : null}
      <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
        <View style={{ flex: 1 }}>
          <Field placeholder={tr('enterCode')} value={code} onChangeText={setCode} autoCapitalize="characters" autoCorrect={false} />
        </View>
        <Btn label={tr('open')} icon="ticket" loading={open.isPending} disabled={!code.trim()} onPress={() => open.mutate(code)} />
      </View>
      <Btn label={tr('scanQr')} variant="ghost" icon="scan" onPress={startScan} />
      {cameraDenied ? (
        <Text style={[styles.muted, { fontSize: 12, marginTop: 8 }]}>
          Caméra refusée ou indisponible sur cet appareil : utilisez la saisie manuelle du code ci-dessus.
        </Text>
      ) : null}
      <Modal visible={scanning} animationType="slide" onRequestClose={() => setScanning(false)}>
        <View style={{ flex: 1, backgroundColor: '#000' }}>
          {scanning && CameraComp ? (
            <CameraComp
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
              onBarcodeScanned={({ data }: any) => {
                if (scannedRef.current) return;
                scannedRef.current = true;
                open.mutate(String(data || ''));
              }}
            />
          ) : null}
          <View style={{ position: 'absolute', top: 48, left: 20, right: 20, alignItems: 'center' }}>
            <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16, textAlign: 'center' }}>
              Visez le QR du ticket
            </Text>
            {open.isPending ? <Text style={{ color: '#fff', marginTop: 8 }}>Ouverture du ticket…</Text> : null}
            {open.isError ? (
              <Text style={{ color: '#FCA5A5', marginTop: 8, textAlign: 'center' }}>{String((open.error as any)?.message || '')}</Text>
            ) : null}
          </View>
          <View style={{ position: 'absolute', bottom: 40, left: 20, right: 20 }}>
            <Btn label={tr('cancel')} variant="ghost" onPress={() => setScanning(false)} />
          </View>
        </View>
      </Modal>
    </Card>
  );
}

/* --- Retour « cette solution m'a aidé » sur un article de la base --- */
export function helpfulRateLabel(article: any): string | null {
  const lang = useAuth.getState().language;
  const rate = Number(article?.helpfulRate ?? article?.helpfulnessRate ?? NaN);
  const count = Number(article?.helpfulCount ?? NaN);
  if (Number.isFinite(rate) && rate > 0) {
    const pct = rate <= 1 ? Math.round(rate * 100) : Math.round(rate);
    return `${pct} % ${t(lang, 'helpfulRate')}${Number.isFinite(count) && count > 0 ? ` (${count})` : ''}`;
  }
  if (Number.isFinite(count) && count > 0) return `${count} étudiant(s) aidé(s)`;
  return null;
}
export function KbFeedback({ articleId, article }: { articleId?: string; article?: any }) {
  const { t: tr } = useT();
  const [voted, setVoted] = useState<boolean | null>(null);
  const rateLabel = helpfulRateLabel(article);
  const mut = useMutation({
    mutationFn: (helpful: boolean) => api.knowledgeFeedback(articleId!, helpful),
    onSuccess: (_d, helpful) => setVoted(helpful),
  });
  if (!articleId && !rateLabel) return null;
  return (
    <View style={{ marginTop: 14, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border }}>
      {rateLabel ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
          <Icon name="check-circle" size={15} color={colors.green} />
          <Text style={{ color: colors.green, fontWeight: '700', fontSize: 13 }}>{rateLabel}</Text>
        </View>
      ) : null}
      {articleId ? (
        voted !== null ? (
          <Text style={[styles.muted, { fontSize: 13 }]}>{tr('thanksFeedback')}</Text>
        ) : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip label={`✓ ${tr('helpedYes')}`} onPress={() => mut.mutate(true)} />
              <Chip label={tr('helpedNo')} onPress={() => mut.mutate(false)} />
            </View>
            {mut.isError ? (
              <Text style={{ color: colors.red, fontSize: 12, marginTop: 8 }}>
                Retour non enregistré : {(mut.error as any)?.message || 'service indisponible pour le moment.'}
              </Text>
            ) : null}
          </>
        )
      ) : null}
    </View>
  );
}

/* --- Recherche avancée groupée (tickets / utilisateurs / connaissances) --- */
function normalizeSearch(data: any): { tickets: any[]; users: any[]; knowledge: any[] } {
  const pick = (obj: any, keys: string[]) => {
    for (const k of keys) if (Array.isArray(obj?.[k])) return obj[k];
    return [];
  };
  if (Array.isArray(data)) {
    const byType = (types: string[]) => data.filter((x: any) => types.includes(String(x?.type || x?.kind || '').toLowerCase()));
    return {
      tickets: byType(['ticket', 'tickets']),
      users: byType(['user', 'users', 'utilisateur']),
      knowledge: byType(['knowledge', 'article', 'articles', 'kb']),
    };
  }
  const root = data?.results && !Array.isArray(data.results) ? data.results : data;
  return {
    tickets: pick(root, ['tickets', 'ticket']),
    users: pick(root, ['users', 'user', 'utilisateurs']),
    knowledge: pick(root, ['knowledge', 'articles', 'article', 'kb']),
  };
}
export function GlobalSearch({ nav }: { nav: Nav }) {
  const { t: tr } = useT();
  const role = useAuth((s) => s.user?.role);
  const [q, setQ] = useState('');
  const [debounced, setDebounced] = useState('');
  useEffect(() => {
    const id = setTimeout(() => setDebounced(q.trim()), 350);
    return () => clearTimeout(id);
  }, [q]);
  const searchQ = useQuery({
    queryKey: ['global-search', debounced, role],
    enabled: debounced.length >= 2,
    queryFn: async () => {
      try {
        return { groups: normalizeSearch(await api.search(debounced)), local: false };
      } catch {
        // Endpoint absent (ancien backend) : recherche locale honnêtement étiquetée.
        const needle = debounced.toLowerCase();
        const [tickets, knowledge, users] = await Promise.all([
          api.tickets().then(asArray).catch(() => []),
          api.knowledge().then(asArray).catch(() => []),
          role === 'ADMIN' ? api.adminUsers().then(asArray).catch(() => []) : Promise.resolve([]),
        ]);
        const has = (x: any, fields: string[]) =>
          fields.some((f) => String(x?.[f] || '').toLowerCase().includes(needle));
        return {
          local: true,
          groups: {
            tickets: tickets.filter((x: any) => has(x, ['title', 'code', 'description'])).slice(0, 8),
            users: users.filter((x: any) => has(x, ['firstName', 'lastName', 'email'])).slice(0, 8),
            knowledge: knowledge.filter((x: any) => has(x, ['title', 'content', 'body'])).slice(0, 8),
          },
        };
      }
    },
  });
  const groups = searchQ.data?.groups;
  const total = groups ? groups.tickets.length + groups.users.length + groups.knowledge.length : 0;
  const groupTitle = (icon: string, label: string, n: number) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14, marginBottom: 8 }}>
      <Icon name={icon} size={17} color={colors.teal} />
      <Text style={{ fontWeight: '800', color: colors.heading }}>{label} ({n})</Text>
    </View>
  );
  return (
    <Card style={{ marginBottom: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
        <Icon name="search" size={20} color={colors.teal} />
        <Text style={{ flex: 1, fontSize: 16, fontWeight: '800', color: colors.heading }}>{tr('advancedSearch')}</Text>
      </View>
      <Field placeholder={tr('searchPlaceholder')} value={q} onChangeText={setQ} autoCorrect={false} returnKeyType="search" />
      {debounced.length >= 2 && searchQ.isLoading ? <Loading /> : null}
      {debounced.length >= 2 && searchQ.isError ? <ErrorBox error={searchQ.error} retry={() => searchQ.refetch()} /> : null}
      {groups && debounced.length >= 2 ? (
        total === 0 ? (
          <Text style={styles.muted}>Aucun résultat pour « {debounced} ».</Text>
        ) : (
          <>
            {searchQ.data?.local ? (
              <Text style={[styles.muted, { fontSize: 12 }]}>Recherche locale (endpoint serveur indisponible) : résultats limités aux données accessibles.</Text>
            ) : null}
            {groups.tickets.length > 0 && (
              <>
                {groupTitle('ticket', tr('tickets'), groups.tickets.length)}
                {groups.tickets.map((x: any) => (
                  <Pressable key={x.id} onPress={() => nav.go('ticket', { id: x.id })}
                    style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }, pressed && { opacity: 0.7 }]}>
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{x.code ? `${x.code} · ` : ''}{x.title}</Text>
                      <Text style={[styles.muted, { fontSize: 12 }]}>{fmtDate(x.createdAt)}</Text>
                    </View>
                    <StatusBadge status={x.status} />
                  </Pressable>
                ))}
              </>
            )}
            {groups.users.length > 0 && (
              <>
                {groupTitle('users', tr('users'), groups.users.length)}
                {groups.users.map((x: any) => (
                  <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }}>
                    <Avatar user={x} size={34} />
                    <View style={{ flex: 1 }}>
                      <Text style={{ color: colors.text, fontWeight: '700' }}>{fullName(x)}</Text>
                      <Text style={[styles.muted, { fontSize: 12 }]}>{x.email}</Text>
                    </View>
                    <Badge label={x.role === 'STUDENT' ? 'Étudiant' : x.role === 'TECHNICIAN' ? 'Technicien' : 'Admin'}
                      color={colors.accent} bg={colors.accentSoft} />
                  </View>
                ))}
              </>
            )}
            {groups.knowledge.length > 0 && (
              <>
                {groupTitle('book', tr('knowledge'), groups.knowledge.length)}
                {groups.knowledge.map((x: any) => (
                  <Pressable key={x.id} onPress={() => nav.go('article', { article: x })}
                    style={({ pressed }) => [{ paddingVertical: 8, borderTopWidth: 1, borderTopColor: colors.border }, pressed && { opacity: 0.7 }]}>
                    <Text style={{ color: colors.text, fontWeight: '700' }} numberOfLines={1}>{x.title}</Text>
                    {helpfulRateLabel(x) ? <Text style={{ color: colors.green, fontSize: 12, fontWeight: '700' }}>{helpfulRateLabel(x)}</Text> : null}
                  </Pressable>
                ))}
              </>
            )}
          </>
        )
      ) : null}
    </Card>
  );
}

/* --- Boutons d'export CSV --- */
export function CsvExportButtons({ kinds }: { kinds: Array<'tickets' | 'users'> }) {
  const { t: tr } = useT();
  const [notice, setNotice] = useState('');
  const mut = useMutation({
    mutationFn: (kind: 'tickets' | 'users') => api.downloadCsv(kind),
    onSuccess: (name: string) => setNotice(`Export téléchargé : ${name}`),
  });
  return (
    <View style={{ gap: 10 }}>
      {notice ? <SuccessBox text={notice} /> : null}
      {mut.isError ? <ErrorBox error={mut.error} /> : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {kinds.map((kind) => (
          <Btn
            key={kind}
            label={kind === 'tickets' ? tr('exportTickets') : tr('exportUsers')}
            variant="ghost" icon="download"
            loading={mut.isPending && mut.variables === kind}
            onPress={() => mut.mutate(kind)}
            style={{ flexGrow: 1, minWidth: 160 }}
          />
        ))}
      </View>
    </View>
  );
}

/* --- Styles dynamiques : une feuille par mode, lue via un Proxy ---
   Le clair reproduit exactement les valeurs approuvées. */
function buildStyles(c: Palette) {
  const dark = c === darkColors;
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: c.bg },
    content: { padding: 20, paddingTop: 20, width: '100%', alignSelf: 'center' },
    contentWide: { maxWidth: 1100, padding: 28 },
    headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
    backBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6 },
    backText: { color: c.heading, fontWeight: '700' },
    h1: { fontSize: 26, fontWeight: '800', color: c.heading, marginBottom: 4 },
    h2: { fontSize: 18, fontWeight: '800', color: c.heading },
    subtitle: { color: c.muted, marginBottom: 16, fontSize: 15 },
    muted: { color: c.muted, fontSize: 14, lineHeight: 20 },
    label: { color: c.text, fontWeight: '700', marginBottom: 6, fontSize: 14 },
    input: { backgroundColor: c.card, borderWidth: 1, borderColor: c.border, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: c.text },
    card: {
      backgroundColor: c.card, borderRadius: radius, padding: 18, borderWidth: 1, borderColor: c.cardBorder,
      shadowColor: '#0B3048', shadowOpacity: dark ? 0.25 : 0.05, shadowRadius: 6,
      shadowOffset: { width: 0, height: 2 }, elevation: 1,
    },
    cardTitle: { fontSize: 16, fontWeight: '700', color: c.text, marginVertical: 6 },
    btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, paddingVertical: 13, paddingHorizontal: 16 },
    btnGhost: { borderWidth: 1, borderColor: c.border, backgroundColor: c.card },
    btnText: { fontWeight: '700', fontSize: 15 },
    chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, backgroundColor: c.card, borderWidth: 1, borderColor: c.border },
    chipActive: { backgroundColor: c.primary, borderColor: c.primary },
    chipText: { color: c.heading, fontWeight: '600', fontSize: 13 },
    badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
    badgeText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },
    badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
    sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20, marginBottom: 12 },
    center: { alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 28 },
    emptyTitle: { fontSize: 16, fontWeight: '700', color: c.text },
    errorBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: c.redSoft, borderWidth: 1, borderColor: c.errorBorder, borderRadius: 12, padding: 12, marginBottom: 12 },
    modalWrap: { flex: 1, backgroundColor: 'rgba(11,42,74,0.5)', alignItems: 'center', justifyContent: 'center', padding: 20 },
    modalCard: { backgroundColor: c.card, borderRadius: 20, padding: 20, width: '100%', maxWidth: 440 },
    stepDot: { width: 44, height: 44, borderRadius: 12, backgroundColor: c.slateSoft, alignItems: 'center', justifyContent: 'center' },
    toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: c.border },
    freeBanner: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: c.greenSoft, borderRadius: 14, padding: 14, marginBottom: 16, borderWidth: 1, borderColor: c.successBorder },
    grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  });
}
const lightStyles = buildStyles(lightColors);
const darkStyles = buildStyles(darkColors);
export const styles: typeof lightStyles = new Proxy(lightStyles, {
  get: (_target, prop) => (getThemeMode() === 'dark' ? darkStyles : lightStyles)[prop as keyof typeof lightStyles],
});

export function Avatar({ user, size = 44 }: any) {
  const initials = `${(user?.firstName || '?')[0] || ''}${(user?.lastName || '')[0] || ''}`.toUpperCase();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.navy, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: '#fff', fontWeight: '700', fontSize: size * 0.36 }}>{initials}</Text>
    </View>
  );
}

const FLOW = ['NOUVEAU', 'EN_ANALYSE', 'ASSIGNE', 'EN_COURS', 'RESOLU'];
export function MiniStepper({ status }: any) {
  const idx = FLOW.indexOf(status);
  const current = idx >= 0 ? idx : status === 'CLOTURE' ? 4 : 3;
  return (
    <View style={{ flexDirection: 'row', gap: 6, marginVertical: 12 }}>
      {FLOW.map((s, i) => (
        <View key={s} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i <= current ? colors.teal : colors.trackOff }} />
      ))}
    </View>
  );
}
export const flowLabels = ['Soumis', 'En analyse', 'Assigné', 'En cours', 'Résolu'];
