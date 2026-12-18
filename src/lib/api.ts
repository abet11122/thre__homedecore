import { PINS_API_KEY } from 'astro:env/server';
import { hasSession, isSameOrigin, sameSecret } from './admin';
import { ApiError } from './errors';

/** True for the AI agent (API key) and for the owner signed in at /admin (cookie). */
export function isAuthorized(request: Request): boolean {
  return hasApiKey(request) || isOwner(request);
}

function isOwner(request: Request): boolean {
  return hasSession(request) && (request.method === 'GET' || isSameOrigin(request));
}

/** The request carries `Authorization: Bearer <PINS_API_KEY>`. */
function hasApiKey(request: Request): boolean {
  if (!PINS_API_KEY) return false;
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  return Boolean(token) && sameSecret(token, PINS_API_KEY);
}

export function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

export const unauthorized = () =>
  json({ error: 'Unauthorized. Send Authorization: Bearer <PINS_API_KEY>.' }, 401, {
    'WWW-Authenticate': 'Bearer',
  });

export async function readJson(request: Request): Promise<unknown> {
  if (!(request.headers.get('content-type') ?? '').includes('application/json')) {
    throw new ApiError(415, 'Send Content-Type: application/json.');
  }
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, 'Body is not valid JSON.');
  }
}

/** Turn thrown errors into JSON responses without leaking stack traces. */
export async function handle(fn: () => Promise<Response>): Promise<Response> {
  try {
    return await fn();
  } catch (err) {
    if (err instanceof ApiError) return json({ error: err.message }, err.status);
    if (err && typeof err === 'object' && 'issues' in err) {
      return json({ error: 'Invalid input.', issues: (err as { issues: unknown }).issues }, 422);
    }
    console.error(err);
    return json({ error: 'Server error.' }, 500);
  }
}
