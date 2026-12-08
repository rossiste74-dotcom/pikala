import type { ReactNode } from 'react';
import { Settings, Wifi, WifiOff } from 'lucide-react';
import type { AppTab, UserProfile } from '../../types/vault';
import { BottomNav } from './BottomNav';

interface AppShellProps {
  profile: UserProfile;
  isOnline: boolean;
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenScanner: () => void;
  dupesCount: number;
  hasBrotherLoaded: boolean;
  children: ReactNode;
}

export function AppShell({
  profile,
  isOnline,
  activeTab,
  onSelectTab,
  onOpenScanner,
  dupesCount,
  hasBrotherLoaded,
  children,
}: AppShellProps) {
  const isProfileActive = activeTab === 'profile';

  return (
    <div className="pikala-app-shell min-h-dvh flex flex-col bg-slate-50 text-pikala-navy">
      <header className="pikala-header sticky top-0 z-20 bg-pikala-yellow pt-[env(safe-area-inset-top)] border-b border-pikala-navy/10 shadow-sm">
        <div className="max-w-3xl mx-auto px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="pikala-header-brand font-black text-base tracking-tight text-pikala-navy">
                PikaLa
              </span>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                  isOnline
                    ? 'bg-emerald-600/15 text-emerald-900'
                    : 'bg-slate-800/15 text-slate-900'
                }`}
              >
                {isOnline ? <Wifi className="w-3 h-3" /> : <WifiOff className="w-3 h-3" />}
                {isOnline ? 'Online' : 'Offline'}
              </span>
            </div>
            <p className="pikala-header-sub text-xs font-bold text-pikala-navy/80 truncate">
              Ciao, {profile.name}!
            </p>
          </div>

          <button
            type="button"
            onClick={() => onSelectTab('profile')}
            aria-current={isProfileActive ? 'page' : undefined}
            aria-label="Profilo e impostazioni"
            title="Profilo e impostazioni"
            className={`pikala-header-profile min-h-11 min-w-11 rounded-2xl inline-flex items-center justify-center shadow-xs transition shrink-0 ${
              isProfileActive
                ? 'is-active bg-pikala-navy text-pikala-yellow ring-2 ring-white/50'
                : 'bg-white/90 hover:bg-white text-pikala-navy border border-pikala-navy/15'
            }`}
          >
            <Settings className="w-5 h-5" />
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-3 sm:px-4 pt-4 pb-24">{children}</main>

      <BottomNav
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        onOpenScanner={onOpenScanner}
        dupesCount={dupesCount}
        hasBrotherLoaded={hasBrotherLoaded}
      />
    </div>
  );
}
