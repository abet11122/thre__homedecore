/**
 * Responsive URLs for pin images through Vercel's image optimizer.
 *
 * Originals from an AI image generator are often 1-3 MB PNGs. A feed of 40 of
 * them is the slowest thing on the site, so in production each card asks
 * /_vercel/image for a resized WebP/AVIF at the width it is displayed at.
 * Only images in Supabase Storage are allowed through (see imagesConfig in
 * astro.config.mjs); anything else, and everything in `astro dev`, uses the
 * original URL unchanged.
 */

/** Must match imagesConfig.sizes in astro.config.mjs. */
export const IMAGE_WIDTHS = [320, 480, 640, 960, 1280] as const;

function optimizable(src: string): boolean {
  if (import.meta.env.DEV) return false;
  try {
    const url = new URL(src);
    return url.protocol === 'https:' && url.hostname.endsWith('.supabase.co');
  } catch {
    return false;
  }
}

export function imageUrl(src: string, width: (typeof IMAGE_WIDTHS)[number]): string {
  return optimizable(src) ? `/_vercel/image?url=${encodeURIComponent(src)}&w=${width}&q=75` : src;
}

export function imageSrcset(src: string): string | undefined {
  if (!optimizable(src)) return undefined;
  return IMAGE_WIDTHS.map((w) => `${imageUrl(src, w)} ${w}w`).join(', ');
}
