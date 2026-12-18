import type { APIRoute } from 'astro';

export const prerender = false;

/** The old blog was removed; send its URLs to the pin feed with a permanent redirect. */
export const GET: APIRoute = () =>
  new Response(null, { status: 301, headers: { Location: '/', 'Cache-Control': 'public, max-age=86400' } });
