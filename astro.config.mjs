// @ts-check
import { defineConfig, envField, fontProviders } from 'astro/config';
import vercel from '@astrojs/vercel';
import { SITE } from './src/site.ts';

// https://astro.build/config
export default defineConfig({
  // Overridable via SITE_URL env var (e.g. per-environment on Vercel);
  // otherwise falls back to the single source of truth in src/site.ts.
  site: process.env.SITE_URL || SITE.url,
  /*
    Static by default: the legal and about pages are prerendered. Pages that
    read pins from Supabase (home, /pin/*, /category/*, search, feeds, the
    sitemap) and the /api/* routes opt out with `export const prerender = false`
    and run as Vercel functions, cached at the CDN for a few minutes.
  */
  output: 'static',
  adapter: vercel({
    // Lets src/lib/images.ts request resized pin images from /_vercel/image.
    imagesConfig: {
      sizes: [320, 480, 640, 960, 1280],
      formats: ['image/avif', 'image/webp'],
      remotePatterns: [{ protocol: 'https', hostname: '**.supabase.co' }],
      minimumCacheTTL: 2678400,
    },
  }),
  trailingSlash: 'always',
  // Served from our own domain. Astro also builds a matched fallback, so text doesn't jump when they load.
  fonts: [
    {
      provider: fontProviders.local(),
      name: 'Bricolage Grotesque',
      cssVariable: '--font-display',
      fallbacks: ['Arial', 'sans-serif'],
      options: { variants: [{ src: ['./src/assets/fonts/bricolage-grotesque.woff2'], weight: '500 800', style: 'normal' }] },
    },
    {
      provider: fontProviders.local(),
      name: 'Instrument Sans',
      cssVariable: '--font-body',
      fallbacks: ['Arial', 'sans-serif'],
      options: { variants: [{ src: ['./src/assets/fonts/instrument-sans.woff2'], weight: '400 700', style: 'normal' }] },
    },
  ],
  /*
    Astro's origin check blocks cross-site form-encoded and body-less POST,
    PATCH and DELETE requests, which would also reject the AI agent: it calls
    /api/* from a server with a bearer token and no Origin. So the check is off
    here, and requests that rely on the /admin cookie are checked in
    src/lib/admin.ts (isSameOrigin) instead.
  */
  security: { checkOrigin: false },
  env: {
    schema: {
      SUPABASE_URL: envField.string({ context: 'server', access: 'secret', optional: true }),
      SUPABASE_SERVICE_ROLE_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      /** Shared secret the AI agent sends as `Authorization: Bearer <key>`. */
      PINS_API_KEY: envField.string({ context: 'server', access: 'secret', optional: true }),
      /** Password for /admin, 12+ characters. Without it, PINS_API_KEY is the password. */
      ADMIN_PASSWORD: envField.string({ context: 'server', access: 'secret', optional: true }),
    },
  },
  /*
    The old blog is gone. With the Vercel adapter these become real 301s in
    Vercel's routing config (not meta-refresh pages), sending old Pinterest and
    search traffic to the pin feed instead of a 404. Astro refuses a dynamic
    source with a static destination, so /post/* and /tag/* are handled by
    src/pages/post/[...slug].ts and src/pages/tag/[...slug].ts.
  */
  redirects: {
    '/tags': { status: 301, destination: '/' },
    '/saved': { status: 301, destination: '/' },
    '/sitemap-index.xml': { status: 301, destination: '/sitemap.xml' },
    '/sitemap-0.xml': { status: 301, destination: '/sitemap.xml' },
  },
  build: {
    inlineStylesheets: 'auto',
  },
  vite: { cacheDir: './.audit-vite-cache' },
});
