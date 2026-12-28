import { useState } from 'react';
import { CalculatorKeypad } from './CalculatorKeypad';

interface AmountInputProps {
  value: string;
  onChange: (val: string) => void;
  placeholder?: string;
  required?: boolean;
  className?: string;
}

export function AmountInput({
  value,
  onChange,
  placeholder = '0.00',
  required = false,
  className = '',
}: AmountInputProps) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <div className="relative">
        <input
          type="text"
          readOnly
          inputMode="none"
          value={value}
          placeholder={placeholder}
          required={required}
          onClick={() => {
            if (document.activeElement instanceof HTMLElement && !(document.activeElement as HTMLInputElement).readOnly) {
              document.activeElement.blur();
            }
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          className={`cursor-pointer tabular-nums ${
            open ? 'ring-2 ring-[#1B4332] border-[#1B4332]' : ''
          } ${className}`}
        />
        {open && (
          <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 w-0.5 h-5 bg-[#1B4332] animate-pulse" />
        )}
      </div>

      <CalculatorKeypad
        isOpen={open}
        value={value}
        onChange={onChange}
        onClose={() => setOpen(false)}
      />
    </>
  );
}
