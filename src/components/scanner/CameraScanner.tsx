import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera as CapCamera, CameraResultType, CameraSource } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { Camera, Grid3x3, ImagePlus, Sparkles } from 'lucide-react';
import { downloadFullSetForOffline } from '../../services/pokemonSearch';
import {
  canvasToCompressedJpegBase64,
  drawBlobOrDataUrlToCanvas,
  sliceBinderGrid3x3,
  sliceSingleCard,
} from '../../services/scanner/canvasSlicer3x3';
import {
  inferPageExpansionConsensus,
  matchScannedCard,
} from '../../services/scanner/cardMatcher';
import { detectMultipleCardsWithGemini } from '../../services/scanner/geminiVision';
import { recognizeSlotRegions, type ParsedOcrHints } from '../../services/scanner/ocrWorker';
import type { CatalogCard, PikalaVault, ScanMode } from '../../types/vault';
import { ModalDialog } from '../ui/ModalDialog';
import type { ScannedReviewItem } from './BatchScanReview';

interface CameraScannerProps {
  open: boolean;
  vault: PikalaVault;
  isOnline: boolean;
  onClose: () => void;
  onScanComplete: (items: ScannedReviewItem[]) => void;
  onCacheDiscoveredCards: (
    cards: CatalogCard[],
    setNames: Record<string, { name: string; totalCards: number }>
  ) => Promise<void>;
  onNavigateToProfileSettings: () => void;
}

// Proporzione fisica esatta di una carta Pokémon TCG (63 mm x 88 mm) e di una pagina 3x3
const CARD_ASPECT_RATIO = 63 / 88;

/**
 * Estrae dal video live esattamente il rettangolo verticale (object-cover 63:88)
 * che l'utente vede inquadrato nel mirino, alla massima risoluzione nativa dello stream.
 */
function captureCardAspectFromVideo(
  video: HTMLVideoElement,
  targetAspect = CARD_ASPECT_RATIO
): HTMLCanvasElement {
  const vw = video.videoWidth;
  const vh = video.videoHeight;
  const videoAspect = vw / Math.max(1, vh);

  let sx = 0;
  let sy = 0;
  let sw = vw;
  let sh = vh;

  if (videoAspect > targetAspect) {
    sw = Math.round(vh * targetAspect);
    sx = Math.round((vw - sw) / 2);
  } else {
    sh = Math.round(vw / targetAspect);
    sy = Math.round((vh - sh) / 2);
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, sw);
  canvas.height = Math.max(1, sh);
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
  }
  return canvas;
}

const MODE_TABS: Array<{ id: ScanMode; label: string; badge: string; icon: typeof Camera }> = [
  { id: 'single', label: 'Carta Singola', badge: 'Offline', icon: Camera },
  { id: 'binder_3x3', label: 'Pagina 3×3', badge: 'Offline', icon: Grid3x3 },
  { id: 'ai_multi', label: 'Multi AI', badge: 'BYOK', icon: Sparkles },
];

