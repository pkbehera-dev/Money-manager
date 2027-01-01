import { useState } from 'react';
import { Share } from '@capacitor/share';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  GitBranch,
  Mail,
  Share2,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';

interface HelpFaqViewProps {
  mode: 'help' | 'privacy';
  appVersion: string;
  buildCommit: string;
  onBack: () => void;
  onOpenPrivacy: () => void;
}

const GITHUB_REPO = 'https://github.com/pkbehera-dev/Money-manager';
const SUPPORT_EMAIL = 'hello@ipkb.in';

const WHATS_NEW_ITEMS = [
  'Appearance themes: White (Warm Paper), Dark (Warm Charcoal), and AMOLED Black (#000000) with Android Status Bar sync.',
  '3 Accent Colors: Forest, Navy, and Slate working across every theme.',
  'In-app Check for Update & Download APK button in More → Settings → App Version.',
  'Fixed Android push notifications (custom Reminder Time + Send Test Notification), floating toasts & Quick Add + button.',
  'Excluded unbilled credit card spends from due alerts and split NERO AI "budgets" vs "goals" replies.',
];

const FAQ_ITEMS = [
  {
    q: 'Where is my financial data stored?',
    a: '100% locally inside this app’s private storage on your phone. There is no cloud server, no login, and no automatic upload. Uninstalling the app or clearing app storage deletes your records unless you exported a JSON backup.',
  },
  {
    q: 'How does Safe Today calculate my daily spend?',
    a: 'It takes your liquid bank/cash balance, subtracts upcoming bills, loan EMIs, credit card dues, active SIPs, and monthly goal slices due before your next Salary Day, then divides by the remaining days. Tap the Safe Today card to see the exact breakdown or set a custom Salary Day.',
  },
  {
    q: 'Can NERO AI edit or delete my transactions?',
    a: 'No. The NERO AI chat tab is strictly read-only and 100% offline. Only the Home screen Quick Add bar logs a transaction when you explicitly tap Send.',
  },
  {
    q: 'How do Credit Card repayments and Loans work?',
    a: 'Credit Card and Loan balances track the amount owed. When you record a Transfer from a Bank account to a Credit Card or Loan, the bank balance decreases and the amount owed decreases automatically.',
  },
  {
    q: 'Why does EPF show Balance History instead of transactions?',
    a: 'EPF grows via employer/EPFO passbook updates and annual interest rather than daily bank transfers. Tracking the last 5 edited balance snapshots (separating total balance edits from monthly share edits) is cleaner and more accurate.',
  },
  {
    q: 'How do I back up, restore, or move to another phone?',
    a: 'Go to More → Settings → Export Backup (JSON). On your new device, use Import Backup and inspect the Now | File | Diff preview before choosing Merge or Replace.',
  },
  {
    q: 'How do App Lock and Fingerprint Unlock work?',
    a: 'Enable App Lock (PIN) in More → Settings to protect the app with a 4-digit PIN (stored locally as a SHA-256 hash). Once enabled, toggle Fingerprint Unlock right below it to unlock using Android biometrics, with your PIN always available as backup.',
  },
  {
    q: 'How do Daily 9 AM Reminders work?',
    a: 'Turn on Daily 9 AM Reminder in More → Settings to receive an offline Android notification each morning when you have upcoming EMIs, credit card dues, or bills.',
  },
  {
    q: 'How do I get newer versions of the app?',
    a: 'Go to More → Settings → Check GitHub Releases to download the latest Android APK. Installing the update keeps all your local data safely on this device.',
  },
];

