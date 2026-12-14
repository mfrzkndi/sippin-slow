import jsQR from 'jsqr';
import QRCode from 'qrcode';

export interface ProcessedQrisUpload {
  dataUrl: string;
  qrisPayload: string | null;
  merchantName: string | null;
}

export function parseEmvQrisInfo(payload: string): {
  merchantName: string | null;
  merchantCity: string | null;
} {
  let idx = 0;
  let merchantName: string | null = null;
  let merchantCity: string | null = null;

  try {
    while (idx + 4 <= payload.length) {
      const tag = payload.slice(idx, idx + 2);
      const lenStr = payload.slice(idx + 2, idx + 4);
      const len = Number(lenStr);
      if (!Number.isFinite(len) || len < 0 || idx + 4 + len > payload.length) {
        break;
      }
      const value = payload.slice(idx + 4, idx + 4 + len);
      if (tag === '59' && value.trim()) {
        merchantName = value.trim();
      } else if (tag === '60' && value.trim()) {
        merchantCity = value.trim();
      }
      idx += 4 + len;
    }
  } catch {
    return { merchantName: null, merchantCity: null };
  }

  return { merchantName, merchantCity };
}

function tryDecodeRegion(
  img: HTMLImageElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  targetMaxDim: number,
  enhanceContrast = false
): string | null {
  const scale = Math.min(1, targetMaxDim / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));

  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, w, h);

  const imageData = ctx.getImageData(0, 0, w, h);
  if (enhanceContrast) {
    const data = imageData.data;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      const bw = lum < 140 ? 0 : 255;
      data[i] = bw;
      data[i + 1] = bw;
      data[i + 2] = bw;
    }
  }

  const result = jsQR(imageData.data, w, h, {
    inversionAttempts: 'attemptBoth',
  });
  return result?.data?.trim() || null;
}

function detectQrisPayloadFromImage(img: HTMLImageElement): string | null {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (!w || !h) return null;

  // Try full image at multiple resolutions + cropped center/middle regions typical of QRIS posters
  const regions: Array<[number, number, number, number, number, boolean]> = [
    [0, 0, w, h, 1000, false],
    [0, 0, w, h, 640, false],
    [0, 0, w, h, 1000, true],
    [0, Math.round(h * 0.15), w, Math.round(h * 0.7), 900, false],
    [0, Math.round(h * 0.15), w, Math.round(h * 0.7), 900, true],
    [Math.round(w * 0.1), Math.round(h * 0.2), Math.round(w * 0.8), Math.round(h * 0.65), 800, false],
  ];

  for (const [sx, sy, sw, sh, maxDim, contrast] of regions) {
    if (sw <= 10 || sh <= 10) continue;
    const decoded = tryDecodeRegion(img, sx, sy, sw, sh, maxDim, contrast);
    if (decoded) return decoded;
  }

  return null;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Gagal membaca file gambar QRIS.'));
    img.src = src;
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Format gambar tidak didukung.'));
      }
    };
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.readAsDataURL(file);
  });
}

export async function processUploadedQrisImage(
  file: File
): Promise<ProcessedQrisUpload> {
  const rawUrl = await readFileAsDataUrl(file);
  const img = await loadImageElement(rawUrl);

  const qrisPayload = detectQrisPayloadFromImage(img);
  const merchantName = qrisPayload
    ? parseEmvQrisInfo(qrisPayload).merchantName
    : null;

  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const maxDim = 840;
  const scale = Math.min(1, maxDim / Math.max(w, h));
  const outW = Math.max(1, Math.round(w * scale));
  const outH = Math.max(1, Math.round(h * scale));

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    return { dataUrl: rawUrl, qrisPayload, merchantName };
  }

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, outW, outH);
  ctx.drawImage(img, 0, 0, outW, outH);

  const compressedUrl = canvas.toDataURL('image/jpeg', 0.86);
  return {
    dataUrl: compressedUrl,
    qrisPayload,
    merchantName,
  };
}

export async function generateQrisImageDataUrl(payload: string): Promise<string> {
  return QRCode.toDataURL(payload, {
    errorCorrectionLevel: 'M',
    margin: 2,
    width: 360,
    color: {
      dark: '#0F172A',
      light: '#FFFFFF',
    },
  });
}

export const STATIC_QRIS_CANDIDATES = [
  './sippinslowQRIS.jpeg',
  './sippinslowQRIS.jpg',
  './sippinslowQRIS.png',
  './sippinslowQRIS.webp',
  './qris.png',
  './qris.jpg',
  './qris.jpeg',
  './qris.webp',
];

let staticQrisPromise: Promise<string | null> | null = null;

function canLoadImage(src: string): Promise<boolean> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img.naturalWidth > 0);
    img.onerror = () => resolve(false);
    img.src = src;
  });
}

export function probeStaticQrisUrl(forceRefresh = false): Promise<string | null> {
  if (staticQrisPromise && !forceRefresh) {
    return staticQrisPromise;
  }
  staticQrisPromise = (async () => {
    for (const candidate of STATIC_QRIS_CANDIDATES) {
      const ok = await canLoadImage(candidate);
      if (ok) return candidate;
    }
    return null;
  })();
  return staticQrisPromise;
}

export function sanitizeSafeImageSrc(src: string | null | undefined): string {
  const trimmed = (src ?? '').trim();
  if (!trimmed) return '';
  if (
    /^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(
      trimmed
    )
  ) {
    return trimmed;
  }
  if (/^\.\/[A-Za-z0-9._/-]+$/.test(trimmed) && !trimmed.includes('..')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Invalid URL
  }
  return '';
}


