import { useEffect, useState } from 'react';
import { ArrowRight, ShieldCheck } from 'lucide-react';
import { pushBackHandler } from '../utils/backStack';
import { hapticTap } from '../utils/haptics';

const SEEN_KEY = 'mm_ipkb_migration_seen_v141';

export function hasSeenMigrationNotice(): boolean {
  try {
    return localStorage.getItem(SEEN_KEY) === '1';
  } catch {
    return true;
  }
}

function markMigrationSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, '1');
  } catch {
    // ignore storage errors
  }
}

interface MigrationNoticeProps {
  onGoToSettings: () => void;
}

export function MigrationNotice({ onGoToSettings }: MigrationNoticeProps) {
  const [open, setOpen] = useState<boolean>(() => !hasSeenMigrationNotice());

  const dismiss = () => {
    hapticTap();
    markMigrationSeen();
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    return pushBackHandler(() => {
      markMigrationSeen();
      setOpen(false);
    });
  }, [open]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center bg-[#1C1917]/50 backdrop-blur-sm p-3 sm:p-4 animate-fade-in"
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss();
      }}
    >
      <div className="w-full max-w-sm rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-5 space-y-4 animate-slide-up">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#ECFDF5] border border-[#15803D]/20 flex items-center justify-center text-[#1B4332] shrink-0">
            <ShieldCheck size={20} />
          </div>
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-base font-bold text-[#1C1917]">Welcome to v1.4.1</h2>
            <p className="text-xs text-[#78716C] leading-relaxed">
              Money Manager is now part of <span className="font-semibold text-[#1C1917]">ipkb.in</span> with a new app ID (<span className="font-mono text-[11px]">in.ipkb.moneymanager</span>).
            </p>
          </div>
        </div>

        <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] p-3.5 space-y-2.5 text-xs text-[#1C1917]">
          <p className="font-semibold">Upgrading from an older version?</p>
          <ol className="space-y-1.5 text-[#78716C] list-decimal list-inside leading-relaxed">
            <li>
              Open the <span className="font-medium text-[#1C1917]">old app</span> → More → Settings → <span className="font-medium text-[#1C1917]">Export JSON</span>.
            </li>
            <li>
              Restore it here via <span className="font-medium text-[#1C1917]">More → Settings → Import JSON</span>.
            </li>
            <li>
              Once your data is restored, safely <span className="font-medium text-[#1C1917]">uninstall the old app</span>.
            </li>
          </ol>
        </div>

        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={() => {
              dismiss();
              onGoToSettings();
            }}
            className="min-h-[44px] w-full px-4 rounded-xl bg-[#1B4332] text-[#FAF8F5] text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
          >
            <span>Open Settings to Import</span>
            <ArrowRight size={14} />
          </button>
          <button
            type="button"
            onClick={dismiss}
            className="min-h-[42px] w-full px-4 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold active:scale-[0.98] transition-transform"
          >
            Fresh Start / Already Done
          </button>
        </div>
      </div>
    </div>
  );
}
