import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Camera,
  Check,
  CloudDownload,
  Database,
  Download,
  Edit3,
  Eye,
  EyeOff,
  FileJson,
  KeyRound,
  Monitor,
  Moon,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { AVATAR_OPTIONS } from '../../data/avatars';
import { resolveExpansionBySetId } from '../../data/expansionCatalog';
import type { ResolvedTheme, ThemePreference } from '../../hooks/useTheme';
import { clearCatalogDb } from '../../services/catalogDb';
import {
  parseJsonCardList,
  resolveImportedJsonCards,
  SAMPLE_IMPORT_JSON,
} from '../../services/jsonCardImporter';
import { downloadFullSetForOffline, fetchRecentOfflineSets } from '../../services/pokemonSearch';
import { shareOrDownloadJson } from '../../services/siblingSync';
import {
  buildFullVaultBackupJson,
  isBrotherCollectionSnapshotJson,
} from '../../services/storage';
import type { TcgdexSetSummary } from '../../services/tcgdexApi';
import type {
  CachedSetData,
  CatalogCard,
  PikalaVault,
  ScanMode,
  ScannerSettings,
} from '../../types/vault';
import type { ScannedReviewItem } from '../scanner/BatchScanReview';
import { AvatarBadge } from '../ui/AvatarBadge';
import { ModalDialog } from '../ui/ModalDialog';

export type ProfileSettingsSection = 'catalog' | 'data' | 'scanner';
type CatalogSubMode = 'cached' | 'online';

interface ProfileViewProps {
  vault: PikalaVault;
  isOnline: boolean;
  initialSection?: ProfileSettingsSection;
  themePreference: ThemePreference;
  systemTheme: ResolvedTheme;
  onChangeTheme: (next: ThemePreference) => void;
  onSaveProfile: (name: string, avatarId: string) => void;
  onUpdateScannerSettings: (patch: Partial<ScannerSettings>) => void;
  onSaveFullSet: (setData: CachedSetData) => Promise<void>;
  onCacheDiscoveredCards: (
    cards: CatalogCard[],
    setNames: Record<string, { name: string; totalCards: number }>
  ) => Promise<void>;
  onOpenJsonImportReview: (items: ScannedReviewItem[]) => void;
  onImportBrotherJson: (jsonText: string) => { brotherName?: string; warning?: string };
  onRemoveCachedSet: (setId: string) => Promise<void>;
  onClearExtraSets: () => Promise<void>;
  onRestoreBackup: (jsonText: string) => void;
  onResetVault: () => void;
}

