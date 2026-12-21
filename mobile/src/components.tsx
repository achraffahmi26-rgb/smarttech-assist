import React, { useState } from 'react';
import {
  ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View,
  useWindowDimensions,
} from 'react-native';
import { Icon } from './icons';
import { colors, radius, shadow } from './theme';

export interface Nav {
  go: (screen: string, params?: any) => void;
  back: () => void;
  setTab: (tab: string) => void;
}
export const useWide = () => useWindowDimensions().width >= 900;

export const STATUS: Record<string, { label: string; color: string; bg: string; explain: string; next: string }> = {
  NOUVEAU: { label: 'Soumis', color: colors.slate, bg: colors.slateSoft, explain: 'Votre demande est bien reçue.', next: 'Un technicien va l’analyser et vous répondra ici.' },
  EN_ANALYSE: { label: 'En analyse', color: colors.orange, bg: colors.orangeSoft, explain: 'Un technicien examine votre problème.', next: 'Vous recevrez une réponse ou une demande de précision.' },
  ASSIGNE: { label: 'Assigné', color: colors.blue, bg: colors.blueSoft, explain: 'Un technicien est responsable de votre demande.', next: 'Il prendra contact avec vous via les messages.' },
  EN_COURS: { label: 'En cours', color: colors.teal, bg: colors.tealSoft, explain: 'La réparation / résolution est en cours.', next: 'Suivez les messages du technicien.' },
  EN_ATTENTE_ETUDIANT: { label: 'En attente de l’étudiant', color: colors.purple, bg: colors.purpleSoft, explain: 'Le technicien attend votre réponse.', next: 'Répondez dans les messages ci-dessous pour débloquer la demande.' },
  EN_ATTENTE_APPROBATION: { label: 'En attente d’approbation', color: colors.purple, bg: colors.purpleSoft, explain: 'Un devis de pièce attend votre décision.', next: 'Acceptez ou refusez le devis : aucune pièce ne sera remplacée sans votre accord explicite.' },
  RESOLU: { label: 'Résolu', color: colors.green, bg: colors.greenSoft, explain: 'Votre problème est résolu.', next: 'Dites-nous si tout fonctionne en laissant un avis.' },
  CLOTURE: { label: 'Clôturé', color: '#475569', bg: colors.slateSoft, explain: 'Cette demande est terminée.', next: 'Créez un nouveau ticket si le problème réapparaît.' },
  ANNULE: { label: 'Annulé', color: '#475569', bg: colors.slateSoft, explain: 'Cette demande a été annulée.', next: 'Vous pouvez créer une nouvelle demande à tout moment.' },
};
export const statusMeta = (s?: string) => STATUS[s || ''] || { label: s || '—', color: colors.muted, bg: colors.slateSoft, explain: '', next: '' };

export function priorityMeta(t: any): { label: string; color: string; bg: string } {
  const lvl = String(t?.priorityLevel || '').toUpperCase();
  const score = Number(t?.priorityScore ?? NaN);
  if (lvl.includes('CRIT') || lvl.includes('URGENT') || score >= 80) return { label: 'URGENT', color: colors.red, bg: colors.redSoft };
  if (lvl.includes('HAUT') || lvl.includes('HIGH') || score >= 60) return { label: 'URGENT', color: colors.red, bg: colors.redSoft };
  if (lvl.includes('MOY') || lvl.includes('MED') || score >= 35) return { label: 'MOYENNE', color: '#9A5B13', bg: colors.orangeSoft };
  return { label: 'BASSE', color: colors.teal, bg: colors.tealSoft };
}

export const fmtDate = (d?: string) => {
  if (!d) return '—';
  const dt = new Date(d);
  return isNaN(dt.getTime()) ? String(d) : dt.toLocaleString('fr-FR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
};
export const fullName = (u: any) => (u ? `${u.firstName || ''} ${u.lastName || ''}`.trim() || u.email || '—' : '—');

export function Screen({ children, title, subtitle, nav, right }: any) {
  const wide = useWide();
  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, wide && styles.contentWide]}>
      {(title || nav) && (
        <View style={styles.headerRow}>
          {nav ? (
            <Pressable onPress={nav.back} style={styles.backBtn} accessibilityLabel="Retour">
              <Icon name="arrow-back" size={20} color={colors.primary} />
              <Text style={styles.backText}>Retour</Text>
            </Pressable>
          ) : <View />}
          {right}
        </View>
      )}
      {title ? <Text style={styles.h1}>{title}</Text> : null}
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {children}
      <View style={{ height: 32 }} />
    </ScrollView>
  );
}

