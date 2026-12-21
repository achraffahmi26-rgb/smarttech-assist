import React, { useMemo, useState } from 'react';
import { Pressable, Text, View, useWindowDimensions } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useAuth } from './src/store';
import { colors, font } from './src/theme';
import { t as translate, I18nKey } from './src/i18n';
import { Icon } from './src/icons';
import { Avatar, Nav, fullName } from './src/components';
import {
  AiScreen, AppointmentsScreen, ArticleScreen, AuthScreen, CreateTicketScreen, HelpScreen,
  HomeScreen, MyPcScreen, NotificationsScreen, ProfileScreen, StudentIncidentsScreen, TicketDetailScreen, TicketsScreen,
} from './src/screens';
import {
  AdminDashboard, AdminSettings, AdminUsers, IncidentsScreen, KnowledgeScreen, TechDashboard, TechTickets,
} from './src/pro';

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 15_000 } } });

interface TabDef { key: string; labelKey: I18nKey; icon: string; render: (nav: Nav) => React.ReactNode; raised?: boolean }

function tabsFor(role: string): TabDef[] {
  if (role === 'TECHNICIAN') return [
    { key: 'dashboard', labelKey: 'dashboard', icon: 'dashboard', render: (n) => <TechDashboard nav={n} /> },
    { key: 'tickets', labelKey: 'tickets', icon: 'ticket', render: (n) => <TechTickets nav={n} /> },
    { key: 'planning', labelKey: 'planning', icon: 'calendar', render: (n) => <AppointmentsScreen nav={n} /> },
    { key: 'knowledge', labelKey: 'knowledge', icon: 'book', render: (n) => <KnowledgeScreen nav={n} /> },
    { key: 'profile', labelKey: 'profile', icon: 'user', render: (n) => <ProfileScreen nav={n} /> },
  ];
  if (role === 'ADMIN') return [
    { key: 'dashboard', labelKey: 'overview', icon: 'dashboard', render: (n) => <AdminDashboard nav={n} /> },
    { key: 'tickets', labelKey: 'tickets', icon: 'ticket', render: (n) => <TechTickets nav={n} /> },
    { key: 'users', labelKey: 'users', icon: 'users', render: (n) => <AdminUsers nav={n} /> },
    { key: 'incidents', labelKey: 'incidents', icon: 'layers', render: (n) => <IncidentsScreen nav={n} /> },
    { key: 'settings', labelKey: 'settings', icon: 'settings', render: (n) => <AdminSettings nav={n} /> },
  ];
  return [
    { key: 'home', labelKey: 'home', icon: 'home', render: (n) => <HomeScreen nav={n} /> },
    { key: 'tickets', labelKey: 'tickets', icon: 'ticket', render: (n) => <TicketsScreen nav={n} /> },
    { key: 'ai', labelKey: 'ai', icon: 'sparkles', raised: true, render: (n) => <AiScreen nav={n} /> },
    { key: 'profile', labelKey: 'profile', icon: 'user', render: (n) => <ProfileScreen nav={n} /> },
  ];
}

const STACK: Record<string, (nav: Nav, params: any) => React.ReactNode> = {
  ticket: (n, p) => <TicketDetailScreen nav={n} params={p} />,
  createTicket: (n) => <CreateTicketScreen nav={n} />,
  appointments: (n) => <AppointmentsScreen nav={n} />,
  help: (n, p) => <HelpScreen nav={n} params={p} />,
  article: (n, p) => <ArticleScreen nav={n} params={p} />,
  mypc: (n) => <MyPcScreen nav={n} />,
  notifications: (n) => <NotificationsScreen nav={n} />,
  knowledge: (n) => <KnowledgeScreen nav={n} />,
  incidents: (n) => <StudentIncidentsScreen nav={n} />,
};

