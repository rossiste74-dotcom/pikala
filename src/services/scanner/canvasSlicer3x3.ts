import { detectEmptyBinderSlot } from './emptySlotDetector';

export interface SlicedCardSlot {
  slotIndex: number; // 0..8 per griglia 3x3, 0 per singola
  row: number;
  col: number;
  isEmpty: boolean;
  thumbnailDataUrl: string;
  titleRegionDataUrl: string;
  codeRegionDataUrl: string;
}

function createOffscreenCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function enhanceForOcr(canvas: HTMLCanvasElement): string {
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas.toDataURL('image/png');

  const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const data = imgData.data;

  for (let i = 0; i < data.length; i += 4) {
    const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    // Contrasto netto per facilitare Tesseract sui numeri piccoli
    const boosted = gray > 128 ? Math.min(255, gray * 1.15) : Math.max(0, gray * 0.75);
    data[i] = boosted;
    data[i + 1] = boosted;
    data[i + 2] = boosted;
  }

  ctx.putImageData(imgData, 0, 0);
  return canvas.toDataURL('image/png');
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

  // Fascia titolo in alto (da 6% a 18% altezza, da 14% a 74% larghezza)
  const titleCanvas = createOffscreenCanvas(320, 90);
  const titleCtx = titleCanvas.getContext('2d');
  if (titleCtx) {
    titleCtx.drawImage(
      slotCanvas,
      slotCanvas.width * 0.14,
      slotCanvas.height * 0.05,
      slotCanvas.width * 0.62,
      slotCanvas.height * 0.13,
      0,
      0,
      titleCanvas.width,
      titleCanvas.height
    );
  }

  // Angolo inferiore sinistro codice carta (da 84% a 97% altezza, da 4% a 46% larghezza)
  const codeCanvas = createOffscreenCanvas(240, 84);
  const codeCtx = codeCanvas.getContext('2d');
  if (codeCtx) {
    codeCtx.drawImage(
      slotCanvas,
      slotCanvas.width * 0.04,
      slotCanvas.height * 0.84,
      slotCanvas.width * 0.44,
      slotCanvas.height * 0.13,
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
    titleRegionDataUrl: enhanceForOcr(titleCanvas),
    codeRegionDataUrl: enhanceForOcr(codeCanvas),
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
 * applicando un piccolo margine interno per escludere la cornice esterna.
 */
export function sliceBinderGrid3x3(
  sourceCanvas: HTMLCanvasElement,
  autoSkipEmpty: boolean
): SlicedCardSlot[] {
  const results: SlicedCardSlot[] = [];
  const marginX = sourceCanvas.width * 0.03;
  const marginY = sourceCanvas.height * 0.03;
  const usableW = sourceCanvas.width - marginX * 2;
  const usableH = sourceCanvas.height - marginY * 2;
  const cellW = usableW / 3;
  const cellH = usableH / 3;

  let slotIndex = 0;
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const sx = marginX + col * cellW + cellW * 0.03;
      const sy = marginY + row * cellH + cellH * 0.03;
      const sw = cellW * 0.94;
      const sh = cellH * 0.94;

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
  maxDim = 1600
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
