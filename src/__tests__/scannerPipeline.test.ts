import { describe, expect, it } from 'vitest';
import { STARTER_SETS_SEED } from '../data/starterSetsSeed';
import {
  inferPageExpansionConsensus,
  matchCardInLocalCache,
} from '../services/scanner/cardMatcher';
import { detectEmptyBinderSlot } from '../services/scanner/emptySlotDetector';
import { parseOcrCardHints } from '../services/scanner/ocrWorker';

describe('scannerPipeline — Filtro tasche vuote, OCR automatico espansione & Matcher [REQ-07a]', () => {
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
        const stripe = (x + y) % 4 < 2 ? 245 : 35;
        rgba[idx] = stripe;
        rgba[idx + 1] = (x * 4) % 255;
        rgba[idx + 2] = 120;
        rgba[idx + 3] = 255;
      }
    }
    const res = detectEmptyBinderSlot(rgba, w, h);
    expect(res.isEmpty).toBe(false);
  });

  it('estrae automaticamente codice espansione, numero/totale e nome pulito dal testo OCR', () => {
    const hints = parseOcrCardHints('FASE 1 Pikachu ex 200', 'SSP H 057 / 191 •');
    expect(hints.parsedSetCode).toBe('SSP');
    expect(hints.resolvedSetId).toBe('sv8');
    expect(hints.parsedNumber).toBe('57');
    expect(hints.parsedSetTotal).toBe(191);
    expect(hints.parsedName).toBe('Pikachu ex');
  });

  it('abbina automaticamente la carta alla sua espansione senza selezionare alcun set manuale', () => {
    const match = matchCardInLocalCache(
      { name: 'Pikachu ex', number: '057/191', setTotal: 191, setId: 'sv8' },
      STARTER_SETS_SEED
    );
    expect(match.matchedCard?.cardId).toBe('sv8-57');
    expect(match.matchedCard?.setId).toBe('sv8');
    expect(match.confidence).toBe('high');
  });

  it('evita falsi positivi su espansioni diverse (es. 025/191 non abbina Pikachu 025/165 di 151)', () => {
    const match = matchCardInLocalCache(
      { number: '025/191', setTotal: 191, setId: 'sv8' },
      STARTER_SETS_SEED
    );
    expect(match.matchedCard).toBeNull();
  });

  it('deduce il consenso espansione della pagina 3x3 solo dove >=2 tasche concordano', () => {
    const consensus = inferPageExpansionConsensus([
      parseOcrCardHints('Bulbasaur', 'MEW 001/165'),
      parseOcrCardHints('Ivysaur', 'MEW 002/165'),
      parseOcrCardHints('Venusaur ex', '003'), // codice set/totale abbagliato
    ]);
    expect(consensus.consensusSetId).toBe('sv3pt5');
    expect(consensus.consensusSetTotal).toBe(165);
  });

  it('corregge confusioni OCR tipiche sui codici (O->0, l/I->1, slash fuso) e deduce setId dal totale pagina', () => {
    const h1 = parseOcrCardHints('Pikachu', 'O25/l65');
    expect(h1.parsedNumber).toBe('25');
    expect(h1.parsedSetTotal).toBe(165);

    const h2 = parseOcrCardHints('Pikachu ex', '057I191');
    expect(h2.parsedNumber).toBe('57');
    expect(h2.parsedSetTotal).toBe(191);

    const h3 = parseOcrCardHints('Ceruledge ex', '036/191');
    const consensus = inferPageExpansionConsensus([h2, h3]);
    expect(consensus.consensusSetTotal).toBe(191);
    expect(consensus.consensusSetId).toBe('sv8');
  });
});
