export interface ProductRow {
  id: number;
  name: string;
  url: string;
  active: number;
  created_at: string;
  target_price: number | null;
  target_currency: string | null;
  stock_notified_at: string | null;
  price_notified_at: string | null;
  price: number | null;
  currency: string | null;
  in_stock: number | null;
  status: 'ok' | 'no_data' | 'fetch_error' | null;
  checked_at: string | null;
}

/** Global check schedule; times are JST. Mirrors the worker's Schedule type. */
export interface Schedule {
  intervalMinutes: number;
  start: string; // "HH:MM"
  end: string; // "HH:MM"; "24:00" = end of day
  days: number[]; // JS getDay values 0 (Sun) – 6 (Sat)
}

export interface SnapshotRow {
  id: number;
  product_id: number;
  checked_at: string;
  price: number | null;
  currency: string | null;
  in_stock: number | null;
  status: 'ok' | 'no_data' | 'fetch_error';
  extraction_method: string | null;
  error_message: string | null;
}

export interface TestCheckResult {
  fetched: boolean;
  error?: string;
  result?: { title?: string; price?: number; currency?: string; inStock?: boolean; methods: string[] };
}

const STORAGE_KEY = 'stock-checker-admin';

export interface Credentials {
  username: string;
  password: string;
}

function loadCreds(): Credentials | null {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.username === 'string' && typeof parsed.password === 'string') {
      return parsed;
    }
  } catch {
    // Not JSON (e.g. an old password-only value) — treat as logged out.
  }
  return null;
}

let creds: Credentials | null = loadCreds();

export function isLoggedIn(): boolean {
  return creds !== null;
}

/** Username of the logged-in admin (shown in the header's account menu). */
export function getUsername(): string | null {
  return creds?.username ?? null;
}

export function setCredentials(next: Credentials | null): void {
  creds = next;
  if (next === null) localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
}

function authHeader(c: Credentials): string {
  return `Basic ${btoa(`${c.username}:${c.password}`)}`;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (creds) headers.set('Authorization', authHeader(creds));
  if (init.body) headers.set('Content-Type', 'application/json');
  const res = await fetch(path, { ...init, headers });
  if (res.status === 401 && creds) {
    // Stored credentials no longer work (e.g. rotated on the server).
    // Drop them and reload so the app falls back to the login screen.
    setCredentials(null);
    window.location.reload();
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const apiClient = {
  async login(username: string, password: string): Promise<boolean> {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password }),
    });
    return res.ok;
  },
  listProducts: () => request<ProductRow[]>('/api/products'),
  addProduct: (name: string, url: string, target?: { price: number; currency: string }) =>
    request<ProductRow>('/api/products', {
      method: 'POST',
      body: JSON.stringify({ name, url, target_price: target?.price, target_currency: target?.currency }),
    }),
  deleteProduct: (id: number) => request<{ ok: true }>(`/api/products/${id}`, { method: 'DELETE' }).then(() => undefined),
  setActive: (id: number, active: boolean) =>
    request<{ ok: true }>(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify({ active }) }).then(() => undefined),
  setTarget: (id: number, price: number | null, currency: string | null) =>
    request<{ ok: true }>(`/api/products/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ target_price: price, target_currency: currency }),
    }).then(() => undefined),
  getSchedule: () => request<Schedule>('/api/schedule'),
  saveSchedule: (schedule: Schedule) =>
    request<Schedule>('/api/schedule', { method: 'PUT', body: JSON.stringify(schedule) }),
  snapshots: (id: number, limit = 200) => request<SnapshotRow[]>(`/api/products/${id}/snapshots?limit=${limit}`),
  testCheck: (url: string) => request<TestCheckResult>('/api/test-check', { method: 'POST', body: JSON.stringify({ url }) }),
  checkNow: (id: number) => request<SnapshotRow>(`/api/products/${id}/check`, { method: 'POST' }),
};
