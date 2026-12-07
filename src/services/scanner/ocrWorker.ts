import { createWorker, type Worker as TesseractWorker } from 'tesseract.js';

export interface ParsedOcrHints {
  rawTitleText: string;
  rawCodeText: string;
  parsedName?: string;
  parsedNumber?: string;
  parsedSetTotal?: number;
}

let sharedWorkerPromise: Promise<TesseractWorker> | null = null;

async function getOcrWorker(): Promise<TesseractWorker> {
  if (!sharedWorkerPromise) {
    sharedWorkerPromise = createWorker('eng').catch((err) => {
      sharedWorkerPromise = null;
      throw err;
    });
  }
  return sharedWorkerPromise;
}

export async function terminateOcrWorker(): Promise<void> {
  if (sharedWorkerPromise) {
    const worker = await sharedWorkerPromise;
    await worker.terminate();
    sharedWorkerPromise = null;
  }
}

/**
 * Estrae numero carta (es. "025/165" -> number="25", setTotal=165) e nome Pokémon pulito.
 */
export function parseOcrCardHints(rawTitleText: string, rawCodeText: string): ParsedOcrHints {
  const cleanCode = rawCodeText.replace(/[|\\]/g, '/').replace(/\s+/g, ' ').trim();
  const cleanTitle = rawTitleText.replace(/\s+/g, ' ').trim();

  // Cerca pattern "025/165" o "25 / 165"
  const slashMatch = /0*(\d{1,3})\s*\/\s*0*(\d{1,3})/.exec(cleanCode);
  let parsedNumber: string | undefined;
  let parsedSetTotal: number | undefined;

  if (slashMatch) {
    parsedNumber = String(Number(slashMatch[1]));
    parsedSetTotal = Number(slashMatch[2]);
  } else {
    // Fallback se lo slash è stato letto male: cerca sequenza a 2-3 cifre isolata
    const digitsMatch = /\b0*(\d{1,3})\b/.exec(cleanCode);
    if (digitsMatch) {
      parsedNumber = String(Number(digitsMatch[1]));
    }
  }

  // Pulizia titolo: rimuove prefissi tipo "BASE", "FASE 1", "PS 70" e simboli spuri
  const strippedTitle = cleanTitle
    .replace(/\b(BASE|FASE\s*[12]|STAGE\s*[12]|BASIC|PS|HP)\b/gi, ' ')
    .replace(/[^a-zA-ZÀ-ÿ0-9'\- ]+/g, ' ')
    .replace(/\b\d{2,3}\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const parsedName = strippedTitle.length >= 3 ? strippedTitle : undefined;

  return {
    rawTitleText: cleanTitle,
    rawCodeText: cleanCode,
    parsedName,
    parsedNumber,
    parsedSetTotal,
  };
}

export async function recognizeSlotRegions(
  titleRegionDataUrl: string,
  codeRegionDataUrl: string
): Promise<ParsedOcrHints> {
  const worker = await getOcrWorker();
  const [titleRes, codeRes] = await Promise.all([
    worker.recognize(titleRegionDataUrl),
    worker.recognize(codeRegionDataUrl),
  ]);

  return parseOcrCardHints(titleRes.data.text ?? '', codeRes.data.text ?? '');
}
