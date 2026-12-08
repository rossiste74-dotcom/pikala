import { detectEmptyBinderSlot } from './emptySlotDetector';

export interface SlicedCardSlot {
  slotIndex: number; // 0..8 per griglia 3x3, 0 per singola
  row: number;
  col: number;
  isEmpty: boolean;
  thumbnailDataUrl: string;
  titleRegionDataUrl: string;
  codeRegionDataUrl: string;
  titleRegionAltDataUrl?: string;
  codeRegionAltDataUrl?: string;
}

export interface GridBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/**
 * Normalizzazione adattiva del contrasto (percentili 5%–95%) + sharpening leggero 3x3.
 * Gestisce riflessi delle bustine trasparenti e carte scure/holo (testo bianco su sfondo nero).
 */
function enhanceCanvasForOcr(
  sourceCanvas: HTMLCanvasElement,
  mode: 'auto' | 'inverted'
): string {
  const w = sourceCanvas.width;
  const h = sourceCanvas.height;
  const work = createOffscreenCanvas(w, h);
  const ctx = work.getContext('2d');
  if (!ctx) return sourceCanvas.toDataURL('image/png');

  ctx.drawImage(sourceCanvas, 0, 0);
  const imgData = ctx.getImageData(0, 0, w, h);
  const data = imgData.data;
  const pixelCount = w * h;

  const gray = new Uint8ClampedArray(pixelCount);
  const hist = new Uint32Array(256);
  let lumSum = 0;

  for (let p = 0, i = 0; p < pixelCount; p++, i += 4) {
    const g = Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]);
    gray[p] = g;
    hist[g] += 1;
    lumSum += g;
  }

  // Calcola 5° e 95° percentile per ignorare punti di riflesso estremo
  const lowTarget = Math.floor(pixelCount * 0.05);
  const highTarget = Math.floor(pixelCount * 0.95);
  let acc = 0;
  let low = 0;
  let high = 255;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= lowTarget) {
      low = v;
      break;
    }
  }
  acc = 0;
  for (let v = 0; v < 256; v++) {
    acc += hist[v];
    if (acc >= highTarget) {
      high = v;
      break;
    }
  }

  const range = Math.max(24, high - low);
  const avgLum = pixelCount > 0 ? lumSum / pixelCount : 128;
  const shouldInvert = mode === 'inverted' ? avgLum >= 115 : avgLum < 115;

  const stretched = new Uint8ClampedArray(pixelCount);
  for (let p = 0; p < pixelCount; p++) {
    let norm = ((gray[p] - low) * 255) / range;
    if (norm < 0) norm = 0;
    if (norm > 255) norm = 255;
    if (shouldInvert) norm = 255 - norm;
    // Curva a S leggera per separare meglio inchiostro e sfondo
    const centered = (norm - 128) * 1.25 + 128;
    stretched[p] = Math.max(0, Math.min(255, Math.round(centered)));
  }

  // Unsharp/sharpen leggero 3x3 sul bordo interno per rendere nitidi i numeri piccoli (xxx/yyy)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x;
      let val = stretched[p];
      if (x > 0 && x < w - 1 && y > 0 && y < h - 1) {
        const neighbors =
          stretched[p - 1] + stretched[p + 1] + stretched[p - w] + stretched[p + w];
        val = Math.max(0, Math.min(255, Math.round(val * 1.6 - neighbors * 0.15)));
      }
      const i = p * 4;
      data[i] = val;
      data[i + 1] = val;
      data[i + 2] = val;
      data[i + 3] = 255;
    }
  }

  ctx.putImageData(imgData, 0, 0);
  return work.toDataURL('image/png');
}

/**
 * Rileva automaticamente i bordi utili della pagina 3x3 del raccoglitore
 * ritagliando eventuali fasce uniformi di tavolo/sfondo attorno alla pagina (max 18% per lato).
 */
