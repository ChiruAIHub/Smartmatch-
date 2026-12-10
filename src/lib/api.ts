import type {
  AppNotification,
  ItemCategory,
  ItemMatch,
  ItemReport,
  ItemStatus,
  ItemType,
  MatchStatus,
  Profile,
  PublicConfig,
  RecoveryRequest,
  RecoveryStatus,
} from '../types';

let inMemoryAccessToken: string | null = null;
let activePersona: 'primary' | 'secondary' = 'primary';

export function setAccessToken(token: string | null) {
  inMemoryAccessToken = token;
}

export function getAccessToken(): string | null {
  return inMemoryAccessToken;
}

export function setActivePersona(persona: 'primary' | 'secondary') {
  activePersona = persona;
}

export function getActivePersona(): 'primary' | 'secondary' {
  return activePersona;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Student-Persona', activePersona);
  if (inMemoryAccessToken) {
    headers.set('Authorization', `Bearer ${inMemoryAccessToken}`);
  }

  const response = await fetch(url, {
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const textPreview = await response.text().catch(() => '');
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${url}`);
    }
    throw new Error(
      `Expected JSON from ${url}, got ${contentType || 'non-JSON'} (${textPreview.slice(0, 60).replace(/\s+/g, ' ')})`,
    );
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      typeof payload?.error === 'string' && payload.error.trim()
        ? payload.error
        : `Request failed with status ${response.status}`;
    throw new Error(message);
  }
  return payload as T;
}

export async function getPublicConfig(): Promise<PublicConfig> {
  return request<PublicConfig>('/api/config');
}

export async function fetchActiveSession(): Promise<{
  user: { id: string; email?: string };
  profile: Profile;
}> {
  return request('/api/session');
}

export async function getHealth(): Promise<{
  status: string;
  supabaseConfigured: boolean;
  geminiConfigured: boolean;
  timestamp: string;
}> {
  return request('/api/health');
}

export async function registerStudent(input: {
  email: string;
  password: string;
  full_name: string;
  student_id?: string;
  department?: string;
  phone?: string;
}): Promise<{
  user: { id: string; email?: string };
  profile: Profile;
  accessToken: string | null;
  emailConfirmationRequired: boolean;
}> {
  return request('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function loginStudent(input: {
  email: string;
  password: string;
}): Promise<{
  user: { id: string; email?: string };
  profile: Profile;
  accessToken: string;
}> {
  return request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function logoutStudent(): Promise<void> {
  try {
    await request('/api/auth/logout', { method: 'POST' });
  } finally {
    inMemoryAccessToken = null;
  }
}

export async function updateStudentProfile(input: {
  full_name: string;
  student_id: string | null;
  department: string | null;
  phone: string | null;
}): Promise<{ profile: Profile }> {
  return request('/api/profile', {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function uploadItemImage(input: {
  fileName: string;
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp';
  base64Data: string;
}): Promise<{ imageUrl: string; path: string }> {
  return request('/api/items/upload', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function fetchItems(filters?: {
  type?: ItemType | 'all';
  category?: ItemCategory | 'All';
  status?: ItemStatus | 'all';
  search?: string;
  mine?: boolean;
}): Promise<{ items: ItemReport[] }> {
  const params = new URLSearchParams();
  if (filters?.type && filters.type !== 'all') params.set('type', filters.type);
  if (filters?.category && filters.category !== 'All') params.set('category', filters.category);
  if (filters?.status && filters.status !== 'all') params.set('status', filters.status);
  if (filters?.search?.trim()) params.set('search', filters.search.trim());
  if (filters?.mine) params.set('mine', 'true');
  const query = params.toString();
  return request(`/api/items${query ? `?${query}` : ''}`);
}

export async function createItemReport(input: {
  type: ItemType;
  title: string;
  category: ItemCategory;
  description: string;
  color: string;
  location: string;
  item_date: string;
  image_url?: string | null;
  verification_prompt?: string | null;
}): Promise<{ item: ItemReport }> {
  return request('/api/items', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateItemStatus(
  itemId: string,
  status: ItemStatus,
): Promise<{ item: ItemReport }> {
  return request(`/api/items/${itemId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export async function deleteItemReport(itemId: string): Promise<{ deleted: boolean }> {
  return request(`/api/items/${itemId}`, {
    method: 'DELETE',
  });
}

export async function fetchMatches(): Promise<{ matches: ItemMatch[] }> {
  return request('/api/matches');
}

export async function runAiMatching(itemId: string): Promise<{
  evaluatedCount: number;
  savedMatches: ItemMatch[];
  message: string;
}> {
  return request('/api/matches/run', {
    method: 'POST',
    body: JSON.stringify({ itemId }),
  });
}

export async function reviewMatch(
  matchId: string,
  status: Extract<MatchStatus, 'accepted' | 'rejected'>,
): Promise<{ match: ItemMatch }> {
  return request(`/api/matches/${matchId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status }),
  });
}

export async function fetchRecoveries(): Promise<{ recoveries: RecoveryRequest[] }> {
  return request('/api/recoveries');
}

export async function createRecoveryRequest(input: {
  item_id: string;
  match_id?: string | null;
  verification_question: string;
  verification_answer: string;
  additional_proof?: string | null;
}): Promise<{ recovery: RecoveryRequest }> {
  return request('/api/recoveries', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export async function updateRecoveryRequest(
  recoveryId: string,
  input: {
    status?: RecoveryStatus;
    handover_location?: string | null;
    reviewer_notes?: string | null;
    verification_question?: string;
    verification_answer?: string;
  },
): Promise<{ recovery: RecoveryRequest }> {
  return request(`/api/recoveries/${recoveryId}`, {
    method: 'PATCH',
    body: JSON.stringify(input),
  });
}

export async function fetchNotifications(): Promise<{ notifications: AppNotification[] }> {
  return request('/api/notifications');
}

export async function markNotificationRead(
  notificationId: string,
): Promise<{ notification: AppNotification }> {
  return request(`/api/notifications/${notificationId}/read`, {
    method: 'PATCH',
  });
}

export async function markAllNotificationsRead(): Promise<{ ok: boolean }> {
  return request('/api/notifications/read-all', {
    method: 'POST',
  });
}
