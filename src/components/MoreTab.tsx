import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import {
  ArrowLeft,
  Bell,
  CalendarClock,
  ChevronRight,
  Download,
  Edit2,
  ExternalLink,
  Fingerprint,
  HandCoins,
  HelpCircle,
  Landmark,
  Lock,
  Percent,
  PieChart,
  Plus,
  RefreshCw,
  Settings,
  Share2,
  ShieldCheck,
  Tag,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';
import {
  db,
  deleteCategoryAtomic,
  eraseAllData,
  isSystemCategory,
  loadSampleData,
  type Account,
  type Budget,
  type Category,
  type CategoryType,
  type TransactionRecord,
} from '../db/schema';
import {
  downloadBackupFile,
  exportBackupJSON,
  importBackupData,
  validateBackupPayload,
  type BackupPayload,
} from '../utils/backup';
import {
  CATEGORY_COLORS,
  CATEGORY_ICON_KEYS,
  CategoryIcon,
} from '../utils/icons';
import { AccountsCardsView } from './AccountsCardsView';
import { LentBorrowedView } from './LentBorrowedView';
import { LoansEmiView } from './LoansEmiView';
import { RecurringView } from './RecurringView';
import { InvestmentsView } from './InvestmentsView';
import { BudgetTab } from './BudgetTab';
import { HelpFaqView } from './HelpFaqView';
import { FormSheet } from './FormSheet';
import { ConfirmDialog } from './ConfirmDialog';
import { showToast } from './UndoToast';
import {
  applyAccent,
  applyTheme,
  getSavedAccent,
  getSavedTheme,
  type AppAccent,
  type AppTheme,
} from '../utils/theme';
import {
  clearPinLock,
  hasPinLock,
  isBiometricAvailable,
  isBiometricEnabled,
  savePinLock,
  setBiometricEnabled,
} from './AppLockGate';
import { Share } from '@capacitor/share';
import {
  requestNativeNotificationPermission,
  sendTestNativeNotification,
  syncNativeReminderNotification,
} from '../utils/nativeNotifications';
import { hapticTap } from '../utils/haptics';
import {
  checkForLatestApkUpdate,
  type UpdateCheckStatus,
} from '../utils/appUpdater';
import {
  getAlertPreferences,
  getLastBackupInfo,
  markBackupCompleted,
  saveAlertPreferences,
  scanAllAlerts,
  type AlertPreferences,
} from '../utils/alerts';

export type MoreSection =
  | 'menu'
  | 'accounts'
  | 'investments'
  | 'budgets'
  | 'categories'
  | 'recurring'
  | 'loans'
  | 'lent'
  | 'notifications'
  | 'settings'
  | 'help'
  | 'privacy';

interface MoreTabProps {
  accounts: Account[];
  categories: Category[];
  transactions: TransactionRecord[];
  budgets: Budget[];
  initialSection?: MoreSection;
  onSectionChange?: (section: MoreSection) => void;
  onSelectAccount?: (accountId: number) => void;
}

const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '1.4.1';
const BUILD_COMMIT = typeof __BUILD_COMMIT__ !== 'undefined' ? __BUILD_COMMIT__ : 'local';
const LAST_UPDATED_LABEL = (() => {
  if (typeof __BUILD_TIME__ === 'undefined' || !__BUILD_TIME__) return 'Unknown';
  const parsed = new Date(__BUILD_TIME__);
  if (Number.isNaN(parsed.getTime())) return 'Unknown';
  return parsed.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
})();

export function MoreTab({
  accounts,
  categories,
  transactions,
  budgets,
  initialSection = 'menu',
  onSectionChange,
  onSelectAccount,
}: MoreTabProps) {
  const [section, setSectionState] = useState<MoreSection>(initialSection);

  useEffect(() => {
    setSectionState(initialSection);
  }, [initialSection]);

  const setSection = (next: MoreSection) => {
    setSectionState(next);
    onSectionChange?.(next);
  };

  // Category form state
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catName, setCatName] = useState('');
  const [catType, setCatType] = useState<CategoryType>('Expense');
  const [catColor, setCatColor] = useState(CATEGORY_COLORS[0]);
  const [catIcon, setCatIcon] = useState(CATEGORY_ICON_KEYS[0]);
  const [showCatForm, setShowCatForm] = useState(false);

  // Settings / Backup state
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingBackup, setPendingBackup] = useState<BackupPayload | null>(null);
  const [confirmErase, setConfirmErase] = useState(false);
  const [confirmLoadSample, setConfirmLoadSample] = useState(false);
  const [pinEnabled, setPinEnabled] = useState<boolean>(() => hasPinLock());
  const [biometricEnabled, setBiometricEnabledState] = useState<boolean>(() => isBiometricEnabled());
  const [pinInput, setPinInput] = useState('');
  const [showPinSheet, setShowPinSheet] = useState(false);
  const [theme, setTheme] = useState<AppTheme>(() => getSavedTheme());
  const [accent, setAccent] = useState<AppAccent>(() => getSavedAccent());
  const [updateStatus, setUpdateStatus] = useState<UpdateCheckStatus>({ state: 'idle' });
  const [testNotifMsg, setTestNotifMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [alertPrefs, setAlertPrefs] = useState<AlertPreferences>(() => getAlertPreferences());
  const [backupTick, setBackupTick] = useState(0);
  const backupInfo = getLastBackupInfo();
  const hasAnyData = accounts.length > 0 || transactions.length > 0;
  const showBackupBadge = hasAnyData && backupInfo.isOverdue;
  void backupTick;

  const investments = useLiveQuery(() => db.investments.toArray(), [], []);
  const goals = useLiveQuery(() => db.goals.toArray(), [], []);
  const recurring = useLiveQuery(() => db.recurring.toArray(), [], []);
  const lentBorrowed = useLiveQuery(() => db.lentBorrowed.toArray(), [], []);

  const resetCatForm = () => {
    setEditingCat(null);
    setCatName('');
    setCatType('Expense');
    setCatColor(CATEGORY_COLORS[0]);
    setCatIcon(CATEGORY_ICON_KEYS[0]);
    setShowCatForm(false);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catName.trim()) return;
    if (editingCat?.id) {
      await db.categories.update(editingCat.id, {
        name: catName.trim(),
        type: catType,
        color: catColor,
        icon: catIcon,
      });
    } else {
      await db.categories.add({
        name: catName.trim(),
        type: catType,
        color: catColor,
        icon: catIcon,
      });
    }
    resetCatForm();
  };

  const handleExport = async () => {
    const payload = await exportBackupJSON();
    await downloadBackupFile(payload);
    markBackupCompleted();
    showToast('Backup exported successfully.');
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!validateBackupPayload(parsed)) {
        showToast('Invalid backup file format or unsupported schema.', 'error');
        return;
      }
      setPendingBackup(parsed);
    } catch {
      showToast('Could not parse JSON file.', 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = async (mode: 'replace' | 'merge') => {
    if (!pendingBackup) return;
    try {
      await importBackupData(pendingBackup, mode);
      showToast(
        mode === 'replace'
          ? 'Backup restored (replaced existing data).'
          : 'Backup merged with existing data.'
      );
      setPendingBackup(null);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Import failed.', 'error');
    }
  };

  if (section === 'accounts') {
    return (
      <AccountsCardsView
        accounts={accounts}
        transactions={transactions}
        onBack={() => setSection('menu')}
        onSelectAccount={onSelectAccount}
      />
    );
  }

  if (section === 'investments') {
    return <InvestmentsView accounts={accounts} onBack={() => setSection('menu')} />;
  }

  if (section === 'budgets') {
    return (
      <BudgetTab
        categories={categories}
        transactions={transactions}
        budgets={budgets}
        onGoToCategories={() => setSection('categories')}
        onBack={() => setSection('menu')}
      />
    );
  }

  if (section === 'lent') {
    return <LentBorrowedView onBack={() => setSection('menu')} />;
  }

  if (section === 'loans') {
    return <LoansEmiView accounts={accounts} onBack={() => setSection('menu')} />;
  }

  if (section === 'recurring') {
    return (
      <RecurringView
        accounts={accounts}
        categories={categories}
        onBack={() => setSection('menu')}
      />
    );
  }

  if (section === 'help' || section === 'privacy') {
    return (
      <HelpFaqView
        mode={section}
        appVersion={APP_VERSION}
        buildCommit={BUILD_COMMIT}
        onBack={() => setSection(section === 'privacy' ? 'help' : 'menu')}
        onOpenPrivacy={() => setSection('privacy')}
      />
    );
  }

  if (section === 'categories') {
    return (
      <div className="space-y-4 pb-24">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSection('menu')}
              className="p-1.5 -ml-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
              aria-label="Back"
            >
              <ArrowLeft size={20} />
            </button>
            <h1 className="text-lg font-bold text-[#1C1917]">Categories</h1>
          </div>
          <button
            type="button"
            onClick={() => {
              resetCatForm();
              setShowCatForm(true);
            }}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold transition"
          >
            <Plus size={15} />
            Add
          </button>
        </div>

        {categories.length === 0 ? (
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-6 text-center text-xs text-[#78716C]">
            No categories created yet.
          </div>
        ) : (
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC]">
            {categories.map((cat) => (
              <div key={cat.id} className="p-3.5 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center shrink-0">
                    <CategoryIcon icon={cat.icon} color={cat.color} size={18} />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#1C1917] truncate">{cat.name}</p>
                    <p className="text-xs text-[#78716C]">{cat.type}</p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {isSystemCategory(cat) ? (
                    <span className="px-2 py-0.5 rounded-full bg-[#F4F0EA] border border-[#E8E3DC] text-[10px] font-semibold text-[#78716C]">
                      System
                    </span>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCat(cat);
                          setCatName(cat.name);
                          setCatType(cat.type);
                          setCatColor(cat.color);
                          setCatIcon(cat.icon);
                          setShowCatForm(true);
                        }}
                        className="p-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
                        aria-label="Edit category"
                      >
                        <Edit2 size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => cat.id && deleteCategoryAtomic(cat.id)}
                        className="p-1.5 rounded-lg text-[#78716C] hover:text-[#C2410C] hover:bg-[#FFF7ED]"
                        aria-label="Delete category"
                      >
                        <Trash2 size={15} />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <FormSheet
          isOpen={showCatForm}
          title={editingCat ? 'Edit Category' : 'New Category'}
          submitLabel={editingCat ? 'Update' : 'Create'}
          onClose={resetCatForm}
          onSubmit={handleSaveCategory}
        >
          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">Type</label>
            <div className="grid grid-cols-2 gap-2">
              {(['Expense', 'Income'] as CategoryType[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setCatType(t)}
                  className={`py-2 rounded-xl text-xs font-semibold border ${
                    catType === t
                      ? t === 'Expense'
                        ? 'bg-[#FFF7ED] text-[#C2410C] border-[#C2410C]/30'
                        : 'bg-[#ECFDF5] text-[#15803D] border-[#15803D]/30'
                      : 'bg-[#FAF8F5] text-[#78716C] border-[#E8E3DC]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1">
              Category Name
            </label>
            <input
              type="text"
              placeholder="e.g., Groceries, Salary"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              required
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1.5">Color</label>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setCatColor(c)}
                  className={`w-7 h-7 rounded-full border-2 transition ${
                    catColor === c ? 'border-[#1C1917] scale-110' : 'border-transparent'
                  }`}
                  style={{ backgroundColor: c }}
                  aria-label={`Color ${c}`}
                />
              ))}
            </div>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-[#78716C] mb-1.5">Icon</label>
            <div className="flex flex-wrap gap-2">
              {CATEGORY_ICON_KEYS.map((iconKey) => (
                <button
                  key={iconKey}
                  type="button"
                  onClick={() => setCatIcon(iconKey)}
                  className={`w-9 h-9 rounded-xl flex items-center justify-center border ${
                    catIcon === iconKey
                      ? 'bg-[#F4F0EA] border-[#1B4332]'
                      : 'bg-[#FAF8F5] border-[#E8E3DC]'
                  }`}
                >
                  <CategoryIcon icon={iconKey} color={catColor} size={17} />
                </button>
              ))}
            </div>
          </div>
        </FormSheet>
      </div>
    );
  }

  if (section === 'notifications') {
    const updatePrefs = (patch: Partial<AlertPreferences>) => {
      const next = { ...alertPrefs, ...patch };
      setAlertPrefs(next);
      saveAlertPreferences(next);
    };

    const handleToggleAndroidReminder = async () => {
      const nextEnabled = !alertPrefs.browserAlertsEnabled;
      if (nextEnabled) {
        const granted = await requestNativeNotificationPermission();
        if (!granted) {
          setTestNotifMsg({
            ok: false,
            text: 'Permission denied. Enable Notifications in Android Settings → Apps → Money Manager.',
          });
        }
      }
      const nextPrefs = { ...alertPrefs, browserAlertsEnabled: nextEnabled };
      updatePrefs(nextPrefs);
      const alerts = await scanAllAlerts();
      await syncNativeReminderNotification(alerts, nextEnabled, nextPrefs.reminderTime || '09:00');
    };

    const handleReminderTimeChange = async (nextTime: string) => {
      const safeTime = /^\d{2}:\d{2}$/.test(nextTime) ? nextTime : '09:00';
      const nextPrefs = { ...alertPrefs, reminderTime: safeTime };
      updatePrefs(nextPrefs);
      if (nextPrefs.browserAlertsEnabled) {
        const alerts = await scanAllAlerts();
        await syncNativeReminderNotification(alerts, true, safeTime);
      }
    };

    return (
      <div className="space-y-4 pb-24">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSection('menu')}
            className="min-w-[44px] min-h-[44px] -ml-2 flex items-center justify-center rounded-xl text-[#78716C] hover:text-[#1C1917] active:scale-[0.98]"
            aria-label="Back"
          >
            <ArrowLeft size={20} />
          </button>
          <div>
            <h1 className="text-lg font-bold text-[#1C1917] leading-tight">Notifications &amp; Reminders</h1>
            <p className="text-[11px] text-[#78716C]">Offline Android alerts &amp; thresholds</p>
          </div>
        </div>

        {/* Category 1: Alert Types */}
        <div className="space-y-1.5">
          <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
            In-App Alert Types
          </p>
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC]">
            {(
              [
                {
                  key: 'enableCritical',
                  title: 'Critical Alerts',
                  desc: 'Shortfalls, over-budget, negative balance, high card utilization',
                },
                {
                  key: 'enableUpcoming',
                  title: 'Upcoming Dues',
                  desc: 'Credit card bills, loan EMIs, SIP dates, FD maturity',
                },
                {
                  key: 'enableReminders',
                  title: 'Smart Reminders',
                  desc: '80% budget warning, stale investment values, 14-day backup nudge',
                },
              ] as const
            ).map((item) => {
              const active = alertPrefs[item.key];
              return (
                <div key={item.key} className="p-4 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-[#1C1917]">{item.title}</p>
                    <p className="text-xs text-[#78716C] leading-snug">{item.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => updatePrefs({ [item.key]: !active })}
                    className={`w-11 h-6 rounded-full transition p-0.5 shrink-0 ${
                      active ? 'bg-[#1B4332]' : 'bg-[#E8E3DC]'
                    }`}
                    aria-label={`Toggle ${item.title}`}
                  >
                    <div
                      className={`w-5 h-5 rounded-full bg-[#FFFFFF] transition-transform ${
                        active ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        </div>

        {/* Category 2: Android Notification Schedule */}
        <div className="space-y-1.5">
          <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
            Android Notifications
          </p>
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#1C1917]">Daily Reminder</p>
                <p className="text-xs text-[#78716C]">
                  {alertPrefs.browserAlertsEnabled
                    ? `Scheduled daily at ${alertPrefs.reminderTime || '09:00'} (offline)`
                    : 'Get a daily push notification for upcoming dues'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => void handleToggleAndroidReminder()}
                className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border shrink-0 ${
                  alertPrefs.browserAlertsEnabled
                    ? 'bg-[#ECFDF5] border-[#15803D]/25 text-[#15803D]'
                    : 'bg-[#F4F0EA] border-[#E8E3DC] text-[#78716C]'
                }`}
              >
                {alertPrefs.browserAlertsEnabled ? 'On' : 'Off'}
              </button>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-[#E8E3DC]">
              <label className="text-xs font-medium text-[#1C1917]">Reminder Time</label>
              <input
                type="time"
                value={alertPrefs.reminderTime || '09:00'}
                onChange={(e) => void handleReminderTimeChange(e.target.value)}
                className="min-h-[38px] px-3 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-xs font-semibold text-[#1C1917] tabular-nums focus:outline-none focus:border-[#1B4332]"
              />
            </div>

            <button
              type="button"
              onClick={async () => {
                hapticTap();
                const res = await sendTestNativeNotification();
                setTestNotifMsg({ ok: res.ok, text: res.message });
              }}
              className="min-h-[42px] w-full py-2 px-4 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] text-xs font-semibold text-[#1B4332] active:scale-[0.98] transition"
            >
              Send Test Notification
            </button>

            {testNotifMsg && (
              <p
                className={`text-xs rounded-xl px-3 py-2 border ${
                  testNotifMsg.ok
                    ? 'text-[#15803D] bg-[#ECFDF5] border-[#15803D]/20'
                    : 'text-[#C2410C] bg-[#FFF7ED] border-[#C2410C]/20'
                }`}
              >
                {testNotifMsg.text}
              </p>
            )}
          </div>
        </div>

      </div>
    );
  }

  if (section === 'settings') {
    return (
      <div className="space-y-4 pb-24">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSection('menu')}
            className="p-1.5 -ml-1.5 rounded-lg text-[#78716C] hover:text-[#1C1917] hover:bg-[#F4F0EA]"
            aria-label="Back"
          >
            <ArrowLeft size={20} />
          </button>
          <h1 className="text-lg font-bold text-[#1C1917]">Settings</h1>
        </div>

        {/* Appearance (White / Dark / AMOLED + 3 Accent Colors) */}
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3.5">
          <div className="space-y-2">
            <div>
              <p className="text-sm font-semibold text-[#1C1917]">Appearance</p>
              <p className="text-xs text-[#78716C]">
                {theme === 'amoled'
                  ? 'AMOLED Black (Pure #000000)'
                  : theme === 'dark'
                    ? 'Dark (Warm Charcoal)'
                    : 'White (Warm Paper)'}
              </p>
            </div>
            <div className="grid grid-cols-3 gap-1 p-1 rounded-full bg-[#F4F0EA] border border-[#E8E3DC]">
              {(
                [
                  { id: 'light', label: 'White' },
                  { id: 'dark', label: 'Dark' },
                  { id: 'amoled', label: 'AMOLED' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    hapticTap();
                    setTheme(opt.id);
                    applyTheme(opt.id);
                  }}
                  className={`py-1.5 rounded-full text-xs font-semibold transition ${
                    theme === opt.id
                      ? 'bg-[#1B4332] text-[#FAF8F5]'
                      : 'text-[#78716C] hover:text-[#1C1917]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="pt-3 border-t border-[#E8E3DC] space-y-2">
            <p className="text-xs font-semibold text-[#1C1917]">Accent Color</p>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'forest', label: 'Forest', swatch: '#1B4332' },
                  { id: 'navy', label: 'Navy', swatch: '#1E3A5F' },
                  { id: 'slate', label: 'Slate', swatch: '#334155' },
                ] as const
              ).map((opt) => {
                const active = accent === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      hapticTap();
                      setAccent(opt.id);
                      applyAccent(opt.id);
                    }}
                    className={`min-h-[40px] px-2.5 rounded-xl border flex items-center justify-center gap-2 text-xs font-semibold transition active:scale-[0.97] ${
                      active
                        ? 'bg-[#F4F0EA] border-[#1B4332] text-[#1C1917]'
                        : 'bg-[#FAF8F5] border-[#E8E3DC] text-[#78716C]'
                    }`}
                  >
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: opt.swatch }}
                    />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* App Lock (4-digit PIN) */}
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center text-[#1B4332] shrink-0">
              <Lock size={17} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#1C1917]">App Lock (PIN)</p>
              <p className="text-xs text-[#78716C]">
                {pinEnabled ? '4-digit PIN active on launch & resume' : 'Protect your finances with a PIN'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (pinEnabled) {
                clearPinLock();
                setBiometricEnabled(false);
                setBiometricEnabledState(false);
                setPinEnabled(false);
                showToast('App Lock disabled.');
              } else {
                setPinInput('');
                setShowPinSheet(true);
              }
            }}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold border shrink-0 ${
              pinEnabled
                ? 'bg-[#FFF7ED] border-[#C2410C]/25 text-[#C2410C]'
                : 'bg-[#1B4332] border-[#1B4332] text-[#FAF8F5]'
            }`}
          >
            {pinEnabled ? 'Disable' : 'Enable'}
          </button>
        </div>

        {/* Fingerprint / Biometric Unlock (visible when PIN lock is active) */}
        {pinEnabled && (
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-xl bg-[#ECFDF5] border border-[#15803D]/20 flex items-center justify-center text-[#15803D] shrink-0">
                <Fingerprint size={17} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[#1C1917]">Fingerprint Unlock</p>
                <p className="text-xs text-[#78716C]">
                  Use biometrics on Android (PIN stays as backup).
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={async () => {
                if (biometricEnabled) {
                  setBiometricEnabled(false);
                  setBiometricEnabledState(false);
                  showToast('Fingerprint unlock disabled.');
                  return;
                }
                const available = await isBiometricAvailable();
                if (!available) {
                  showToast('No fingerprint or biometric sensor available on this device.', 'error');
                  return;
                }
                setBiometricEnabled(true);
                setBiometricEnabledState(true);
                showToast('Fingerprint unlock enabled.');
              }}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border shrink-0 ${
                biometricEnabled
                  ? 'bg-[#ECFDF5] border-[#15803D]/25 text-[#15803D]'
                  : 'bg-[#F4F0EA] border-[#E8E3DC] text-[#78716C]'
              }`}
            >
              {biometricEnabled ? 'On' : 'Off'}
            </button>
          </div>
        )}

        <FormSheet
          isOpen={showPinSheet}
          title="Set 4-Digit PIN"
          submitLabel="Save PIN"
          onClose={() => setShowPinSheet(false)}
          onSubmit={async (e) => {
            e.preventDefault();
            if (!/^\d{4}$/.test(pinInput)) {
              showToast('PIN must be exactly 4 digits.', 'error');
              return;
            }
            await savePinLock(pinInput);
            setPinEnabled(true);
            setShowPinSheet(false);
            setPinInput('');
            showToast('App Lock PIN enabled.');
          }}
        >
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#78716C]">
              Enter a 4-digit PIN
            </label>
            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, '').slice(0, 4))}
              placeholder="••••"
              className="w-full min-h-[48px] px-4 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-center text-lg font-bold tracking-[0.5em] text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
          </div>
        </FormSheet>

        {/* App Version & Check for Update */}
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
          <div>
            <p className="text-sm font-semibold text-[#1C1917]">App Version</p>
            <p className="text-xs text-[#78716C] tabular-nums">
              v{APP_VERSION} ({BUILD_COMMIT}) • Built: {LAST_UPDATED_LABEL}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              disabled={updateStatus.state === 'checking'}
              onClick={async () => {
                hapticTap();
                setUpdateStatus({ state: 'checking' });
                const result = await checkForLatestApkUpdate(APP_VERSION);
                setUpdateStatus(result);
              }}
              className="min-h-[44px] w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 disabled:opacity-60 text-[#FAF8F5] text-xs font-semibold active:scale-[0.98] transition"
            >
              <RefreshCw
                size={14}
                className={updateStatus.state === 'checking' ? 'animate-spin' : ''}
              />
              <span>
                {updateStatus.state === 'checking' ? 'Checking...' : 'Check for Update'}
              </span>
            </button>

            {(updateStatus.state === 'update_available' || updateStatus.state === 'downloading') &&
            updateStatus.apkUrl ? (
              <a
                href={updateStatus.apkUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  hapticTap();
                  setUpdateStatus((prev) => ({
                    ...prev,
                    state: 'downloading',
                    message: `Downloading ${prev.apkName ?? 'new APK'} — once finished, open your Downloads folder and tap it to install.`,
                  }));
                }}
                className="min-h-[44px] w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#ECFDF5] border border-[#15803D]/25 text-[#15803D] text-xs font-semibold active:scale-[0.98] transition"
              >
                <Download size={14} />
                <span>Download v{updateStatus.latestVersion} APK</span>
              </a>
            ) : (
              <a
                href="https://github.com/pkbehera-dev/Money-manager/releases"
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold active:scale-[0.98] transition"
              >
                <span>GitHub Releases</span>
                <ExternalLink size={14} />
              </a>
            )}
          </div>

          {updateStatus.message && (
            <p
              className={`text-xs rounded-xl px-3 py-2 border leading-relaxed ${
                updateStatus.state === 'error'
                  ? 'text-[#C2410C] bg-[#FFF7ED] border-[#C2410C]/20'
                  : 'text-[#15803D] bg-[#ECFDF5] border-[#15803D]/20'
              }`}
            >
              {updateStatus.message}
            </p>
          )}

          <p className="text-[11px] text-[#78716C]">
            Runs 100% offline. Only checks GitHub when you tap Check for Update. Installing a newer APK keeps all your local data safely on this device.
          </p>
        </div>

        {/* Backup & Restore */}
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div>
              <p className="text-sm font-semibold text-[#1C1917]">Backup & Restore</p>
              <p className="text-xs text-[#78716C]">
                Export or import your local app data as JSON.
              </p>
            </div>
            {showBackupBadge ? (
              <span className="shrink-0 px-2 py-0.5 rounded-full bg-[#FFF7ED] border border-[#C2410C]/25 text-[10px] font-semibold text-[#C2410C] tabular-nums">
                {backupInfo.daysSince === null ? 'Never backed up' : `${backupInfo.daysSince}d ago`}
              </span>
            ) : backupInfo.lastBackupAt ? (
              <span className="shrink-0 px-2 py-0.5 rounded-full bg-[#ECFDF5] border border-[#15803D]/20 text-[10px] font-semibold text-[#15803D] tabular-nums">
                {backupInfo.daysSince === 0 ? 'Backed up today' : `${backupInfo.daysSince}d ago`}
              </span>
            ) : null}
          </div>
          {showBackupBadge && (
            <p className="text-[11px] text-[#C2410C] bg-[#FFF7ED] border border-[#C2410C]/20 rounded-xl px-3 py-2">
              Your data lives locally on this device. Export a backup every 14 days to protect your history.
            </p>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={async () => {
                await handleExport();
                setBackupTick((t) => t + 1);
              }}
              className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold transition"
            >
              <Download size={16} />
              Export JSON
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#F4F0EA] hover:bg-[#E8E3DC]/60 border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold transition"
            >
              <Upload size={16} />
              Import JSON
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              onChange={handleFileSelect}
              className="hidden"
            />
          </div>

          {pendingBackup && (
            <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] p-3.5 space-y-3">
              <div>
                <p className="text-xs font-semibold text-[#1C1917]">
                  Import Preview (v{pendingBackup.schemaVersion})
                </p>
                <p className="text-[11px] text-[#78716C]">
                  Exported {new Date(pendingBackup.exportedAt).toLocaleString()}
                </p>
              </div>
              <div className="rounded-lg bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC] text-[11px] tabular-nums">
                <div className="px-2.5 py-1.5 flex items-center justify-between font-semibold text-[#78716C]">
                  <span>Table</span>
                  <div className="flex items-center gap-3">
                    <span className="w-12 text-right">Now</span>
                    <span className="w-12 text-right">File</span>
                    <span className="w-12 text-right">Diff</span>
                  </div>
                </div>
                {(
                  [
                    { label: 'Accounts', cur: accounts.length, next: pendingBackup.data.accounts.length },
                    { label: 'Transactions', cur: transactions.length, next: pendingBackup.data.transactions.length },
                    { label: 'Categories', cur: categories.length, next: pendingBackup.data.categories.length },
                    { label: 'Budgets', cur: budgets.length, next: pendingBackup.data.budgets.length },
                    { label: 'Investments', cur: investments.length, next: pendingBackup.data.investments?.length ?? 0 },
                    { label: 'Goals', cur: goals.length, next: pendingBackup.data.goals?.length ?? 0 },
                    { label: 'Recurring', cur: recurring.length, next: pendingBackup.data.recurring?.length ?? 0 },
                    { label: 'Lent/Borrowed', cur: lentBorrowed.length, next: pendingBackup.data.lentBorrowed?.length ?? 0 },
                  ] as const
                ).map((row) => {
                  const diff = row.next - row.cur;
                  return (
                    <div key={row.label} className="px-2.5 py-1.5 flex items-center justify-between">
                      <span className="text-[#1C1917] font-medium">{row.label}</span>
                      <div className="flex items-center gap-3">
                        <span className="w-12 text-right text-[#78716C]">{row.cur}</span>
                        <span className="w-12 text-right font-semibold text-[#1C1917]">{row.next}</span>
                        <span
                          className={`w-12 text-right font-semibold ${
                            diff > 0
                              ? 'text-[#15803D]'
                              : diff < 0
                                ? 'text-[#C2410C]'
                                : 'text-[#78716C]'
                          }`}
                        >
                          {diff > 0 ? `+${diff}` : diff}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleConfirmImport('replace')}
                  className="px-3 py-1.5 rounded-lg bg-[#C2410C] text-white text-xs font-semibold"
                >
                  Replace All
                </button>
                <button
                  type="button"
                  onClick={() => handleConfirmImport('merge')}
                  className="px-3 py-1.5 rounded-lg bg-[#1B4332] text-[#FAF8F5] text-xs font-semibold"
                >
                  Merge
                </button>
                <button
                  type="button"
                  onClick={() => setPendingBackup(null)}
                  className="px-3 py-1.5 rounded-lg bg-[#F4F0EA] border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Load Sample Data & Erase All Data */}
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
          <button
            type="button"
            onClick={() => setConfirmLoadSample(true)}
            className="w-full py-2.5 px-4 rounded-xl bg-[#F4F0EA] hover:bg-[#E8E3DC]/60 border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold transition"
          >
            Load Sample Data
          </button>

          <button
            type="button"
            onClick={() => setConfirmErase(true)}
            className="w-full py-2.5 px-4 rounded-xl bg-[#FFF7ED] hover:bg-[#FFF7ED]/80 border border-[#C2410C]/20 text-[#C2410C] text-xs font-semibold transition"
          >
            Erase All Data
          </button>
        </div>

        <ConfirmDialog
          isOpen={confirmLoadSample}
          title="Load Sample Data?"
          message="This will replace your current data with realistic sample accounts, transactions, budgets, loans, and investments."
          confirmLabel="Load Sample Data"
          onConfirm={async () => {
            await loadSampleData();
            setConfirmLoadSample(false);
            showToast('Sample data loaded.');
          }}
          onCancel={() => setConfirmLoadSample(false)}
        />

        <ConfirmDialog
          isOpen={confirmErase}
          title="Erase All Data?"
          message="This will permanently delete all accounts, transactions, budgets, loans, and investments."
          confirmLabel="Confirm Erase"
          onConfirm={async () => {
            await eraseAllData();
            setConfirmErase(false);
            showToast('All data erased.');
          }}
          onCancel={() => setConfirmErase(false)}
        />
      </div>
    );
  }

  // Categorized Row-Format Menu
  const menuGroups = [
    {
      title: 'Money',
      rows: [
        { id: 'accounts' as const, label: 'Accounts & Cards', icon: Landmark },
        { id: 'investments' as const, label: 'Investments', icon: TrendingUp },
        { id: 'budgets' as const, label: 'Budgets & Goals', icon: PieChart },
      ],
    },
    {
      title: 'Tracking',
      rows: [
        { id: 'categories' as const, label: 'Categories', icon: Tag },
        { id: 'recurring' as const, label: 'Recurring & Subscriptions', icon: CalendarClock },
        { id: 'loans' as const, label: 'Loans & EMI', icon: Percent },
        { id: 'lent' as const, label: 'Lent & Borrowed', icon: HandCoins },
      ],
    },
    {
      title: 'App & Support',
      rows: [
        { id: 'notifications' as const, label: 'Notifications & Reminders', icon: Bell },
        { id: 'settings' as const, label: 'Settings', icon: Settings },
        { id: 'help' as const, label: 'Help & FAQ', icon: HelpCircle },
        { id: 'privacy' as const, label: 'Privacy Policy', icon: ShieldCheck },
      ],
    },
  ];

  return (
    <div className="space-y-4 pb-24">
      <h1 className="text-xl font-bold text-[#1C1917]">More</h1>

      {menuGroups.map((group) => (
        <div key={group.title} className="space-y-1.5">
          <p className="px-1 text-[11px] font-semibold uppercase tracking-wider text-[#78716C]">
            {group.title}
          </p>
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC]">
            {group.rows.map((row) => {
              const Icon = row.icon;
              return (
                <button
                  key={row.id}
                  type="button"
                  onClick={() => {
                    hapticTap();
                    setSection(row.id);
                  }}
                  className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#FAF8F5] active:scale-[0.99] transition first:rounded-t-2xl last:rounded-b-2xl"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-8 h-8 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center text-[#1B4332]">
                      <Icon size={17} />
                    </div>
                    <span className="text-sm font-medium text-[#1C1917]">{row.label}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    {row.id === 'settings' && showBackupBadge && (
                      <span className="px-2 py-0.5 rounded-full bg-[#FFF7ED] border border-[#C2410C]/25 text-[10px] font-semibold text-[#C2410C]">
                        Backup due
                      </span>
                    )}
                    <ChevronRight size={18} className="text-[#78716C]" />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {/* Clean Minimal Footer */}
      <div className="pt-4 pb-2 flex flex-col items-center text-center gap-1.5">
        <button
          type="button"
          onClick={async () => {
            hapticTap();
            const shareText =
              'Check out Money Manager — a 100% offline, privacy-first personal finance app made for India (₹, EMIs, SIPs, FDs, EPF): https://github.com/pkbehera-dev/Money-manager/releases';
            try {
              await Share.share({
                title: 'Money Manager',
                text: shareText,
                dialogTitle: 'Share Money Manager',
              });
            } catch {
              // user dismissed or unsupported
            }
          }}
          className="mb-1.5 inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[#FFFFFF] border border-[#E8E3DC] text-xs font-semibold text-[#1B4332] active:scale-[0.97] transition-transform"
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
          Money Manager · v{APP_VERSION}
        </p>
      </div>
    </div>
  );
}
