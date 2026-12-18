import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } from 'astro:env/server';
import { ApiError } from './errors';

/**
 * Server-only Supabase client.
 *
 * Uses the service-role key, which bypasses row level security, so this module
 * must never be imported into client-side code. Astro keeps `astro:env/server`
 * secrets out of the browser bundle and fails the build if that happens.
 */
let client: SupabaseClient | undefined;

/** Values pasted into a dashboard often bring spaces, quotes or the `NAME=` with them. */
function clean(value: string | undefined): string {
  return (value ?? '')
    .trim()
    .replace(/^[A-Z_]+\s*=\s*/, '')
    .replace(/^["']|["']$/g, '')
    .trim();
}

// The dashboard also shows the URL with the REST path on the end; the client adds its own.
const url = clean(SUPABASE_URL).replace(/\/+(rest\/v1\/*)?$/, '');
const key = clean(SUPABASE_SERVICE_ROLE_KEY);

export function db(): SupabaseClient {
  if (client) return client;
  if (!url || !key) {
    throw new ApiError(503, 'Supabase is not configured: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }
  client = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

export const isConfigured = () => Boolean(url && key);

export const IMAGE_BUCKET = 'pins';

/**
 * Why the database is not working, in words the site owner can act on, or
 * undefined when it is fine. Only shown inside /admin after signing in; the
 * values themselves are never included.
 */
export async function connectionProblem(): Promise<string | undefined> {
  if (!url) return 'SUPABASE_URL is empty. Add it in Vercel, then redeploy.';
  if (!key) return 'SUPABASE_SERVICE_ROLE_KEY is empty. Add it in Vercel, then redeploy.';
  const host = URL.canParse(url) ? new URL(url).host : '';
  if (!host || host === 'supabase.com') {
    return 'SUPABASE_URL is not a project address. It should look like https://abcdefgh.supabase.co.';
  }
  if (key.startsWith('sb_publishable_')) {
    return 'SUPABASE_SERVICE_ROLE_KEY holds the publishable key. Use the secret key, which starts with sb_secret_.';
  }

  const message = await Promise.resolve(db().from('pins').select('id').limit(1)).then(
    ({ error }) => error?.message,
    (err: unknown) => String(err)
  );
  if (!message) return undefined;
  if (/invalid api key|jwt/i.test(message)) {
    return `Supabase refused SUPABASE_SERVICE_ROLE_KEY. It must be the secret key (sb_secret_…) of the same project as SUPABASE_URL, which is ${host}.`;
  }
  if (/fetch failed/i.test(message)) return `Nothing answers at ${host}. Check SUPABASE_URL.`;
  if (/schema cache|does not exist/i.test(message)) {
    return `The project at ${host} has no pins table. Run supabase/schema.sql in its SQL Editor, or check that SUPABASE_URL is the right project.`;
  }
  return `Supabase answered: ${message}`;
}
