import { useState } from 'react';
import { Check, ChevronDown, X } from 'lucide-react';

export interface SelectOption {
  value: string;
  label: string;
  subtitle?: string;
  rightText?: string;
  group?: string;
  icon?: React.ReactNode;
}

interface SelectSheetProps {
  label?: string;
  title: string;
  value: string;
  options: SelectOption[];
  placeholder?: string;
  onChange: (value: string) => void;
  className?: string;
}

export function SelectSheet({
  title,
  value,
  options,
  placeholder = 'Select an option',
  onChange,
  className = '',
}: SelectSheetProps) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);

  // Group options while preserving order
  const groups: Array<{ name: string | null; items: SelectOption[] }> = [];
  for (const opt of options) {
    const gName = opt.group ?? null;
    let group = groups.find((g) => g.name === gName);
    if (!group) {
      group = { name: gName, items: [] };
      groups.push(group);
    }
    group.items.push(opt);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-[#1C1917] text-sm flex items-center justify-between gap-2 text-left active:scale-[0.99] transition focus:outline-none focus:border-[#1B4332] ${className}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          {selected?.icon && <span className="shrink-0">{selected.icon}</span>}
          <span className={`truncate ${selected ? 'text-[#1C1917]' : 'text-[#78716C]'}`}>
            {selected ? selected.label : placeholder}
          </span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {selected?.rightText && (
            <span className="text-xs font-medium text-[#78716C] tabular-nums">
              {selected.rightText}
            </span>
          )}
          <ChevronDown size={16} className="text-[#78716C]" />
        </div>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-[#1C1917]/40 backdrop-blur-xs p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-t-2xl sm:rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] max-h-[75dvh] flex flex-col overflow-hidden animate-slide-up">
            <div className="shrink-0 flex justify-center pt-2.5 pb-1">
              <div className="w-10 h-1 rounded-full bg-[#E8E3DC]" />
            </div>
            <div className="shrink-0 flex items-center justify-between px-4 pb-3 pt-1 border-b border-[#E8E3DC]">
              <h3 className="text-sm font-semibold text-[#1C1917]">{title}</h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg text-[#78716C] hover:bg-[#F4F0EA]"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto overscroll-y-contain px-3 py-2 pb-[calc(0.75rem+env(safe-area-inset-bottom))] space-y-3">
              {options.length === 0 ? (
                <p className="py-6 text-center text-xs text-[#78716C]">No options available.</p>
              ) : (
                groups.map((g, idx) => (
                  <div key={g.name ?? `group-${idx}`} className="space-y-1">
                    {g.name && (
                      <p className="px-2 pt-1 text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
                        {g.name}
                      </p>
                    )}
                    <div className="rounded-2xl bg-[#FAF8F5] border border-[#E8E3DC] divide-y divide-[#E8E3DC] overflow-hidden">
                      {g.items.map((opt) => {
                        const isSelected = opt.value === value;
                        return (
                          <button
                            key={opt.value}
                            type="button"
                            onClick={() => {
                              onChange(opt.value);
                              setOpen(false);
                            }}
                            className={`w-full min-h-[48px] px-3.5 py-2.5 flex items-center justify-between gap-3 text-left transition active:scale-[0.99] ${
                              isSelected ? 'bg-[#ECFDF5]/60' : 'hover:bg-[#F4F0EA]'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              {opt.icon && <span className="shrink-0">{opt.icon}</span>}
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[#1C1917] truncate">
                                  {opt.label}
                                </p>
                                {opt.subtitle && (
                                  <p className="text-[11px] text-[#78716C] truncate">
                                    {opt.subtitle}
                                  </p>
                                )}
                              </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              {opt.rightText && (
                                <span className="text-xs font-semibold text-[#1C1917] tabular-nums">
                                  {opt.rightText}
                                </span>
                              )}
                              {isSelected && <Check size={16} className="text-[#1B4332]" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
