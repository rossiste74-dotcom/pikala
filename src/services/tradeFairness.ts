import type { TradeSlotItem, TrafficLightColor } from '../types/vault';
import { getEffectiveCardPriceEur } from './pricingEngine';

export interface TradeFairnessEvaluation {
  giveTotalEur: number;
  receiveTotalEur: number;
  diffEur: number; // receiveTotalEur - giveTotalEur (negativo = ci perdi)
  diffPercent: number; // 0..100+ arrotondato a 1 decimale
  light: TrafficLightColor;
  headline: string;
  advice: string;
  hasEstimatedPrices: boolean;
}

/**
 * [REQ-09] Calcola l'equità dello scambio confrontando il valore di mercato (o stima per rarità):
 * - Verde: <= 15%
 * - Giallo: 16% .. 35%
 * - Rosso: > 35%
 */
export function calculateTradeFairness(
  giveItems: TradeSlotItem[],
  receiveItems: TradeSlotItem[]
): TradeFairnessEvaluation {
  let giveTotalEur = 0;
  let receiveTotalEur = 0;
  let hasEstimatedPrices = false;

  for (const item of giveItems) {
    if (item.qty <= 0) continue;
    const { priceEur, isEstimate } = getEffectiveCardPriceEur(item.card);
    if (isEstimate) hasEstimatedPrices = true;
    giveTotalEur += priceEur * item.qty;
  }

  for (const item of receiveItems) {
    if (item.qty <= 0) continue;
    const { priceEur, isEstimate } = getEffectiveCardPriceEur(item.card);
    if (isEstimate) hasEstimatedPrices = true;
    receiveTotalEur += priceEur * item.qty;
  }

  giveTotalEur = Number(giveTotalEur.toFixed(2));
  receiveTotalEur = Number(receiveTotalEur.toFixed(2));
  const diffEur = Number((receiveTotalEur - giveTotalEur).toFixed(2));

  if (giveTotalEur === 0 && receiveTotalEur === 0) {
    return {
      giveTotalEur: 0,
      receiveTotalEur: 0,
      diffEur: 0,
      diffPercent: 0,
      light: 'green',
      headline: 'Seleziona le carte da scambiare',
      advice: 'Aggiungi carte in "Io do" e "Io ricevo" per controllare se lo scambio è giusto.',
      hasEstimatedPrices: false,
    };
  }

  const maxSide = Math.max(giveTotalEur, receiveTotalEur, 0.01);
  const rawPct = (Math.abs(diffEur) / maxSide) * 100;
  const diffPercent = Number(rawPct.toFixed(1));

  if (diffPercent <= 15) {
    return {
      giveTotalEur,
      receiveTotalEur,
      diffEur,
      diffPercent,
      light: 'green',
      headline: 'Semaforo Verde: Scambio Equo!',
      advice:
        'I valori delle carte sono quasi uguali (differenza entro il 15%). Ottimo scambio per entrambi!',
      hasEstimatedPrices,
    };
  }

  const losingSide = diffEur < 0 ? 'tu' : 'il tuo amico';
  const absDiffText = `${Math.abs(diffEur).toFixed(2).replace('.', ',')} €`;

  if (diffPercent <= 35) {
    return {
      giveTotalEur,
      receiveTotalEur,
      diffEur,
      diffPercent,
      light: 'yellow',
      headline: 'Semaforo Giallo: Scambio Leggermente Sbilanciato',
      advice:
        losingSide === 'tu'
          ? `Le tue carte valgono circa ${absDiffText} in più (${diffPercent}%). Chiedi una carta extra per pareggiare!`
          : `Ricevi circa ${absDiffText} in più (${diffPercent}%). Se è un amico, puoi offrire una piccola carta extra.`,
      hasEstimatedPrices,
    };
  }

  return {
    giveTotalEur,
    receiveTotalEur,
    diffEur,
    diffPercent,
    light: 'red',
    headline:
      losingSide === 'tu'
        ? 'Semaforo Rosso: Attenzione, Scambio Molto Svantaggioso!'
        : 'Semaforo Rosso: Scambio Molto Sbilanciato',
    advice:
      losingSide === 'tu'
        ? `Fermo! Stai dando carte che valgono ${absDiffText} in più rispetto a ciò che ricevi (${diffPercent}% di differenza).`
        : `La differenza è del ${diffPercent}% (${absDiffText} a tuo favore). Meglio bilanciare lo scambio prima di confermare.`,
    hasEstimatedPrices,
  };
}
