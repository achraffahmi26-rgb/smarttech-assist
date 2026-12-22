import { useAuth } from './store';

// EXPO_PUBLIC_API_URL wins (Expo Go / LAN / tunnel). On deployed web
// without it, the API is same-origin (public demo deployment). On local
// web (Expo dev server), the backend runs separately on :4000, so
// same-origin would hit the bundler and fail login with a server error.
const hostname = typeof window !== 'undefined' ? window.location?.hostname : '';
const isLocalWeb = hostname === 'localhost' || hostname === '127.0.0.1';
const webOrigin =
  !isLocalWeb && typeof window !== 'undefined' && window.location?.origin?.startsWith('http')
    ? window.location.origin
    : '';
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || webOrigin || 'http://localhost:4000').replace(/\/$/, '');

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const token = useAuth.getState().token;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        ...(options.body && !(options.body instanceof FormData) ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new ApiError(`Serveur injoignable (${API_URL}). Vérifiez que le backend est démarré.`, 0);
  }
  const text = await res.text();
  let data: any = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  if (!res.ok) {
    // Session expirée/révoquée : on déconnecte proprement avec un message,
    // sauf sur les appels d'authentification eux-mêmes (mauvais mot de passe).
    if (res.status === 401 && token && !path.startsWith('/api/auth/')) {
      useAuth.getState().logout('Session expirée : reconnectez-vous pour continuer.');
    }
    const msg = data?.message || data?.error || (Array.isArray(data?.errors) ? data.errors.join(', ') : null) || `Erreur ${res.status}`;
    throw new ApiError(Array.isArray(msg) ? msg.join(', ') : String(msg), res.status);
  }
  return data as T;
}

const get = <T = any>(p: string) => request<T>(p);
const post = <T = any>(p: string, body?: any) => request<T>(p, { method: 'POST', body: body ? JSON.stringify(body) : undefined });
const patch = <T = any>(p: string, body?: any) => request<T>(p, { method: 'PATCH', body: body ? JSON.stringify(body) : undefined });
const del = <T = any>(p: string) => request<T>(p, { method: 'DELETE' });

/** Normalise les réponses liste : tableau direct ou {items|data|results:[...]} */
export function asArray<T = any>(data: any): T[] {
  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.data)) return data.data;
  if (Array.isArray(data?.results)) return data.results;
  if (Array.isArray(data?.tickets)) return data.tickets;
  if (Array.isArray(data?.notifications)) return data.notifications;
  if (Array.isArray(data?.sessions)) return data.sessions;
  if (Array.isArray(data?.history)) return data.history;
  return [];
}

/* --- Contrat diagnostic IA (tous les champs récents sont optionnels :
   le mobile doit aussi fonctionner avec l'ancien backend) --- */
export interface DiagnosisSource { id?: string; title?: string; slug?: string }
export interface DiagnosisSolution {
  rank?: number;
  articleId?: string;
  title?: string;
  slug?: string;
  stepsList?: string[];
  /** 0..1 — estimation, jamais une garantie. */
  successProbability?: number;
  probabilityBasis?: string;
  matchedKeywords?: string[];
  source?: DiagnosisSource;
}
export interface DiagnosisNextQuestion {
  id?: string;
  text?: string;
  options?: Array<string | { label?: string; value?: string; text?: string }>;
}
export interface DiagnosisResponse {
  id?: string;
  message?: string;
  reply?: string;
  confidence?: number;
  confidenceExplanation?: string;
  classification?: string;
  article?: any;
  solutions?: DiagnosisSolution[];
  sources?: DiagnosisSource[];
  nextQuestion?: DiagnosisNextQuestion | null;
  questions?: Array<string | { text?: string }>;
  session?: {
    id?: string;
    confidence?: number;
    confidenceExplanation?: string;
    classification?: string;
    currentSolutionIndex?: number;
    [key: string]: any;
  };
  ocr?: any;
  exhausted?: boolean;
  [key: string]: any;
}
export interface DiagnosisHistoryItem {
  id?: string;
  problem?: string;
  status?: string;
  classification?: string;
  confidence?: number;
  createdAt?: string;
  article?: DiagnosisSource | null;
  ticket?: { id?: string; code?: string } | null;
  triedCount?: number;
  [key: string]: any;
}