export function CameraScanner({
  open,
  vault,
  isOnline,
  onClose,
  onScanComplete,
  onCacheDiscoveredCards,
  onNavigateToProfileSettings,
}: CameraScannerProps) {
  const [mode, setMode] = useState<ScanMode>(vault.scannerSettings.defaultScanMode);
  const [processingMsg, setProcessingMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setMode(vault.scannerSettings.defaultScanMode);
  }, [vault.scannerSettings.defaultScanMode]);

  useEffect(() => {
    if (!open) {
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
        streamRef.current = null;
      }
      setCameraReady(false);
      return;
    }

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices ||
      !navigator.mediaDevices.getUserMedia
    ) {
      setCameraReady(false);
      return;
    }

    let cancelled = false;

    const startLiveCamera = async () => {
      try {
        // Su Android Capacitor garantisce che il permesso nativo CAMERA sia concesso prima di getUserMedia
        if (Capacitor.isNativePlatform()) {
          try {
            const perms = await CapCamera.checkPermissions();
            if (perms.camera !== 'granted') {
              await CapCamera.requestPermissions({ permissions: ['camera'] });
            }
          } catch {
            // Continua comunque con getUserMedia (gestito da BridgeWebChromeClient)
          }
        }

        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: 'environment' },
              width: { ideal: 1920 },
              height: { ideal: 1440 },
            },
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'environment' },
            audio: false,
          });
        }

        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }

        streamRef.current = stream;
        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play().catch(() => {});
        }
        if (!cancelled) {
          setCameraReady(true);
        }
      } catch {
        if (!cancelled) setCameraReady(false);
      }
    };

    void startLiveCamera();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        for (const track of streamRef.current.getTracks()) track.stop();
        streamRef.current = null;
      }
    };
  }, [open]);

  const processCapturedCanvas = async (canvas: HTMLCanvasElement) => {
    setErrorMsg(null);
    const allDiscovered: CatalogCard[] = [];
    const allDiscoveredSetNames: Record<string, { name: string; totalCards: number }> = {};

    try {
      if (mode === 'ai_multi') {
        const geminiKey = vault.scannerSettings.geminiApiKey?.trim();
        if (!geminiKey) {
          throw new Error(
            'Per la modalità Multi AI serve una chiave Gemini BYOK nelle Impostazioni Profilo.'
          );
        }
        if (!isOnline) {
          throw new Error(
            'La modalità Multi AI richiede connessione Internet. Usa Carta Singola o Pagina 3×3 offline!'
          );
        }

        setProcessingMsg('Analisi multi-carta con Gemini Vision in corso...');
        const base64 = canvasToCompressedJpegBase64(canvas, 0.82);
        const aiCards = await detectMultipleCardsWithGemini(base64, geminiKey);
        const fullThumb = canvas.toDataURL('image/jpeg', 0.72);

        const reviewItems: ScannedReviewItem[] = [];
        for (let i = 0; i < aiCards.length; i++) {
          const item = aiCards[i];
          setProcessingMsg(`Abbinamento automatico carta ${i + 1} di ${aiCards.length}...`);
          const match = await matchScannedCard(
            { name: item.name, number: item.number, setHint: item.setHint },
            {
              cachedSets: vault.cachedSets,
              isOnline,
              pokemonTcgApiKey: vault.scannerSettings.pokemonTcgApiKey,
            }
          );
          allDiscovered.push(...match.discoveredCards);
          Object.assign(allDiscoveredSetNames, match.discoveredSetNames);
          reviewItems.push({
            id: `ai-${i}-${Date.now()}`,
            slotLabel: `Carta #${i + 1}`,
            thumbnailDataUrl: fullThumb,
            detectedTextHint: `${item.name} ${item.number}`.trim(),
            matchedCard: match.matchedCard,
            confidence: match.confidence,
            selected: match.matchedCard !== null,
          });
        }

        if (allDiscovered.length > 0) {
          await onCacheDiscoveredCards(allDiscovered, allDiscoveredSetNames);
        }
        setProcessingMsg(null);
        onScanComplete(reviewItems);
        return;
      }

      if (mode === 'binder_3x3') {
        setProcessingMsg('Ritaglio pagina 3×3 e rimozione tasche vuote...');
        const slots = sliceBinderGrid3x3(canvas, vault.scannerSettings.autoSkipEmptySlots);
        const activeSlots = slots.filter((s) => !s.isEmpty);

        if (activeSlots.length === 0) {
          throw new Error(
            'Tutte le 9 tasche sembrano vuote. Avvicinati alla pagina o disattiva "Salta tasche vuote".'
          );
        }

        // Fase 1: OCR di tutte le tasche attive (con 2° passaggio automatico invertito se serve)
        const slotHints: ParsedOcrHints[] = [];
        for (let i = 0; i < activeSlots.length; i++) {
          const slot = activeSlots[i];
          setProcessingMsg(`Lettura OCR tasca ${i + 1} di ${activeSlots.length}...`);
          const hints = await recognizeSlotRegions(
            slot.titleRegionDataUrl,
            slot.codeRegionDataUrl,
            {
              titleRegionAltDataUrl: slot.titleRegionAltDataUrl,
              codeRegionAltDataUrl: slot.codeRegionAltDataUrl,
            }
          );
          slotHints.push(hints);
        }

        const consensus = inferPageExpansionConsensus(slotHints);

        // Fase 1.5: Pre-fetch una tantum delle espansioni rilevate sulla pagina (es. 1 sola chiamata TCGdex ~40 KB)
        // così tutte le 9 carte si abbinano istantaneamente offline anche con OCR parziale!
        const workingCachedSets = { ...vault.cachedSets };
        if (isOnline) {
          const setsToPrefetch = new Set<string>();
          if (consensus.consensusSetId) setsToPrefetch.add(consensus.consensusSetId);
          for (const h of slotHints) {
            if (h.resolvedSetId) setsToPrefetch.add(h.resolvedSetId);
          }

          for (const setId of setsToPrefetch) {
            const existing = workingCachedSets[setId];
            if (existing && !existing.isSeedSubset && existing.cards.length >= 25) {
              continue;
            }
            setProcessingMsg(`Caricamento catalogo espansione ${setId.toUpperCase()}...`);
            try {
              const fullSet = await downloadFullSetForOffline(
                setId,
                existing?.name,
                vault.scannerSettings.pokemonTcgApiKey
              );
              workingCachedSets[fullSet.setId] = fullSet;
              allDiscovered.push(...fullSet.cards);
              allDiscoveredSetNames[fullSet.setId] = {
                name: fullSet.name,
                totalCards: fullSet.totalCards,
              };
            } catch {
              // Continua comunque con matching per singola tasca
            }
          }
        }

        // Fase 2: Abbinamento automatico in piccoli batch paralleli (3 alla volta)
        const reviewItems: ScannedReviewItem[] = new Array(activeSlots.length);
        const batchSize = 3;
        for (let start = 0; start < activeSlots.length; start += batchSize) {
          const end = Math.min(start + batchSize, activeSlots.length);
          setProcessingMsg(`Abbinamento automatico tasche ${start + 1}–${end} di ${activeSlots.length}...`);
          await Promise.all(
            activeSlots.slice(start, end).map(async (slot, offset) => {
              const idx = start + offset;
              const hints = slotHints[idx];
              const hasExplicitSetSignal = Boolean(hints.resolvedSetId || hints.parsedSetTotal);
              const match = await matchScannedCard(
                {
                  name: hints.parsedName,
                  number: hints.parsedNumber,
                  setId: hints.resolvedSetId,
                  setTotal:
                    hints.parsedSetTotal ??
                    (hasExplicitSetSignal ? undefined : consensus.consensusSetTotal),
                },
                {
                  cachedSets: workingCachedSets,
                  fallbackSetId: hasExplicitSetSignal ? undefined : consensus.consensusSetId,
                  isOnline,
                  pokemonTcgApiKey: vault.scannerSettings.pokemonTcgApiKey,
                }
              );

              allDiscovered.push(...match.discoveredCards);
              Object.assign(allDiscoveredSetNames, match.discoveredSetNames);
              reviewItems[idx] = {
                id: `slot-${slot.slotIndex}-${Date.now()}`,
                slotLabel: `Riga ${slot.row + 1}, Col ${slot.col + 1}`,
                thumbnailDataUrl: slot.thumbnailDataUrl,
                detectedTextHint: [hints.parsedSetCode, hints.parsedName, hints.parsedNumber]
                  .filter(Boolean)
                  .join(' · '),
                matchedCard: match.matchedCard,
                confidence: match.confidence,
                selected: match.matchedCard !== null,
              };
            })
          );
        }

        if (allDiscovered.length > 0) {
          await onCacheDiscoveredCards(allDiscovered, allDiscoveredSetNames);
        }
        setProcessingMsg(null);
        onScanComplete(reviewItems);
        return;
      }

      // Modalità 1: Carta Singola Offline (riconoscimento automatico espansione)
      setProcessingMsg('Lettura OCR e riconoscimento espansione...');
      const singleSlot = sliceSingleCard(canvas);
      const hints = await recognizeSlotRegions(
        singleSlot.titleRegionDataUrl,
        singleSlot.codeRegionDataUrl,
        {
          titleRegionAltDataUrl: singleSlot.titleRegionAltDataUrl,
          codeRegionAltDataUrl: singleSlot.codeRegionAltDataUrl,
        }
      );
      const match = await matchScannedCard(
        {
          name: hints.parsedName,
          number: hints.parsedNumber,
          setTotal: hints.parsedSetTotal,
          setId: hints.resolvedSetId,
        },
        {
          cachedSets: vault.cachedSets,
          isOnline,
          pokemonTcgApiKey: vault.scannerSettings.pokemonTcgApiKey,
        }
      );

      if (match.discoveredCards.length > 0) {
        await onCacheDiscoveredCards(match.discoveredCards, match.discoveredSetNames);
      }

      setProcessingMsg(null);
      onScanComplete([
        {
          id: `single-${Date.now()}`,
          slotLabel: 'Carta Singola',
          thumbnailDataUrl: singleSlot.thumbnailDataUrl,
          detectedTextHint: [hints.parsedSetCode, hints.parsedName, hints.parsedNumber]
            .filter(Boolean)
            .join(' · '),
          matchedCard: match.matchedCard,
          confidence: match.confidence,
          selected: match.matchedCard !== null,
        },
      ]);
    } catch (err) {
      setProcessingMsg(null);
      setErrorMsg(
        err instanceof Error ? err.message : 'Errore durante l’elaborazione della scansione.'
      );
    }
  };

  const handleCaptureLiveFrame = async () => {
    // 1. Scatto istantaneo (1 solo tap!) direttamente dall'anteprima live verticale 63:88
    const video = videoRef.current;
    if (video && cameraReady && video.videoWidth > 0 && video.videoHeight > 0) {
      const canvas = captureCardAspectFromVideo(video, CARD_ASPECT_RATIO);
      await processCapturedCanvas(canvas);
      return;
    }

    // 2. Fallback fotocamera nativa diretta (senza menu di scelta Fotocamera/Galleria) se lo stream live non è attivo
    const targetMaxDim = mode === 'binder_3x3' ? 2600 : 1800;
    if (Capacitor.isNativePlatform()) {
      try {
        const photo = await CapCamera.getPhoto({
          quality: 92,
          source: CameraSource.Camera,
          resultType: CameraResultType.DataUrl,
        });
        if (photo.dataUrl) {
          const canvas = await drawBlobOrDataUrlToCanvas(photo.dataUrl, targetMaxDim);
          await processCapturedCanvas(canvas);
          return;
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Scatto fotocamera annullato.');
        return;
      }
    }

    fileInputRef.current?.click();
  };

  const handleGalleryUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const targetMaxDim = mode === 'binder_3x3' ? 2600 : 1800;
    const canvas = await drawBlobOrDataUrlToCanvas(file, targetMaxDim);
    await processCapturedCanvas(canvas);
  };

  const hasGeminiKey = Boolean(vault.scannerSettings.geminiApiKey?.trim());

  return (
    <ModalDialog open={open} onClose={onClose} title="Scanner Carte PikaLa" maxWidthClass="max-w-lg">
      <div className="space-y-3.5">
        {/* Selettore Modalità 3 Tab [REQ-07] */}
        <div className="grid grid-cols-3 gap-1.5">
          {MODE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setMode(tab.id);
                  setErrorMsg(null);
                }}
                className={`min-h-12 px-2 py-1.5 rounded-2xl border text-center flex flex-col items-center justify-center transition ${
                  active
                    ? 'bg-pikala-navy text-pikala-yellow border-pikala-navy shadow-xs'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <Icon className="w-4 h-4 mb-0.5" />
                <span className="text-[11px] font-extrabold leading-tight">{tab.label}</span>
                <span className="text-[9px] font-bold opacity-80">{tab.badge}</span>
              </button>
            );
          })}
        </div>

        {/* Badge Riconoscimento Automatico Espansione */}
        <div className="rounded-2xl bg-blue-50 border border-blue-200 px-3 py-2 text-xs font-bold text-pikala-navy flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-pikala-blue shrink-0" />
          <span>
            Espansione rilevata in automatico dal codice in basso e dal nome della carta.
          </span>
        </div>

        {mode === 'ai_multi' && !hasGeminiKey && (
          <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3 text-xs font-bold text-amber-950 flex items-center justify-between gap-2">
            <span>Inserisci la tua chiave Gemini (BYOK) nel Profilo per abilitare Multi AI.</span>
            <button
              type="button"
              onClick={() => {
                onClose();
                onNavigateToProfileSettings();
              }}
              className="min-h-10 px-3 rounded-xl bg-pikala-navy text-pikala-yellow text-[11px] font-extrabold shrink-0"
            >
              Impostazioni
            </button>
          </div>
        )}

        {/* Anteprima Fotocamera Rettangolare Verticale (proporzione carta Pokémon 63x88 mm) */}
        <div className="relative mx-auto w-full max-w-[270px] sm:max-w-[305px] aspect-[63/88] rounded-3xl overflow-hidden bg-slate-900 border-2 border-pikala-yellow/70 shadow-md flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            onLoadedMetadata={() => setCameraReady(true)}
            className={`w-full h-full object-cover ${cameraReady ? 'block' : 'hidden'}`}
          />

          {!cameraReady && (
            <div className="text-center px-5 text-white/85 space-y-2">
              <Camera className="w-10 h-10 mx-auto text-pikala-yellow" />
              <p className="text-xs font-bold leading-snug">
                {Capacitor.isNativePlatform()
                  ? 'Avvio anteprima fotocamera... oppure premi «Scatta Foto» per scattare subito.'
                  : 'Fotocamera live non disponibile o permesso negato. Puoi caricare una foto dalla galleria!'}
              </p>
            </div>
          )}

          {/* Overlay mirino rettangolare verticale per Carta Singola */}
          {mode === 'single' && (
            <div className="absolute inset-3 border-2 border-pikala-yellow/90 rounded-2xl pointer-events-none flex flex-col justify-between p-2">
              <div className="h-8 border border-dashed border-emerald-400 bg-emerald-400/15 rounded-lg flex items-center justify-center px-1 text-center">
                <span className="text-[10px] font-black text-white drop-shadow">
                  NOME POKÉMON
                </span>
              </div>
              <div className="w-full h-8 border border-dashed border-pikala-yellow bg-pikala-yellow/20 rounded-lg flex items-center justify-center px-1 text-center">
                <span className="text-[9px] font-black text-white drop-shadow">
                  CODICE &amp; NUMERO (es. SSP 057/191)
                </span>
              </div>
            </div>
          )}

          {/* Overlay 3x3: ogni tasca ha la stessa proporzione verticale 63:88 di una carta reale */}
          {mode === 'binder_3x3' && (
            <div className="absolute inset-2.5 grid grid-cols-3 grid-rows-3 gap-1.5 pointer-events-none">
              {Array.from({ length: 9 }).map((_, idx) => (
                <div
                  key={idx}
                  className="border-2 border-pikala-yellow/80 rounded-lg bg-pikala-yellow/5"
                />
              ))}
            </div>
          )}
        </div>

        {processingMsg && (
          <div className="rounded-2xl bg-blue-50 border border-blue-200 px-3.5 py-2.5 text-xs font-extrabold text-pikala-blue text-center">
            {processingMsg}
          </div>
        )}

        {errorMsg && (
          <div className="rounded-2xl bg-rose-50 border border-rose-200 px-3.5 py-2.5 text-xs font-bold text-rose-800">
            {errorMsg}
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={Boolean(processingMsg)}
            onClick={() => void handleCaptureLiveFrame()}
            className="min-h-12 px-4 rounded-2xl bg-pikala-yellow text-pikala-navy font-black text-sm inline-flex items-center justify-center gap-2 shadow disabled:opacity-50"
          >
            <Camera className="w-4 h-4" />
            Scatta Foto
          </button>

          <button
            type="button"
            disabled={Boolean(processingMsg)}
            onClick={() => fileInputRef.current?.click()}
            className="min-h-12 px-4 rounded-2xl bg-slate-100 hover:bg-slate-200 text-pikala-navy font-extrabold text-xs inline-flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <ImagePlus className="w-4 h-4" />
            Carica Immagine
          </button>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={(e) => void handleGalleryUpload(e)}
            className="hidden"
          />
        </div>
      </div>
    </ModalDialog>
  );
}
