import type { ReactNode } from 'react';
import { Camera, Wifi, WifiOff } from 'lucide-react';
import type { AppTab, UserProfile } from '../../types/vault';
import { AvatarBadge } from '../ui/AvatarBadge';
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
  return (
    <div className="min-h-dvh flex flex-col bg-slate-50 text-pikala-navy">
      <header className="sticky top-0 z-20 bg-pikala-yellow border-b border-pikala-navy/10 shadow-sm">
        <div className="max-w-3xl mx-auto px-4 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <AvatarBadge avatarId={profile.avatarId} size="sm" />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <span className="font-black text-base tracking-tight text-pikala-navy">PikaLa</span>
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
              <p className="text-xs font-bold text-pikala-navy/80 truncate">
                Ciao, {profile.name}!
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onOpenScanner}
            className="min-h-11 px-3.5 rounded-2xl bg-pikala-navy text-pikala-yellow font-extrabold text-sm inline-flex items-center gap-2 shadow hover:opacity-95 active:scale-98 transition shrink-0"
          >
            <Camera className="w-4 h-4" />
            <span>Scansiona</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-3 sm:px-4 pt-4 pb-24">{children}</main>

      <BottomNav
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        dupesCount={dupesCount}
        hasBrotherLoaded={hasBrotherLoaded}
      />
    </div>
  );
}