export const Card = ({ children, style, onPress }: any) =>
  onPress ? (
    <Pressable onPress={onPress} style={[styles.card, style]}>{children}</Pressable>
  ) : (
    <View style={[styles.card, style]}>{children}</View>
  );

export function Btn({ label, onPress, variant = 'primary', icon, loading, disabled, style }: any) {
  const bg = variant === 'primary' ? colors.primary : variant === 'accent' ? colors.accent : variant === 'danger' ? colors.red : variant === 'success' ? colors.green : 'transparent';
  const fg = variant === 'ghost' ? colors.primary : '#fff';
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled || loading}
      style={[styles.btn, { backgroundColor: bg, opacity: disabled ? 0.45 : 1 }, variant === 'ghost' && styles.btnGhost, style]}
    >
      {loading ? <ActivityIndicator color={fg} size="small" /> : icon ? <Icon name={icon} size={18} color={fg} /> : null}
      <Text style={[styles.btnText, { color: fg }]}>{label}</Text>
    </Pressable>
  );
}

export function Field({ label, ...props }: any) {
  return (
    <View style={{ marginBottom: 12 }}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput placeholderTextColor="#8A979E" style={[styles.input, props.multiline && { minHeight: 96, textAlignVertical: 'top' }]} {...props} />
    </View>
  );
}

