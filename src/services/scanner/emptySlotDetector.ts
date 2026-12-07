export interface EmptySlotMetrics {
  isEmpty: boolean;
  luminanceStdDev: number;
  edgeDensity: number;
}

/**
 * [REQ-07a] Analizza i pixel RGBA di una cella ritagliata dalla pagina 3x3.
 * Le tasche vuote (sfondo tavolo uniforme o plastica trasparente) hanno bassa varianza
 * di luminanza e pochissimi bordi netti rispetto a una carta Pokémon stampata.
 */
export function detectEmptyBinderSlot(
  rgba: Uint8ClampedArray,
  width: number,
  height: number
): EmptySlotMetrics {
  if (width < 8 || height < 8 || rgba.length < width * height * 4) {
    return { isEmpty: true, luminanceStdDev: 0, edgeDensity: 0 };
  }

  // Escludiamo il 15% esterno per evitare i riflessi della cucitura della tasca
  const startX = Math.floor(width * 0.15);
  const endX = Math.ceil(width * 0.85);
  const startY = Math.floor(height * 0.15);
  const endY = Math.ceil(height * 0.85);

  const luminances: number[] = [];
  let sum = 0;
  let edgeHits = 0;
  let totalPairs = 0;

  for (let y = startY; y < endY; y += 2) {
    for (let x = startX; x < endX; x += 2) {
      const idx = (y * width + x) * 4;
      const lum = 0.299 * rgba[idx] + 0.587 * rgba[idx + 1] + 0.114 * rgba[idx + 2];
      luminances.push(lum);
      sum += lum;

      if (x + 2 < endX) {
        const rightIdx = (y * width + (x + 2)) * 4;
        const rightLum =
          0.299 * rgba[rightIdx] + 0.587 * rgba[rightIdx + 1] + 0.114 * rgba[rightIdx + 2];
        if (Math.abs(lum - rightLum) > 22) {
          edgeHits += 1;
        }
        totalPairs += 1;
      }
    }
  }

  if (luminances.length === 0) {
    return { isEmpty: true, luminanceStdDev: 0, edgeDensity: 0 };
  }

  const mean = sum / luminances.length;
  let varianceSum = 0;
  for (const lum of luminances) {
    const diff = lum - mean;
    varianceSum += diff * diff;
  }

  const luminanceStdDev = Number(Math.sqrt(varianceSum / luminances.length).toFixed(2));
  const edgeDensity = totalPairs > 0 ? Number((edgeHits / totalPairs).toFixed(4)) : 0;

  // Soglie tarate per distinguere carta illustrata da tasca vuota/uniforme
  const isEmpty = luminanceStdDev < 18 && edgeDensity < 0.035;
  return { isEmpty, luminanceStdDev, edgeDensity };
}
