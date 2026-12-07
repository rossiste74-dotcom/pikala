export interface GeminiDetectedCard {
  name: string;
  number: string;
  setHint: string;
}

const GEMINI_ENDPOINT =
  'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent';

/**
 * [REQ-07b] Invia un'immagine compressa (carte sparse sul tavolo) a Gemini Vision (BYOK)
 * richiedendo un array JSON strutturato: [{ name, number, setHint }].
 */
export async function detectMultipleCardsWithGemini(
  jpegBase64: string,
  apiKey: string
): Promise<GeminiDetectedCard[]> {
  const cleanKey = apiKey.trim();
  if (!cleanKey) {
    throw new Error(
      'Chiave API Gemini mancante. Configurala nelle impostazioni del Profilo (BYOK).'
    );
  }

  const prompt =
    'Analizza questa foto contenente una o più carte Pokémon TCG sul tavolo o in un raccoglitore. ' +
    'Restituisci ESCLUSIVAMENTE un array JSON valido di oggetti con queste chiavi esatte: ' +
    '"name" (nome del Pokémon o carta Allenatore), "number" (numero carta es. "025/165" oppure stringa vuota se illeggibile), ' +
    '"setHint" (sigla o indizio espansione se visibile, altrimenti stringa vuota). ' +
    'Ignora sfondi vuoti o oggetti non Pokémon.';

  const response = await fetch(GEMINI_ENDPOINT, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': cleanKey,
    },
    body: JSON.stringify({
      contents: [
        {
          parts: [
            { text: prompt },
            {
              inline_data: {
                mime_type: 'image/jpeg',
                data: jpegBase64,
              },
            },
          ],
        },
      ],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: 'application/json',
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `Errore Gemini Vision (${response.status}): verifica la tua chiave API nelle impostazioni. ${errText.slice(0, 120)}`
    );
  }

  const payload = (await response.json()) as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: string }> };
    }>;
  };

  const rawText = payload.candidates?.[0]?.content?.parts?.[0]?.text ?? '[]';
  const cleanedJson = rawText
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  let parsed: unknown;
  try {
    parsed = JSON.parse(cleanedJson);
  } catch {
    throw new Error('Gemini ha restituito una risposta non valida in JSON.');
  }

  if (!Array.isArray(parsed)) {
    return [];
  }

  return parsed
    .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
    .map((item) => ({
      name: String(item.name ?? '').trim(),
      number: String(item.number ?? '').trim(),
      setHint: String(item.setHint ?? '').trim(),
    }))
    .filter((item) => item.name.length > 0 || item.number.length > 0);
}
