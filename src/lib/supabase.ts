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

export function db(): SupabaseClient {
  if (client) return client;
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new ApiError(503, 'Supabase is not configured: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.');
  }
  client = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return client;
}

export const isConfigured = () => Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);

export const IMAGE_BUCKET = 'pins';
