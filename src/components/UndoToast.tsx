import { useEffect, useRef, useState } from 'react';
import { RotateCcw, X } from 'lucide-react';

interface UndoToastPayload {
  id: number;
  message: string;
  tone?: 'default' | 'error';
  onUndo?: () => Promise<void> | void;
  durationMs: number;
}

const EVENT_NAME = 'mm-undo-toast';
const UNDO_DURATION_MS = 5000;
const TOAST_DURATION_MS = 3000;

export function showUndoToast(message: string, onUndo: () => Promise<void> | void): void {
  if (typeof window === 'undefined') return;
  const payload: UndoToastPayload = {
    id: Date.now(),
    message,
    onUndo,
    durationMs: UNDO_DURATION_MS,
  };
  window.dispatchEvent(new CustomEvent<UndoToastPayload>(EVENT_NAME, { detail: payload }));
}

export function showToast(message: string, tone: 'default' | 'error' = 'default'): void {
  if (typeof window === 'undefined') return;
  const payload: UndoToastPayload = {
    id: Date.now(),
    message,
    tone,
    durationMs: TOAST_DURATION_MS,
  };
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
      const dur = detail.durationMs ?? UNDO_DURATION_MS;
      clearTimers();
      setToast(detail);
      setProgress(100);

      const start = performance.now();
      const tick = (now: number) => {
        const elapsed = now - start;
        const next = Math.max(0, 100 - (elapsed / dur) * 100);
        setProgress(next);
        if (elapsed < dur) {
          rafRef.current = window.requestAnimationFrame(tick);
        }
      };
      rafRef.current = window.requestAnimationFrame(tick);

      timerRef.current = window.setTimeout(() => {
        setToast(null);
      }, dur);
    };

    window.addEventListener(EVENT_NAME, onEvent);
    return () => {
      clearTimers();
      window.removeEventListener(EVENT_NAME, onEvent);
    };
  }, []);

  if (!toast) return null;

  const isError = toast.tone === 'error';

  return (
    <div className="fixed inset-x-0 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[65] flex justify-center px-4 pointer-events-none">
      <div
        className={`pointer-events-auto relative w-full max-w-sm rounded-2xl border overflow-hidden shadow-lg animate-slide-up ${
          isError
            ? 'bg-[#C2410C] text-[#FAF8F5] border-[#9A3412]'
            : 'bg-[#1C1917] text-[#FAF8F5] border-[#292524]'
        }`}
      >
        <div className="px-3.5 py-2.5 flex items-center justify-between gap-2.5">
          <p className="text-xs font-medium break-words min-w-0 flex-1">{toast.message}</p>
          <div className="flex items-center gap-1 shrink-0">
            {toast.onUndo && (
              <button
                type="button"
                onClick={() => {
                  const fn = toast.onUndo;
                  clearTimers();
                  setToast(null);
                  void fn?.();
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF8F5]/15 hover:bg-[#FAF8F5]/25 text-[#34D399] text-xs font-semibold active:scale-95 transition"
              >
                <RotateCcw size={12} />
                Undo
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                clearTimers();
                setToast(null);
              }}
              aria-label="Dismiss"
              className="p-1 rounded-lg text-[#FAF8F5]/70 hover:text-[#FAF8F5] hover:bg-[#FAF8F5]/10"
            >
              <X size={14} />
            </button>
          </div>
        </div>
        <div className="h-0.5 w-full bg-[#FAF8F5]/15">
          <div
            className={`h-full transition-none ${isError ? 'bg-[#FAF8F5]/70' : 'bg-[#34D399]'}`}
            style={{ width: `${progress}%` }}
          />
        </div>
      </div>
    </div>
  );
}
