import { ArrowLeftRight, BarChart3, BookOpen, Camera, Users } from 'lucide-react';
import type { AppTab } from '../../types/vault';

interface BottomNavProps {
  activeTab: AppTab;
  onSelectTab: (tab: AppTab) => void;
  onOpenScanner: () => void;
  dupesCount: number;
  hasBrotherLoaded: boolean;
}

type NavItem =
  | { kind: 'tab'; id: AppTab; label: string; icon: typeof BookOpen }
  | { kind: 'scanner'; id: 'scanner'; label: string; icon: typeof Camera };

const NAV_ITEMS: NavItem[] = [
  { kind: 'tab', id: 'dashboard', label: 'Statistiche', icon: BarChart3 },
  { kind: 'tab', id: 'binder', label: 'Raccoglitore', icon: BookOpen },
  { kind: 'scanner', id: 'scanner', label: 'Scansiona', icon: Camera },
  { kind: 'tab', id: 'trade', label: 'Scambia', icon: ArrowLeftRight },
  { kind: 'tab', id: 'siblings', label: 'Fratelli', icon: Users },
];

export function BottomNav({
  activeTab,
  onSelectTab,
  onOpenScanner,
  dupesCount,
  hasBrotherLoaded,
}: BottomNavProps) {
  return (
    <nav
      aria-label="Navigazione principale"
      className="pikala-bottom-nav fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 shadow-[0_-4px_20px_rgba(29,44,94,0.08)] pb-[env(safe-area-inset-bottom)]"
    >
      <div className="max-w-3xl mx-auto grid grid-cols-5">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;

          if (item.kind === 'scanner') {
            return (
              <button
                key={item.id}
                type="button"
                onClick={onOpenScanner}
                className="relative min-h-14 py-1.5 px-1 flex flex-col items-center justify-center gap-0.5 text-pikala-navy font-extrabold transition active:scale-95"
              >
                <span className="p-2 rounded-2xl bg-pikala-yellow text-pikala-navy shadow-sm">
                  <Icon className="w-5 h-5" />
                </span>
                <span className="text-[10px] sm:text-[11px] leading-tight truncate max-w-full">
                  {item.label}
                </span>
              </button>
            );
          }

          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectTab(item.id)}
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
              <span className="text-[10px] sm:text-[11px] leading-tight truncate max-w-full">
                {item.label}
              </span>

              {item.id === 'trade' && dupesCount > 0 && (
                <span className="absolute top-1.5 right-3 sm:right-6 min-w-5 h-4 px-1 rounded-full bg-pikala-blue text-white text-[10px] font-bold inline-flex items-center justify-center">
                  {dupesCount}
                </span>
              )}
              {item.id === 'siblings' && hasBrotherLoaded && (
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
