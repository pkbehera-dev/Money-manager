import { useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle } from '@capacitor/haptics';
import Decimal from 'decimal.js';
import { Delete } from 'lucide-react';
import { formatINR } from '../utils/currency';

function haptic(pattern: number | number[] = 10): void {
  try {
    if (Capacitor.isNativePlatform()) {
      void Haptics.impact({
        style: Array.isArray(pattern) ? ImpactStyle.Medium : ImpactStyle.Light,
      }).catch(() => {});
      return;
    }
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore unsupported browsers
  }
}

interface CalculatorKeypadProps {
  isOpen: boolean;
  value: string;
  onChange: (val: string) => void;
  onClose: () => void;
}

const OPS = ['+', '−', '×', '÷'] as const;
type Op = (typeof OPS)[number];

function isOp(ch: string): ch is Op {
  return (OPS as readonly string[]).includes(ch);
}

export function evaluateDecimalExpression(expr: string): string {
  const cleaned = expr.trim();
  if (!cleaned) return '';

  // Tokenize into numbers and operators
  const tokens: string[] = [];
  let numBuf = '';
  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (isOp(ch)) {
      if (numBuf) {
        tokens.push(numBuf);
        numBuf = '';
      }
      tokens.push(ch);
    } else {
      numBuf += ch;
    }
  }
  if (numBuf) tokens.push(numBuf);

  if (tokens.length === 0) return '';
  // Remove trailing operator
  if (isOp(tokens[tokens.length - 1])) {
    tokens.pop();
  }
  if (tokens.length === 0) return '';

  try {
    // First pass: × and ÷
    const pass1: (Decimal | Op)[] = [];
    let i = 0;
    while (i < tokens.length) {
      const tok = tokens[i];
      if (tok === '×' || tok === '÷') {
        const left = pass1.pop() as Decimal;
        const right = new Decimal(tokens[i + 1] || '0');
        if (tok === '÷') {
          pass1.push(right.isZero() ? new Decimal(0) : left.div(right));
        } else {
          pass1.push(left.times(right));
        }
        i += 2;
      } else if (isOp(tok)) {
        pass1.push(tok);
        i += 1;
      } else {
        pass1.push(new Decimal(tok));
        i += 1;
      }
    }

    // Second pass: + and −
    let result = pass1[0] as Decimal;
    for (let j = 1; j < pass1.length; j += 2) {
      const op = pass1[j] as Op;
      const right = pass1[j + 1] as Decimal;
      if (op === '+') result = result.plus(right);
      else if (op === '−') result = result.minus(right);
    }

    return result.toDecimalPlaces(2).toString();
  } catch {
    return '';
  }
}

