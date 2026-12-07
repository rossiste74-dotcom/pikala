import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Camera as CapCamera, CameraResultType } from '@capacitor/camera';
import { Capacitor } from '@capacitor/core';
import { Camera, Grid3x3, ImagePlus, Sparkles } from 'lucide-react';
import {
  canvasToCompressedJpegBase64,
  drawBlobOrDataUrlToCanvas,
  sliceBinderGrid3x3,
  sliceSingleCard,
} from '../../services/scanner/canvasSlicer3x3';
import { matchScannedCard } from '../../services/scanner/cardMatcher';
import { detectMultipleCardsWithGemini } from '../../services/scanner/geminiVision';
import { recognizeSlotRegions } from '../../services/scanner/ocrWorker';
import type { CatalogCard, PikalaVault, ScanMode } from '../../types/vault';
import { ModalDialog } from '../ui/ModalDialog';
import type { ScannedReviewItem } from './BatchScanReview';

interface CameraScannerProps {
  open: boolean;
  vault: PikalaVault;
  isOnline: boolean;
  preferredSetId: string;
  onClose: () => void;
  onScanComplete: (items: ScannedReviewItem[]) => void;
  onCacheDiscoveredCards: (
    cards: CatalogCard[],
    setNames: Record<string, { name: string; totalCards: number }>
  ) => Promise<void>;
  onNavigateToProfileSettings: () => void;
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
  preferredSetId,
  onClose,
  onScanComplete,
  onCacheDiscoveredCards,
  onNavigateToProfileSettings,
}: CameraScannerProps) {
  const [mode, setMode] = useState<ScanMode>(vault.scannerSettings.defaultScanMode);
  const [targetSetId, setTargetSetId] = useState<string>(preferredSetId);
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
    setTargetSetId(preferredSetId);
  }, [preferredSetId]);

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
    void navigator.mediaDevices
      .getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
        audio: false,
      })
      .then((stream) => {
        if (cancelled) {
          for (const track of stream.getTracks()) track.stop();
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
        setCameraReady(true);
      })
      .catch(() => {
        if (!cancelled) setCameraReady(false);
      });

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
          setProcessingMsg(`Abbinamento carta ${i + 1} di ${aiCards.length}...`);
          const match = await matchScannedCard(
            { name: item.name, number: item.number, setHint: item.setHint },
            {
              cachedSets: vault.cachedSets,
              preferredSetId: targetSetId,
              isOnline,
              pokemonTcgApiKey: vault.scannerSettings.pokemonTcgApiKey,
            }
          );
          allDiscovered.push(...match.discoveredCards);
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
          await onCacheDiscoveredCards(allDiscovered, {});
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

        const reviewItems: ScannedReviewItem[] = [];
        for (let i = 0; i < activeSlots.length; i++) {
          const slot = activeSlots[i];
          setProcessingMsg(`OCR locale tasca ${i + 1} di ${activeSlots.length}...`);
          const hints = await recognizeSlotRegions(
            slot.titleRegionDataUrl,
            slot.codeRegionDataUrl
          );
          const match = await matchScannedCard(
            {
              name: hints.parsedName,
              number: hints.parsedNumber,
              setTotal: hints.parsedSetTotal,
            },
            {
              cachedSets: vault.cachedSets,
              preferredSetId: targetSetId,
              isOnline,
              pokemonTcgApiKey: vault.scannerSettings.pokemonTcgApiKey,
            }
          );
          allDiscovered.push(...match.discoveredCards);
          reviewItems.push({
            id: `slot-${slot.slotIndex}-${Date.now()}`,
            slotLabel: `Riga ${slot.row + 1}, Col ${slot.col + 1}`,
            thumbnailDataUrl: slot.thumbnailDataUrl,
            detectedTextHint: [hints.parsedName, hints.parsedNumber].filter(Boolean).join(' · '),
            matchedCard: match.matchedCard,
            confidence: match.confidence,
            selected: match.matchedCard !== null,
          });
        }

        if (allDiscovered.length > 0) {
          await onCacheDiscoveredCards(allDiscovered, {});
        }
        setProcessingMsg(null);
        onScanComplete(reviewItems);
        return;
      }

      // Modalità 1: Carta Singola Offline
      setProcessingMsg('Lettura OCR della carta in corso...');
      const singleSlot = sliceSingleCard(canvas);
      const hints = await recognizeSlotRegions(
        singleSlot.titleRegionDataUrl,
        singleSlot.codeRegionDataUrl
      );
      const match = await matchScannedCard(
        {
          name: hints.parsedName,
          number: hints.parsedNumber,
          setTotal: hints.parsedSetTotal,
        },
        {
          cachedSets: vault.cachedSets,
          preferredSetId: targetSetId,
          isOnline,
          pokemonTcgApiKey: vault.scannerSettings.pokemonTcgApiKey,
        }
      );

      if (match.discoveredCards.length > 0) {
        await onCacheDiscoveredCards(match.discoveredCards, {});
      }

      setProcessingMsg(null);
      onScanComplete([
        {
          id: `single-${Date.now()}`,
          slotLabel: 'Carta Singola',
          thumbnailDataUrl: singleSlot.thumbnailDataUrl,
          detectedTextHint: [hints.parsedName, hints.parsedNumber].filter(Boolean).join(' · '),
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
    if (Capacitor.isNativePlatform()) {
      try {
        const photo = await CapCamera.getPhoto({
          quality: 85,
          resultType: CameraResultType.DataUrl,
        });
        if (photo.dataUrl) {
          const canvas = await drawBlobOrDataUrlToCanvas(photo.dataUrl);
          await processCapturedCanvas(canvas);
          return;
        }
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Scatto fotocamera annullato.');
        return;
      }
    }

    const video = videoRef.current;
    if (!video || !cameraReady || video.videoWidth === 0) {
      fileInputRef.current?.click();
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    }
    await processCapturedCanvas(canvas);
  };

  const handleGalleryUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const canvas = await drawBlobOrDataUrlToCanvas(file);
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

        {/* Set preferito per disambiguare numeri uguali */}
        <div className="flex items-center gap-2">
          <label htmlFor="scan-set" className="text-xs font-extrabold text-slate-600 shrink-0">
            Set attivo:
          </label>
          <select
            id="scan-set"
            value={targetSetId}
            onChange={(e) => setTargetSetId(e.target.value)}
            className="flex-1 min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-pikala-navy"
          >
            {Object.values(vault.cachedSets).map((s) => (
              <option key={s.setId} value={s.setId}>
                {s.name}
              </option>
            ))}
          </select>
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

        {/* Anteprima Fotocamera con Mirini Dedicati */}
        <div className="relative w-full aspect-[4/3] rounded-3xl overflow-hidden bg-slate-900 border-2 border-pikala-navy/20 flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${cameraReady ? 'block' : 'hidden'}`}
          />

          {!cameraReady && (
            <div className="text-center px-6 text-white/85 space-y-2">
              <Camera className="w-10 h-10 mx-auto text-pikala-yellow" />
              <p className="text-xs font-bold">
                Fotocamera live non disponibile su questo browser o permesso negato. Puoi caricare
                subito una foto dalla galleria!
              </p>
            </div>
          )}

          {/* Overlay mirini per singola o griglia 3x3 */}
          {mode === 'single' && (
            <div className="absolute inset-6 border-2 border-pikala-yellow/90 rounded-2xl pointer-events-none flex flex-col justify-between p-2">
              <div className="h-8 border border-dashed border-emerald-400 bg-emerald-400/15 rounded-lg flex items-center justify-center">
                <span className="text-[10px] font-black text-white drop-shadow">
                  FASCIA NOME POKÉMON
                </span>
              </div>
              <div className="w-1/2 h-8 border border-dashed border-pikala-yellow bg-pikala-yellow/20 rounded-lg flex items-center justify-center">
                <span className="text-[10px] font-black text-white drop-shadow">
                  CODICE (es. 025/165)
                </span>
              </div>
            </div>
          )}

          {mode === 'binder_3x3' && (
            <div className="absolute inset-3 grid grid-cols-3 grid-rows-3 gap-1.5 pointer-events-none">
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
