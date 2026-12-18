// In-memory session credentials (never stored in localStorage or sessionStorage)
let userBearerToken: string | null = null;
let userCsrfToken: string | null = null;
let adminBearerToken: string | null = null;
let adminCsrfToken: string | null = null;

export function setUserSessionMemory(token: string | null, csrf: string | null): void {
  userBearerToken = token;
  userCsrfToken = csrf;
}

export function setAdminSessionMemory(token: string | null, csrf: string | null): void {
  adminBearerToken = token;
  adminCsrfToken = csrf;
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function request<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: unknown;
    scope?: 'public' | 'user' | 'admin';
  } = {},
): Promise<T> {
  const { method = 'GET', body, scope = 'user' } = options;
  const headers: Record<string, string> = {};

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  if (scope === 'user') {
    if (userBearerToken) headers['Authorization'] = `Bearer ${userBearerToken}`;
    if (userCsrfToken && method !== 'GET') headers['X-CSRF-Token'] = userCsrfToken;
  } else if (scope === 'admin') {
    if (adminBearerToken) headers['Authorization'] = `Bearer ${adminBearerToken}`;
    if (adminCsrfToken && method !== 'GET') headers['X-CSRF-Token'] = adminCsrfToken;
  }

  const res = await fetch(path, {
    method,
    headers,
    credentials: 'include',
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const fallback =
      res.status === 404 && path.startsWith('/api/')
        ? 'Backend API not reachable (404). Make sure Node server.ts (or cPanel /api/*.php + .htaccess) is running.'
        : `Request failed (${res.status})`;
    throw new ApiError(data?.error || fallback, res.status, data?.code);
  }
  return data as T;
}

export const api = {
  get: <T>(path: string, scope: 'public' | 'user' | 'admin' = 'user') =>
    request<T>(path, { method: 'GET', scope }),
  post: <T>(path: string, body: unknown, scope: 'public' | 'user' | 'admin' = 'user') =>
    request<T>(path, { method: 'POST', body, scope }),
};

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value || 0));
}

export function formatPrice(value: number): string {
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: value < 10 ? 4 : 2,
  }).format(Number(value || 0));
}
