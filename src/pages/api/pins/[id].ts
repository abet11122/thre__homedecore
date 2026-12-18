import type { APIRoute } from 'astro';
import { deletePin, getPinById, updatePin, updatePinSchema } from '../../../lib/pins';
import { handle, isAuthorized, json, readJson, unauthorized } from '../../../lib/api';

export const prerender = false;

/** GET /api/pins/:id — one pin, drafts included. Needs the API key. */
export const GET: APIRoute = ({ request, params }) =>
  handle(async () => {
    if (!isAuthorized(request)) return unauthorized();
    const pin = await getPinById(params.id!);
    return pin ? json({ pin }) : json({ error: 'Not found.' }, 404);
  });

/** PATCH /api/pins/:id — change any field, e.g. publish a draft or add pinterest_url. */
export const PATCH: APIRoute = ({ request, params }) =>
  handle(async () => {
    if (!isAuthorized(request)) return unauthorized();
    const input = updatePinSchema.parse(await readJson(request));
    const pin = await updatePin(params.id!, input);
    return pin ? json({ pin }) : json({ error: 'Not found.' }, 404);
  });

/** DELETE /api/pins/:id — remove a pin permanently. */
export const DELETE: APIRoute = ({ request, params }) =>
  handle(async () => {
    if (!isAuthorized(request)) return unauthorized();
    return (await deletePin(params.id!)) ? new Response(null, { status: 204 }) : json({ error: 'Not found.' }, 404);
  });
