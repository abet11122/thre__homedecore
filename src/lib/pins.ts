import { z } from 'astro/zod';
import { imageMetadata } from 'astro/assets/utils';
import { CATEGORIES, type CategorySlug } from '../site';
import { db, isConfigured, IMAGE_BUCKET } from './supabase';
import { ApiError } from './errors';
import { articlePhotos, isLongEnough, joinArticle, splitArticle, MAX_ARTICLE_PHOTOS } from './article';

export { ApiError };

export const CATEGORY_SLUGS = CATEGORIES.map((c) => c.slug) as [CategorySlug, ...CategorySlug[]];

export interface Pin {
  id: string;
  slug: string;
  title: string;
  description: string;
  content: string | null;
  image_url: string;
  image_alt: string | null;
  image_width: number | null;
  image_height: number | null;
  link: string | null;
  category: CategorySlug;
  tags: string[];
  status: 'draft' | 'published';
  pinterest_url: string | null;
  source: string;
  published_at: string | null;
  created_at: string;
  updated_at: string;
  /** Computed by the database. Pages use isLongEnough() from ./article, which is stricter. */
  indexable: boolean;
}

/** Columns the site reads. `fts` is internal and never sent to clients. */
const COLUMNS =
  'id,slug,title,description,content,image_url,image_alt,image_width,image_height,link,category,tags,status,pinterest_url,source,published_at,created_at,updated_at,indexable';

/* ------------------------------------------------------------------
   Validation — what the AI agent may send
------------------------------------------------------------------- */

const httpsUrl = z.url({ protocol: /^https?$/ }).max(2000);
const MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/avif'] as const;

const fields = {
  title: z.string().trim().min(3).max(100),
  description: z.string().trim().min(20).max(500),
  content: z
    .string()
    .trim()
    .max(20000)
    .refine((v) => articlePhotos(v).length <= MAX_ARTICLE_PHOTOS, `Use ${MAX_ARTICLE_PHOTOS} photos or fewer in the article.`)
    .nullable(),
  image_alt: z.string().trim().max(300).nullable(),
  image_width: z.number().int().positive().nullable(),
  image_height: z.number().int().positive().nullable(),
  link: httpsUrl.nullable(),
  category: z.enum(CATEGORY_SLUGS),
  tags: z.array(z.string().trim().toLowerCase().min(1).max(40)).max(20),
  status: z.enum(['draft', 'published']),
  pinterest_url: httpsUrl.nullable(),
  slug: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(120),
  source: z.string().trim().min(1).max(60),
};

/** Image input: an existing URL, or bytes to store in Supabase Storage. */
const imageInput = {
  image_url: httpsUrl.optional(),
  /** Base64 or data: URL. Stored in the `pins` bucket. */
  image_base64: z.string().max(14_000_000).optional(),
  image_mime: z.enum(MIME).optional(),
  /** Download image_url and the photos in `content` and store copies, for generator links that expire. */
  rehost_image: z.boolean().optional(),
};

export const createPinSchema = z
  .object({
    ...fields,
    content: fields.content.optional(),
    image_alt: fields.image_alt.optional(),
    image_width: fields.image_width.optional(),
    image_height: fields.image_height.optional(),
    link: fields.link.optional(),
    tags: fields.tags.default([]),
    status: fields.status.default('published'),
    pinterest_url: fields.pinterest_url.optional(),
    slug: fields.slug.optional(),
    source: fields.source.default('ai-agent'),
    ...imageInput,
  })
  .strict()
  .refine((v) => v.image_url || v.image_base64, {
    message: 'Send image_url or image_base64.',
    path: ['image_url'],
  });

export const updatePinSchema = z
  .object({ ...fields, ...imageInput })
  .partial()
  .strict()
  .refine((v) => Object.keys(v).length > 0, { message: 'Nothing to update.' });

export type CreatePinInput = z.infer<typeof createPinSchema>;
export type UpdatePinInput = z.infer<typeof updatePinSchema>;

/* ------------------------------------------------------------------
   Reads — used by the pages and the public GET endpoints

   Until Supabase is connected these return nothing, so visitors see an
   empty site rather than server errors. The API still answers 503.
------------------------------------------------------------------- */

export interface ListOptions {
  category?: string;
  tag?: string;
  q?: string;
  limit?: number;
  offset?: number;
  /** Include drafts. Only for authenticated callers. */
  includeDrafts?: boolean;
  /** With includeDrafts, show only this status. */
  status?: Pin['status'];
  /** Sort by when pins were added, so new drafts come first. For /admin. */
  byCreated?: boolean;
}

