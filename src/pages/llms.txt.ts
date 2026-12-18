import type { APIContext } from 'astro';
import { SITE, CATEGORIES } from '../site';
import { categoryCounts } from '../lib/pins';

export const prerender = false;

/** /llms.txt — a plain-text map of the site for AI answer engines. */
export async function GET(context: APIContext) {
  const origin = (context.site ?? new URL(SITE.url)).origin;
  const url = (path: string) => new URL(path, origin).href;
  const counts = await categoryCounts();

  const lines = [
    `# ${SITE.name}`,
    '',
    `> ${SITE.description}`,
    '',
    '## Boards',
    '',
    ...CATEGORIES.filter((c) => counts.get(c.slug)).map(
      (c) => `- [${c.name}](${url(`/category/${c.slug}/`)}): ${counts.get(c.slug)} ideas. ${c.blurb}`
    ),
    '',
    '## About',
    '',
    `- [About ${SITE.name}](${url('/about/')})`,
    `- [${SITE.author}](${url(`/author/${SITE.authorSlug}/`)})`,
    `- [Disclosure](${url('/disclosure/')}): affiliate and advertising policy`,
    `- [Latest ideas feed](${url('/rss.xml')})`,
    '',
  ];

  return new Response(lines.join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=0, s-maxage=3600' },
  });
}
