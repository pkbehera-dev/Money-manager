import { useEffect, useRef, useState, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { pushBackHandler } from '../utils/backStack';
import { hapticSuccess } from '../utils/haptics';

interface FormSheetProps {
  isOpen: boolean;
  title: string;
  submitLabel?: string;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  children: ReactNode;
}

export function FormSheet({
  isOpen,
  title,
  submitLabel = 'Save',
  onClose,
  onSubmit,
  children,
}: FormSheetProps) {
  const [dragY, setDragY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [keypadOpen, setKeypadOpen] = useState(false);
  const startYRef = useRef<number | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!isOpen) return;
    return pushBackHandler(() => onCloseRef.current());
  }, [isOpen]);

  useEffect(() => {
    const onKeypad = (e: Event) => {
      setKeypadOpen(Boolean((e as CustomEvent<boolean>).detail));
    };
    window.addEventListener('mm-keypad-toggle', onKeypad);
    return () => window.removeEventListener('mm-keypad-toggle', onKeypad);
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setDragY(0);
    setIsDragging(false);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [isOpen]);

  if (!isOpen) return null;

  const handleTouchStart = (e: React.TouchEvent) => {
    startYRef.current = e.touches[0].clientY;
    setIsDragging(true);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (startYRef.current === null) return;
    const delta = e.touches[0].clientY - startYRef.current;
    if (delta > 0) {
      setDragY(delta);
    }
  };

  const handleTouchEnd = () => {
    setIsDragging(false);
    startYRef.current = null;
    if (dragY > 80) {
      setDragY(0);
      onClose();
    } else {
      setDragY(0);
    }
  };

  return (
    <div
      className={`fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#1C1917]/40 backdrop-blur-sm p-0 sm:p-4 transition-[padding] duration-200 ${
        keypadOpen ? 'pb-[310px] sm:pb-[310px]' : ''
      }`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <form
        onSubmit={(e) => {
          if (submitLabel !== 'Done') {
            hapticSuccess();
          }
          onSubmit(e);
        }}
        style={{
          transform: dragY > 0 ? `translateY(${dragY}px)` : undefined,
          transition: isDragging ? 'none' : 'transform 200ms cubic-bezier(0.16, 1, 0.3, 1)',
        }}
        className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] max-h-[85dvh] flex flex-col overflow-hidden animate-slide-up"
      >
        {/* Swipeable Drag Handle & Sticky Header */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="shrink-0 bg-[#FFFFFF] touch-none select-none"
        >
          <div className="flex justify-center pt-2.5 pb-1">
            <div className="w-10 h-1 rounded-full bg-[#E8E3DC]" />
          </div>
          <div className="flex items-center justify-between px-5 pb-3 pt-1 border-b border-[#E8E3DC]">
            <h2 className="text-base font-semibold text-[#1C1917]">{title}</h2>
            <button
              type="button"
              onClick={onClose}
              className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-lg text-[#78716C] active:scale-[0.98] transition-transform"
              aria-label="Close"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto overscroll-y-contain p-4 space-y-3">{children}</div>

        {/* Sticky Footer */}
        <div className="shrink-0 flex gap-2.5 px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))] border-t border-[#E8E3DC] bg-[#FAF8F5]">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2.5 rounded-xl bg-[#FFFFFF] border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold active:scale-[0.98] transition-transform"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="min-h-[44px] flex-1 py-2.5 rounded-xl bg-[#1B4332] text-[#FAF8F5] text-xs font-semibold active:scale-[0.98] transition-transform"
          >
            {submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
