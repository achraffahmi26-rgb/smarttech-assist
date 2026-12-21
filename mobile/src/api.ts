import { useAuth } from './store';

// EXPO_PUBLIC_API_URL wins (Expo Go / LAN / tunnel). On web without it, the
// API is same-origin (public demo deployment). Native fallback: localhost.
const webOrigin =
  typeof window !== 'undefined' && window.location?.origin?.startsWith('http')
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
  return [];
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
  knowledge: (qs = '') => get(`/api/knowledge${qs}`),
  createKnowledge: (b: any) => post('/api/knowledge', b),
  updateKnowledge: (id: string, b: any) => patch(`/api/knowledge/${id}`, b),
  aiDiagnosis: (problem: string) => post('/api/ai/diagnosis', { problem }),
  aiAnswer: (id: string, answer: string, resolved?: boolean) => post(`/api/ai/diagnosis/${id}/answer`, { answer, resolved }),
  aiEscalate: (id: string) => post(`/api/ai/diagnosis/${id}/escalate`),
  createQuote: (ticketId: string, b: any) => post(`/api/tickets/${ticketId}/part-quotes`, b),
  quoteDecision: (id: string, decision: string) => post(`/api/part-quotes/${id}/decision`, { decision }),
  notifications: () => get('/api/notifications'),
  readAllNotifications: () => patch('/api/notifications/read-all'),
  dashboard: () => get('/api/dashboard'),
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
  downloadReportPdf: async (ticketId: string, code?: string): Promise<string> => {
    const token = useAuth.getState().token;
    const res = await fetch(`${API_URL}/api/tickets/${ticketId}/report.pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) {
      let msg = `Erreur ${res.status}`;
      try { msg = (await res.json())?.error || msg; } catch { /* ignore */ }
      throw new ApiError(msg, res.status);
    }
    const fileName = `rapport-reparation-${code || ticketId}.pdf`;
    // Web : téléchargement direct du blob.
    if (typeof document !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = fileName;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      return fileName;
    }
    // Natif : écrire le PDF dans le cache puis ouvrir le partage système.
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
      await Sharing.shareAsync(uri, { mimeType: 'application/pdf', dialogTitle: fileName });
    }
    return fileName;
  },
};
