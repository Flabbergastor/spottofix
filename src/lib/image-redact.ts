import type { PrivacyRedaction } from "@/lib/types";

/**
 * Applies pixelation/mosaic redaction directly onto an image data URL for any
 * detected faces, license plates, or close-up house numbers (normalized 0-1000).
 */
export async function applyPrivacyRedactions(
  imageDataUrl: string,
  redactions: PrivacyRedaction[]
): Promise<{ dataUrl: string; count: number }> {
  if (!redactions || redactions.length === 0) {
    return { dataUrl: imageDataUrl, count: 0 };
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onerror = () => resolve({ dataUrl: imageDataUrl, count: 0 });
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = img.width;
      canvas.height = img.height;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve({ dataUrl: imageDataUrl, count: 0 });
        return;
      }

      ctx.drawImage(img, 0, 0);

      let applied = 0;
      for (const item of redactions) {
        const [ymin, xmin, ymax, xmax] = item.bbox;
        const pad = 10;
        const y0 = Math.max(0, Math.floor(((ymin - pad) / 1000) * img.height));
        const x0 = Math.max(0, Math.floor(((xmin - pad) / 1000) * img.width));
        const y1 = Math.min(img.height, Math.ceil(((ymax + pad) / 1000) * img.height));
        const x1 = Math.min(img.width, Math.ceil(((xmax + pad) / 1000) * img.width));
        const w = x1 - x0;
        const h = y1 - y0;
        if (w < 4 || h < 4) continue;

        // Mosaic downscale -> upscale without smoothing for reliable irreversible redaction
        const blockW = Math.max(3, Math.round(w / 14));
        const blockH = Math.max(3, Math.round(h / 10));
        const off = document.createElement("canvas");
        off.width = blockW;
        off.height = blockH;
        const octx = off.getContext("2d");
        if (!octx) continue;

        octx.imageSmoothingEnabled = true;
        octx.drawImage(canvas, x0, y0, w, h, 0, 0, blockW, blockH);

        ctx.save();
        ctx.imageSmoothingEnabled = false;
        ctx.drawImage(off, 0, 0, blockW, blockH, x0, y0, w, h);
        ctx.restore();
        applied += 1;
      }

      resolve({
        dataUrl: applied > 0 ? canvas.toDataURL("image/jpeg", 0.84) : imageDataUrl,
        count: applied,
      });
    };
    img.src = imageDataUrl;
  });
}
