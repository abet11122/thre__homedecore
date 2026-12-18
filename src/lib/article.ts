/**
 * The article format, shared by the post page, the API and the /admin editor.
 *
 * A small, safe part of Markdown, stored in the `content` column:
 *
 *   ## A heading
 *   A paragraph with **bold** and a [link](/category/kitchen/).
 *   - a list item        1. a numbered item
 *   ![What the photo shows](https://…/photo.jpg "1600x1067")
 *
 * The quoted part of a photo is its pixel size, which the server fills in.
 * Anything else, HTML included, is shown as plain text.
 */

export interface Photo {
  url: string;
  alt: string;
  width: number | null;
  height: number | null;
}

export type Segment =
  | { type: 'heading'; text: string }
  | { type: 'photo'; photo: Photo }
  /** Paragraphs and lists, exactly as written. */
  | { type: 'text'; text: string };

export const MAX_ARTICLE_PHOTOS = 30;

const PHOTO = /^!\[([^\]]*)\]\((\S+?)(?:\s+"([^"]*)")?\)$/;
const HEADING = /^#{1,2}\s+(.+?)\s*#*$/;

const isWebUrl = (url: string) => URL.canParse(url) && /^https?:$/.test(new URL(url).protocol);

/** Cut an article into headings, photos and the text between them. */
export function splitArticle(content: string | null | undefined): Segment[] {
  const segments: Segment[] = [];
  let lines: string[] = [];
  const closeText = () => {
    const text = lines.join('\n').trim();
    if (text) segments.push({ type: 'text', text });
    lines = [];
  };

  for (const line of (content ?? '').split(/\r?\n/)) {
    const photo = PHOTO.exec(line.trim());
    const heading = HEADING.exec(line.trim());
    if (photo && isWebUrl(photo[2])) {
      closeText();
      const [, alt, url, title = ''] = photo;
      const size = /^(\d{1,5})x(\d{1,5})$/.exec(title);
      segments.push({
        type: 'photo',
        photo: { url, alt: alt.trim(), width: size ? Number(size[1]) : null, height: size ? Number(size[2]) : null },
      });
    } else if (heading) {
      closeText();
      segments.push({ type: 'heading', text: heading[1] });
    } else {
      lines.push(line);
    }
  }
  closeText();
  return segments;
}

/** The reverse of splitArticle. */
export function joinArticle(segments: Segment[]): string {
  return segments
    .map((segment) => {
      if (segment.type === 'heading') return `## ${segment.text.replace(/\s+/g, ' ').trim()}`;
      if (segment.type === 'text') return segment.text.trim();
      const { url, alt, width, height } = segment.photo;
      const label = alt.replace(/[[\]\s]+/g, ' ').trim();
      return `![${label}](${url}${width && height ? ` "${width}x${height}"` : ''})`;
    })
    .join('\n\n');
}

/* ------------------------------------------------------------------
   For display
------------------------------------------------------------------- */

export type Block =
  | { type: 'heading'; level: 2 | 3; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  /** One photo, or several that were placed next to each other. */
  | { type: 'photos'; photos: Photo[] };

export function articleBlocks(content: string | null | undefined): Block[] {
  const blocks: Block[] = [];
  for (const segment of splitArticle(content)) {
    if (segment.type === 'heading') blocks.push({ type: 'heading', level: 2, text: segment.text });
    else if (segment.type === 'text') blocks.push(...textBlocks(segment.text));
    else {
      const last = blocks.at(-1);
      if (last?.type === 'photos') last.photos.push(segment.photo);
      else blocks.push({ type: 'photos', photos: [segment.photo] });
    }
  }
  return blocks;
}

function textBlocks(text: string): Block[] {
  const blocks: Block[] = [];
  /** The paragraph or list that the next line may continue. */
  let open: Block | undefined;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const item = /^(?:[-*•]|(\d{1,3})[.)])\s+(.+)$/.exec(line);
    const subheading = /^#{3,6}\s+(.+?)\s*#*$/.exec(line);
    if (!line) {
      open = undefined;
    } else if (subheading) {
      blocks.push({ type: 'heading', level: 3, text: subheading[1] });
      open = undefined;
    } else if (item) {
      const ordered = item[1] !== undefined;
      const last = blocks.at(-1);
      // Lists often have empty lines between items, so look past a closed one.
      if (last?.type === 'list' && last.ordered === ordered) last.items.push(item[2]);
      else blocks.push({ type: 'list', ordered, items: [item[2]] });
      open = blocks.at(-1);
    } else if (open?.type === 'paragraph') {
      open.text += ` ${line}`;
    } else if (open?.type === 'list') {
      open.items[open.items.length - 1] += ` ${line}`;
    } else {
      open = { type: 'paragraph', text: line };
      blocks.push(open);
    }
  }
  return blocks;
}

export interface Inline {
  text: string;
  bold?: boolean;
  href?: string;
}

/** Split a line into plain, bold and linked parts. Unsafe links stay plain text. */
export function inline(text: string): Inline[] {
  const parts: Inline[] = [];
  let from = 0;
  for (const match of text.matchAll(/\*\*(.+?)\*\*|\[([^\]]+)\]\(([^)\s]+)\)/g)) {
    const [whole, bold, label, href] = match;
    if (href && !isSafeHref(href)) continue;
    if (match.index > from) parts.push({ text: text.slice(from, match.index) });
    parts.push(bold ? { text: bold, bold: true } : { text: label, href });
    from = match.index + whole.length;
  }
  if (from < text.length) parts.push({ text: text.slice(from) });
  return parts;
}

const isSafeHref = (href: string) => /^\/(?![/\\])/.test(href) || isWebUrl(href);

/* ------------------------------------------------------------------
   Facts about an article
------------------------------------------------------------------- */

export function articlePhotos(content: string | null | undefined): Photo[] {
  return splitArticle(content).flatMap((s) => (s.type === 'photo' ? [s.photo] : []));
}

/** The words only, without photos and their addresses. */
export function articleText(content: string | null | undefined): string {
  return splitArticle(content).flatMap((s) => (s.type === 'photo' ? [] : [s.text])).join('\n\n');
}

export const countWords = (text: string) => text.split(/\s+/).filter(Boolean).length;

/**
 * Enough writing for search engines to list the page. The `indexable` column in
 * supabase/schema.sql has the same limits but also counts photo addresses as
 * text, so everything that decides about search uses this function.
 */
export function isLongEnough(post: { description: string; content: string | null }): boolean {
  return post.description.trim().length >= 120 || articleText(post.content).length >= 150;
}
