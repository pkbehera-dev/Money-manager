import { useEffect, useRef, useState } from 'react';
import Decimal from 'decimal.js';
import {
  ArrowLeft,
  BarChart3,
  CalendarClock,
  ChevronRight,
  Download,
  Edit2,
  HandCoins,
  Landmark,
  Percent,
  Plus,
  Settings,
  Tag,
  Trash2,
  Upload,
  Wifi,
  WifiOff,
} from 'lucide-react';
import {
  db,
  deleteCategoryAtomic,
  eraseAllData,
  loadSampleData,
  type Account,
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
import { formatINR, toDecimal } from '../utils/currency';
import {
  CATEGORY_COLORS,
  CATEGORY_ICON_KEYS,
  CategoryIcon,
} from '../utils/icons';
import { AccountsCardsView } from './AccountsCardsView';
import { LentBorrowedView } from './LentBorrowedView';
import { InsightsView } from './InsightsView';
import { LoansEmiView } from './LoansEmiView';
import { RecurringView } from './RecurringView';

export type MoreSection =
  | 'menu'
  | 'accounts'
  | 'insights'
  | 'categories'
  | 'recurring'
  | 'loans'
  | 'lent'
  | 'settings';

interface MoreTabProps {
  accounts: Account[];
  categories: Category[];
  transactions: TransactionRecord[];
  initialSection?: MoreSection;
}

export function MoreTab({
  accounts,
  categories,
  transactions,
  initialSection = 'menu',
}: MoreTabProps) {
  const [section, setSection] = useState<MoreSection>(initialSection);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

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
  const [statusMsg, setStatusMsg] = useState('');
  const [errorMsg, setErrorMsg] = useState('');
  const [confirmErase, setConfirmErase] = useState(false);

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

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
    setErrorMsg('');
    setStatusMsg('');
    const payload = await exportBackupJSON();
    downloadBackupFile(payload);
    setStatusMsg('Backup exported successfully.');
  };

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setErrorMsg('');
    setStatusMsg('');
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!validateBackupPayload(parsed)) {
        setErrorMsg('Invalid backup file format or unsupported schema.');
        return;
      }
      setPendingBackup(parsed);
    } catch {
      setErrorMsg('Could not parse JSON file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleConfirmImport = async (mode: 'replace' | 'merge') => {
    if (!pendingBackup) return;
    try {
      await importBackupData(pendingBackup, mode);
      setStatusMsg(
        mode === 'replace'
          ? 'Backup restored (replaced existing data).'
          : 'Backup merged with existing data.'
      );
      setPendingBackup(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Import failed.');
    }
  };

  if (section === 'accounts') {
    return <AccountsCardsView accounts={accounts} onBack={() => setSection('menu')} />;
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

  if (section === 'insights') {
    return (
      <InsightsView
        accounts={accounts}
        categories={categories}
        transactions={transactions}
        onBack={() => setSection('menu')}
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

        {showCatForm && (
          <form
            onSubmit={handleSaveCategory}
            className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3"
          >
            <p className="text-sm font-semibold text-[#1C1917]">
              {editingCat ? 'Edit Category' : 'New Category'}
            </p>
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
            <input
              type="text"
              placeholder="Category name (e.g., Groceries, Salary)"
              value={catName}
              onChange={(e) => setCatName(e.target.value)}
              required
              className="w-full px-3.5 py-2 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-sm text-[#1C1917] focus:outline-none focus:border-[#1B4332]"
            />
            <div>
              <p className="text-xs text-[#78716C] mb-1.5">Color</p>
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
              <p className="text-xs text-[#78716C] mb-1.5">Icon</p>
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
            <div className="flex gap-2">
              <button
                type="submit"
                className="flex-1 py-2 rounded-xl bg-[#1B4332] hover:bg-[#1B4332]/90 text-[#FAF8F5] text-xs font-semibold"
              >
                {editingCat ? 'Update' : 'Create'}
              </button>
              <button
                type="button"
                onClick={resetCatForm}
                className="px-4 py-2 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold"
              >
                Cancel
              </button>
            </div>
          </form>
        )}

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
                </div>
              </div>
            ))}
          </div>
        )}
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

        {/* Appearance */}
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-[#1C1917]">Appearance</p>
            <p className="text-xs text-[#78716C]">Warm Paper & Tactile Minimalism</p>
          </div>
          <span className="px-2.5 py-1 rounded-full bg-[#F4F0EA] border border-[#E8E3DC] text-xs font-medium text-[#1B4332]">
            Active
          </span>
        </div>

        {/* Backup & Restore */}
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
          <div>
            <p className="text-sm font-semibold text-[#1C1917]">Backup & Restore</p>
            <p className="text-xs text-[#78716C]">
              Export or import your local IndexedDB data as JSON.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleExport}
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
              <p className="text-xs text-[#1C1917]">
                Import backup from{' '}
                <span className="font-semibold">
                  {new Date(pendingBackup.exportedAt).toLocaleString()}
                </span>
                ?
              </p>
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
            onClick={async () => {
              await loadSampleData();
              setStatusMsg('Sample data loaded.');
              setErrorMsg('');
            }}
            className="w-full py-2.5 px-4 rounded-xl bg-[#F4F0EA] hover:bg-[#E8E3DC]/60 border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold transition"
          >
            Load Sample Data
          </button>

          {!confirmErase ? (
            <button
              type="button"
              onClick={() => setConfirmErase(true)}
              className="w-full py-2.5 px-4 rounded-xl bg-[#FFF7ED] hover:bg-[#FFF7ED]/80 border border-[#C2410C]/20 text-[#C2410C] text-xs font-semibold transition"
            >
              Erase All Data
            </button>
          ) : (
            <div className="rounded-xl bg-[#FFF7ED] border border-[#C2410C]/30 p-3 space-y-2">
              <p className="text-xs text-[#C2410C] font-medium">
                This will permanently delete all accounts, transactions, budgets, and records.
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    await eraseAllData();
                    setConfirmErase(false);
                    setStatusMsg('All data erased.');
                  }}
                  className="flex-1 py-1.5 rounded-lg bg-[#C2410C] text-white text-xs font-semibold"
                >
                  Confirm Erase
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmErase(false)}
                  className="px-3 py-1.5 rounded-lg bg-[#FFFFFF] border border-[#E8E3DC] text-[#1C1917] text-xs font-semibold"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}
        </div>

        {statusMsg && (
          <p className="text-xs text-[#15803D] bg-[#ECFDF5] border border-[#15803D]/20 rounded-lg px-3 py-2">
            {statusMsg}
          </p>
        )}
        {errorMsg && (
          <p className="text-xs text-[#C2410C] bg-[#FFF7ED] border border-[#C2410C]/20 rounded-lg px-3 py-2">
            {errorMsg}
          </p>
        )}
      </div>
    );
  }

  // Main Row-Format Menu
  const menuRows = [
    { id: 'accounts' as const, label: 'Accounts & Cards', icon: Landmark },
    { id: 'insights' as const, label: 'Insights', icon: BarChart3 },
    { id: 'categories' as const, label: 'Categories', icon: Tag },
    { id: 'recurring' as const, label: 'Recurring & Subscriptions', icon: CalendarClock },
    { id: 'loans' as const, label: 'Loans & EMI', icon: Percent },
    { id: 'lent' as const, label: 'Lent & Borrowed', icon: HandCoins },
    { id: 'settings' as const, label: 'Settings', icon: Settings },
  ];

  return (
    <div className="space-y-4 pb-24">
      <h1 className="text-xl font-bold text-[#1C1917]">More</h1>

      <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] divide-y divide-[#E8E3DC]">
        {menuRows.map((row) => {
          const Icon = row.icon;
          return (
            <button
              key={row.id}
              type="button"
              onClick={() => setSection(row.id)}
              className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#FAF8F5] transition first:rounded-t-2xl last:rounded-b-2xl"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] flex items-center justify-center text-[#1B4332]">
                  <Icon size={17} />
                </div>
                <span className="text-sm font-medium text-[#1C1917]">{row.label}</span>
              </div>
              <ChevronRight size={18} className="text-[#78716C]" />
            </button>
          );
        })}
      </div>

      {/* Online / Offline & Version Footer */}
      <div className="rounded-2xl bg-[#F4F0EA] border border-[#E8E3DC] px-4 py-3 flex items-center justify-between text-xs text-[#78716C]">
        <div className="flex items-center gap-2">
          {isOnline ? (
            <>
              <Wifi size={15} className="text-[#15803D]" />
              <span className="font-medium text-[#15803D]">Online</span>
            </>
          ) : (
            <>
              <WifiOff size={15} className="text-[#C2410C]" />
              <span className="font-medium text-[#C2410C]">Offline</span>
            </>
          )}
        </div>
        <span className="font-medium tabular-nums">v1.0.0</span>
      </div>
    </div>
  );
}