function Shell() {
  const user = useAuth((s) => s.user);
  const themeMode = useAuth((s) => s.themeMode);
  const language = useAuth((s) => s.language);
  void themeMode; void language; // re-render on mode/language change
  const [tab, setTabState] = useState('home');
  const [stack, setStack] = useState<{ screen: string; params?: any }[]>([]);
  const wide = useWindowDimensions().width >= 900;

  const tabs = useMemo(() => (user ? tabsFor(user.role) : []), [user?.role]);
  const activeTab = tabs.some((t) => t.key === tab) ? tab : tabs[0]?.key;

  const nav: Nav = useMemo(() => ({
    go: (screen, params) => setStack((s) => [...s, { screen, params }]),
    back: () => setStack((s) => s.slice(0, -1)),
    setTab: (t) => { setStack([]); setTabState(t); },
  }), []);

  if (!user) return <AuthScreen />;

  const top = stack[stack.length - 1];
  const content = top
    ? STACK[top.screen]?.(nav, top.params || {})
    : tabs.find((t) => t.key === activeTab)?.render(nav);

  if (wide) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
        <View style={{ width: 248, backgroundColor: colors.navy, padding: 20, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 24 }}>
            <View style={{ width: 40, height: 40, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="wrench" size={20} color="#fff" />
            </View>
            <View>
              <Text style={{ color: '#fff', fontWeight: '800', fontSize: 16, fontFamily: font.bold }}>SmartTech Assist</Text>
              <Text style={{ color: '#A9D3BC', fontSize: 12 }}>Support PC · EMSI</Text>
            </View>
          </View>
          {tabs.map((t) => {
            const active = !top && activeTab === t.key;
            return (
              <Pressable key={t.key} onPress={() => nav.setTab(t.key)}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 12, borderRadius: 10, backgroundColor: active ? 'rgba(255,255,255,0.12)' : 'transparent' }}>
                <Icon name={t.icon} size={20} color={active ? '#FF5CA8' : '#CDE8D8'} />
                <Text style={{ color: active ? '#FFFFFF' : '#CDE8D8', fontWeight: active ? '700' : '500', fontSize: 15 }}>{translate(language, t.labelKey)}</Text>
              </Pressable>
            );
          })}
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => nav.go('notifications')} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11, paddingHorizontal: 12 }}>
            <Icon name="bell" size={20} color="#CDE8D8" />
            <Text style={{ color: '#CDE8D8', fontSize: 15 }}>{translate(language, 'notifications')}</Text>
          </Pressable>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, borderTopColor: 'rgba(255,255,255,0.15)', paddingTop: 16, marginTop: 8 }}>
            <Avatar user={user} size={38} />
            <View style={{ flex: 1 }}>
              <Text style={{ color: '#fff', fontWeight: '700' }} numberOfLines={1}>{fullName(user)}</Text>
              <Text style={{ color: '#A9D3BC', fontSize: 12 }} numberOfLines={1}>{user.email}</Text>
            </View>
          </View>
        </View>
        <View style={{ flex: 1 }}>{content}</View>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View style={{ flex: 1 }}>{content}</View>
      <View style={{
        flexDirection: 'row', backgroundColor: colors.card, borderTopWidth: 1, borderTopColor: colors.border,
        paddingBottom: 10, paddingTop: 6, paddingHorizontal: 8,
      }}>
        {tabs.map((t) => {
          const active = !top && activeTab === t.key;
          if (t.raised) {
            return (
              <Pressable key={t.key} onPress={() => nav.setTab(t.key)} style={{ flex: 1, alignItems: 'center' }} accessibilityLabel={translate(language, t.labelKey)}>
                <View style={{
                  width: 52, height: 52, borderRadius: 26, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center',
                  marginTop: -22, borderWidth: 3, borderColor: colors.card,
                  shadowColor: colors.navy, shadowOpacity: 0.2, shadowRadius: 8, shadowOffset: { width: 0, height: 4 }, elevation: 4,
                }}>
                  <Icon name={t.icon} size={24} color="#fff" />
                </View>
                <Text style={{ fontSize: 11, marginTop: 3, color: active ? colors.heading : colors.muted, fontWeight: active ? '800' : '600' }}>{translate(language, t.labelKey)}</Text>
              </Pressable>
            );
          }
          return (
            <Pressable key={t.key} onPress={() => nav.setTab(t.key)} style={{ flex: 1, alignItems: 'center', paddingVertical: 4 }} accessibilityLabel={translate(language, t.labelKey)}>
              <Icon name={t.icon} size={23} color={active ? colors.heading : colors.muted} />
              <Text style={{ fontSize: 11, marginTop: 3, color: active ? colors.heading : colors.muted, fontWeight: active ? '800' : '600' }}>{translate(language, t.labelKey)}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function App() {
  const themeMode = useAuth((s) => s.themeMode);
  const [fontsLoaded] = useFonts({ Inter_400Regular, Inter_500Medium, Inter_600SemiBold, Inter_700Bold });
  // Inter si chargeable, sinon police système (fallback silencieux)
  void fontsLoaded;
  return (
    <QueryClientProvider client={queryClient}>
      <StatusBar style={themeMode === 'dark' ? 'light' : 'dark'} />
      <Shell />
    </QueryClientProvider>
  );
}
