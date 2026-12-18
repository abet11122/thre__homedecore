import type { CategorySlug } from '../site';

/**
 * Each room has its own wall colour. It paints the top of the room's page and of
 * every post in it, and marks the room in menus and lists.
 *
 * `text` is the colour that reads on that wall. Every pair is above 5:1.
 */
const INK = '#1b1d1a';
const WHITE = '#ffffff';

export const WALLS: Record<CategorySlug, { color: string; text: string }> = {
  'living-room': { color: '#b4472f', text: WHITE },
  bedroom: { color: '#33507a', text: WHITE },
  kitchen: { color: '#3f6b4f', text: WHITE },
  bathroom: { color: '#1f6f78', text: WHITE },
  entryway: { color: '#e3a72f', text: INK },
  'small-spaces': { color: '#6b3a5b', text: WHITE },
  'home-office': { color: '#27364a', text: WHITE },
  'diy-decor': { color: '#f07f5a', text: INK },
  outdoor: { color: '#5b6b2f', text: WHITE },
  seasonal: { color: '#8b1e2d', text: WHITE },
  renter: { color: '#b9a7dc', text: INK },
  'laundry-mudroom': { color: '#a9c7d8', text: INK },
  'dorm-college': { color: '#e88ba0', text: INK },
  'organization-storage': { color: '#856340', text: WHITE },
};

/** Inline style that sets --wall and --on-wall for an element and everything in it. */
export function wallStyle(slug: CategorySlug): string {
  const { color, text } = WALLS[slug];
  return `--wall:${color};--on-wall:${text}`;
}