/* --- Contrat santé du PC --- */
export type MetricSource = 'DETECTED' | 'MANUAL' | 'UNAVAILABLE';
export interface HealthMetric {
  key?: string;
  label?: string;
  value?: number | string | null;
  unit?: string;
  status?: string;
  source?: MetricSource | string;
  sourceLabel?: string;
}
export interface HealthSnapshot {
  id?: string;
  score?: number;
  createdAt?: string;
  source?: string;
  cpuUsagePercent?: number | null;
  metrics?: HealthMetric[];
  metricSources?: Record<string, MetricSource | string>;
  warnings?: string[];
  recommendations?: string[];
  [key: string]: any;
}

/* --- Chronologie ticket + tableaux de bord décisionnels (champs optionnels :
   le mobile retombe sur history / les listes existantes si absents) --- */
export interface TicketTimelineItem {
  id?: string;
  action?: string;
  label?: string;
  detail?: string;
  actor?: { id?: string; firstName?: string; lastName?: string; role?: string } | string | null;
  createdAt?: string;
  [key: string]: any;
}
/** Agrégats role-aware de GET /api/dashboard : forme variable selon le rôle. */
export interface DashboardResponse {
  role?: string;
  statusCounts?: Record<string, number> | Array<{ status?: string; label?: string; count?: number; value?: number }>;
  nextAppointment?: any;
  nextIntervention?: any;
  repairHistory?: any[] | { count?: number; items?: any[]; latest?: any };
  healthAlerts?: Array<string | { message?: string; title?: string; detail?: string; severity?: string; device?: any }>;
  importantNotifications?: any[];
  urgentTickets?: any[];
  overdueTickets?: any[];
  todayPlanning?: any[];
  workload?: any;
  performance?: {
    resolvedTickets?: number; resolvedCount?: number;
    avgResolutionHours?: number; averageResolutionHours?: number;
    satisfaction?: number; avgSatisfaction?: number; feedbackCount?: number;
    [key: string]: any;
  };
  [key: string]: any;
}

export type ImageAsset = { uri: string; fileName?: string; mimeType?: string; file?: any };

function imageForm(asset: ImageAsset, problem?: string): FormData {
  const form = new FormData();
  const name = asset.fileName || 'capture.jpg';
  if (asset.file) {
    form.append('file', asset.file, name);
  } else {
    // React Native : objet {uri,name,type}
    form.append('file', { uri: asset.uri, name, type: asset.mimeType || 'image/jpeg' } as any);
  }
  if (problem !== undefined) form.append('problem', problem);
  return form;
}


/** Télécharge un fichier authentifié : blob sur le web, partage système en natif. */
async function downloadAuthedFile(path: string, fileName: string, mimeType: string): Promise<string> {
  const token = useAuth.getState().token;
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    throw new ApiError(`Serveur injoignable (${API_URL}). Vérifiez que le backend est démarré.`, 0);
  }
  if (!res.ok) {
    if (res.status === 401 && token) {
      useAuth.getState().logout('Session expirée : reconnectez-vous pour continuer.');
    }
    let msg = `Erreur ${res.status}`;
    try { const j = await res.json(); msg = j?.message || j?.error || msg; } catch { /* ignore */ }
    throw new ApiError(String(msg), res.status);
  }
  // Web : téléchargement direct du blob (avec l'en-tête Authorization).
  if (typeof document !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = fileName;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return fileName;
  }
  // Natif : écrire dans le cache puis ouvrir le partage système.
  const buffer = await res.arrayBuffer();
  const FileSystem = await import('expo-file-system/legacy');
  const Sharing = await import('expo-sharing');
  const uri = `${FileSystem.cacheDirectory}${fileName}`;
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  await FileSystem.writeAsStringAsync(uri, btoa(binary), {
    encoding: FileSystem.EncodingType.Base64,
  });
  if (await Sharing.isAvailableAsync()) {
    await Sharing.shareAsync(uri, { mimeType, dialogTitle: fileName });
  }
  return fileName;
}

