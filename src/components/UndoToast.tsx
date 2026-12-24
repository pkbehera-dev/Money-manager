import { useEffect, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';

interface UndoToastPayload {
  id: number;
  message: string;
  onUndo: () => Promise<void> | void;
}

const EVENT_NAME = 'mm-undo-toast';
const DURATION_MS = 5000;

export function showUndoToast(message: string, onUndo: () => Promise<void> | void): void {
  if (typeof window === 'undefined') return;
  const payload: UndoToastPayload = { id: Date.now(), message, onUndo };
  window.dispatchEvent(new CustomEvent<UndoToastPayload>(EVENT_NAME, { detail: payload }));
}

export function UndoToastHost() {
  const [toast, setToast] = useState<UndoToastPayload | null>(null);
  const [progress, setProgress] = useState(100);
  const timerRef = useRef<number | null>(null);
  const rafRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  };

  useEffect(() => {
    const onEvent = (e: Event) => {
      const detail = (e as CustomEvent<UndoToastPayload>).detail;
      clearTimers();
      setToast(detail);
      setProgress(100);

      const start = performance.now();
      const tick = (now: number) => {
        const elapsed = now - start;
        const next = Math.max(0, 100 - (elapsed / DURATION_MS) * 100);
        setProgress(next);
        if (elapsed < DURATION_MS) {
          rafRef.current = window.requestAnimationFrame(tick);
        }
      };
      rafRef.current = window.requestAnimationFrame(tick);

      timerRef.current = window.setTimeout(() => {
        setToast(null);
      }, DURATION_MS);
    };

    window.addEventListener(EVENT_NAME, onEvent);
    return () => {
      clearTimers();
      window.removeEventListener(EVENT_NAME, onEvent);
    };
  }, []);

  if (!toast) return null;

  return (
    <div className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[65] flex justify-center px-4 pointer-events-none">
      <div className="pointer-events-auto relative w-full max-w-sm rounded-2xl bg-[#1C1917] text-[#FAF8F5] border border-[#292524] overflow-hidden shadow-lg animate-slide-up">
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
          <p className="text-xs font-medium truncate">{toast.message}</p>
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              onClick={() => {
                const fn = toast.onUndo;
                clearTimers();
                setToast(null);
                void fn();
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF8F5]/15 hover:bg-[#FAF8F5]/25 text-[#34D399] text-xs font-semibold active:scale-95 transition"
            >
              <RotateCcw size={12} />
              Undo
            </button>
            <button
              type="button"
              onClick={() => {
                clearTimers();
                setToast(null);
              }}
              aria-label="Close"
              className="p-1 rounded-lg text-[#FAF8F5]/60 hover:text-[#FAF8F5] hover:bg-[#FAF8F5]/10"
            >
              <X size={14} />
            </button>
          </div>
        </div>
        <div className="h-[2px] w-full bg-[#FAF8F5]/10">
          <div
            className="h-full bg-[#34D399]"
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
}
