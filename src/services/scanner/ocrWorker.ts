import { createWorker, PSM, type Worker as TesseractWorker } from 'tesseract.js';
import { extractExpansionCodeFromText } from '../../data/expansionCatalog';

export interface ParsedOcrHints {
  rawTitleText: string;
  rawCodeText: string;
  parsedName?: string;
  parsedNumber?: string;
  parsedSetTotal?: number;
  parsedSetCode?: string;
  resolvedSetId?: string;
}

let sharedWorkerPromise: Promise<TesseractWorker> | null = null;

async function getOcrWorker(): Promise<TesseractWorker> {
  if (!sharedWorkerPromise) {
    sharedWorkerPromise = createWorker('eng')
      .then(async (worker) => {
        try {
          // PSM.SINGLE_BLOCK (6) è molto più affidabile del default AUTO (3) su strisce corte di carte
          await worker.setParameters({
            tessedit_pageseg_mode: PSM.SINGLE_BLOCK,
          });
        } catch {
          // Ignora se non supportato
        }
        return worker;
      })
      .catch((err) => {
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

function fixOcrDigitToken(token: string): string {
  return token
    .replace(/[OoQD]/g, '0')
    .replace(/[Il|!]/g, '1')
    .replace(/[Zz]/g, '2')
    .replace(/[Ss]/g, '5')
    .replace(/[Bb]/g, '8');
}

/**
 * Estrae codice espansione (es. "SSP", "MEW"), numero carta (es. "025/165" -> "25", 165)
 * e nome Pokémon pulito dal footer e dalla fascia titolo, compensando le confusioni tipiche
 * dell'OCR (O->0, l/I->1, slash letto come I/l/|).
 */
export function parseOcrCardHints(rawTitleText: string, rawCodeText: string): ParsedOcrHints {
  const cleanCode = rawCodeText.replace(/\s+/g, ' ').trim();
  const cleanTitle = rawTitleText.replace(/\s+/g, ' ').trim();

  const expansionMeta = extractExpansionCodeFromText(cleanCode);

  let parsedNumber: string | undefined;
  let parsedSetTotal: number | undefined;

  // 1. Supporta Trainer/Galarian Gallery (es. "TG05/TG30", "GG10/GG70")
  const slashNormalized = cleanCode.replace(/[|\\]/g, '/');
  const tgMatch = /\b((?:TG|GG|SV|RC)\d{1,2})\s*\/\s*(?:TG|GG|SV|RC)?0*(\d{1,3})\b/i.exec(
    slashNormalized
  );

  // 2. Supporta "025/165" anche con errori OCR sulle cifre (es. "O25/l65", "057 / 19l")
  const fuzzySlashMatch = /([0-9OoQD Il|!ZzSsBb]{1,3})\s*[/|\\]\s*([0-9OoQD Il|!ZzSsBb]{2,3})/.exec(
    cleanCode
  );

  // 3. Supporta slash letto erroneamente come "I" o "l" in mezzo a 2 blocchi di cifre (es. "025I165", "057l191")
  const fusedSlashMatch = /\b([0-9Oo]{2,3})[Il|]([0-9Oo]{2,3})\b/.exec(cleanCode);

  // 4. Promo code nel footer (es. "SWSH100", "SVP 044")
  const promoMatch = /\b((?:SWSH|SVP|SMP|XYP|BWP)\s?-?\d{1,3})\b/i.exec(cleanCode);

  if (tgMatch) {
    parsedNumber = tgMatch[1].toUpperCase();
    parsedSetTotal = Number(tgMatch[2]);
  } else if (fuzzySlashMatch) {
    const leftDigits = fixOcrDigitToken(fuzzySlashMatch[1].replace(/\s+/g, ''));
    const rightDigits = fixOcrDigitToken(fuzzySlashMatch[2].replace(/\s+/g, ''));
    if (/^\d{1,3}$/.test(leftDigits) && /^\d{2,3}$/.test(rightDigits)) {
      const leftNum = Number(leftDigits);
      const rightNum = Number(rightDigits);
      if (leftNum > 0 && rightNum >= 15 && rightNum <= 350) {
        parsedNumber = String(leftNum);
        parsedSetTotal = rightNum;
      }
    }
  } else if (fusedSlashMatch) {
    const leftDigits = fixOcrDigitToken(fusedSlashMatch[1]);
    const rightDigits = fixOcrDigitToken(fusedSlashMatch[2]);
    if (/^\d{1,3}$/.test(leftDigits) && /^\d{2,3}$/.test(rightDigits)) {
      const leftNum = Number(leftDigits);
      const rightNum = Number(rightDigits);
      if (leftNum > 0 && rightNum >= 15 && rightNum <= 350) {
        parsedNumber = String(leftNum);
        parsedSetTotal = rightNum;
      }
    }
  } else if (promoMatch) {
    parsedNumber = promoMatch[1].replace(/[\s-]/g, '').toUpperCase();
  } else {
    // Fallback: numero puro plausibile nel footer (esclude anni di copyright tipo 2023/2024/2025)
    const digitMatches = Array.from(slashNormalized.matchAll(/\b0*(\d{1,3})\b/g));
    for (const m of digitMatches) {
      const n = Number(m[1]);
      if (n >= 1 && n <= 350) {
        parsedNumber = String(n);
        break;
      }
    }
  }

  if (!parsedSetTotal && expansionMeta) {
    parsedSetTotal = expansionMeta.printedTotal;
  }

  const strippedTitle = cleanTitle
    .replace(
      /\b(BASE|FASE\s*[12]|STAGE\s*[12]|BASIC|PS|HP|ALLENATORE|TRAINER|STRUMENTO|ITEM|AIUTO|SUPPORTER|STADIO|STADIUM|ENERGIA|ENERGY|EVOLVES|FROM)\b/gi,
      ' '
    )
    .replace(/[^a-zA-ZÀ-ÿ0-9'\- ]+/g, ' ')
    .replace(/\b\d{2,3}\b/g, ' ')
    .replace(/\b[a-zA-Z]\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const parsedName = strippedTitle.length >= 3 ? strippedTitle : undefined;

  return {
    rawTitleText: cleanTitle,
    rawCodeText: cleanCode,
    parsedName,
    parsedNumber,
    parsedSetTotal,
    parsedSetCode: expansionMeta?.code,
    resolvedSetId: expansionMeta?.setId,
  };
}

function mergeOcrHints(primary: ParsedOcrHints, secondary: ParsedOcrHints): ParsedOcrHints {
  return {
    rawTitleText: primary.parsedName ? primary.rawTitleText : secondary.rawTitleText || primary.rawTitleText,
    rawCodeText: primary.parsedNumber ? primary.rawCodeText : secondary.rawCodeText || primary.rawCodeText,
    parsedName:
      (primary.parsedName?.length ?? 0) >= (secondary.parsedName?.length ?? 0)
        ? primary.parsedName
        : secondary.parsedName,
    parsedNumber:
      primary.parsedNumber && primary.parsedSetTotal
        ? primary.parsedNumber
        : secondary.parsedNumber && secondary.parsedSetTotal
          ? secondary.parsedNumber
          : primary.parsedNumber ?? secondary.parsedNumber,
    parsedSetTotal: primary.parsedSetTotal ?? secondary.parsedSetTotal,
    parsedSetCode: primary.parsedSetCode ?? secondary.parsedSetCode,
    resolvedSetId: primary.resolvedSetId ?? secondary.resolvedSetId,
  };
}

export async function recognizeSlotRegions(
  titleRegionDataUrl: string,
  codeRegionDataUrl: string,
  options?: {
    titleRegionAltDataUrl?: string;
    codeRegionAltDataUrl?: string;
  }
): Promise<ParsedOcrHints> {
  const worker = await getOcrWorker();
  const [titleRes, codeRes] = await Promise.all([
    worker.recognize(titleRegionDataUrl),
    worker.recognize(codeRegionDataUrl),
  ]);

  let hints = parseOcrCardHints(titleRes.data.text ?? '', codeRes.data.text ?? '');

  // Passaggio 2 automatico (solo sulle parti mancanti) usando la versione a polarità invertita:
  // recupera carte scure, Full Art, ex e box set con testo bianco su sfondo nero!
  const needsCodeRetry = Boolean(
    options?.codeRegionAltDataUrl && (!hints.parsedNumber || !hints.parsedSetTotal)
  );
  const needsTitleRetry = Boolean(
    options?.titleRegionAltDataUrl && (!hints.parsedName || hints.parsedName.length < 4)
  );

  if (needsCodeRetry || needsTitleRetry) {
    try {
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    } catch {
      // Ignora
    }

    const [altTitleRes, altCodeRes] = await Promise.all([
      needsTitleRetry && options?.titleRegionAltDataUrl
        ? worker.recognize(options.titleRegionAltDataUrl)
        : Promise.resolve(null),
      needsCodeRetry && options?.codeRegionAltDataUrl
        ? worker.recognize(options.codeRegionAltDataUrl)
        : Promise.resolve(null),
    ]);

    try {
      await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_BLOCK });
    } catch {
      // Ignora
    }

    const altHints = parseOcrCardHints(
      altTitleRes?.data.text ?? '',
      altCodeRes?.data.text ?? ''
    );
    hints = mergeOcrHints(hints, altHints);
  }

  return hints;
}