/* --- Contrat batch 2 (notifications / RDV / QR / satisfaction / 2FA) --- */
export type NotificationPriority = 'HIGH' | 'NORMAL' | 'LOW';
export type AppointmentType = 'DIAGNOSTIC_PHYSIQUE' | 'REMPLACEMENT_PIECE' | 'VERIFICATION_POST_REPARATION';

export const api = {
  register: (b: any) => post('/api/auth/register', b),
  login: (b: any) => post('/api/auth/login', b),
  me: () => get('/api/users/me'),
  updateMe: (b: any) => patch('/api/users/me', b),
  devices: () => get('/api/devices'),
  createDevice: (b: any) => post('/api/devices', b),
  updateDevice: (id: string, b: any) => patch(`/api/devices/${id}`, b),
  deleteDevice: (id: string) => del(`/api/devices/${id}`),
  categories: () => get('/api/categories'),
  createCategory: (b: any) => post('/api/categories', b),
  tickets: (qs = '') => get(`/api/tickets${qs}`),
  ticket: (id: string) => get(`/api/tickets/${id}`),
  createTicket: (b: any) => post('/api/tickets', b),
  ticketStatus: (id: string, status: string, note?: string) => patch(`/api/tickets/${id}/status`, { status, note }),
  ticketMessage: (id: string, body: string) => post(`/api/tickets/${id}/messages`, { body }),
  claim: (id: string) => post(`/api/tickets/${id}/claim`),
  assign: (id: string, technicianId: string) => post(`/api/tickets/${id}/assign`, { technicianId }),
  feedback: (id: string, rating: number, comment?: string) => post(`/api/tickets/${id}/feedback`, { rating, comment }),
  repair: (id: string, b: any) => post(`/api/tickets/${id}/repair`, b),
  remoteSession: (id: string) => post(`/api/tickets/${id}/remote-session`).catch(() =>
    post(`/api/tickets/${id}/messages`, { body: "Demande d'assistance à distance : le technicien propose une session à distance (avec votre accord)." })),
  technicians: () => get('/api/technicians'),
  appointments: () => get('/api/appointments'),
  createAppointment: (b: any) => post('/api/appointments', b),
  updateAppointment: (id: string, b: any) => patch(`/api/appointments/${id}`, b),
  /** Créneaux libres d'un technicien pour un jour (YYYY-MM-DD). */
  appointmentAvailability: (technicianId: string, date: string) =>
    get(`/api/appointments/availability?technicianId=${encodeURIComponent(technicianId)}&date=${encodeURIComponent(date)}`),
  /** Déplacement : endpoint dédié, repli PATCH générique si absent (404).
      Un 409 (double réservation) n'est JAMAIS masqué : il remonte tel quel. */
  rescheduleAppointment: async (id: string, b: any) => {
    try { return await patch(`/api/appointments/${id}/reschedule`, b); }
    catch (e: any) { if (e?.status === 404 || e?.status === 405) return patch(`/api/appointments/${id}`, b); throw e; }
  },
  cancelAppointment: async (id: string) => {
    try { return await patch(`/api/appointments/${id}/cancel`); }
    catch (e: any) { if (e?.status === 404 || e?.status === 405) return patch(`/api/appointments/${id}`, { status: 'ANNULE' }); throw e; }
  },
  knowledge: (qs = '') => get(`/api/knowledge${qs}`),
  createKnowledge: (b: any) => post('/api/knowledge', b),
  updateKnowledge: (id: string, b: any) => patch(`/api/knowledge/${id}`, b),
  aiDiagnosis: (problem: string) => post<DiagnosisResponse>('/api/ai/diagnosis', { problem }),
  aiAnswer: (id: string, answer: string, resolved?: boolean) => post<DiagnosisResponse>(`/api/ai/diagnosis/${id}/answer`, { answer, resolved }),
  aiEscalate: (id: string) => post(`/api/ai/diagnosis/${id}/escalate`),
  /** Résultat de la solution en cours : RESOLVED termine, FAILED passe à la suivante (ou exhausted). */
  aiSolutionResult: (id: string, result: 'RESOLVED' | 'FAILED') =>
    post<DiagnosisResponse>(`/api/ai/diagnosis/${id}/solution-result`, { result }),
  aiDiagnosisHistory: () => get<DiagnosisHistoryItem[] | { sessions: DiagnosisHistoryItem[] }>('/api/ai/diagnosis/history'),
  createQuote: (ticketId: string, b: any) => post(`/api/tickets/${ticketId}/part-quotes`, b),
  quoteDecision: (id: string, decision: string) => post(`/api/part-quotes/${id}/decision`, { decision }),
  notifications: (unreadOnly = false) => get(`/api/notifications${unreadOnly ? '?unread=1' : ''}`),
  unreadCount: () => get('/api/notifications/unread-count'),
  markNotificationRead: (id: string) => patch(`/api/notifications/${id}/read`),
  readAllNotifications: () => patch('/api/notifications/read-all'),
  dashboard: () => get<DashboardResponse>('/api/dashboard'),
  adminUsers: () => get('/api/admin/users'),
  adminCreateUser: (b: any) => post('/api/admin/users', b),
  adminUpdateUser: (id: string, b: any) => patch(`/api/admin/users/${id}`, b),
  priorityRules: () => get('/api/admin/priority-rules'),
  updatePriorityRules: (b: any) => patch('/api/admin/priority-rules', b),
  incidents: () => get('/api/incidents'),
  detectIncidents: () => post('/api/incidents/detect'),
  incidentStatus: (id: string, status: string) => patch(`/api/incidents/${id}`, { status }),
  uploadAttachment: async (ticketId: string, asset: ImageAsset) => {
    return request(`/api/tickets/${ticketId}/attachments`, { method: 'POST', body: imageForm(asset) });
  },
  // --- Features 2026-12-21 ---
  analyzeScreenshot: (asset: ImageAsset, problem = '') =>
    request('/api/ai/ocr', { method: 'POST', body: imageForm(asset, problem) }),
  aiDiagnosisScreenshot: (asset: ImageAsset, problem = '') =>
    request('/api/ai/diagnosis/screenshot', { method: 'POST', body: imageForm(asset, problem) }),
  incidentsAvailable: () => get('/api/incidents/available'),
  incidentsMine: () => get('/api/incidents/mine'),
  incident: (id: string) => get(`/api/incidents/${id}`),
  joinIncident: (id: string, note?: string) => post(`/api/incidents/${id}/join`, { note }),
  leaveIncident: (id: string) => del(`/api/incidents/${id}/join`),
  deviceHealth: (deviceId: string) => get(`/api/devices/${deviceId}/health`),
  createHealthSnapshot: (deviceId: string, b: any) => post(`/api/devices/${deviceId}/health`, b),
  ticketQr: (id: string) => get(`/api/tickets/${id}/qr`),
  ticketByCode: (code: string) => get(`/api/tickets/by-code/${encodeURIComponent(code)}`),
  knowledgeFeedback: (id: string, helpful: boolean, comment?: string) =>
    post(`/api/knowledge/${id}/feedback`, { helpful, comment }),
  adminSatisfaction: () => get('/api/admin/satisfaction'),
  search: (q: string, type?: string) =>
    get(`/api/search?q=${encodeURIComponent(q)}${type ? `&type=${encodeURIComponent(type)}` : ''}`),
  twoFactorSetup: () => post('/api/auth/2fa/setup'),
  twoFactorEnable: (code: string) => post('/api/auth/2fa/enable', { code }),
  twoFactorDisable: (code: string) => post('/api/auth/2fa/disable', { code }),
  downloadReportPdf: async (ticketId: string, code?: string): Promise<string> =>
    downloadAuthedFile(`/api/tickets/${ticketId}/report.pdf`, `rapport-reparation-${code || ticketId}.pdf`, 'application/pdf'),
  /** Export CSV (admin ; technicien selon droits serveur) : blob web / partage natif. */
  downloadCsv: async (kind: 'tickets' | 'users'): Promise<string> =>
    downloadAuthedFile(`/api/export/${kind}.csv`, `smarttech-${kind}.csv`, 'text/csv'),
};
