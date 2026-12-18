/** @type {import('tailwindcss').Config} */

/*
  Fluid type.

  Every display size interpolates between a 20rem and a 90rem viewport, so a
  headline grows with the page instead of snapping at three breakpoints. The
  clamp keeps both ends fixed — no headline is ever smaller than its min or
  larger than its max, whatever the viewport does.
*/
const fluid = (min, max, minVw = 20, maxVw = 90) => {
  const slope = (max - min) / (maxVw - minVw);
  const intercept = min - slope * minVw;
  return `clamp(${min}rem, ${intercept.toFixed(4)}rem + ${(slope * 100).toFixed(4)}vw, ${max}rem)`;
};

export default {
  content: ['./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}'],
  theme: {
    extend: {
      /*
        White page, near-black text, one green for links and buttons. Colour comes
        from the rooms, see src/lib/walls.ts. The names are kept from the earlier
        palette because pages use them as utilities (text-ink-60, bg-sand, …).
      */
      colors: {
        paper: '#ffffff',
        sand: '#f4f4f1',
        rule: '#dfe0da',
        ink: { DEFAULT: '#1b1d1a', 80: '#2b2e29', 60: '#474b45', 40: '#5d625b', 20: '#8b9088' },
        clay: { DEFAULT: '#1f5c45', deep: '#174635', soft: '#e3ede6' },
        sage: { DEFAULT: '#7c8a72', soft: '#e8ebe3' },
      },
      fontFamily: {
        display: ['var(--font-display)'],
        body: ['var(--font-body)'],
      },
      /* Large type is set tighter than small type. */
      fontSize: {
        eyebrow: ['0.6875rem', { lineHeight: '1', letterSpacing: '0.16em' }],
        'display-1': [fluid(2.25, 3.75), { lineHeight: '1.04', letterSpacing: '-0.028em' }],
        'display-2': [fluid(2, 3.25), { lineHeight: '1.08', letterSpacing: '-0.024em' }],
        'display-3': [fluid(1.75, 2.375), { lineHeight: '1.12', letterSpacing: '-0.02em' }],
        'display-4': [fluid(1.5, 1.875), { lineHeight: '1.18', letterSpacing: '-0.015em' }],
        'title-lg': ['1.375rem', { lineHeight: '1.2', letterSpacing: '-0.011em' }],
        title: ['1.1875rem', { lineHeight: '1.28', letterSpacing: '-0.006em' }],
        'title-sm': ['1.0625rem', { lineHeight: '1.35', letterSpacing: '-0.003em' }],
        lead: [fluid(1.0625, 1.1875), { lineHeight: '1.6', letterSpacing: '-0.005em' }],
      },
      maxWidth: {
        reading: '43rem',
      },
      letterSpacing: {
        display: '-0.02em',
      },
      /*
        Mixed from the ink colour rather than Tailwind's blue-black.
      */
      boxShadow: {
        raise: '0 1px 2px rgb(27 29 26 / 0.04), 0 4px 12px -4px rgb(27 29 26 / 0.08)',
        panel: '0 2px 4px rgb(27 29 26 / 0.04), 0 12px 32px -12px rgb(27 29 26 / 0.16)',
        masthead: '0 1px 0 rgb(27 29 26 / 0.06), 0 8px 24px -16px rgb(27 29 26 / 0.24)',
      },
      transitionDuration: {
        250: '250ms',
      },
      transitionTimingFunction: {
        editorial: 'cubic-bezier(0.2, 0, 0.2, 1)',
      },
    },
  },
  plugins: [require('@tailwindcss/typography')],
};