export function ProfileView({
  vault,
  isOnline,
  initialSection = 'catalog',
  themePreference,
  systemTheme,
  onChangeTheme,
  onSaveProfile,
  onUpdateScannerSettings,
  onSaveFullSet,
  onCacheDiscoveredCards,
  onOpenJsonImportReview,
  onImportBrotherJson,
  onRemoveCachedSet,
  onClearExtraSets,
  onRestoreBackup,
  onResetVault,
}: ProfileViewProps) {
  const [activeSection, setActiveSection] = useState<ProfileSettingsSection>(initialSection);
  const [editingProfile, setEditingProfile] = useState(false);
  const [name, setName] = useState(vault.myCollection.profile.name);
  const [avatarId, setAvatarId] = useState(vault.myCollection.profile.avatarId);

  const [catalogMode, setCatalogMode] = useState<CatalogSubMode>('cached');
  const [setSearchQuery, setSetSearchQuery] = useState('');
  const [offlineCatalogSets, setOfflineCatalogSets] = useState<TcgdexSetSummary[]>([]);
  const [loadingOfflineCatalog, setLoadingOfflineCatalog] = useState(false);
  const [downloadingSetId, setDownloadingSetId] = useState<string | null>(null);

  const [showGeminiKey, setShowGeminiKey] = useState(false);
  const [includeKeysInBackup, setIncludeKeysInBackup] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [jsonImportProgress, setJsonImportProgress] = useState<string | null>(null);

  const backupInputRef = useRef<HTMLInputElement | null>(null);
  const jsonCardsInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setActiveSection(initialSection);
  }, [initialSection]);

  const ownedEntries = Object.values(vault.myCollection.cards).filter((c) => c.qty >= 1);
  const totalCopies = ownedEntries.reduce((acc, c) => acc + c.qty, 0);
  const dupesTotal = ownedEntries.reduce((acc, c) => acc + Math.max(0, c.qty - 1), 0);

  const cachedSetsArray = useMemo(() => {
    return Object.values(vault.cachedSets).sort((a, b) => {
      const aFull = !a.isSeedSubset && a.cards.length >= Math.max(10, a.totalCards * 0.8) ? 1 : 0;
      const bFull = !b.isSeedSubset && b.cards.length >= Math.max(10, b.totalCards * 0.8) ? 1 : 0;
      if (bFull !== aFull) return bFull - aFull;
      if (b.cards.length !== a.cards.length) return b.cards.length - a.cards.length;
      return a.name.localeCompare(b.name);
    });
  }, [vault.cachedSets]);

  const fullOfflineCount = useMemo(
    () =>
      cachedSetsArray.filter(
        (s) => !s.isSeedSubset && s.cards.length >= Math.max(10, s.totalCards * 0.8)
      ).length,
    [cachedSetsArray]
  );

  const formatCodeLabel = (setId: string) => {
    const meta = resolveExpansionBySetId(setId);
    if (meta && meta.code.toLowerCase() !== setId.toLowerCase()) {
      return `${meta.code} · ${setId.toUpperCase()}`;
    }
    return setId.toUpperCase();
  };

  const normalizedSetFilter = setSearchQuery.trim().toLowerCase();

  const filteredCachedSets = useMemo(() => {
    if (!normalizedSetFilter) return cachedSetsArray;
    return cachedSetsArray.filter((s) => {
      const code = formatCodeLabel(s.setId).toLowerCase();
      return (
        s.name.toLowerCase().includes(normalizedSetFilter) ||
        s.setId.toLowerCase().includes(normalizedSetFilter) ||
        code.includes(normalizedSetFilter)
      );
    });
  }, [cachedSetsArray, normalizedSetFilter]);

  const filteredOnlineSets = useMemo(() => {
    if (!normalizedSetFilter) return offlineCatalogSets;
    return offlineCatalogSets.filter((s) => {
      const code = formatCodeLabel(s.id).toLowerCase();
      return (
        s.name.toLowerCase().includes(normalizedSetFilter) ||
        s.id.toLowerCase().includes(normalizedSetFilter) ||
        code.includes(normalizedSetFilter)
      );
    });
  }, [offlineCatalogSets, normalizedSetFilter]);

  const loadOnlineCatalog = async () => {
    if (!isOnline || loadingOfflineCatalog) return;
    setLoadingOfflineCatalog(true);
    setFeedback(null);
    try {
      const sets = await fetchRecentOfflineSets();
      setOfflineCatalogSets(sets);
    } catch (err) {
      setFeedback(
        err instanceof Error ? err.message : 'Errore nel caricamento espansioni TCGdex.'
      );
    } finally {
      setLoadingOfflineCatalog(false);
    }
  };

  const handleDownloadSet = async (setId: string, setName: string) => {
    setDownloadingSetId(setId);
    setFeedback(null);
    try {
      const fullSet = await downloadFullSetForOffline(
        setId,
        setName,
        vault.scannerSettings.pokemonTcgApiKey
      );
      await onSaveFullSet(fullSet);
      setFeedback(
        `Espansione "${fullSet.name}" salvata offline (${fullSet.cards.length} carte)!`
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Download espansione non riuscito.');
    } finally {
      setDownloadingSetId(null);
    }
  };

  const handleProfileSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSaveProfile(name.trim(), avatarId);
    setEditingProfile(false);
    setFeedback('Profilo aggiornato!');
  };

  const handleFullBackupExport = async () => {
    const { filename, json } = buildFullVaultBackupJson(vault, includeKeysInBackup);
    await shareOrDownloadJson(filename, json);
    setFeedback(`Backup completo ${filename} esportato.`);
  };

  const handleRestoreFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      onRestoreBackup(text);
      setFeedback('Backup completo ripristinato con successo!');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'File di backup non valido.');
    }
  };

  const handleImportJsonCardsFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setFeedback(null);
    setJsonImportProgress('Lettura file JSON...');
    try {
      const text = await file.text();
      if (isBrotherCollectionSnapshotJson(text)) {
        const { brotherName, warning } = onImportBrotherJson(text);
        setJsonImportProgress(null);
        setFeedback(
          warning
            ? `Collezione di ${brotherName ?? 'tuo fratello'} importata in Fratelli Dex! (${warning})`
            : `Collezione di ${brotherName ?? 'tuo fratello'} riconosciuta e importata in Fratelli Dex!`
        );
        return;
      }

      const rows = parseJsonCardList(text);
      setJsonImportProgress(`Ricerca automatica di ${rows.length} carte...`);

      const { reviewItems, discoveredCards, discoveredSetNames } = await resolveImportedJsonCards(
        rows,
        {
          cachedSets: vault.cachedSets,
          isOnline,
          pokemonTcgApiKey: vault.scannerSettings.pokemonTcgApiKey,
          onProgress: (done, total) => {
            setJsonImportProgress(`Abbinamento carta ${done} di ${total}...`);
          },
        }
      );

      if (discoveredCards.length > 0) {
        await onCacheDiscoveredCards(discoveredCards, discoveredSetNames);
      }

      setJsonImportProgress(null);
      onOpenJsonImportReview(reviewItems);
    } catch (err) {
      setJsonImportProgress(null);
      setFeedback(err instanceof Error ? err.message : 'Errore durante l’importazione JSON.');
    }
  };

  const handleDownloadSampleJson = async () => {
    await shareOrDownloadJson('esempio_carte_pikala.json', SAMPLE_IMPORT_JSON);
    setFeedback('File di esempio esempio_carte_pikala.json scaricato.');
  };

  return (
    <section className="space-y-3.5">
      {/* 1. Scheda Compatta Profilo Allenatore + Tema */}
      <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AvatarBadge avatarId={avatarId} size="lg" />
            <div className="min-w-0">
              <h1 className="text-base sm:text-lg font-black text-pikala-navy truncate">
                {vault.myCollection.profile.name}
              </h1>
              <p className="text-xs font-bold text-slate-500">
                {ownedEntries.length} uniche · {totalCopies} copie · {dupesTotal} doppie
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setEditingProfile((prev) => !prev)}
            className="min-h-10 px-3 rounded-xl bg-slate-100 hover:bg-slate-200 text-pikala-navy font-extrabold text-xs inline-flex items-center gap-1.5 shrink-0"
          >
            <Edit3 className="w-3.5 h-3.5" />
            {editingProfile ? 'Chiudi' : 'Modifica'}
          </button>
        </div>

        {editingProfile && (
          <form
            onSubmit={handleProfileSubmit}
            className="pt-3 border-t border-slate-100 space-y-3"
          >
            <div>
              <label
                htmlFor="profile-name"
                className="block text-xs font-extrabold text-slate-600 mb-1"
              >
                Nome Allenatore
              </label>
              <input
                id="profile-name"
                type="text"
                maxLength={24}
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full min-h-11 rounded-xl border border-slate-200 px-3 text-sm font-bold text-pikala-navy"
              />
            </div>

            <div>
              <span className="block text-xs font-extrabold text-slate-600 mb-1.5">Avatar</span>
              <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5">
                {AVATAR_OPTIONS.map((av) => (
                  <button
                    key={av.id}
                    type="button"
                    onClick={() => setAvatarId(av.id)}
                    title={av.name}
                    className={`min-h-11 rounded-xl border-2 text-xl flex items-center justify-center ${
                      avatarId === av.id
                        ? 'border-pikala-blue bg-blue-50'
                        : 'border-slate-200 bg-white'
                    }`}
                  >
                    {av.emoji}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="min-h-11 px-4 rounded-2xl bg-pikala-yellow text-pikala-navy font-extrabold text-xs inline-flex items-center gap-1.5 shadow-2xs"
            >
              <Save className="w-4 h-4" />
              Salva Profilo
            </button>
          </form>
        )}

        {/* Aspetto e Tema integrato in modo compatto */}
        <div className="pt-3 border-t border-slate-100 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-extrabold text-pikala-navy flex items-center gap-1.5">
              <Moon className="w-3.5 h-3.5 text-pikala-blue" />
              Tema App
            </span>
            <span className="text-[11px] font-bold text-slate-500">
              {themePreference === 'system'
                ? `Sistema (${systemTheme === 'dark' ? 'Scuro' : 'Chiaro'})`
                : themePreference === 'dark'
                  ? 'Scuro attivo'
                  : 'Chiaro attivo'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Seleziona tema app">
            {(
              [
                { id: 'system' as const, label: 'Sistema', icon: Monitor },
                { id: 'light' as const, label: 'Chiaro', icon: Sun },
                { id: 'dark' as const, label: 'Scuro', icon: Moon },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              const active = themePreference === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onChangeTheme(opt.id)}
                  className={`min-h-10 rounded-xl border px-2.5 py-1.5 inline-flex items-center justify-center gap-1.5 text-xs transition ${
                    active
                      ? 'bg-pikala-yellow text-pikala-navy border-pikala-yellow-dark shadow-2xs font-black'
                      : 'bg-slate-50 text-slate-700 border-slate-200 font-bold'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{opt.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Feedback Banner Globale Impostazioni */}
      {feedback && (
        <p className="text-xs font-extrabold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-2xl px-3.5 py-2.5">
          {feedback}
        </p>
      )}

      {/* 2. Menu Impostazioni Riorganizzato in 3 Sezioni */}
      <div className="grid grid-cols-3 gap-1.5 bg-white rounded-2xl border border-slate-200 p-1.5 shadow-2xs">
        {(
          [
            { id: 'catalog' as const, label: 'Espansioni', icon: Database },
            { id: 'data' as const, label: 'Import & Dati', icon: FileJson },
            { id: 'scanner' as const, label: 'Scanner & AI', icon: Camera },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              className={`min-h-11 rounded-xl px-2 py-1.5 flex flex-col sm:flex-row items-center justify-center gap-1 text-[11px] sm:text-xs font-extrabold transition ${
                active
                  ? 'bg-pikala-navy text-pikala-yellow shadow-2xs'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* SEZIONE A: ESPANSIONI & CACHE OFFLINE (con filtro + scroll verticale compatto) */}
      {activeSection === 'catalog' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-black text-pikala-navy">
                Cache Espansioni &amp; Download Offline
              </h2>
              <p className="text-[11px] font-semibold text-slate-500">
                {cachedSetsArray.length} set in cache ({fullOfflineCount} completi offline)
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                void clearCatalogDb();
                void onClearExtraSets();
                setFeedback('Cache espansioni ripristinata ai set base.');
              }}
              className="text-xs font-bold text-rose-600 hover:underline py-1 shrink-0"
            >
              Ripristina base
            </button>
          </div>

          {/* Switch vista: In Cache vs Catalogo Online da scaricare */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setCatalogMode('cached')}
              className={`min-h-10 rounded-xl px-3 text-xs font-extrabold transition ${
                catalogMode === 'cached'
                  ? 'bg-pikala-yellow text-pikala-navy shadow-2xs'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              Nel Dispositivo ({cachedSetsArray.length})
            </button>
            <button
              type="button"
              disabled={!isOnline}
              onClick={() => {
                setCatalogMode('online');
                if (offlineCatalogSets.length === 0) {
                  void loadOnlineCatalog();
                }
              }}
              className={`min-h-10 rounded-xl px-3 text-xs font-extrabold inline-flex items-center justify-center gap-1.5 transition disabled:opacity-45 ${
                catalogMode === 'online'
                  ? 'bg-pikala-blue text-white shadow-2xs'
                  : 'bg-slate-100 text-slate-600'
              }`}
            >
              <CloudDownload className="w-3.5 h-3.5" />
              <span>
                Catalogo Online {offlineCatalogSets.length > 0 ? `(${offlineCatalogSets.length})` : ''}
              </span>
            </button>
          </div>

          {/* Ricerca rapida espansione */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={setSearchQuery}
              onChange={(e) => setSetSearchQuery(e.target.value)}
              placeholder="Cerca espansione per nome o codice (es. 151, SSP, SV8)..."
              aria-label="Filtra espansioni"
              className="w-full min-h-10 pl-9 pr-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-bold text-pikala-navy focus:border-pikala-blue focus:outline-none"
            />
          </div>

          {/* Lista scorrevole ad altezza controllata */}
          {catalogMode === 'cached' ? (
            filteredCachedSets.length === 0 ? (
              <p className="text-xs font-semibold text-slate-500 text-center py-6">
                Nessuna espansione in cache corrisponde alla ricerca.
              </p>
            ) : (
              <ul className="max-h-72 overflow-y-auto divide-y divide-slate-100 rounded-2xl border border-slate-200 px-3">
                {filteredCachedSets.map((setObj) => {
                  const isFull =
                    !setObj.isSeedSubset &&
                    setObj.cards.length >= Math.max(10, setObj.totalCards * 0.8);
                  const isDownloading = downloadingSetId === setObj.setId;
                  return (
                    <li
                      key={setObj.setId}
                      className="py-2.5 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-pikala-navy truncate">
                          [{formatCodeLabel(setObj.setId)}] {setObj.name}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
                          <span>
                            {setObj.cards.length}/{setObj.totalCards} carte
                          </span>
                          <span>·</span>
                          <span
                            className={
                              isFull ? 'text-emerald-700 font-bold' : 'text-amber-700 font-bold'
                            }
                          >
                            {isFull ? 'Completo offline' : 'Parziale'}
                          </span>
                        </p>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {isOnline && !isFull && (
                          <button
                            type="button"
                            disabled={isDownloading}
                            onClick={() => void handleDownloadSet(setObj.setId, setObj.name)}
                            className="min-h-9 px-2.5 rounded-xl bg-pikala-yellow text-pikala-navy text-[11px] font-extrabold inline-flex items-center gap-1"
                          >
                            <CloudDownload className="w-3.5 h-3.5" />
                            {isDownloading ? '...' : 'Completa'}
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void onRemoveCachedSet(setObj.setId)}
                          aria-label={`Pulisci cache ${setObj.name}`}
                          className="min-h-9 min-w-9 rounded-xl bg-slate-100 text-slate-600 inline-flex items-center justify-center"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )
          ) : loadingOfflineCatalog ? (
            <p className="text-xs font-bold text-pikala-blue text-center py-8">
              Caricamento catalogo espansioni online...
            </p>
          ) : filteredOnlineSets.length === 0 ? (
            <div className="text-center py-6 space-y-2">
              <p className="text-xs font-semibold text-slate-500">
                Nessuna espansione online trovata.
              </p>
              {isOnline && (
                <button
                  type="button"
                  onClick={() => void loadOnlineCatalog()}
                  className="min-h-9 px-3 rounded-xl bg-pikala-blue text-white text-xs font-extrabold"
                >
                  Ricarica elenco
                </button>
              )}
            </div>
          ) : (
            <ul className="max-h-72 overflow-y-auto divide-y divide-slate-100 rounded-2xl border border-slate-200 px-3">
              {filteredOnlineSets.map((setMeta) => {
                const existing = vault.cachedSets[setMeta.id];
                const isFullOffline = Boolean(
                  existing &&
                    !existing.isSeedSubset &&
                    existing.cards.length >= Math.max(10, existing.totalCards * 0.8)
                );
                const isDownloading = downloadingSetId === setMeta.id;
                return (
                  <li key={setMeta.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-pikala-navy truncate">
                        [{formatCodeLabel(setMeta.id)}] {setMeta.name}
                      </p>
                      <p className="text-[11px] font-semibold text-slate-500">
                        {setMeta.printedTotal} carte{' '}
                        {isFullOffline ? '· Già scaricata offline' : ''}
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isDownloading}
                      onClick={() => void handleDownloadSet(setMeta.id, setMeta.name)}
                      className={`min-h-9 px-3 rounded-xl text-xs font-extrabold shrink-0 inline-flex items-center gap-1 ${
                        isFullOffline
                          ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                          : 'bg-pikala-yellow text-pikala-navy'
                      }`}
                    >
                      {isDownloading ? (
                        'Scarico...'
                      ) : isFullOffline ? (
                        <>
                          <Check className="w-3.5 h-3.5" />
                          <span>Offline</span>
                        </>
                      ) : (
                        'Scarica'
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}

      {/* SEZIONE B: IMPORT JSON & BACKUP */}
      {activeSection === 'data' && (
        <div className="space-y-3.5">
          {/* Importa Lista Carte da JSON (nome, numero) */}
          <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
            <h2 className="text-sm font-black text-pikala-navy flex items-center gap-1.5">
              <FileJson className="w-4 h-4 text-pikala-blue" />
              Importa Carte da JSON (Nome, Numero)
            </h2>
            <p className="text-xs text-slate-600">
              Carica un file <code className="font-mono font-bold text-pikala-navy">.json</code> (o
              usa <strong>«Condividi con PikaLa»</strong> da qualsiasi altra app) con tag{' '}
              <code className="font-mono">nome</code> e <code className="font-mono">numero</code>.
            </p>

            <pre className="text-[11px] font-mono bg-slate-50 border border-slate-200 rounded-xl p-2.5 text-slate-700 overflow-x-auto">
              {`[{"nome": "Pikachu", "numero": "025/165"}, {"nome": "Krokorok", "numero": "112/195", "qty": 2}]`}
            </pre>

            {jsonImportProgress && (
              <p className="text-xs font-extrabold text-pikala-blue bg-blue-50 border border-blue-200 rounded-xl px-3 py-2">
                {jsonImportProgress}
              </p>
            )}

            <div className="grid sm:grid-cols-2 gap-2">
              <button
                type="button"
                disabled={Boolean(jsonImportProgress)}
                onClick={() => jsonCardsInputRef.current?.click()}
                className="min-h-11 px-4 rounded-2xl bg-pikala-yellow text-pikala-navy font-extrabold text-xs inline-flex items-center justify-center gap-1.5 shadow-2xs disabled:opacity-50"
              >
                <Upload className="w-4 h-4" />
                {jsonImportProgress ? 'Importazione...' : 'Importa File JSON'}
              </button>
              <button
                type="button"
                disabled={Boolean(jsonImportProgress)}
                onClick={() => void handleDownloadSampleJson()}
                className="min-h-11 px-4 rounded-2xl bg-slate-100 text-pikala-navy font-extrabold text-xs inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <Download className="w-4 h-4" />
                Scarica Esempio JSON
              </button>
              <input
                ref={jsonCardsInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleImportJsonCardsFile(e)}
                className="hidden"
              />
            </div>
          </div>

          {/* Backup Completo & Reset */}
          <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3">
            <h2 className="text-sm font-black text-pikala-navy">Backup Completo &amp; Ripristino</h2>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-600 cursor-pointer">
              <input
                type="checkbox"
                checked={includeKeysInBackup}
                onChange={(e) => setIncludeKeysInBackup(e.target.checked)}
                className="w-4 h-4 accent-pikala-blue"
              />
              Includi chiavi API personali nel backup completo
            </label>

            <div className="grid sm:grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => void handleFullBackupExport()}
                className="min-h-11 px-4 rounded-2xl bg-slate-100 text-pikala-navy font-extrabold text-xs inline-flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                Scarica Backup Vault
              </button>
              <button
                type="button"
                onClick={() => backupInputRef.current?.click()}
                className="min-h-11 px-4 rounded-2xl bg-slate-100 text-pikala-navy font-extrabold text-xs inline-flex items-center justify-center gap-1.5"
              >
                <Upload className="w-4 h-4" />
                Ripristina Backup
              </button>
              <input
                ref={backupInputRef}
                type="file"
                accept=".json,application/json"
                onChange={(e) => void handleRestoreFile(e)}
                className="hidden"
              />
            </div>

            <div className="pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="w-full min-h-11 rounded-2xl bg-rose-50 text-rose-700 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 border border-rose-200"
              >
                <ShieldAlert className="w-4 h-4" />
                <RotateCcw className="w-3.5 h-3.5" />
                Cancella tutti i dati locali
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SEZIONE C: SCANNER & CHIAVI BYOK */}
      {activeSection === 'scanner' && (
        <div className="bg-white rounded-3xl border border-slate-200 p-4 shadow-2xs space-y-3.5">
          <h2 className="text-sm font-black text-pikala-navy flex items-center gap-1.5">
            <KeyRound className="w-4 h-4 text-pikala-blue" />
            Fotocamera Scanner &amp; Chiavi API (BYOK)
          </h2>

          <div>
            <label
              htmlFor="default-scan-mode"
              className="block text-xs font-extrabold text-slate-600 mb-1"
            >
              Modalità fotocamera predefinita
            </label>
            <select
              id="default-scan-mode"
              value={vault.scannerSettings.defaultScanMode}
              onChange={(e) =>
                onUpdateScannerSettings({ defaultScanMode: e.target.value as ScanMode })
              }
              className="w-full min-h-11 rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-bold text-pikala-navy"
            >
              <option value="single">Carta Singola (Offline)</option>
              <option value="binder_3x3">Pagina Raccoglitore 3×3 (Offline)</option>
              <option value="ai_multi">Scatto Libero Multi-Carta (BYOK AI)</option>
            </select>
          </div>

          <label className="flex items-center justify-between gap-3 py-1 cursor-pointer">
            <span className="text-xs font-bold text-pikala-navy">
              Salta automaticamente tasche vuote nella pagina 3×3
            </span>
            <input
              type="checkbox"
              checked={vault.scannerSettings.autoSkipEmptySlots}
              onChange={(e) =>
                onUpdateScannerSettings({ autoSkipEmptySlots: e.target.checked })
              }
              className="w-5 h-5 accent-pikala-blue"
            />
          </label>

          <div className="pt-2 border-t border-slate-100 space-y-3">
            <div>
              <label
                htmlFor="gemini-byok"
                className="block text-xs font-extrabold text-slate-600 mb-1"
              >
                Gemini API Key (BYOK — salvata solo su questo dispositivo)
              </label>
              <div className="flex gap-2">
                <input
                  id="gemini-byok"
                  type={showGeminiKey ? 'text' : 'password'}
                  value={vault.scannerSettings.geminiApiKey ?? ''}
                  onChange={(e) => onUpdateScannerSettings({ geminiApiKey: e.target.value })}
                  placeholder="AIza..."
                  autoComplete="off"
                  className="flex-1 min-h-11 rounded-xl border border-slate-200 px-3 text-xs font-mono text-pikala-navy"
                />
                <button
                  type="button"
                  onClick={() => setShowGeminiKey((v) => !v)}
                  aria-label="Mostra o nascondi chiave Gemini"
                  className="min-h-11 min-w-11 rounded-xl bg-slate-100 text-slate-600 inline-flex items-center justify-center"
                >
                  {showGeminiKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">
                Non viene mai inclusa nei file condivisi con tuo fratello.
              </p>
            </div>

            <div>
              <label
                htmlFor="ptcg-key"
                className="block text-xs font-extrabold text-slate-600 mb-1"
              >
                Pokémon TCG API Key (opzionale)
              </label>
              <input
                id="ptcg-key"
                type="password"
                value={vault.scannerSettings.pokemonTcgApiKey ?? ''}
                onChange={(e) => onUpdateScannerSettings({ pokemonTcgApiKey: e.target.value })}
                placeholder="Opzionale (aumenta il limite richieste)"
                autoComplete="off"
                className="w-full min-h-11 rounded-xl border border-slate-200 px-3 text-xs font-mono text-pikala-navy"
              />
            </div>
          </div>
        </div>
      )}

      <ModalDialog
        open={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        title="Azzerare il dispositivo?"
        maxWidthClass="max-w-sm"
      >
        <div className="space-y-4">
          <p className="text-sm text-slate-600">
            Questa azione elimina il tuo profilo, il raccoglitore e i set scaricati da questo
            dispositivo. Hai già scaricato un backup?
          </p>
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              autoFocus
              onClick={() => setConfirmResetOpen(false)}
              className="min-h-11 px-4 rounded-xl bg-slate-100 text-pikala-navy font-bold text-xs"
            >
              Annulla
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmResetOpen(false);
                onResetVault();
              }}
              className="min-h-11 px-4 rounded-xl bg-pikala-red text-white font-extrabold text-xs"
            >
              Sì, azzera tutto
            </button>
          </div>
        </div>
      </ModalDialog>
    </section>
  );
}