export async function listPins(opts: ListOptions = {}): Promise<{ pins: Pin[]; total: number }> {
  if (!isConfigured()) return { pins: [], total: 0 };
  const limit = Math.min(Math.max(opts.limit ?? 30, 1), 100);
  const offset = Math.max(opts.offset ?? 0, 0);

  let query = db().from('pins').select(COLUMNS, { count: 'exact' });
  const status = opts.includeDrafts ? opts.status : 'published';
  if (status) query = query.eq('status', status);
  if (opts.category) query = query.eq('category', opts.category);
  if (opts.tag) query = query.contains('tags', [opts.tag.toLowerCase()]);
  if (opts.q) query = query.textSearch('fts', opts.q, { type: 'websearch', config: 'english' });

  if (!opts.byCreated) query = query.order('published_at', { ascending: false, nullsFirst: false });
  const { data, error, count } = await query
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  // Asking for a page past the end is an empty page, not a server error.
  if (error?.code === 'PGRST103') return { pins: [], total: 0 };
  if (error) throw new Error(`listPins: ${error.message}`);
  return { pins: (data ?? []) as Pin[], total: count ?? 0 };
}

export async function getPinBySlug(slug: string, includeDrafts = false): Promise<Pin | null> {
  if (!isConfigured()) return null;
  let query = db().from('pins').select(COLUMNS).eq('slug', slug);
  if (!includeDrafts) query = query.eq('status', 'published');
  const { data, error } = await query.maybeSingle();
  if (error) throw new Error(`getPinBySlug: ${error.message}`);
  return data as Pin | null;
}

export async function getPinById(id: string): Promise<Pin | null> {
  if (!isUuid(id)) return null;
  const { data, error } = await db().from('pins').select(COLUMNS).eq('id', id).maybeSingle();
  if (error) throw new Error(`getPinById: ${error.message}`);
  return data as Pin | null;
}

/**
 * The pins published just before and just after this one on the same board.
 *
 * Neighbours rather than the newest pins: if every page linked to the same
 * newest dozen, older pins would lose their internal links as the site grows.
 * This way each pin is linked from about as many pages as any other.
 */
export async function relatedPins(pin: Pin, limit = 12): Promise<Pin[]> {
  const at = pin.published_at ?? pin.created_at;
  const board = () =>
    db().from('pins').select(COLUMNS).eq('status', 'published').eq('category', pin.category).neq('id', pin.id);
  const [older, newer] = await Promise.all([
    board().lte('published_at', at).order('published_at', { ascending: false }).limit(limit),
    board().gt('published_at', at).order('published_at', { ascending: true }).limit(limit),
  ]);
  const error = older.error ?? newer.error;
  if (error) throw new Error(`relatedPins: ${error.message}`);

  const before = (older.data ?? []) as Pin[];
  const after = (newer.data ?? []) as Pin[];
  // Half from each side; when one side runs short the other fills the gap.
  const fromAfter = Math.min(after.length, Math.max(limit / 2, limit - before.length));
  return [...before.slice(0, limit - fromAfter), ...after.slice(0, fromAfter)];
}

/** Published pin counts per category, for navigation. */
export async function categoryCounts(): Promise<Map<string, number>> {
  if (!isConfigured()) return new Map();
  const { data, error } = await db().from('pin_category_counts').select('category,pins');
  if (error) throw new Error(`categoryCounts: ${error.message}`);
  return new Map((data ?? []).map((row) => [row.category as string, row.pins as number]));
}

export type SitemapPin = Pick<Pin, 'slug' | 'updated_at' | 'image_url' | 'description' | 'content'>;

/** Every published pin with enough text to be indexed, for the sitemap. */
export async function sitemapPins(): Promise<SitemapPin[]> {
  if (!isConfigured()) return [];
  const rows: SitemapPin[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db()
      .from('pins')
      .select('slug,updated_at,image_url,description,content')
      .eq('status', 'published')
      .eq('indexable', true)
      .order('published_at', { ascending: false })
      .range(from, from + 999);
    if (error) throw new Error(`sitemapPins: ${error.message}`);
    rows.push(...(data ?? []).filter(isLongEnough));
    if (!data || data.length < 1000) return rows;
  }
}

/* ------------------------------------------------------------------
   Writes — only reachable through the authenticated API, which /admin also uses
------------------------------------------------------------------- */

