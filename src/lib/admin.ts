import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import type { AstroGlobal } from 'astro';
import { ADMIN_PASSWORD, PINS_API_KEY } from 'astro:env/server';

/**
 * Sign-in for /admin: one owner, one password, no user table.
 *
 * The session is a signed expiry date in an HttpOnly cookie. It is signed with
 * the password, so changing the password signs every browser out.
 */
const COOKIE = 'admin_session';
const SESSION_SECONDS = 7 * 24 * 60 * 60;
const MIN_PASSWORD = 12;

/** ADMIN_PASSWORD when set, otherwise the API key, so the panel works without extra setup. */
const password = () => ADMIN_PASSWORD?.trim() || PINS_API_KEY?.trim();

/** Why nobody can sign in yet, or undefined when sign-in is ready. */
export function signInProblem(): string | undefined {
  if (!password()) return 'Sign-in is off until ADMIN_PASSWORD or PINS_API_KEY is set on the server.';
  // There is no shared store to count failed attempts in, so length is the defence against guessing.
  if (ADMIN_PASSWORD?.trim() && password()!.length < MIN_PASSWORD) {
    return `Sign-in is off: ADMIN_PASSWORD must be at least ${MIN_PASSWORD} characters.`;
  }
  return undefined;
}

/** Constant-time comparison; hashing first makes the length irrelevant. */
export function sameSecret(a: string, b: string): boolean {
  const hash = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(hash(a), hash(b));
}

export async function checkPassword(attempt: string): Promise<boolean> {
  if (!signInProblem() && sameSecret(attempt.trim(), password()!)) return true;
  await new Promise((resolve) => setTimeout(resolve, 800));
  return false;
}

const sign = (expires: string) => createHmac('sha256', `admin-session:${password()}`).update(expires).digest('base64url');

export function startSession(Astro: AstroGlobal): void {
  const expires = String(Date.now() + SESSION_SECONDS * 1000);
  Astro.cookies.set(COOKIE, `${expires}.${sign(expires)}`, {
    httpOnly: true,
    secure: import.meta.env.PROD,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_SECONDS,
  });
}

export function endSession(Astro: AstroGlobal): void {
  Astro.cookies.delete(COOKIE, { path: '/' });
}

export function hasSession(request: Request): boolean {
  if (signInProblem()) return false;
  const value = (request.headers.get('cookie') ?? '').match(/(?:^|;\s*)admin_session=(\d+)\.([\w-]+)/);
  if (!value) return false;
  const [, expires, signature] = value;
  return Number(expires) > Date.now() && sameSecret(signature, sign(expires));
}

/**
 * True when the browser says this request came from our own pages. Astro's own
 * origin check is off for the AI agent, so anything that trusts the cookie and
 * changes data has to ask this first.
 */
export function isSameOrigin(request: Request): boolean {
  const site = request.headers.get('sec-fetch-site');
  if (site) return site === 'same-origin';
  const origin = request.headers.get('origin');
  return Boolean(origin && URL.canParse(origin) && new URL(origin).host === request.headers.get('host'));
}

/** Keep admin pages out of caches, search results and other sites' frames. */
export function adminHeaders(Astro: AstroGlobal): void {
  const headers = Astro.response.headers;
  headers.set('Cache-Control', 'private, no-store');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Referrer-Policy', 'same-origin');
}
