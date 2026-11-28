const SAFE_DATA_IMAGE_RE = /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i;
const ALLOWED_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/jpg',
  'image/webp',
  'image/gif',
]);
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
export const MAX_PERK_IMAGE_CHARS = 500_000;
const MAX_IMAGE_WIDTH = 800;

/**
 * Validates that a perk image URL is either an HTTP(S) URL or a safe raster image data URL.
 */
export function isSafePerkImageUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_PERK_IMAGE_CHARS) return false;
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read the selected image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.readAsDataURL(file);
  });
}

function compressDataUrl(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const canvas = document.createElement('canvas');
    const context = typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
    if (!context) {
      resolve(dataUrl);
      return;
    }

    const img = new Image();
    img.onload = () => {
      const scale = img.width > MAX_IMAGE_WIDTH ? MAX_IMAGE_WIDTH / img.width : 1;
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      context.drawImage(img, 0, 0, canvas.width, canvas.height);

      const webp = canvas.toDataURL('image/webp', 0.82);
      const output = webp.startsWith('data:image/webp')
        ? webp
        : canvas.toDataURL('image/jpeg', 0.82);
      resolve(output.length < dataUrl.length ? output : dataUrl);
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

/**
 * Reads and optionally downscales an uploaded perk image into a compact data URL.
 */
export async function readPerkImageFile(file: File): Promise<string> {
  if (!ALLOWED_MIME_TYPES.has(file.type.toLowerCase())) {
    throw new Error('Choose a PNG, JPG, WebP, or GIF image.');
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    throw new Error('Image file must be 5 MB or smaller.');
  }
  const raw = await readAsDataUrl(file);
  const compressed = await compressDataUrl(raw);
  if (compressed.length > MAX_PERK_IMAGE_CHARS) {
    throw new Error('Compressed image is still too large. Use a smaller file or an image URL.');
  }
  return compressed;
}
