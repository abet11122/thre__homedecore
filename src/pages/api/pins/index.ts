import type { APIRoute } from 'astro';
import { createPin, createPinSchema, listPins } from '../../../lib/pins';
import { db } from '../../../lib/supabase';
import { handle, isAuthorized, json, readJson, unauthorized } from '../../../lib/api';

export const prerender = false;

/**
 * GET /api/pins — list pins, newest first.
 *   ?category=bedroom  ?tag=boho  ?q=green+kitchen  ?limit=30  ?offset=0
 *   ?drafts=1 includes drafts, and needs the API key.
 */
export const GET: APIRoute = ({ request, url }) =>
  handle(async () => {
    const p = url.searchParams;
    const includeDrafts = p.get('drafts') === '1';
    if (includeDrafts && !isAuthorized(request)) return unauthorized();

    db(); // 503 when Supabase is not connected, instead of an empty list.
    const limit = Number(p.get('limit') ?? 30);
    const offset = Number(p.get('offset') ?? 0);
    const result = await listPins({
      category: p.get('category') ?? undefined,
      tag: p.get('tag') ?? undefined,
      q: p.get('q')?.trim() || undefined,
      limit: Number.isFinite(limit) ? limit : 30,
      offset: Number.isFinite(offset) ? offset : 0,
      includeDrafts,
    });
    return json(result, 200, includeDrafts ? {} : { 'Cache-Control': 'public, s-maxage=60' });
  });

/** POST /api/pins — create a pin. Needs the API key. */
export const POST: APIRoute = ({ request }) =>
  handle(async () => {
    if (!isAuthorized(request)) return unauthorized();
    const input = createPinSchema.parse(await readJson(request));
    const pin = await createPin(input);
    return json({ pin, url: new URL(`/pin/${pin.slug}/`, request.url).href }, 201);
  });