export async function createPin(input: CreatePinInput): Promise<Pin> {
  const [image, article] = await allOrNothing([resolveImage(input), prepareArticle(input)]);
  const { image_base64, image_mime, rehost_image, slug: requested, ...rest } = input;
  const row = {
    ...rest,
    content: article.content,
    image_url: image.url,
    image_width: image.width,
    image_height: image.height,
  };
  // `indexable` is generated by the database; the strict schema already rejects it.
  const base = requested ?? slugify(input.title);

  // Two attempts: the second adds a random suffix if the slug is taken.
  for (const slug of [base, `${base.slice(0, 110)}-${randomSuffix()}`]) {
    const { data, error } = await db()
      .from('pins')
      .insert({ ...row, slug })
      .select(COLUMNS)
      .single();
    if (!error) return data as Pin;
    const slugTaken = error.code === '23505' && !duplicateField(error.message);
    if (slugTaken && !requested) continue;
    await removeStored([...image.stored, ...article.stored]);
    throw writeError(error, requested);
  }
  throw new ApiError(409, 'Could not find a free slug for this title.');
}

export async function updatePin(id: string, input: UpdatePinInput): Promise<Pin | null> {
  if (!isUuid(id)) return null;
  const { image_base64, image_mime, rehost_image, ...rest } = input;
  const patch: Record<string, unknown> = { ...rest };
  const named = { ...input, title: input.title ?? id };
  const [image, article] = await allOrNothing([
    image_base64 || input.image_url ? resolveImage(named) : undefined,
    input.content ? prepareArticle(named) : undefined,
  ]);
  if (image) Object.assign(patch, { image_url: image.url, image_width: image.width, image_height: image.height });
  if (article) patch.content = article.content;
  const { data, error } = await db()
    .from('pins')
    .update(patch)
    .eq('id', id)
    .select(COLUMNS)
    .maybeSingle();
  if (error) {
    await removeStored([...(image?.stored ?? []), ...(article?.stored ?? [])]);
    throw writeError(error, input.slug);
  }
  return data as Pin | null;
}

function duplicateField(message: string): 'title' | 'description' | undefined {
  return message.includes('pins_title_unique') ? 'title' : message.includes('pins_description_unique') ? 'description' : undefined;
}

function writeError(error: { code: string; message: string }, slug?: string): ApiError {
  if (error.code !== '23505') return new ApiError(400, error.message);
  const field = duplicateField(error.message);
  return new ApiError(409, field ? `Another pin already has this ${field}. Write a different one.` : `The slug "${slug}" is already used.`);
}

export async function deletePin(id: string): Promise<boolean> {
  if (!isUuid(id)) return false;
  const { data, error } = await db().from('pins').delete().eq('id', id).select('id');
  if (error) throw new ApiError(400, error.message);
  return (data?.length ?? 0) > 0;
}

/* ------------------------------------------------------------------
   Images
------------------------------------------------------------------- */

const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
/** Formats we store, keyed by what the file's own bytes say it is. */
const FORMATS: Record<string, { ext: string; mime: string }> = {
  jpg: { ext: 'jpg', mime: 'image/jpeg' },
  jpeg: { ext: 'jpg', mime: 'image/jpeg' },
  png: { ext: 'png', mime: 'image/png' },
  webp: { ext: 'webp', mime: 'image/webp' },
  avif: { ext: 'avif', mime: 'image/avif' },
};

export interface StoredImage {
  url: string;
  /** Null when the size is unknown; the site then assumes a 2:3 pin. */
  width: number | null;
  height: number | null;
  /** Files this request put in storage, so they can be removed if it fails. */
  stored: string[];
}

async function resolveImage(input: {
  title: string;
  image_url?: string;
  image_base64?: string;
  image_width?: number | null;
  image_height?: number | null;
  rehost_image?: boolean;
}): Promise<StoredImage> {
  if (input.image_base64) {
    const base64 = input.image_base64.replace(/^data:[^,]*;base64,/, '');
    return uploadImage(Buffer.from(base64, 'base64'), input.title);
  }
  if (!input.image_url) throw new ApiError(400, 'Send image_url or image_base64.');
  if (input.rehost_image) return uploadImage(await download(input.image_url), input.title);

  if (input.image_width && input.image_height) {
    return { url: input.image_url, width: input.image_width, height: input.image_height, stored: [] };
  }
  // Measure it so landscape images are not cropped to 2:3. Some hosts refuse
  // server requests, so a failure here must not block the pin.
  const size = await download(input.image_url).then(measure).catch(() => null);
  return { url: input.image_url, width: size?.width ?? null, height: size?.height ?? null, stored: [] };
}

