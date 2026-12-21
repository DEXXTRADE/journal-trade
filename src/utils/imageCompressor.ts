import { BLUEPRINT_LIMITS } from './tradingEngine';

export interface CompressedScreenshot {
  mimeType: 'image/webp' | 'image/jpeg';
  fullDataUrl: string;
  thumbDataUrl: string;
  base64ForAi: string;
}

function loadImageFromBlob(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Gagal membaca file gambar. Pastikan format PNG, JPG, atau WebP.'));
    };
    img.src = objectUrl;
  });
}

function detectPreferredMimeType(): 'image/webp' | 'image/jpeg' {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 4;
    canvas.height = 4;
    const probe = canvas.toDataURL('image/webp', 0.8);
    if (probe.startsWith('data:image/webp')) {
      return 'image/webp';
    }
  } catch {
    // Fallback below
  }
  return 'image/jpeg';
}

function renderResizedDataUrl(
  img: HTMLImageElement,
  maxDimension: number,
  mimeType: 'image/webp' | 'image/jpeg',
  quality: number
): string {
  const naturalW = img.naturalWidth || img.width || 1;
  const naturalH = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxDimension / Math.max(naturalW, naturalH));
  const width = Math.max(1, Math.round(naturalW * scale));
  const height = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser tidak mendukung kompresi gambar canvas.');
  }

  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#0F172A';
    ctx.fillRect(0, 0, width, height);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  return canvas.toDataURL(mimeType, quality);
}

export async function compressTradeScreenshot(fileOrBlob: File | Blob): Promise<CompressedScreenshot> {
  if (!fileOrBlob.type.startsWith('image/')) {
    throw new Error('File harus berupa gambar (PNG, JPG, atau WebP).');
  }

  const img = await loadImageFromBlob(fileOrBlob);
  const mimeType = detectPreferredMimeType();

  // Compress full-resolution screenshot under Firestore blueprint limit (450KB)
  const fullAttempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1280, quality: 0.78 },
    { maxDim: 1120, quality: 0.68 },
    { maxDim: 960, quality: 0.58 },
    { maxDim: 800, quality: 0.48 },
    { maxDim: 640, quality: 0.4 },
  ];

  let fullDataUrl = '';
  for (const attempt of fullAttempts) {
    fullDataUrl = renderResizedDataUrl(img, attempt.maxDim, mimeType, attempt.quality);
    if (fullDataUrl.length <= Math.min(BLUEPRINT_LIMITS.SCREENSHOT_FULL_MAX, 380_000)) {
      break;
    }
  }

  if (fullDataUrl.length > BLUEPRINT_LIMITS.SCREENSHOT_FULL_MAX) {
    throw new Error('Ukuran gambar terlalu besar setelah kompresi. Gunakan screenshot yang lebih kecil.');
  }

  // Compress thumbnail strictly under 24KB for fast inline journal history display
  const thumbAttempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 240, quality: 0.62 },
    { maxDim: 200, quality: 0.55 },
    { maxDim: 160, quality: 0.48 },
    { maxDim: 128, quality: 0.42 },
  ];

  let thumbDataUrl = '';
  for (const attempt of thumbAttempts) {
    thumbDataUrl = renderResizedDataUrl(img, attempt.maxDim, mimeType, attempt.quality);
    if (thumbDataUrl.length <= BLUEPRINT_LIMITS.SCREENSHOT_THUMB_MAX - 500) {
      break;
    }
  }

  if (thumbDataUrl.length > BLUEPRINT_LIMITS.SCREENSHOT_THUMB_MAX) {
    thumbDataUrl = renderResizedDataUrl(img, 96, 'image/jpeg', 0.38);
  }

  const commaIdx = fullDataUrl.indexOf(',');
  const base64ForAi = commaIdx >= 0 ? fullDataUrl.slice(commaIdx + 1) : fullDataUrl;

  return {
    mimeType,
    fullDataUrl,
    thumbDataUrl,
    base64ForAi,
  };
}

export async function compressGoalPhoto(fileOrBlob: File | Blob): Promise<CompressedScreenshot> {
  if (!fileOrBlob.type.startsWith('image/')) {
    throw new Error('File harus berupa gambar (PNG, JPG, atau WebP).');
  }

  const img = await loadImageFromBlob(fileOrBlob);
  const mimeType = detectPreferredMimeType();

  const fullAttempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 1280, quality: 0.8 },
    { maxDim: 1080, quality: 0.7 },
    { maxDim: 900, quality: 0.6 },
    { maxDim: 760, quality: 0.5 },
    { maxDim: 600, quality: 0.42 },
  ];

  let fullDataUrl = '';
  for (const attempt of fullAttempts) {
    fullDataUrl = renderResizedDataUrl(img, attempt.maxDim, mimeType, attempt.quality);
    if (fullDataUrl.length <= Math.min(BLUEPRINT_LIMITS.SCREENSHOT_FULL_MAX, 380_000)) {
      break;
    }
  }

  if (fullDataUrl.length > BLUEPRINT_LIMITS.SCREENSHOT_FULL_MAX) {
    throw new Error('Ukuran gambar terlalu besar setelah kompresi. Gunakan foto yang lebih kecil.');
  }

  const thumbAttempts: Array<{ maxDim: number; quality: number }> = [
    { maxDim: 480, quality: 0.68 },
    { maxDim: 420, quality: 0.6 },
    { maxDim: 360, quality: 0.54 },
    { maxDim: 300, quality: 0.48 },
    { maxDim: 240, quality: 0.44 },
    { maxDim: 180, quality: 0.4 },
  ];

  let thumbDataUrl = '';
  for (const attempt of thumbAttempts) {
    thumbDataUrl = renderResizedDataUrl(img, attempt.maxDim, mimeType, attempt.quality);
    if (thumbDataUrl.length <= BLUEPRINT_LIMITS.SCREENSHOT_THUMB_MAX - 500) {
      break;
    }
  }

  if (thumbDataUrl.length > BLUEPRINT_LIMITS.SCREENSHOT_THUMB_MAX) {
    thumbDataUrl = renderResizedDataUrl(img, 140, 'image/jpeg', 0.38);
  }

  const commaIdx = fullDataUrl.indexOf(',');
  const base64ForAi = commaIdx >= 0 ? fullDataUrl.slice(commaIdx + 1) : fullDataUrl;

  return {
    mimeType,
    fullDataUrl,
    thumbDataUrl,
    base64ForAi,
  };
}
