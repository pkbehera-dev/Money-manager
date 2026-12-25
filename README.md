# Money Manager

A **100% local-first, offline-ready** personal finance manager (PWA) built with React 19, TypeScript, Tailwind CSS v4, Dexie.js (IndexedDB), and `decimal.js`.

Your data never leaves your device — no login, no backend server, no analytics, and no tracking.

**Live App:** [money-manager-dbu.pages.dev](https://money-manager-dbu.pages.dev) · **License:** [MIT](./LICENSE)

---

## Features

- **Dashboard & Safe Today**: Available Balance / Net Worth toggle, **Safe Today** calculator tracking your Salary Day, upcoming bills, loan EMIs, credit card dues, active SIPs, and monthly goal slices with an interactive breakdown sheet, plus a single overall Monthly Budget progress bar.
- **Transactions & Smart Search**: Fast logging with a custom tactile `decimal.js` calculator keypad, smart payee/payer suggestions, 5-minute duplicate guard, 5-second Undo Toast, and fuzzy search with amount filters (`>500`, `<200`, `uncategorized`).
- **NERO AI (100% Offline, Read-Only)**: Rule-based assistant for balances, multi-account & credit card lookup, spending comparisons, affordability checks, FD / EPF / Mutual Fund summaries, lent/borrowed, recurring schedules, and exact math (`50+89`). Includes the Home **Quick Add** bar (`180 lunch upi`, `2.5k groceries hdfc yesterday`, `+50k salary`).
- **Accounts, Cards, Loans & Investments**: Bank/Cash/Wallet accounts, Credit Card utilization, Loans & EMIs (date-aware EMI tracking), Mutual Funds/SIPs, FDs, and **EPF Balance History (Last 5)**.
- **Budgets, Goals, Recurring & Lent/Borrowed**: Monthly category budgets, savings goals, manual PAY/Skip recurring reminders, and pending lent/borrowed tracking.
- **Insights**: Period switcher (`This Month`, `Last Month`, `3M`, `6M`, `All Time`), Savings Rate, Net Cash Flow, category breakdown, spending trend chart, and rule-based Financial Health Score.
- **Backups & Privacy**: One-tap JSON export/import with `Now | File | Diff` preview (`Merge` or `Replace`), 14-day backup reminder, full Erase All Data, and an offline Privacy Policy.

---

## Tech Stack

- **UI**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Storage**: Dexie.js (IndexedDB — 100% local on device)
- **Math**: `decimal.js` (`en-IN` formatting, `tabular-nums`, zero floating-point drift)
- **PWA**: Vite 6, `vite-plugin-pwa` (Workbox offline caching & manual/auto updates)
- **Hosting**: Cloudflare Pages

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start dev server (accessible on LAN too with --host)
npm run dev

# 3. Type-check and build for production
npm run build

# 4. Preview production build
npm run preview
```

---

## Project Structure

```text
src/
├── components/   # Screens, FormSheets, CalculatorKeypad, Help & FAQ, Privacy Policy
├── db/           # Dexie.js schema, atomic transactions, sample data, system categories
├── utils/        # safeSpend, neroEngine, insightsEngine, alerts, backup, currency, icons
├── App.tsx       # 5-tab navigation shell, lazy-loaded views, swipe-back & UndoToast
└── main.tsx      # PWA service worker registration & chunk reload recovery
```

---

## Reporting Issues & Contributing

Contributions, bug reports, and feature ideas are welcome:

- **GitHub Issues**: [github.com/pkbehera-dev/Money-manager/issues](https://github.com/pkbehera-dev/Money-manager/issues)
- **Email**: [hello@pkbehera.in](mailto:hello@pkbehera.in)

Please include the app version (`More → Help & FAQ`) and browser/device details when reporting bugs.

---

## License

Released under the [MIT License](./LICENSE) © 2026 Pradyumna Behera.