export function HelpFaqView({
  mode,
  appVersion,
  buildCommit,
  onBack,
  onOpenPrivacy,
}: HelpFaqViewProps) {
  const [openIdx, setOpenIdx] = useState<number | null>(0);

  if (mode === 'privacy') {
    return (
      <div className="space-y-4 pb-24">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-[#78716C] hover:text-[#1C1917] active:scale-[0.98]"
            aria-label="Back"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-lg font-bold text-[#1C1917] leading-tight">Privacy Policy</h1>
            <p className="text-[11px] text-[#78716C]">Local-first • Zero tracking</p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#ECFDF5] border border-[#15803D]/20 p-4 flex items-start gap-3">
          <ShieldCheck size={20} className="text-[#15803D] shrink-0 mt-0.5" />
          <div className="space-y-1 text-xs">
            <p className="font-semibold text-[#15803D]">Your money data never leaves your device.</p>
            <p className="text-[#1C1917]/80 leading-relaxed">
              Money Manager is a 100% offline, standalone Android application. We do not operate a backend server that receives, stores, or sells your financial information.
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-4 text-xs text-[#1C1917] leading-relaxed">
          <section className="space-y-1">
            <h2 className="text-sm font-semibold text-[#1C1917]">1. Data Collection &amp; Storage</h2>
            <p className="text-[#78716C]">
              All accounts, transactions, budgets, goals, loans, investments, and NERO AI chat history are stored exclusively in this app’s private local storage on your device. Nothing is transmitted to our servers or any third party.
            </p>
          </section>

          <section className="space-y-1">
            <h2 className="text-sm font-semibold text-[#1C1917]">2. Analytics, Ads &amp; Tracking</h2>
            <p className="text-[#78716C]">
              We do not use advertising SDKs, third-party analytics, tracking pixels, cookies for profiling, or behavioral telemetry.
            </p>
          </section>

          <section className="space-y-1">
            <h2 className="text-sm font-semibold text-[#1C1917]">3. App Lock &amp; Biometrics</h2>
            <p className="text-[#78716C]">
              If you enable App Lock, your 4-digit PIN is hashed locally using SHA-256 (never stored in plain text). Fingerprint or biometric verification is handled strictly by your Android OS — the app never accesses, reads, or stores your biometric data.
            </p>
          </section>

          <section className="space-y-1">
            <h2 className="text-sm font-semibold text-[#1C1917]">4. NERO AI (Offline Assistant)</h2>
            <p className="text-[#78716C]">
              NERO AI runs entirely using local, rule-based logic inside the app. Your questions and financial summaries are never sent to any external AI model or API.
            </p>
          </section>

          <section className="space-y-1">
            <h2 className="text-sm font-semibold text-[#1C1917]">5. Backups &amp; Exports</h2>
            <p className="text-[#78716C]">
              When you export a JSON backup, the file is generated locally and saved to your device. You are solely responsible for securing exported backup files (including any cloud drive or email storage you choose to copy them to).
            </p>
          </section>

          <section className="space-y-1">
            <h2 className="text-sm font-semibold text-[#1C1917]">6. Data Control &amp; Deletion</h2>
            <p className="text-[#78716C]">
              You can delete individual records anytime or permanently wipe all stored data using More → Settings → Erase All Data, or by clearing the app’s storage in Android Settings.
            </p>
          </section>

          <section className="space-y-1">
            <h2 className="text-sm font-semibold text-[#1C1917]">7. Offline Operation</h2>
            <p className="text-[#78716C]">
              All app code and assets are bundled directly inside the Android application so it operates fully offline. Optional update checks (GitHub API) and external links (GitHub Releases, Issues, ipkb.in, pkbehera.in, and Share) run only when you explicitly tap them. No personal financial records are ever transmitted over the network.
            </p>
          </section>

          <section className="space-y-1">
            <h2 className="text-sm font-semibold text-[#1C1917]">8. Contact</h2>
            <p className="text-[#78716C]">
              For privacy questions or security concerns, email{' '}
              <a
                href={`mailto:${SUPPORT_EMAIL}?subject=Money%20Manager%20Privacy%20Inquiry`}
                className="font-semibold text-[#1B4332] underline underline-offset-2"
              >
                {SUPPORT_EMAIL}
              </a>
              .
            </p>
          </section>

          <p className="text-[11px] text-[#78716C] pt-2 border-t border-[#E8E3DC] tabular-nums">
            Effective date: 30 Dec 2026 • App v{appVersion} ({buildCommit})
          </p>
        </div>
      </div>
    );
  }

  const mailHref = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(
    `Money Manager v${appVersion} (${buildCommit}) - Issue Report`
  )}&body=${encodeURIComponent(
    `App Version: v${appVersion} (${buildCommit})\nDevice/Browser: \n\nDescribe the issue:\n`
  )}`;

  return (
    <div className="space-y-4 pb-24">
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onBack}
          className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-[#78716C] hover:text-[#1C1917] active:scale-[0.98]"
          aria-label="Back to More"
        >
          <ArrowLeft size={20} />
        </button>
        <div>
          <h1 className="text-lg font-bold text-[#1C1917] leading-tight">Help &amp; FAQ</h1>
          <p className="text-[11px] text-[#78716C]">Guides, updates &amp; support</p>
        </div>
      </div>

      {/* What's New (Latest Release Only) */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-xl bg-[#ECFDF5] border border-[#15803D]/20 flex items-center justify-center text-[#1B4332]">
              <Sparkles size={14} />
            </div>
            <h2 className="text-sm font-semibold text-[#1C1917]">What’s New</h2>
          </div>
          <span className="px-2.5 py-0.5 rounded-full bg-[#ECFDF5] border border-[#15803D]/20 text-[11px] font-semibold text-[#15803D] tabular-nums">
            v{appVersion}
          </span>
        </div>
        <ul className="space-y-1.5 text-xs text-[#1C1917] leading-relaxed">
          {WHATS_NEW_ITEMS.map((item, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[#1B4332] shrink-0" />
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </div>

      {/* FAQs Accordion */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC]">
        <div className="px-4 py-3">
          <h2 className="text-sm font-semibold text-[#1C1917]">Frequently Asked Questions</h2>
        </div>
        {FAQ_ITEMS.map((item, idx) => {
          const isOpen = openIdx === idx;
          return (
            <div key={item.q}>
              <button
                type="button"
                onClick={() => setOpenIdx(isOpen ? null : idx)}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left active:bg-[#FAF8F5] transition"
                aria-expanded={isOpen}
              >
                <span className="text-xs font-semibold text-[#1C1917] leading-snug">
                  {item.q}
                </span>
                <ChevronDown
                  size={16}
                  className={`text-[#78716C] shrink-0 transition-transform ${
                    isOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>
              {isOpen && (
                <p className="px-4 pb-3.5 text-xs text-[#78716C] leading-relaxed">
                  {item.a}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Report an Issue */}
      <a
        href={mailHref}
        className="w-full rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 flex items-center justify-between gap-3 active:scale-[0.98] transition-transform"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#FFF7ED] border border-[#C2410C]/20 flex items-center justify-center text-[#C2410C] shrink-0">
            <Mail size={17} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#1C1917]">Report an Issue</p>
            <p className="text-xs text-[#78716C] truncate">{SUPPORT_EMAIL}</p>
          </div>
        </div>
        <ExternalLink size={16} className="text-[#78716C] shrink-0" />
      </a>

      {/* Open Source / GitHub */}
      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center text-[#1B4332] shrink-0">
            <GitBranch size={17} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#1C1917]">Open Source Project</p>
            <p className="text-[11px] text-[#78716C]">
              Built in the open • Inspect code, file bugs, or contribute.
            </p>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <a
            href={GITHUB_REPO}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[42px] px-3 rounded-xl bg-[#1B4332] text-[#FAF8F5] text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
          >
            <span>GitHub Repo</span>
            <ExternalLink size={13} />
          </a>
          <a
            href={`${GITHUB_REPO}/issues`}
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[42px] px-3 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold flex items-center justify-center gap-1.5 active:scale-[0.98] transition-transform"
          >
            <span>GitHub Issues</span>
            <ExternalLink size={13} />
          </a>
        </div>
      </div>

      {/* Privacy Policy Link */}
      <button
        type="button"
        onClick={onOpenPrivacy}
        className="w-full rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 flex items-center justify-between gap-3 text-left active:scale-[0.98] transition-transform"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#ECFDF5] border border-[#15803D]/20 flex items-center justify-center text-[#15803D] shrink-0">
            <ShieldCheck size={17} />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[#1C1917]">Privacy Policy</p>
            <p className="text-xs text-[#78716C]">100% offline • No tracking or servers</p>
          </div>
        </div>
        <ChevronRight size={18} className="text-[#78716C] shrink-0" />
      </button>

      <div className="pt-3 pb-1 flex flex-col items-center text-center gap-1.5">
        <button
          type="button"
          onClick={async () => {
            try {
              await Share.share({
                title: 'Money Manager',
                text: 'Check out Money Manager — a 100% offline, privacy-first personal finance app made for India (₹, EMIs, SIPs, FDs, EPF): https://github.com/pkbehera-dev/Money-manager/releases',
                dialogTitle: 'Share Money Manager',
              });
            } catch {
              // user dismissed or unsupported
            }
          }}
          className="mb-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FFFFFF] border border-[#E8E3DC] text-xs font-semibold text-[#1B4332] active:scale-[0.97] transition-transform"
        >
          <Share2 size={14} />
          <span>Share with Friends</span>
        </button>
        <p className="text-xs text-[#78716C]">
          Made with <span className="text-[#C2410C]">❤️</span> by{' '}
          <a
            href="https://pkbehera.in"
            target="_blank"
            rel="noopener noreferrer"
            className="font-semibold text-[#1C1917] underline decoration-[#E8E3DC] underline-offset-2 hover:text-[#1B4332]"
          >
            Pradyumna
          </a>
        </p>
        <p className="text-xs text-[#78716C]">for India 🇮🇳</p>
        <p className="text-[11px] text-[#78716C]">
          Part of the{' '}
          <a
            href="https://ipkb.in"
            target="_blank"
            rel="noopener noreferrer"
            className="font-medium text-[#1B4332] underline decoration-[#E8E3DC] underline-offset-2"
          >
            ipkb.in
          </a>{' '}
          ecosystem
        </p>
        <p className="text-[11px] text-[#A8A29E] tabular-nums pt-0.5">
          Money Manager · v{appVersion}
        </p>
      </div>
    </div>
  );
}
