import { useEffect, useRef } from 'react';
import { AlertTriangle } from 'lucide-react';
import { pushBackHandler } from '../utils/backStack';
import { hapticError } from '../utils/haptics';

interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  isOpen,
  title,
  message,
  confirmLabel = 'Delete',
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const onCancelRef = useRef(onCancel);
  onCancelRef.current = onCancel;

  useEffect(() => {
    if (!isOpen) return;
    return pushBackHandler(() => onCancelRef.current());
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#1C1917]/40 backdrop-blur-sm p-4 animate-fade-in">
      <div className="w-full max-w-sm rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-5 space-y-4 animate-tab-in">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#FFF7ED] border border-[#C2410C]/20 flex items-center justify-center text-[#C2410C] shrink-0">
            <AlertTriangle size={20} />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-semibold text-[#1C1917]">{title}</h3>
            <p className="text-xs text-[#78716C] leading-relaxed">{message}</p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold hover:bg-[#E8E3DC]/60 transition"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              hapticError();
              onConfirm();
            }}
            className="flex-1 py-2.5 rounded-xl bg-[#C2410C] hover:bg-[#C2410C]/90 text-white text-xs font-semibold transition"
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
