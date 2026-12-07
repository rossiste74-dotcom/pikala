import { describe, expect, it } from 'vitest';
import { STARTER_SETS_SEED } from '../data/starterSetsSeed';
import { matchCardInLocalCache } from '../services/scanner/cardMatcher';
import { detectEmptyBinderSlot } from '../services/scanner/emptySlotDetector';
import { parseOcrCardHints } from '../services/scanner/ocrWorker';

describe('scannerPipeline — Filtro tasche vuote, OCR parser & Matcher [REQ-07a]', () => {
  it('scarta una tasca vuota uniforme (bassa varianza)', () => {
    const w = 60;
    const h = 80;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < rgba.length; i += 4) {
      rgba[i] = 220;
      rgba[i + 1] = 222;
      rgba[i + 2] = 225;
      rgba[i + 3] = 255;
    }
    const res = detectEmptyBinderSlot(rgba, w, h);
    expect(res.isEmpty).toBe(true);
  });

  it('mantiene una tasca con carta illustrata (alta varianza e bordi)', () => {
    const w = 60;
    const h = 80;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const idx = (y * w + x) * 4;
        const stripe = ((x + y) % 4 < 2) ? 245 : 35;
        rgba[idx] = stripe;
        rgba[idx + 1] = (x * 4) % 255;
        rgba[idx + 2] = 120;
        rgba[idx + 3] = 255;
      }
    }
    const res = detectEmptyBinderSlot(rgba, w, h);
    expect(res.isEmpty).toBe(false);
  });

  it('estrae numero/totale e nome pulito da testo OCR', () => {
    const hints = parseOcrCardHints('FASE 1 Pikachu ex 200', '057 / 191 •');
    expect(hints.parsedNumber).toBe('57');
    expect(hints.parsedSetTotal).toBe(191);
    expect(hints.parsedName).toBe('Pikachu ex');
  });

  it('abbina correttamente la carta nel set locale dalla cache', () => {
    const match = matchCardInLocalCache(
      { name: 'Pikachu ex', number: '057/191', setTotal: 191 },
      STARTER_SETS_SEED,
      'sv8'
    );
    expect(match.matchedCard?.cardId).toBe('sv8-57');
    expect(match.confidence).toBe('high');
  });
});
