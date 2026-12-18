/** Runs in the browser. Makes a photo small enough to upload and safe to publish. */

const MAX_WIDTH = 1600;
const MAX_HEIGHT = 2400;
/** Vercel refuses request bodies over 4.5 MB. */
const MAX_BYTES = 4_000_000;
/** Formats the server stores as they are. JPEG is missing on purpose, see below. */
const KEEP = ['image/png', 'image/webp', 'image/avif'];

export const UNREADABLE = 'This browser can’t read that photo. Save it as JPG or PNG and choose it again.';

/**
 * Phone photos are JPEGs of 5-10 MB that can carry the GPS position they were
 * taken at. Drawing them to a canvas shrinks them and drops that hidden data, so
 * every JPEG is redrawn even when it is already small.
 */
export async function preparePhoto(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(UNREADABLE);
  });
  const scale = Math.min(1, MAX_WIDTH / bitmap.width, MAX_HEIGHT / bitmap.height);
  if (scale === 1 && KEEP.includes(file.type) && file.size <= MAX_BYTES) return file;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d')!;
  // JPEG has no transparency; without this, clear areas would turn black.
  context.fillStyle = '#fff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  for (const quality of [0.88, 0.7]) {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (blob && blob.size <= MAX_BYTES) return blob;
  }
  throw new Error('That photo is too large. Choose a smaller one.');
}
