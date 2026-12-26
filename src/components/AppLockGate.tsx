import { useCallback, useEffect, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { NativeBiometric } from '@capgo/capacitor-native-biometric';
import { Delete, Fingerprint, Lock } from 'lucide-react';
import { hapticError, hapticSuccess, hapticTap } from '../utils/haptics';

const PIN_HASH_KEY = 'mm_pin_hash';
const BIOMETRIC_ENABLED_KEY = 'mm_biometric_enabled';

export function isBiometricEnabled(): boolean {
  try {
    return localStorage.getItem(BIOMETRIC_ENABLED_KEY) === '1';
  } catch {
    return false;
  }
}

export function setBiometricEnabled(enabled: boolean): void {
  try {
    if (enabled) localStorage.setItem(BIOMETRIC_ENABLED_KEY, '1');
    else localStorage.removeItem(BIOMETRIC_ENABLED_KEY);
  } catch {
    // ignore
  }
}

export async function isBiometricAvailable(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    const res = await NativeBiometric.isAvailable({ useFallback: false });
    return Boolean(res.isAvailable);
  } catch {
    return false;
  }
}

export async function promptBiometricUnlock(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false;
  try {
    await NativeBiometric.verifyIdentity({
      reason: 'Unlock Money Manager',
      title: 'Unlock Money Manager',
      subtitle: 'Use your fingerprint or biometrics',
      negativeButtonText: 'Use PIN',
    });
    return true;
  } catch {
    return false;
  }
}

async function hashPin(pin: string): Promise<string> {
  const data = new TextEncoder().encode(`mm-salt:${pin}`);
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    const buf = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(buf))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  // Minimal fallback hash if subtle crypto is unavailable
  let h = 2166136261;
  for (let i = 0; i < data.length; i++) {
    h ^= data[i];
    h = Math.imul(h, 16777619);
  }
  return `f-${(h >>> 0).toString(16)}`;
}

export function hasPinLock(): boolean {
  try {
    return Boolean(localStorage.getItem(PIN_HASH_KEY));
  } catch {
    return false;
  }
}

export async function savePinLock(pin: string): Promise<void> {
  const digest = await hashPin(pin);
  localStorage.setItem(PIN_HASH_KEY, digest);
}

export function clearPinLock(): void {
  localStorage.removeItem(PIN_HASH_KEY);
}

export async function verifyPinLock(pin: string): Promise<boolean> {
  const stored = localStorage.getItem(PIN_HASH_KEY);
  if (!stored) return true;
  const digest = await hashPin(pin);
  return digest === stored;
}

interface AppLockGateProps {
  onUnlock: () => void;
}

export function AppLockGate({ onUnlock }: AppLockGateProps) {
  const [pin, setPin] = useState('');
  const [error, setError] = useState(false);
  const [verifyingBio, setVerifyingBio] = useState(false);
  const biometricOn = isBiometricEnabled() && Capacitor.isNativePlatform();

  // Keep latest onUnlock without re-triggering the mount effect on parent re-renders
  const onUnlockRef = useRef(onUnlock);
  onUnlockRef.current = onUnlock;
  const promptedRef = useRef(false);
  const verifyingRef = useRef(false);

  const tryBiometric = useCallback(async () => {
    if (verifyingRef.current) return;
    verifyingRef.current = true;
    setVerifyingBio(true);
    try {
      const ok = await promptBiometricUnlock();
      if (ok) {
        hapticSuccess();
        onUnlockRef.current();
      }
    } finally {
      verifyingRef.current = false;
      setVerifyingBio(false);
    }
  }, []);

  useEffect(() => {
    if (biometricOn && !promptedRef.current) {
      promptedRef.current = true;
      void tryBiometric();
    }
  }, [biometricOn, tryBiometric]);

  const handleDigit = async (digit: string) => {
    if (pin.length >= 4) return;
    hapticTap();
    setError(false);
    const next = pin + digit;
    setPin(next);
    if (next.length === 4) {
      const ok = await verifyPinLock(next);
      if (ok) {
        hapticSuccess();
        onUnlock();
      } else {
        hapticError();
        setError(true);
        setTimeout(() => setPin(''), 250);
      }
    }
  };

  const handleBack = () => {
    hapticTap();
    setError(false);
    setPin((p) => p.slice(0, -1));
  };

  return (
    <div className="fixed inset-0 z-[100] bg-[#FAF8F5] flex flex-col items-center justify-center px-6 py-10">
      <div className="w-full max-w-xs flex flex-col items-center space-y-6">
        <div className="w-14 h-14 rounded-2xl bg-[#1B4332] text-[#FAF8F5] flex items-center justify-center">
          <Lock size={26} />
        </div>
        <div className="text-center space-y-1">
          <h1 className="text-lg font-bold text-[#1C1917]">Money Manager Locked</h1>
          <p className={`text-xs ${error ? 'text-[#C2410C] font-medium' : 'text-[#78716C]'}`}>
            {verifyingBio
              ? 'Waiting for fingerprint...'
              : error
                ? 'Incorrect PIN. Try again.'
                : 'Enter your 4-digit PIN to unlock'}
          </p>
        </div>

        {/* 4 PIN dots */}
        <div className="flex items-center gap-4">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`h-3.5 w-3.5 rounded-full border transition-all ${
                i < pin.length
                  ? error
                    ? 'bg-[#C2410C] border-[#C2410C]'
                    : 'bg-[#1B4332] border-[#1B4332]'
                  : 'bg-transparent border-[#A8A29E]'
              }`}
            />
          ))}
        </div>

        {/* Keypad */}
        <div className="w-full grid grid-cols-3 gap-3 pt-2">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => void handleDigit(d)}
              className="min-h-[56px] rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] text-lg font-semibold text-[#1C1917] tabular-nums active:scale-[0.96] transition-transform"
            >
              {d}
            </button>
          ))}
          <div />
          <button
            type="button"
            onClick={() => void handleDigit('0')}
            className="min-h-[56px] rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] text-lg font-semibold text-[#1C1917] tabular-nums active:scale-[0.96] transition-transform"
          >
            0
          </button>
          <button
            type="button"
            onClick={handleBack}
            className="min-h-[56px] rounded-2xl bg-[#F4F0EA] border border-[#E8E3DC] text-[#1C1917] flex items-center justify-center active:scale-[0.96] transition-transform"
            aria-label="Backspace"
          >
            <Delete size={20} />
          </button>
        </div>

        {biometricOn && (
          <button
            type="button"
            disabled={verifyingBio}
            onClick={() => void tryBiometric()}
            className="min-h-[44px] px-4 rounded-full bg-[#ECFDF5] border border-[#15803D]/25 disabled:opacity-60 text-xs font-semibold text-[#15803D] flex items-center gap-2 active:scale-[0.97] transition-transform"
          >
            <Fingerprint size={16} />
            <span>{verifyingBio ? 'Verifying...' : 'Unlock with Fingerprint'}</span>
          </button>
        )}
      </div>
    </div>
  );
}
