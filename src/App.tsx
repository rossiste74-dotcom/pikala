import { useMemo, useState } from 'react';
import { BinderView } from './components/binder/BinderView';
import { AppShell } from './components/layout/AppShell';
import { OnboardingModal } from './components/layout/OnboardingModal';
import { ProfileView } from './components/profile/ProfileView';
import { BatchScanReview, type ScannedReviewItem } from './components/scanner/BatchScanReview';
import { CameraScanner } from './components/scanner/CameraScanner';
import { SiblingsView } from './components/siblings/SiblingsView';
import { TradeView } from './components/trade/TradeView';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { useVault } from './hooks/useVault';
import type { AppTab, TradePreloadPayload } from './types/vault';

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
  const [activeTab, setActiveTab] = useState<AppTab>('binder');
  const [selectedSetId, setSelectedSetId] = useState<string>('sv3pt5');
  const [scannerOpen, setScannerOpen] = useState(false);
  const [reviewItems, setReviewItems] = useState<ScannedReviewItem[] | null>(null);
  const [tradePreload, setTradePreload] = useState<TradePreloadPayload | null>(null);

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
        <OnboardingModal open onComplete={initProfile} />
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
            onSaveProfile={editProfile}
            onUpdateScannerSettings={editScannerSettings}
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
        preferredSetId={selectedSetId}
        onClose={() => setScannerOpen(false)}
        onScanComplete={(items) => {
          setScannerOpen(false);
          setReviewItems(items);
        }}
        onCacheDiscoveredCards={mergeDiscoveredCards}
        onNavigateToProfileSettings={() => setActiveTab('profile')}
      />

      <BatchScanReview
        open={reviewItems !== null}
        items={reviewItems ?? []}
        vault={vault}
        isOnline={isOnline}
        onClose={() => setReviewItems(null)}
        onChangeItems={setReviewItems}
        onCacheDiscoveredCards={mergeDiscoveredCards}
        onConfirmAddCards={addBatchCards}
      />
    </>
  );
}

export default App;
