import { create } from 'zustand';
import { applyThemeMode, ThemeMode } from './theme';

export type Role = 'STUDENT' | 'TECHNICIAN' | 'ADMIN';
export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  phone?: string | null;
  isActive?: boolean;
  twoFactorEnabled?: boolean;
  studentProfile?: { filiere?: string; yearLevel?: string | number } | null;
  technicianProfile?: { specialties?: string[] | string; isAvailable?: boolean } | null;
}

export type Language = 'fr' | 'ar' | 'en';

interface AuthState {
  token: string | null;
  user: User | null;
  notifPrefs: { tickets: boolean; appointments: boolean; quotes: boolean };
  language: Language;
  themeMode: ThemeMode;
  /** Message affiché sur l'écran de connexion (ex. session expirée 401). */
  sessionMessage: string | null;
  setSession: (token: string, user: User) => void;
  setUser: (user: User) => void;
  logout: (message?: string) => void;
  setNotifPref: (k: keyof AuthState['notifPrefs'], v: boolean) => void;
  setLanguage: (l: Language) => void;
  setThemeMode: (m: ThemeMode) => void;
  setSessionMessage: (m: string | null) => void;
}

/* --- Persistance des préférences (thème + langue) ---
   Web : localStorage, lu de façon synchrone avant le premier rendu.
   Natif : fichier dans le dossier documents (chargé en arrière-plan,
   l'interface se met à jour dès la lecture). Aucun secret n'est persisté. */
const PREFS_KEY = 'smarttech-prefs';
const QUERY_CACHE_KEY = 'smarttech-query-cache';

interface Prefs { themeMode?: ThemeMode; language?: Language }

function readWebPrefs(): Prefs {
  try {
    if (typeof localStorage !== 'undefined') {
      return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}');
    }
  } catch { /* stockage indisponible */ }
  return {};
}

function persistPrefs(prefs: Prefs) {
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
      return;
    }
  } catch { /* ignore */ }
  // Natif : écriture fichier, sans bloquer l'UI.
  import('expo-file-system/legacy')
    .then((FS: any) => FS.writeAsStringAsync(`${FS.documentDirectory}${PREFS_KEY}.json`, JSON.stringify(prefs)))
    .catch(() => { /* préférence non persistée sur cet appareil */ });
}

export function clearPersistedQueryCache() {
  try {
    if (typeof localStorage !== 'undefined') localStorage.removeItem(QUERY_CACHE_KEY);
  } catch { /* ignore */ }
}
export { QUERY_CACHE_KEY };

const initialPrefs = readWebPrefs();
const initialTheme: ThemeMode = initialPrefs.themeMode === 'dark' ? 'dark' : 'light';
applyThemeMode(initialTheme);

export const useAuth = create<AuthState>((set, get) => ({
  token: null,
  user: null,
  notifPrefs: { tickets: true, appointments: true, quotes: true },
  language: (['fr', 'ar', 'en'].includes(initialPrefs.language || '') ? initialPrefs.language : 'fr') as Language,
  themeMode: initialTheme,
  sessionMessage: null,
  setSession: (token, user) => set({ token, user, sessionMessage: null }),
  setUser: (user) => set({ user }),
  logout: (message) => {
    clearPersistedQueryCache();
    set({ token: null, user: null, sessionMessage: message ?? null });
  },
  setNotifPref: (k, v) => set((s) => ({ notifPrefs: { ...s.notifPrefs, [k]: v } })),
  setLanguage: (language) => {
    set({ language });
    persistPrefs({ themeMode: get().themeMode, language });
  },
  setThemeMode: (themeMode) => {
    applyThemeMode(themeMode);
    set({ themeMode });
    persistPrefs({ themeMode, language: get().language });
  },
  setSessionMessage: (sessionMessage) => set({ sessionMessage }),
}));

// Natif : relire les préférences depuis le fichier (web déjà synchrone).
if (typeof localStorage === 'undefined') {
  import('expo-file-system/legacy')
    .then(async (FS: any) => {
      const raw = await FS.readAsStringAsync(`${FS.documentDirectory}${PREFS_KEY}.json`).catch(() => null);
      if (!raw) return;
      const prefs: Prefs = JSON.parse(raw);
      if (prefs.themeMode === 'dark' || prefs.themeMode === 'light') {
        applyThemeMode(prefs.themeMode);
        useAuth.setState({ themeMode: prefs.themeMode });
      }
      if (prefs.language && ['fr', 'ar', 'en'].includes(prefs.language)) {
        useAuth.setState({ language: prefs.language });
      }
    })
    .catch(() => { /* premier lancement : défauts clair + français */ });
}