export function CalculatorKeypad({ isOpen, value, onChange, onClose }: CalculatorKeypadProps) {
  const [expr, setExpr] = useState(value || '');
  const exprRef = useRef(value || '');
  const longPressTimerRef = useRef<number | null>(null);
  const wasOpenRef = useRef(false);

  const commitExpr = (next: string) => {
    exprRef.current = next;
    setExpr(next);
    if (!OPS.some((op) => next.includes(op))) {
      onChange(next);
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    window.dispatchEvent(new CustomEvent('mm-keypad-toggle', { detail: true }));

    // Dismiss custom keypad immediately if user taps any native text/date/select input
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const tag = target.tagName;
      const isReadOnlyInput =
        tag === 'INPUT' && (target as HTMLInputElement).readOnly;
      if ((tag === 'INPUT' && !isReadOnlyInput) || tag === 'TEXTAREA' || tag === 'SELECT') {
        onClose();
      }
    };
    document.addEventListener('focusin', onFocusIn);

    return () => {
      document.removeEventListener('focusin', onFocusIn);
      window.dispatchEvent(new CustomEvent('mm-keypad-toggle', { detail: false }));
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const initial = value || '';
      exprRef.current = initial;
      setExpr(initial);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, value]);

  const hasOperator = OPS.some((op) => expr.includes(op));
  const livePreview = hasOperator ? evaluateDecimalExpression(expr) : '';

  const appendChar = (ch: string) => {
    haptic(10);
    const prev = exprRef.current;

    if (isOp(ch)) {
      if (!prev) return;
      const last = prev[prev.length - 1];
      if (isOp(last)) {
        commitExpr(prev.slice(0, -1) + ch);
        return;
      }
      if (last === '.') {
        commitExpr(prev + '0' + ch);
        return;
      }
      commitExpr(prev + ch);
      return;
    }

    // Current operand
    const parts = prev.split(/[+−×÷]/);
    const currentOp = parts[parts.length - 1] ?? '';

    if (ch === '.') {
      if (currentOp.includes('.')) return;
      commitExpr(currentOp === '' ? prev + '0.' : prev + '.');
      return;
    }

    // Enforce max 2 decimal places per operand
    if (currentOp.includes('.')) {
      const decPart = currentOp.split('.')[1] ?? '';
      if (decPart.length >= 2) return;
    }

    commitExpr(prev + ch);
  };

  const handleBackspace = () => {
    haptic(10);
    const next = exprRef.current.slice(0, -1);
    commitExpr(next);
  };

  const handleClear = () => {
    haptic([10, 25, 10]);
    exprRef.current = '';
    setExpr('');
    onChange('');
  };

  const handleEvaluateOrDone = () => {
    haptic(12);
    if (hasOperator) {
      const res = evaluateDecimalExpression(exprRef.current);
      exprRef.current = res;
      setExpr(res);
      onChange(res);
    } else {
      if (exprRef.current) onChange(exprRef.current);
      onClose();
    }
  };

  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
        appendChar(e.key);
      } else if (e.key === '.') {
        e.preventDefault();
        appendChar('.');
      } else if (e.key === '+') {
        e.preventDefault();
        appendChar('+');
      } else if (e.key === '-') {
        e.preventDefault();
        appendChar('−');
      } else if (e.key === '*') {
        e.preventDefault();
        appendChar('×');
      } else if (e.key === '/') {
        e.preventDefault();
        appendChar('÷');
      } else if (e.key === 'Backspace') {
        e.preventDefault();
        handleBackspace();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        handleEvaluateOrDone();
      } else if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  if (!isOpen) return null;

  const buttons = [
    '7', '8', '9', '÷',
    '4', '5', '6', '×',
    '1', '2', '3', '−',
    '.', '0', 'BACK', '+',
  ];

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center pointer-events-none">
      <div className="pointer-events-auto w-full max-w-md rounded-t-2xl bg-[#FAF8F5] border-t border-x border-[#E8E3DC] p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] space-y-2.5 animate-slide-up">
        {hasOperator && (
          <div className="flex items-center justify-between px-2.5 py-1.5 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] text-xs tabular-nums">
            <span className="text-[#78716C] truncate">{expr}</span>
            {livePreview && (
              <span className="font-semibold text-[#1B4332] shrink-0 ml-2">
                = {formatINR(livePreview)}
              </span>
            )}
          </div>
        )}
        {/* 4-Column Tactile Grid */}
        <div className="grid grid-cols-4 gap-2">
          {buttons.map((btn) => {
            if (btn === 'BACK') {
              return (
                <button
                  key={btn}
                  type="button"
                  onClick={handleBackspace}
                  onTouchStart={() => {
                    longPressTimerRef.current = window.setTimeout(handleClear, 500);
                  }}
                  onTouchEnd={() => {
                    if (longPressTimerRef.current) {
                      clearTimeout(longPressTimerRef.current);
                      longPressTimerRef.current = null;
                    }
                  }}
                  className="min-h-[52px] rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center text-[#1C1917] active:scale-95 transition-transform"
                  aria-label="Backspace (hold to clear)"
                >
                  <Delete size={20} />
                </button>
              );
            }
            const opBtn = isOp(btn);
            return (
              <button
                key={btn}
                type="button"
                onClick={() => appendChar(btn)}
                className={`min-h-[52px] rounded-xl text-lg font-semibold active:scale-95 transition-transform border ${
                  opBtn
                    ? 'bg-[#F4F0EA] border-[#E8E3DC] text-[#1C1917]'
                    : 'bg-[#FFFFFF] border-[#E8E3DC] text-[#1C1917]'
                }`}
              >
                {btn}
              </button>
            );
          })}
        </div>

        {/* Done / = Button */}
        <button
          type="button"
          onClick={handleEvaluateOrDone}
          className="w-full min-h-[52px] rounded-xl bg-[#1B4332] text-[#FAF8F5] text-sm font-bold active:scale-[0.98] transition-transform"
        >
          {hasOperator ? '=' : 'Done'}
        </button>
      </div>
    </div>
  );
}
