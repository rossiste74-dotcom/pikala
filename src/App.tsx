import { useCallback, useMemo, useState } from 'react';
import { CheckCircle2, FileJson, Loader2, X } from 'lucide-react';
import { BinderView } from './components/binder/BinderView';
import { DashboardView } from './components/dashboard/DashboardView';
import { AppShell } from './components/layout/AppShell';
import { OnboardingModal } from './components/layout/OnboardingModal';
import {
  ProfileView,
  type ProfileSettingsSection,
} from './components/profile/ProfileView';
import { BatchScanReview, type ScannedReviewItem } from './components/scanner/BatchScanReview';
import { CameraScanner } from './components/scanner/CameraScanner';
import { SiblingsView } from './components/siblings/SiblingsView';
import { TradeView } from './components/trade/TradeView';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useSharedJsonImport } from './hooks/useSharedJsonImport';
import { useTheme } from './hooks/useTheme';
import { useVault } from './hooks/useVault';
import type { AppTab, CatalogCard, TradePreloadPayload } from './types/vault';

export function App() {
  const {
    vault,
    setVault,
    initProfile,
    editProfile,
    editScannerSettings,
    changeCardQty,
    switchWishlist,
    addBatchCards,
    commitTrade,
    saveFullSetCache,
    mergeDiscoveredCards,
    deleteCachedSet,
    clearExtraSetsCache,
    importBrotherJson,
    removeBrotherSlot,
    restoreBackup,
    wipeVault,
  } = useVault();

  const isOnline = useOnlineStatus();
  const {
    preference: themePreference,
    systemTheme,
    setThemePreference,
  } = useTheme();
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [profileSection, setProfileSection] = useState<ProfileSettingsSection>('catalog');
  const [selectedSetId, setSelectedSetId] = useState<string>('sv3pt5');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [reviewItems, setReviewItems] = useState<ScannedReviewItem[] | null>(null);
  const [tradePreload, setTradePreload] = useState<TradePreloadPayload | null>(null);

  const handleCommitImportedCards = useCallback(
    (cards: CatalogCard[]) => {
      addBatchCards(cards);
      if (cards.length > 0) {
        const setCounts = new Map<string, number>();
        for (const c of cards) {
          setCounts.set(c.setId, (setCounts.get(c.setId) ?? 0) + 1);
        }
        const primarySetId = Array.from(setCounts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0];
        if (primarySetId) {
          setSelectedSetId(primarySetId);
          setActiveTab('binder');
        }
      }
    },
    [addBatchCards]
  );

  const handleAutoImportBrotherJson = useCallback(
    (jsonText: string): { brotherName?: string; warning?: string } => {
      let brotherName: string | undefined;
      try {
        const parsed = JSON.parse(jsonText.replace(/^\uFEFF/, '').trim()) as {
          profile?: { name?: string };
        };
        brotherName = parsed.profile?.name?.trim() || undefined;
      } catch {
        // Validato da importBrotherJson
      }
      const warning = importBrotherJson(jsonText);
      setActiveTab('siblings');
      return { brotherName, warning };
    },
    [importBrotherJson]
  );

  const { sharedImportBanner, dismissSharedImportBanner } = useSharedJsonImport({
    vault,
    isOnline,
    onCacheDiscoveredCards: mergeDiscoveredCards,
    onAutoAddNewCards: handleCommitImportedCards,
    onOpenReviewItems: setReviewItems,
    onImportBrotherJson: handleAutoImportBrotherJson,
  });

  const dupesCount = useMemo(() => {
    if (!vault) return 0;
    return Object.values(vault.myCollection.cards).reduce(
      (sum, c) => sum + Math.max(0, c.qty - 1),
      0
    );
  }, [vault]);

  if (!vault) {
    return (
      <div className="min-h-dvh bg-gradient-to-b from-pikala-yellow/35 to-slate-50 flex items-center justify-center p-4">
        <OnboardingModal
          open
          onComplete={(name, avatarId) => {
            initProfile(name, avatarId);
            setActiveTab('binder');
          }}
        />
      </div>
    );
  }

  return (
    <>
      <AppShell
        profile={vault.myCollection.profile}
        isOnline={isOnline}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onOpenScanner={() => setScannerOpen(true)}
        dupesCount={dupesCount}
        hasBrotherLoaded={Boolean(vault.brotherCollection)}
      >
        {sharedImportBanner && (
          <div
            role="status"
            className={`mb-4 rounded-2xl border p-3.5 shadow-xs flex items-start justify-between gap-2.5 ${
              sharedImportBanner.kind === 'running'
                ? 'bg-blue-50 border-blue-200 text-pikala-navy'
                : sharedImportBanner.kind === 'success'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            <div className="flex items-start gap-2.5 min-w-0">
              {sharedImportBanner.kind === 'running' ? (
                <Loader2 className="w-4 h-4 text-pikala-blue animate-spin shrink-0 mt-0.5" />
              ) : sharedImportBanner.kind === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-pikala-green shrink-0 mt-0.5" />
              ) : (
                <FileJson className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              )}
              <div className="space-y-2 min-w-0">
                <p className="text-xs font-extrabold leading-snug">{sharedImportBanner.message}</p>
                {sharedImportBanner.skippedOwnedItems &&
                  sharedImportBanner.skippedOwnedItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setReviewItems(sharedImportBanner.skippedOwnedItems ?? null);
                        dismissSharedImportBanner();
                      }}
                      className="min-h-9 px-3 rounded-xl bg-pikala-yellow text-pikala-navy font-extrabold text-xs"
                    >
                      Aggiungi anche come doppie ({sharedImportBanner.skippedOwnedItems.length})
                    </button>
                  )}
              </div>
            </div>
            {sharedImportBanner.kind !== 'running' && (
              <button
                type="button"
                onClick={dismissSharedImportBanner}
                aria-label="Chiudi avviso importazione"
                className="min-h-8 min-w-8 rounded-lg inline-flex items-center justify-center opacity-70 hover:opacity-100 shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
        )}

        {activeTab === 'binder' && (
          <BinderView
            vault={vault}
            isOnline={isOnline}
            selectedSetId={selectedSetId}
            onSelectSetId={setSelectedSetId}
            onAdjustQty={changeCardQty}
            onToggleWishlist={switchWishlist}
            onSaveFullSet={saveFullSetCache}
            onCacheDiscoveredCards={mergeDiscoveredCards}
            onOpenScanner={() => setScannerOpen(true)}
          />
        )}

        {activeTab === 'dashboard' && (
          <DashboardView
            vault={vault}
            onOpenSetInBinder={(setId) => {
              setSelectedSetId(setId);
              setActiveTab('binder');
            }}
          />
        )}

        {activeTab === 'trade' && (
          <TradeView
            vault={vault}
            isOnline={isOnline}
            preloadPayload={tradePreload}
            onConsumePreload={() => setTradePreload(null)}
            onCacheDiscoveredCards={mergeDiscoveredCards}
            onConfirmTrade={commitTrade}
          />
        )}

        {activeTab === 'siblings' && (
          <SiblingsView
            vault={vault}
            onUpdateVault={setVault}
            onImportBrotherJson={importBrotherJson}
            onClearBrother={removeBrotherSlot}
            onSimulateTrade={(payload) => {
              setTradePreload(payload);
              setActiveTab('trade');
            }}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            vault={vault}
            isOnline={isOnline}
            initialSection={profileSection}
            themePreference={themePreference}
            systemTheme={systemTheme}
            onChangeTheme={setThemePreference}
            onSaveProfile={editProfile}
            onUpdateScannerSettings={editScannerSettings}
            onSaveFullSet={saveFullSetCache}
            onCacheDiscoveredCards={mergeDiscoveredCards}
            onOpenJsonImportReview={(items) => setReviewItems(items)}
            onImportBrotherJson={handleAutoImportBrotherJson}
            onRemoveCachedSet={deleteCachedSet}
            onClearExtraSets={clearExtraSetsCache}
            onRestoreBackup={restoreBackup}
            onResetVault={wipeVault}
          />
        )}
      </AppShell>

      <CameraScanner
        open={scannerOpen}
        vault={vault}
        isOnline={isOnline}
        onClose={() => setScannerOpen(false)}
        onScanComplete={(items) => {
          setScannerOpen(false);
          setReviewItems(items);
        }}
        onCacheDiscoveredCards={mergeDiscoveredCards}
        onNavigateToProfileSettings={() => {
          setProfileSection('scanner');
          setActiveTab('profile');
        }}
      />

      <BatchScanReview
        open={reviewItems !== null}
        items={reviewItems ?? []}
        vault={vault}
        isOnline={isOnline}
        onClose={() => setReviewItems(null)}
        onChangeItems={setReviewItems}
        onCacheDiscoveredCards={mergeDiscoveredCards}
        onConfirmAddCards={handleCommitImportedCards}
      />
    </>
  );
}

export default App;
