import type { AstroGlobal } from 'astro';

export const PAGE_SIZE = 40;

/** Let Vercel's CDN serve the page for a few minutes, then refresh in the background. */
export function cachePage(Astro: AstroGlobal, seconds = 300): void {
  Astro.response.headers.set(
    'Cache-Control',
    `public, max-age=0, s-maxage=${seconds}, stale-while-revalidate=86400`
  );
}

/** ?page=N, clamped to a positive integer. */
export function pageNumber(url: URL): number {
  const n = Number.parseInt(url.searchParams.get('page') ?? '1', 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 1000) : 1;
}