export function detectBinderGridBounds(sourceCanvas: HTMLCanvasElement): GridBounds {
  const fallbackMarginX = sourceCanvas.width * 0.025;
  const fallbackMarginY = sourceCanvas.height * 0.025;
  const fallback: GridBounds = {
    x: fallbackMarginX,
    y: fallbackMarginY,
    width: sourceCanvas.width - fallbackMarginX * 2,
    height: sourceCanvas.height - fallbackMarginY * 2,
  };

  if (sourceCanvas.width < 90 || sourceCanvas.height < 90) {
    return fallback;
  }

  const sampleW = 96;
  const sampleH = 96;
  const probe = createOffscreenCanvas(sampleW, sampleH);
  const ctx = probe.getContext('2d');
  if (!ctx) return fallback;

  ctx.drawImage(sourceCanvas, 0, 0, sampleW, sampleH);
  const imgData = ctx.getImageData(0, 0, sampleW, sampleH);
  const data = imgData.data;

  const rowEnergy = new Float32Array(sampleH);
  const colEnergy = new Float32Array(sampleW);
  let totalEnergy = 0;

  for (let y = 1; y < sampleH - 1; y++) {
    for (let x = 1; x < sampleW - 1; x++) {
      const idx = (y * sampleW + x) * 4;
      const rightIdx = (y * sampleW + (x + 1)) * 4;
      const downIdx = ((y + 1) * sampleW + x) * 4;
      const lum = 0.299 * data[idx] + 0.587 * data[idx + 1] + 0.114 * data[idx + 2];
      const lumR =
        0.299 * data[rightIdx] + 0.587 * data[rightIdx + 1] + 0.114 * data[rightIdx + 2];
      const lumD =
        0.299 * data[downIdx] + 0.587 * data[downIdx + 1] + 0.114 * data[downIdx + 2];
      const grad = Math.abs(lum - lumR) + Math.abs(lum - lumD);
      rowEnergy[y] += grad;
      colEnergy[x] += grad;
      totalEnergy += grad;
    }
  }

  // Immagine piatta o mock jsdom: usa fallback standard
  if (totalEnergy < sampleW * sampleH * 2) {
    return fallback;
  }

  const avgRow = totalEnergy / sampleH;
  const avgCol = totalEnergy / sampleW;
  const rowThreshold = avgRow * 0.32;
  const colThreshold = avgCol * 0.32;

  const maxTrimY = Math.floor(sampleH * 0.18);
  const maxTrimX = Math.floor(sampleW * 0.18);

  let top = 0;
  while (top < maxTrimY && rowEnergy[top] < rowThreshold) top++;

  let bottom = sampleH - 1;
  while (bottom > sampleH - 1 - maxTrimY && rowEnergy[bottom] < rowThreshold) bottom--;

  let left = 0;
  while (left < maxTrimX && colEnergy[left] < colThreshold) left++;

  let right = sampleW - 1;
  while (right > sampleW - 1 - maxTrimX && colEnergy[right] < colThreshold) right--;

  const x = (left / sampleW) * sourceCanvas.width;
  const y = (top / sampleH) * sourceCanvas.height;
  const width = ((right - left + 1) / sampleW) * sourceCanvas.width;
  const height = ((bottom - top + 1) / sampleH) * sourceCanvas.height;

  if (width < sourceCanvas.width * 0.6 || height < sourceCanvas.height * 0.6) {
    return fallback;
  }

  return { x, y, width, height };
}

