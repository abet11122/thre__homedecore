import type { APIContext } from 'astro';
import { SITE, CATEGORIES } from '../site';
import { sitemapPins, categoryCounts } from '../lib/pins';

export const prerender = false;

const STATIC_PAGES = ['/', '/about/', '/contact/', '/privacy-policy/', '/disclosure/', '/disclaimer/', '/terms-and-conditions/', '/tools/storage-fit-checker/'];

/** /sitemap.xml — static pages, boards that have pins, and every published pin. */
export async function GET(context: APIContext) {
  const origin = (context.site ?? new URL(SITE.url)).origin;
  const [pins, counts] = await Promise.all([sitemapPins(), categoryCounts()]);

  type Entry = { loc: string; lastmod?: string; image?: string };
  const entries: Entry[] = [
    ...STATIC_PAGES.map((path) => ({ loc: origin + path })),
    { loc: `${origin}/author/${SITE.authorSlug}/` },
    ...CATEGORIES.filter((c) => counts.get(c.slug)).map((c) => ({ loc: `${origin}/category/${c.slug}/` })),
    // Image entries help Google Images, which matters for a visual pin site.
    ...pins.map((p) => ({ loc: `${origin}/pin/${p.slug}/`, lastmod: p.updated_at, image: p.image_url })),
  ];

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...entries.map(
      (e) =>
        `<url><loc>${escapeXml(e.loc)}</loc>` +
        (e.lastmod ? `<lastmod>${new Date(e.lastmod).toISOString()}</lastmod>` : '') +
        (e.image ? `<image:image><image:loc>${escapeXml(e.image)}</image:loc></image:image>` : '') +
        '</url>'
    ),
    '</urlset>',
  ].join('\n');

  return new Response(xml, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=3600' },
  });
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}
