interface ProgressBarProps {
  label: string;
  owned: number;
  total: number;
}

export function ProgressBar({ label, owned, total }: ProgressBarProps) {
  const safeTotal = Math.max(total, 1);
  const percent = Math.min(100, Math.round((owned / safeTotal) * 100));

  return (
    <div className="w-full">
      <div className="flex items-center justify-between text-xs sm:text-sm font-bold text-pikala-navy mb-1.5">
        <span className="truncate pr-2">{label}</span>
        <span className="shrink-0 tabular-nums text-pikala-blue">
          {owned}/{total} — {percent}%
        </span>
      </div>
      <div
        className="w-full h-3 bg-slate-200 rounded-full overflow-hidden"
        role="progressbar"
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`${label}: ${owned} su ${total} (${percent}%)`}
      >
        <div
          className="h-full bg-gradient-to-r from-pikala-blue to-pikala-green transition-all duration-300 rounded-full"
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
