export interface ProductRow {
  id: number;
  name: string;
  url: string;
  active: number;
  created_at: string;
  price: number | null;
  currency: string | null;
  in_stock: number | null;
  status: 'ok' | 'no_data' | 'fetch_error' | null;
  checked_at: string | null;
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
let adminPassword: string | null = localStorage.getItem(STORAGE_KEY);

export function isLoggedIn(): boolean {
  return adminPassword !== null;
}

export function setAdminPassword(pw: string | null): void {
  adminPassword = pw;
  if (pw === null) localStorage.removeItem(STORAGE_KEY);
  else localStorage.setItem(STORAGE_KEY, pw);
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  if (adminPassword) headers.set('Authorization', `Bearer ${adminPassword}`);
  if (init.body) headers.set('Content-Type', 'application/json');
  const res = await fetch(path, { ...init, headers });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(body.error ?? `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export const apiClient = {
  async login(password: string): Promise<boolean> {
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    return res.ok;
  },
  listProducts: () => request<ProductRow[]>('/api/products'),
  addProduct: (name: string, url: string) =>
    request<ProductRow>('/api/products', { method: 'POST', body: JSON.stringify({ name, url }) }),
  deleteProduct: (id: number) => request<{ ok: true }>(`/api/products/${id}`, { method: 'DELETE' }).then(() => undefined),
  setActive: (id: number, active: boolean) =>
    request<{ ok: true }>(`/api/products/${id}`, { method: 'PATCH', body: JSON.stringify({ active }) }).then(() => undefined),
  snapshots: (id: number, limit = 200) => request<SnapshotRow[]>(`/api/products/${id}/snapshots?limit=${limit}`),
  testCheck: (url: string) => request<TestCheckResult>('/api/test-check', { method: 'POST', body: JSON.stringify({ url }) }),
  checkNow: (id: number) => request<SnapshotRow>(`/api/products/${id}/check`, { method: 'POST' }),
};
