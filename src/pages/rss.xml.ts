import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE, categoryName } from '../site';
import { listPins } from '../lib/pins';

export const prerender = false;

/** Latest 100 pins at /rss.xml. Pinterest's RSS auto-publish can read this feed. */
export async function GET(context: APIContext) {
  const { pins } = await listPins({ limit: 100 });
  const response = await rss({
    title: `${SITE.name} — ${SITE.tagline}`,
    description: SITE.description,
    site: context.site ?? SITE.url,
    items: pins.map((pin) => ({
      title: pin.title,
      description: pin.description,
      pubDate: new Date(pin.published_at ?? pin.created_at),
      link: `/pin/${pin.slug}/`,
      categories: [categoryName(pin.category), ...pin.tags],
      author: SITE.author,
      enclosure: { url: pin.image_url, length: 0, type: guessMime(pin.image_url) },
    })),
    customData: `<language>${SITE.lang}-us</language>`,
  });
  response.headers.set('Cache-Control', 'public, max-age=0, s-maxage=600');
  return response;
}

function guessMime(url: string): string {
  const ext = new URL(url).pathname.split('.').pop()?.toLowerCase();
  return ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : ext === 'avif' ? 'image/avif' : 'image/jpeg';
}
