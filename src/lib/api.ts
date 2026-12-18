import { timingSafeEqual, createHash } from 'node:crypto';
import { PINS_API_KEY } from 'astro:env/server';
import { ApiError } from './errors';

/** True when the request carries `Authorization: Bearer <PINS_API_KEY>`. */
export function isAuthorized(request: Request): boolean {
  if (!PINS_API_KEY) return false;
  const header = request.headers.get('authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (!token) return false;
  // Hash both sides so the comparison is constant-time regardless of length.
  const a = createHash('sha256').update(token).digest();
  const b = createHash('sha256').update(PINS_API_KEY).digest();
  return timingSafeEqual(a, b);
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
