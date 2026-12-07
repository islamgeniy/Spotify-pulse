export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  SPOTIFY_CLIENT_ID?: string;
  SPOTIFY_CLIENT_SECRET?: string;
  SESSION_SECRET?: string;
  ALLOWED_SPOTIFY_USER_ID?: string;
}

const SESSION_COOKIE = 'pulse_session';
const OAUTH_STATE_COOKIE = 'pulse_oauth_state';
const SESSION_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 days

let ephemeralDevSecret: string | null = null;
let warnedWeakSecret = false;

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array<ArrayBuffer> {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function getEphemeralSecret(): string {
  if (!ephemeralDevSecret) {
    const bytes = new Uint8Array(32);
    crypto.getRandomValues(bytes);
    ephemeralDevSecret = toBase64Url(bytes);
  }
  return ephemeralDevSecret;
}

async function getSigningKey(env: Env): Promise<CryptoKey> {
  let secret: string;
  if (env.SESSION_SECRET && env.SESSION_SECRET.trim().length >= 12) {
    secret = env.SESSION_SECRET;
  } else {
    if (!warnedWeakSecret) {
      warnedWeakSecret = true;
      console.warn(
        '[Pulse Auth] SESSION_SECRET is unset or shorter than 12 characters. Set a strong SESSION_SECRET via .dev.vars or `wrangler secret put SESSION_SECRET`.'
      );
    }
    const hasRealClientSecret =
      env.SPOTIFY_CLIENT_SECRET &&
      env.SPOTIFY_CLIENT_SECRET.length >= 12 &&
      env.SPOTIFY_CLIENT_SECRET !== 'your_spotify_client_secret_here';
    secret = hasRealClientSecret
      ? `pulse-fallback-hmac:${env.SPOTIFY_CLIENT_SECRET}`
      : `pulse-ephemeral:${getEphemeralSecret()}`;
  }

  const enc = new TextEncoder();
  return crypto.subtle.importKey(
    'raw',
    enc.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify']
  );
}

export async function signPayload(payload: Record<string, unknown>, env: Env): Promise<string> {
  const enc = new TextEncoder();
  const body = toBase64Url(enc.encode(JSON.stringify(payload)));
  const key = await getSigningKey(env);
  const sigBuf = await crypto.subtle.sign('HMAC', key, enc.encode(body));
  const sig = toBase64Url(new Uint8Array(sigBuf));
  return `${body}.${sig}`;
}

export async function verifyPayload<T extends Record<string, unknown>>(
  token: string | null | undefined,
  env: Env
): Promise<T | null> {
  if (!token || !token.includes('.')) return null;
  const [body, sig] = token.split('.', 2);
  if (!body || !sig) return null;
  try {
    const key = await getSigningKey(env);
    const enc = new TextEncoder();
    const ok = await crypto.subtle.verify('HMAC', key, fromBase64Url(sig), enc.encode(body));
    if (!ok) return null;
    const decoded = JSON.parse(new TextDecoder().decode(fromBase64Url(body))) as T;
    if (typeof decoded.exp === 'number' && decoded.exp < Date.now()) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  if (!cookieHeader) return {};
  const out: Record<string, string> = {};
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function serializeCookie(
  name: string,
  value: string,
  opts: { maxAgeSec: number; secure: boolean; path?: string }
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${opts.path || '/'}`,
    `Max-Age=${opts.maxAgeSec}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (opts.secure) parts.push('Secure');
  return parts.join('; ');
}

export async function createSessionCookie(
  spotifyUserId: string,
  isHttps: boolean,
  env: Env
): Promise<string> {
  const token = await signPayload(
    { uid: spotifyUserId, exp: Date.now() + SESSION_TTL_MS },
    env
  );
  return serializeCookie(SESSION_COOKIE, token, {
    maxAgeSec: Math.floor(SESSION_TTL_MS / 1000),
    secure: isHttps,
  });
}

export function clearSessionCookie(isHttps: boolean): string {
  return serializeCookie(SESSION_COOKIE, '', { maxAgeSec: 0, secure: isHttps });
}

export async function createOAuthStateCookie(
  nonce: string,
  isHttps: boolean,
  env: Env
): Promise<string> {
  const token = await signPayload({ nonce, exp: Date.now() + 10 * 60 * 1000 }, env);
  return serializeCookie(OAUTH_STATE_COOKIE, token, {
    maxAgeSec: 600,
    secure: isHttps,
  });
}

export function clearOAuthStateCookie(isHttps: boolean): string {
  return serializeCookie(OAUTH_STATE_COOKIE, '', { maxAgeSec: 0, secure: isHttps });
}

export async function verifyOAuthState(
  request: Request,
  queryState: string | null,
  env: Env
): Promise<boolean> {
  if (!queryState) return false;
  const cookies = parseCookies(request.headers.get('Cookie'));
  const stateToken = cookies[OAUTH_STATE_COOKIE];
  const parsed = await verifyPayload<{ nonce: string; exp: number }>(stateToken, env);
  return Boolean(parsed && parsed.nonce === queryState);
}

export async function getAuthenticatedUserId(request: Request, env: Env): Promise<string | null> {
  const cookies = parseCookies(request.headers.get('Cookie'));
  const sessionToken = cookies[SESSION_COOKIE];
  const parsed = await verifyPayload<{ uid: string; exp: number }>(sessionToken, env);
  return parsed?.uid ?? null;
}

export function isLoopbackRequest(request: Request): boolean {
  const host = new URL(request.url).hostname;
  return host === '127.0.0.1' || host === 'localhost' || host === '[::1]';
}

export function getCanonicalOrigin(request: Request): string {
  const url = new URL(request.url);
  // Spotify 2025/2026 rule: localhost is banned; rewrite local origin to 127.0.0.1
  if (url.hostname === 'localhost') {
    url.hostname = '127.0.0.1';
  }
  return url.origin;
}

function normalizeOriginForComparison(rawOrigin: string): string | null {
  try {
    const u = new URL(rawOrigin);
    if (u.hostname === 'localhost') u.hostname = '127.0.0.1';
    return u.origin;
  } catch {
    return null;
  }
}

/**
 * CSRF defense-in-depth for state-changing POST endpoints.
 */
export function isSameOriginMutation(request: Request): boolean {
  const secFetchSite = request.headers.get('Sec-Fetch-Site');
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return false;
  }

  const expected = getCanonicalOrigin(request);
  const originHeader = request.headers.get('Origin');
  if (originHeader) {
    return normalizeOriginForComparison(originHeader) === expected;
  }

  const refererHeader = request.headers.get('Referer');
  if (refererHeader) {
    return normalizeOriginForComparison(refererHeader) === expected;
  }

  return true;
}

export function randomNonce(): string {
  const bytes = new Uint8Array(18);
  crypto.getRandomValues(bytes);
  return toBase64Url(bytes);
}