function extractSlotRegions(
  sourceCanvas: HTMLCanvasElement,
  sx: number,
  sy: number,
  sw: number,
  sh: number,
  slotIndex: number,
  row: number,
  col: number,
  autoSkipEmpty: boolean
): SlicedCardSlot {
  // Miniatura e controllo tasca vuota su canvas compatto
  const slotCanvas = createOffscreenCanvas(260, 360);
  const slotCtx = slotCanvas.getContext('2d');
  if (!slotCtx) {
    return {
      slotIndex,
      row,
      col,
      isEmpty: false,
      thumbnailDataUrl: '',
      titleRegionDataUrl: '',
      codeRegionDataUrl: '',
    };
  }

  slotCtx.drawImage(sourceCanvas, sx, sy, sw, sh, 0, 0, slotCanvas.width, slotCanvas.height);

  let isEmpty = false;
  if (autoSkipEmpty) {
    const pixelData = slotCtx.getImageData(0, 0, slotCanvas.width, slotCanvas.height);
    const metrics = detectEmptyBinderSlot(pixelData.data, slotCanvas.width, slotCanvas.height);
    isEmpty = metrics.isEmpty;
  }

  const thumbnailDataUrl = slotCanvas.toDataURL('image/jpeg', 0.82);

  // Ritaglio fascia titolo ad alta risoluzione (3%–20% altezza, 6%–84% larghezza)
  // più ampio per tollerare carte leggermente spostate nella tasca del raccoglitore
  const titleCanvas = createOffscreenCanvas(560, 130);
  const titleCtx = titleCanvas.getContext('2d');
  if (titleCtx) {
    titleCtx.imageSmoothingEnabled = true;
    titleCtx.imageSmoothingQuality = 'high';
    titleCtx.drawImage(
      sourceCanvas,
      sx + sw * 0.06,
      sy + sh * 0.03,
      sw * 0.78,
      sh * 0.17,
      0,
      0,
      titleCanvas.width,
      titleCanvas.height
    );
  }

  // Ritaglio footer completo ad alta risoluzione (81%–100% altezza, tutta la larghezza)
  // per catturare sia codice set (es. SSP/MEW) sia numero (es. 057/191) a sinistra o destra
  const codeCanvas = createOffscreenCanvas(720, 140);
  const codeCtx = codeCanvas.getContext('2d');
  if (codeCtx) {
    codeCtx.imageSmoothingEnabled = true;
    codeCtx.imageSmoothingQuality = 'high';
    codeCtx.drawImage(
      sourceCanvas,
      sx + sw * 0.01,
      sy + sh * 0.81,
      sw * 0.98,
      sh * 0.19,
      0,
      0,
      codeCanvas.width,
      codeCanvas.height
    );
  }

  return {
    slotIndex,
    row,
    col,
    isEmpty,
    thumbnailDataUrl,
    titleRegionDataUrl: enhanceCanvasForOcr(titleCanvas, 'auto'),
    codeRegionDataUrl: enhanceCanvasForOcr(codeCanvas, 'auto'),
    titleRegionAltDataUrl: enhanceCanvasForOcr(titleCanvas, 'inverted'),
    codeRegionAltDataUrl: enhanceCanvasForOcr(codeCanvas, 'inverted'),
  };
}

export function sliceSingleCard(sourceCanvas: HTMLCanvasElement): SlicedCardSlot {
  return extractSlotRegions(
    sourceCanvas,
    0,
    0,
    sourceCanvas.width,
    sourceCanvas.height,
    0,
    0,
    0,
    false
  );
}

/**
 * [REQ-07a] Suddivide un'immagine di pagina raccoglitore in 9 sotto-riquadri (3x3)
 * rilevando automaticamente i bordi della pagina e preservando l'intera fascia titolo e footer.
 */
export function sliceBinderGrid3x3(
  sourceCanvas: HTMLCanvasElement,
  autoSkipEmpty: boolean
): SlicedCardSlot[] {
  const results: SlicedCardSlot[] = [];
  const bounds = detectBinderGridBounds(sourceCanvas);
  const cellW = bounds.width / 3;
  const cellH = bounds.height / 3;

  let slotIndex = 0;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      // Margine interno minimo (1.5%) per non tagliare il codice stampato vicino al bordo inferiore
      const sx = bounds.x + col * cellW + cellW * 0.015;
      const sy = bounds.y + row * cellH + cellH * 0.015;
      const sw = cellW * 0.97;
      const sh = cellH * 0.97;

      results.push(
        extractSlotRegions(sourceCanvas, sx, sy, sw, sh, slotIndex, row, col, autoSkipEmpty)
      );
      slotIndex += 1;
    }
  }

  return results;
}

export async function drawBlobOrDataUrlToCanvas(
  source: Blob | string,
  maxDim = 2400
): Promise<HTMLCanvasElement> {
  const imgUrl = typeof source === 'string' ? source : URL.createObjectURL(source);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Impossibile decodificare l’immagine selezionata.'));
      el.src = imgUrl;
    });

    const scale = Math.min(1, maxDim / Math.max(img.width, img.height, 1));
    const canvas = createOffscreenCanvas(img.width * scale, img.height * scale);
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    }
    return canvas;
  } finally {
    if (typeof source !== 'string') {
      URL.revokeObjectURL(imgUrl);
    }
  }
}

export function canvasToCompressedJpegBase64(
  canvas: HTMLCanvasElement,
  quality = 0.82
): string {
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return dataUrl.split(',')[1] ?? '';
}
