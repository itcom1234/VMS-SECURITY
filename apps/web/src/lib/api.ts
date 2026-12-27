'use client';

import { API_URL } from './config';

export type User = {
  id: string;
  email: string;
  name: string;
  role: 'ADMIN' | 'OPERATOR';
};

export type Camera = {
  id: string;
  name: string;
  aiEnabled: boolean;
  scoreThreshold: number;
  site?: string | null;
  tags?: string | null;
  mtxPath: string;
  status: 'OFFLINE' | 'STREAMING' | 'ERROR' | 'CHECKING' | 'UNKNOWN';
  checkedAt: string | null;
  lastStreamAt: string | null;
  lastScore?: number | null;
  recordEnabled: boolean;
  hlsUrl: string;
  webrtcUrl: string;
};

export type Alert = {
  id: string;
  cameraId: string;
  score: number;
  labels: string[];
  snapshotRef?: string | null;
  message?: string | null;
  acknowledged: boolean;
  falsePositive: boolean;
  createdAt: string;
  camera?: { id: string; name: string; mtxPath?: string };
};

const TOKEN_KEY = 'vms_token';

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

async function api<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const token = getToken();
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...init?.headers,
    },
  });
  if (res.status === 401) {
    clearToken();
    if (typeof window !== 'undefined') window.location.href = '/login';
    throw new Error('Unauthorized');
  }
  if (!res.ok) {
    const text = await res.text();
    throw new Error(text || res.statusText);
  }
  return res.json() as Promise<T>;
}

export const authApi = {
  login: (email: string, password: string) =>
    api<{ accessToken: string; user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  me: () => api<User>('/auth/me'),
};

export type OnvifDeviceInfo = {
  manufacturer?: string;
  model?: string;
  firmwareVersion?: string;
  serialNumber?: string;
  hardwareId?: string;
};

export type OnvifProfile = {
  token: string;
  name: string;
  rtspUrl: string | null;
  videoWidth?: number;
  fixed?: boolean;
};

export type OnvifDiscoverResult = {
  device: OnvifDeviceInfo;
  profiles: OnvifProfile[];
  suggestedProfileToken?: string;
  suggestedRtspUrl?: string;
};

export const camerasApi = {
  list: () => api<Camera[]>('/cameras'),
  get: (id: string) => api<Camera>(`/cameras/${id}`),
  create: (body: Record<string, unknown>) =>
    api<Camera>('/cameras', { method: 'POST', body: JSON.stringify(body) }),
  update: (id: string, body: Record<string, unknown>) =>
    api<Camera>(`/cameras/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  remove: (id: string) =>
    api<{ deleted: boolean }>(`/cameras/${id}`, { method: 'DELETE' }),
  onvifDiscover: (body: {
    host: string;
    port?: number;
    username: string;
    password: string;
    useSecure?: boolean;
    path?: string;
  }) =>
    api<OnvifDiscoverResult>('/cameras/onvif/discover', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  onvifAdd: (body: Record<string, unknown>) =>
    api<Camera>('/cameras/onvif/add', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
};

export const alertsApi = {
  list: (cameraId?: string) =>
    api<Alert[]>(
      `/alerts${cameraId ? `?cameraId=${encodeURIComponent(cameraId)}` : ''}`,
    ),
  get: (id: string) => api<Alert>(`/alerts/${id}`),
  ack: (id: string) =>
    api<Alert>(`/alerts/${id}/ack`, { method: 'PATCH' }),
  falsePositive: (id: string) =>
    api<Alert>(`/alerts/${id}/false-positive`, { method: 'PATCH' }),
};

export type Incident = {
  id: string;
  cameraId: string | null;
  cameraName: string;
  site: string | null;
  startedAt: string;
  endedAt: string | null;
  removed: boolean;
  stalled: boolean;
  acknowledgedAt: string | null;
  operator: { name: string } | null;
};

export type SearchHit = {
  id: string;
  clipId: string;
  cameraId: string;
  cameraName: string;
  site?: string | null;
  observedAt: string;
  offsetMs: number;
  upperColor: string;
  lowerColor?: string | null;
  hasHat: boolean;
  hatColor?: string | null;
  markings: string[];
  thumbnailUrl: string;
  clipUrl: string;
  identityClaim: false;
};

export type SearchResult = {
  identityClaim: false;
  camerasSearched: number;
  total: number;
  query?: string | null;
  parsed?: {
    raw: string;
    understood: boolean;
    leftover: string[];
    hasHat?: boolean;
    upperColors: string[];
    hatColors: string[];
    markings: string[];
    summary: string;
  } | null;
  items: SearchHit[];
};

export type RecordingClip = {
  id: string;
  cameraId: string;
  startedAt: string;
  endedAt: string | null;
  durationMs: number | null;
  camera: { id: string; name: string };
};

export function mediaUrl(path: string) {
  const token = getToken();
  const join = path.includes('?') ? '&' : '?';
  return `${API_URL}${path}${join}token=${encodeURIComponent(token ?? '')}`;
}

export const searchApi = {
  vocabulary: () =>
    api<{
      upperColors: string[];
      hatColors?: string[];
      markings: string[];
      maxCameras: number;
      identityClaim: false;
      examples?: string[];
      note: string;
    }>('/search/vocabulary'),
  recordings: (query: string) => api<SearchResult>(`/search/recordings?${query}`),
  clip: (id: string) => api<RecordingClip>(`/recordings/clips/${id}`),
};

export const incidentsApi = {
  list: (query: string) => api<{
    items: Incident[];
    active: number;
    pending: number;
    pages: number;
    total: number;
  }>(`/incidents?${query}`),
  ack: (id: string) => api<Incident>(`/incidents/${id}/ack`, { method: 'PATCH' }),
};