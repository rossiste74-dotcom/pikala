import { ArrowLeftRight, BookOpen, User, Users } from 'lucide-react';
import type { AppTab } from '../../types/vault';

interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  dupesCount: number;
  hasBrotherLoaded: boolean;
}

const TABS: Array<{ id: AppTab; label: string; icon: typeof BookOpen }> = [
  { id: 'binder', label: 'Raccoglitore', icon: BookOpen },
  { id: 'trade', label: 'Scambia', icon: ArrowLeftRight },
  { id: 'siblings', label: 'Fratelli', icon: Users },
  { id: 'profile', label: 'Profilo', icon: User },
];

export function BottomNav({
  activeTab,
  onSelectTab,
  dupesCount,
  hasBrotherLoaded,
}: BottomNavProps) {
  return (
    <nav
      aria-label="Navigazione principale"
      className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 shadow-[0_-4px_20px_rgba(29,44,94,0.08)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="max-w-3xl mx-auto grid grid-cols-4">
        {TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              aria-current={isActive ? 'page' : undefined}
              className={`relative min-h-14 py-1.5 px-1 flex flex-col items-center justify-center gap-0.5 transition ${
                isActive ? 'text-pikala-navy font-extrabold' : 'text-slate-500 font-semibold'
              }`}
            >
              {isActive && (
                <span className="absolute top-0 inset-x-4 h-1 rounded-b-full bg-pikala-yellow" />
              )}
              <span
                className={`p-1.5 rounded-xl transition ${
                  isActive ? 'bg-pikala-yellow text-pikala-navy shadow-sm' : ''
                }`}
              >
                <Icon className="w-5 h-5" />
              </span>
              <span className="text-[11px] leading-tight">{tab.label}</span>

              {tab.id === 'trade' && dupesCount > 0 && (
                <span className="absolute top-1.5 right-3 sm:right-6 min-w-5 h-4 px-1 rounded-full bg-pikala-blue text-white text-[10px] font-bold inline-flex items-center justify-center">
                  {dupesCount}
                </span>
              )}
              {tab.id === 'siblings' && hasBrotherLoaded && (
                <span
                  className="absolute top-2 right-4 sm:right-7 w-2.5 h-2.5 rounded-full bg-pikala-green ring-2 ring-white"
                  title="Collezione fratello attiva"
                />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
