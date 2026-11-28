'use client';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export function getStoredTokens() {
  if (typeof window === 'undefined') return { accessToken: null, refreshToken: null, user: null };
  const accessToken = localStorage.getItem('ic_access_token');
  const refreshToken = localStorage.getItem('ic_refresh_token');
  const rawUser = localStorage.getItem('ic_user');
  return {
    accessToken,
    refreshToken,
    user: rawUser ? JSON.parse(rawUser) : null,
  };
}

export function setStoredAuth(data: { accessToken: string; refreshToken: string; user: unknown }) {
  localStorage.setItem('ic_access_token', data.accessToken);
  localStorage.setItem('ic_refresh_token', data.refreshToken);
  localStorage.setItem('ic_user', JSON.stringify(data.user));
}

export function clearStoredAuth() {
  localStorage.removeItem('ic_access_token');
  localStorage.removeItem('ic_refresh_token');
  localStorage.removeItem('ic_user');
}

async function refreshAccessToken(): Promise<string | null> {
  const { refreshToken } = getStoredTokens();
  if (!refreshToken) return null;
  try {
    const res = await fetch(`${API_BASE}/auth/refresh`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ refreshToken }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    localStorage.setItem('ic_access_token', data.accessToken);
    localStorage.setItem('ic_refresh_token', data.refreshToken);
    return data.accessToken;
  } catch {
    return null;
  }
}

export async function apiFetch<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const { accessToken } = getStoredTokens();
  const headers: Record<string, string> = {
    ...(options.body instanceof FormData ? {} : { 'Content-Type': 'application/json' }),
    ...(options.headers as Record<string, string>),
  };
  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  }

  let res = await fetch(`${API_BASE}${path}`, { ...options, headers });

  if (res.status === 401 && accessToken) {
    const newAccess = await refreshAccessToken();
    if (newAccess) {
      headers['Authorization'] = `Bearer ${newAccess}`;
      res = await fetch(`${API_BASE}${path}`, { ...options, headers });
    }
  }

  if (!res.ok) {
    const errBody = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
    throw new Error(errBody.error || errBody.message || `Request failed (${res.status})`);
  }

  return (await res.json()) as T;
}

export async function downloadAuthorizedFile(path: string, fallbackFilename: string) {
  const { accessToken } = getStoredTokens();
  const res = await fetch(`${API_BASE}${path}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : {},
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: 'Download failed' }));
    throw new Error(err.error || 'Download failed');
  }
  const blob = await res.blob();
  const disposition = res.headers.get('Content-Disposition') || '';
  const match = disposition.match(/filename="([^"]+)"/);
  const filename = match ? match[1] : fallbackFilename;

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
