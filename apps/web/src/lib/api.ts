/**
 * Client HTTP de l'API Xellou Sam.
 * - Jeton d'accès gardé en mémoire uniquement (jamais dans localStorage : protège contre le vol par script).
 * - Session renouvelée automatiquement via le cookie httpOnly (une seule requête de renouvellement à la fois).
 * - Erreurs au format problem+json converties en ApiError.
 */
const BASE = '/api/v1';
const CSRF = { 'x-xellou-csrf': '1' };

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryAfterSeconds?: number,
    readonly attemptsLeft?: number,
    /** Erreurs par champ (validation). */
    readonly errors?: { field: string; message: string }[],
  ) {
    super(message);
  }
}

export interface Me {
  id: string;
  fullName: string;
  role:
    'super_admin' | 'support' | 'finance' | 'iot_technician' | 'breeder_owner' | 'breeder_member';
  language: string;
  phone: string | null;
  email: string | null;
  mfaEnabled: boolean;
  farms: { id: string; name: string; region: string }[];
}

export interface SessionResponse {
  accessToken: string;
  expiresIn: number;
  user: Me;
}

let accessToken: string | null = null;
let refreshing: Promise<SessionResponse | null> | null = null;
let onSessionLost: (() => void) | null = null;

export function setAccessToken(token: string | null) {
  accessToken = token;
}

/** Jeton courant, pour le canal temps réel (jamais stocké ailleurs qu'en mémoire). */
export function getAccessToken(): string | null {
  return accessToken;
}

/** Appelé quand la session ne peut plus être renouvelée (déconnexion forcée). */
export function setSessionLostHandler(fn: (() => void) | null) {
  onSessionLost = fn;
}

async function toError(res: Response): Promise<ApiError> {
  let body: Record<string, unknown> = {};
  try {
    body = (await res.json()) as Record<string, unknown>;
  } catch {
    /* corps vide ou non JSON */
  }
  return new ApiError(
    res.status,
    typeof body.code === 'string' ? body.code : 'http_error',
    typeof body.detail === 'string' ? body.detail : res.statusText,
    typeof body.retryAfterSeconds === 'number' ? body.retryAfterSeconds : undefined,
    typeof body.attemptsLeft === 'number' ? body.attemptsLeft : undefined,
    Array.isArray(body.errors) ? (body.errors as { field: string; message: string }[]) : undefined,
  );
}

/** Renouvelle la session à partir du cookie. Retourne null si elle a expiré. */
export function refreshSession(): Promise<SessionResponse | null> {
  refreshing ??= (async () => {
    try {
      const res = await fetch(`${BASE}/auth/refresh`, {
        method: 'POST',
        headers: CSRF,
        credentials: 'same-origin',
      });
      if (!res.ok) {
        accessToken = null;
        return null;
      }
      const data = (await res.json()) as SessionResponse;
      accessToken = data.accessToken;
      return data;
    } catch {
      return null;
    } finally {
      refreshing = null;
    }
  })();
  return refreshing;
}

interface Options {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** Objet envoyé en JSON, ou FormData pour un fichier (photo). */
  body?: unknown;
  /** « blob » pour lire une image. */
  as?: 'json' | 'blob';
  /** false pour les routes publiques (connexion). */
  auth?: boolean;
  headers?: Record<string, string>;
}

export async function api<T>(
  path: string,
  { method = 'GET', body, auth = true, headers = {}, as = 'json' }: Options = {},
): Promise<T> {
  const isForm = body instanceof FormData;
  const send = () =>
    fetch(`${BASE}${path}`, {
      method,
      credentials: 'same-origin',
      headers: {
        ...(body !== undefined && !isForm ? { 'Content-Type': 'application/json' } : {}),
        ...(auth && accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
    });

  let res = await send();
  if (res.status === 401 && auth) {
    const renewed = await refreshSession();
    if (!renewed) {
      onSessionLost?.();
      throw await toError(res);
    }
    res = await send();
  }
  if (!res.ok) throw await toError(res);
  if (res.status === 204) return undefined as T;
  if (as === 'blob') return (await res.blob()) as T;
  return (await res.json()) as T;
}

export async function logoutRequest(): Promise<void> {
  await fetch(`${BASE}/auth/logout`, {
    method: 'POST',
    headers: CSRF,
    credentials: 'same-origin',
  }).catch(() => undefined);
  accessToken = null;
}