/**
 * Fill in the pixel size of photos inside the article, so the page can reserve
 * their space, and copy them to storage when `rehost_image` is set.
 */
async function prepareArticle(input: {
  title: string;
  content?: string | null;
  rehost_image?: boolean;
}): Promise<{ content: string | null; stored: string[] }> {
  const segments = splitArticle(input.content);
  const photos = segments.flatMap((s) => (s.type === 'photo' ? [s.photo] : []));
  if (photos.length === 0) return { content: input.content ?? null, stored: [] };

  const ours = db().storage.from(IMAGE_BUCKET).getPublicUrl('').data.publicUrl;
  const stored = await allOrNothing(
    photos.map(async (photo) => {
      if (photo.width && photo.url.startsWith(ours)) return undefined;
      const image = await resolveImage({
        title: photo.alt || input.title,
        image_url: photo.url,
        image_width: photo.width,
        image_height: photo.height,
        rehost_image: input.rehost_image && !photo.url.startsWith(ours),
      });
      Object.assign(photo, { url: image.url, width: image.width, height: image.height });
      return image;
    })
  );
  return { content: joinArticle(segments), stored: stored.flatMap((image) => image?.stored ?? []) };
}

type WithFiles = { stored: string[] } | undefined;

/** Promise.all, except that when one fails, files the others stored are removed again. */
async function allOrNothing<T extends readonly unknown[]>(work: [...T]): Promise<{ -readonly [K in keyof T]: Awaited<T[K]> }>;
async function allOrNothing(work: unknown[]): Promise<unknown[]> {
  const results = await Promise.allSettled(work as Promise<WithFiles>[]);
  const failed = results.find((r) => r.status === 'rejected');
  const values = results.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []));
  if (!failed) return values;
  await removeStored(values.flatMap((v) => v?.stored ?? []));
  throw failed.reason;
}

async function removeStored(paths: string[]): Promise<void> {
  if (paths.length > 0) await db().storage.from(IMAGE_BUCKET).remove(paths);
}

async function download(url: string): Promise<Buffer> {
  const res = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(20_000) }).catch(() => {
    throw new ApiError(400, 'Could not download image_url: the host did not respond.');
  });
  if (!res.ok) throw new ApiError(400, `Could not download image_url (HTTP ${res.status}).`);
  if (Number(res.headers.get('content-length')) > MAX_IMAGE_BYTES) throw new ApiError(413, 'Image is larger than 10 MB.');
  return Buffer.from(await res.arrayBuffer());
}

async function measure(bytes: Buffer): Promise<{ width: number; height: number; ext: string; mime: string }> {
  const meta = await imageMetadata(bytes).catch(() => null);
  const format = meta && FORMATS[meta.format];
  if (!meta || !format) throw new ApiError(415, 'Not a JPEG, PNG, WebP or AVIF image.');
  return { width: meta.width, height: meta.height, ...format };
}

export async function uploadImage(bytes: Buffer, name: string): Promise<StoredImage> {
  if (bytes.length === 0) throw new ApiError(400, 'Image is empty.');
  if (bytes.length > MAX_IMAGE_BYTES) throw new ApiError(413, 'Image is larger than 10 MB.');
  const { width, height, ext, mime } = await measure(bytes);

  const now = new Date();
  const path = `${now.getUTCFullYear()}/${String(now.getUTCMonth() + 1).padStart(2, '0')}/${slugify(name).slice(0, 60)}-${randomSuffix()}.${ext}`;
  const storage = db().storage.from(IMAGE_BUCKET);
  const { error } = await storage.upload(path, bytes, {
    contentType: mime,
    cacheControl: '31536000',
    upsert: false,
  });
  if (error) throw new ApiError(502, `Image upload failed: ${error.message}`);
  return { url: storage.getPublicUrl(path).data.publicUrl, width, height, stored: [path] };
}

/* ------------------------------------------------------------------
   Helpers
------------------------------------------------------------------- */

export function slugify(text: string): string {
  return (
    text
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/&/g, ' and ')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 100)
      .replace(/-+$/g, '') || 'pin'
  );
}

function randomSuffix(): string {
  return crypto.randomUUID().slice(0, 6);
}

function isUuid(id: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}
