import type { SceneImage } from '@am-adventure/scene-system';

/**
 * Shared image-import pipeline for backgrounds, portraits and sprite
 * sheets: validates type/size, reads the file as an embedded data URL and
 * decodes natural dimensions. Images stay inside `project.json`.
 */

export const MAX_IMAGE_FILE_BYTES = 8 * 1024 * 1024;
export const ACCEPTED_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

export function readImageFile(file: File): Promise<SceneImage> {
  return new Promise((resolve, reject) => {
    if (!ACCEPTED_IMAGE_TYPES.has(file.type)) {
      reject(
        new Error(
          `"${file.name}" is not a PNG, JPG or WebP image (type: ${file.type || 'unknown'})`,
        ),
      );
      return;
    }
    if (file.size > MAX_IMAGE_FILE_BYTES) {
      reject(
        new Error(
          `"${file.name}" is ${(file.size / 1024 / 1024).toFixed(1)} MB — maximum is 8 MB (image is embedded in project.json)`,
        ),
      );
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error(`Could not read "${file.name}"`));
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl.startsWith('data:image/')) {
        reject(new Error(`"${file.name}" did not produce an image data URL`));
        return;
      }
      const img = new Image();
      img.onload = () => {
        resolve({
          name: file.name,
          dataUrl,
          width: img.naturalWidth,
          height: img.naturalHeight,
        });
      };
      img.onerror = () => reject(new Error(`"${file.name}" is not a readable image`));
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Decodes an image and calls `perPixel(x, y, alpha)` for every pixel —
 * used by sprite-sheet auto grid detection (browser canvas only).
 */
export function forEachImageAlpha(
  image: SceneImage,
  perPixel: (x: number, y: number, alpha: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas 2D context unavailable'));
          return;
        }
        ctx.drawImage(img, 0, 0);
        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let y = 0; y < canvas.height; y += 1) {
          for (let x = 0; x < canvas.width; x += 1) {
            perPixel(x, y, data[(y * canvas.width + x) * 4 + 3] ?? 0);
          }
        }
        resolve();
      } catch (error) {
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    };
    img.onerror = () => reject(new Error(`Could not decode "${image.name}"`));
    img.src = image.dataUrl;
  });
}
