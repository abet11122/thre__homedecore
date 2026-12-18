import type { APIRoute } from 'astro';
import { uploadImage } from '../../lib/pins';
import { handle, isAuthorized, json, unauthorized } from '../../lib/api';

export const prerender = false;

/**
 * POST /api/upload?name=green-kitchen — store an image, get its public URL.
 *
 * Send the raw bytes of a JPEG, PNG, WebP or AVIF as the body. Needs the API
 * key. Use the returned `url` as `image_url` when creating a pin.
 *
 * Raw bytes rather than multipart on purpose: Astro's origin check rejects
 * cross-site form posts, and an AI agent calling from a server has no Origin.
 */
export const POST: APIRoute = ({ request, url }) =>
  handle(async () => {
    if (!isAuthorized(request)) return unauthorized();
    const bytes = Buffer.from(await request.arrayBuffer());
    const name = url.searchParams.get('name') || 'pin';
    const { url: imageUrl, width, height } = await uploadImage(bytes, name);
    return json({ url: imageUrl, width, height }, 201);
  });
