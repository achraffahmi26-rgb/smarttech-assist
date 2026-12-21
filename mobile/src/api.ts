import { useAuth } from './store';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:4000').replace(/\/$/, '');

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
  uploadAttachment: async (ticketId: string, asset: { uri: string; fileName?: string; mimeType?: string; file?: any }) => {
    const form = new FormData();
    const name = asset.fileName || 'capture.jpg';
    if (asset.file) {
      form.append('file', asset.file, name);
    } else {
      // React Native : objet {uri,name,type}
      form.append('file', { uri: asset.uri, name, type: asset.mimeType || 'image/jpeg' } as any);
    }
    return request(`/api/tickets/${ticketId}/attachments`, { method: 'POST', body: form });
  },
};