export const Chip = ({ label, active, onPress, icon }: any) => (
  <Pressable onPress={onPress} style={[styles.chip, active && styles.chipActive]}>
    {icon ? <Icon name={icon} size={14} color={active ? '#fff' : colors.primary} /> : null}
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

export const SectionTitle = ({ children, action }: any) => (
  <View style={styles.sectionRow}>
    <Text style={styles.h2}>{children}</Text>
    {action}
  </View>
);

export const Loading = ({ label = 'Chargement…' }: any) => (
  <View style={{ gap: 12, paddingVertical: 8 }} accessibilityLabel={label}>
    {[0, 1, 2].map((i) => (
      <View key={i} style={[styles.card, { gap: 10 }]}>
        <View style={{ height: 14, width: '45%', borderRadius: 6, backgroundColor: colors.slateSoft }} />
        <View style={{ height: 14, width: '85%', borderRadius: 6, backgroundColor: colors.slateSoft }} />
        <View style={{ height: 14, width: '60%', borderRadius: 6, backgroundColor: colors.slateSoft }} />
      </View>
    ))}
    <Text style={[styles.muted, { textAlign: 'center' }]}>{label}</Text>
  </View>
);
export const Empty = ({ icon = 'file-tray-outline', title, text, action }: any) => (
  <Card style={styles.center}>
    <Icon name={icon} size={40} color={colors.muted} />
    <Text style={styles.emptyTitle}>{title}</Text>
    {text ? <Text style={[styles.muted, { textAlign: 'center' }]}>{text}</Text> : null}
    {action}
  </Card>
);
export const ErrorBox = ({ error, retry }: any) => (
  <View style={styles.errorBox}>
    <Icon name="alert-circle" size={20} color={colors.red} />
    <Text style={{ flex: 1, color: '#8A2B2B' }}>{String(error?.message || error || 'Une erreur est survenue.')}</Text>
    {retry ? <Pressable onPress={retry}><Text style={{ color: colors.accent, fontWeight: '700' }}>Réessayer</Text></Pressable> : null}
  </View>
);
export const SuccessBox = ({ text }: any) => (
  <View style={[styles.errorBox, { backgroundColor: colors.greenSoft, borderColor: '#BFE6D2' }]}>
    <Icon name="check-circle" size={20} color={colors.green} />
    <Text style={{ flex: 1, color: '#14663F' }}>{text}</Text>
  </View>
);

export function Confirm({ visible, title, text, confirmLabel = 'Confirmer', danger, onCancel, onConfirm, loading }: any) {
  return (
    <Modal visible={!!visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={styles.modalWrap}>
        <View style={styles.modalCard}>
          <Text style={styles.h2}>{title}</Text>
          <Text style={[styles.muted, { marginVertical: 8 }]}>{text}</Text>
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
            <Btn label="Annuler" variant="ghost" onPress={onCancel} style={{ flex: 1 }} />
            <Btn label={confirmLabel} variant={danger ? 'danger' : 'primary'} onPress={onConfirm} loading={loading} style={{ flex: 1 }} />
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
          <Pressable key={n} onPress={() => onChange(n)} style={[styles.stepDot, n <= value && { backgroundColor: n >= 4 ? colors.red : n === 3 ? colors.orange : colors.accent }]}>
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
      <Switch value={!!value} onValueChange={onChange} disabled={disabled} trackColor={{ true: colors.accent }} />
    </View>
  );
}

export function Stars({ value, onChange }: any) {
  return (
    <View style={{ flexDirection: 'row', gap: 6 }}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Pressable key={n} onPress={() => onChange?.(n)} disabled={!onChange}>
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
        {ticket.category?.name ? <Badge label={ticket.category.name} color={colors.primary} bg={colors.accentSoft} /> : null}
        {ticket.isOverdue ? <Badge label="⚠ Délai dépassé" color="#fff" bg={colors.red} /> : null}
      </View>
      {showStudent && ticket.student ? <Text style={[styles.muted, { marginTop: 8 }]}>Étudiant : {fullName(ticket.student)}</Text> : null}
      {ticket.technician ? <Text style={[styles.muted, { marginTop: 4 }]}>Technicien : {fullName(ticket.technician)}</Text> : null}
    </Card>
  );
}

export function FreeBanner() {
  return (
    <View style={[styles.freeBanner, { backgroundColor: '#EAF0F2', borderColor: 'transparent', borderRadius: 18, padding: 16 }]}>
      <Icon name="check" size={18} color={colors.teal} />
      <Text style={{ flex: 1, color: colors.navy, fontSize: 14, lineHeight: 20 }}>
        Support et main-d’œuvre <Text style={{ fontWeight: '800' }}>gratuits</Text> — vous ne payez que la pièce, après votre accord.
      </Text>
    </View>
  );
}

export function timeAgo(d?: string) {
  if (!d) return '';
  const diff = Date.now() - new Date(d).getTime();
  if (isNaN(diff)) return '';
  const min = Math.floor(diff / 60000);
  if (min < 1) return "à l'instant";
  if (min < 60) return `il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `il y a ${h} h`;
  const j = Math.floor(h / 24);
  return j === 1 ? 'il y a 1 j' : `il y a ${j} j`;
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  content: { padding: 20, paddingTop: 20, width: '100%', alignSelf: 'center' },
  contentWide: { maxWidth: 1100, padding: 28 },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6 },
  backText: { color: colors.primary, fontWeight: '700' },
  h1: { fontSize: 26, fontWeight: '800', color: colors.navy, marginBottom: 4 },
  h2: { fontSize: 18, fontWeight: '800', color: colors.navy },
  subtitle: { color: colors.muted, marginBottom: 16, fontSize: 15 },
  muted: { color: colors.muted, fontSize: 14, lineHeight: 20 },
  label: { color: colors.text, fontWeight: '700', marginBottom: 6, fontSize: 14 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, fontSize: 15, color: colors.text },
  card: { backgroundColor: colors.card, borderRadius: radius, padding: 18, borderWidth: 1, borderColor: '#ECE9DF', ...shadow },
  cardTitle: { fontSize: 16, fontWeight: '700', color: colors.text, marginVertical: 6 },
  btn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderRadius: 14, paddingVertical: 13, paddingHorizontal: 16 },
  btnGhost: { borderWidth: 1, borderColor: colors.border, backgroundColor: '#fff' },
  btnText: { fontWeight: '700', fontSize: 15 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, paddingVertical: 10, borderRadius: 999, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border },
  chipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
  chipText: { color: colors.primary, fontWeight: '600', fontSize: 13 },
  badge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  badgeText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.4 },
  badgeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
  sectionRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 20, marginBottom: 12 },
  center: { alignItems: 'center', justifyContent: 'center', gap: 10, paddingVertical: 28 },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: colors.text },
  errorBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.redSoft, borderWidth: 1, borderColor: '#F3C2C2', borderRadius: 12, padding: 12, marginBottom: 12 },
  modalWrap: { flex: 1, backgroundColor: 'rgba(11,42,74,0.5)', alignItems: 'center', justifyContent: 'center', padding: 20 },
  modalCard: { backgroundColor: '#fff', borderRadius: 20, padding: 20, width: '100%', maxWidth: 440 },
  stepDot: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.slateSoft, alignItems: 'center', justifyContent: 'center' },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: colors.border },
  freeBanner: { flexDirection: 'row', gap: 10, alignItems: 'center', backgroundColor: colors.greenSoft, borderRadius: 14, padding: 14, marginBottom: 16, borderWidth: 1, borderColor: '#BFE6D2' },
  grid2: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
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
        <View key={s} style={{ flex: 1, height: 5, borderRadius: 3, backgroundColor: i <= current ? colors.teal : '#DDD8C9' }} />
      ))}
    </View>
  );
}
export const flowLabels = ['Soumis', 'En analyse', 'Assigné', 'En cours', 'Résolu'];
