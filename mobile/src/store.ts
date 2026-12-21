import { create } from 'zustand';

export type Role = 'STUDENT' | 'TECHNICIAN' | 'ADMIN';
export interface User {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: Role;
  phone?: string | null;
  isActive?: boolean;
  studentProfile?: { filiere?: string; yearLevel?: string | number } | null;
  technicianProfile?: { specialties?: string[] | string; isAvailable?: boolean } | null;
}

interface AuthState {
  token: string | null;
  user: User | null;
  notifPrefs: { tickets: boolean; appointments: boolean; quotes: boolean };
  language: 'fr' | 'ar' | 'en';
  setSession: (token: string, user: User) => void;
  setUser: (user: User) => void;
  logout: () => void;
  setNotifPref: (k: keyof AuthState['notifPrefs'], v: boolean) => void;
  setLanguage: (l: AuthState['language']) => void;
}

export const useAuth = create<AuthState>((set) => ({
  token: null,
  user: null,
  notifPrefs: { tickets: true, appointments: true, quotes: true },
  language: 'fr',
  setSession: (token, user) => set({ token, user }),
  setUser: (user) => set({ user }),
  logout: () => set({ token: null, user: null }),
  setNotifPref: (k, v) => set((s) => ({ notifPrefs: { ...s.notifPrefs, [k]: v } })),
  setLanguage: (language) => set({ language }),
}));
