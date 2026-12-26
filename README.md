# Money Manager

A **100% local-first, offline** personal finance manager for **Android** (built with Capacitor 9, React 19, TypeScript, Tailwind CSS v4, Dexie.js, and `decimal.js`).

Your data never leaves your device — no login, no backend server, no analytics, and no tracking.

**Made in India 🇮🇳** · Built for Indian personal finance (`₹`, EMIs, SIPs, FDs, EPF)

**Latest Release:** [GitHub Releases](https://github.com/pkbehera-dev/Money-manager/releases) · **License:** [MIT](./LICENSE)

---

## Features

- **Dashboard & Safe Today**: Available Balance / Net Worth toggle, **Safe Today** calculator tracking your Salary Day, upcoming bills, loan EMIs, credit card dues, active SIPs, and monthly goal slices with an interactive breakdown sheet, plus a single overall Monthly Budget progress bar.
- **Transactions & Smart Search**: Fast logging with a custom tactile `decimal.js` calculator keypad (native Android haptics), smart payee/payer suggestions, 5-minute duplicate guard, 5-second Undo Toast, and fuzzy search with amount filters (`>500`, `<200`, `uncategorized`).
- **NERO AI (100% Offline, Read-Only)**: Rule-based assistant for balances, multi-account & credit card lookup, spending comparisons, affordability checks, FD / EPF / Mutual Fund summaries, lent/borrowed, recurring schedules, and exact math (`50+89`). Includes the Home **Quick Add** bar (`180 lunch upi`, `2.5k groceries hdfc yesterday`, `+50k salary`).
- **Accounts, Cards, Loans & Investments**: Bank/Cash/Wallet accounts, Credit Card utilization, Loans & EMIs (date-aware EMI tracking), Mutual Funds/SIPs, FDs, and **EPF Balance History (Last 5)**.
- **Budgets, Goals, Recurring & Lent/Borrowed**: Monthly category budgets, savings goals, manual PAY/Skip recurring reminders, and pending lent/borrowed tracking.
- **Insights**: Period switcher (`This Month`, `Last Month`, `3M`, `6M`, `All Time`), Savings Rate, Net Cash Flow, category breakdown, spending trend chart, and rule-based Financial Health Score.
- **Android Native Features**:
  - **App Lock**: 4-digit PIN (SHA-256 hashed locally) + native **Fingerprint / Biometric** unlock toggle.
  - **Daily 9 AM Reminder**: Optional offline Android notification for upcoming EMIs and bills.
  - **Native Backup Share/Save**: Export JSON backups straight through Android’s native Share sheet, and restore with `Now | File | Diff` preview (`Merge` or `Replace`).
  - **Privacy-First**: Offline Privacy Policy, 14-day backup reminder, and full Erase All Data.

---

## Tech Stack

- **App Shell**: Capacitor 9 (Android) — `@capacitor/app`, `@capacitor/status-bar`, `@capacitor/filesystem`, `@capacitor/share`, `@capacitor/haptics`, `@capacitor/local-notifications`, `@capgo/capacitor-native-biometric`
- **UI**: React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Storage**: Dexie.js (IndexedDB — 100% local on device)
- **Math**: `decimal.js` (`en-IN` formatting, `tabular-nums`, zero floating-point drift)
- **Build**: Vite 6 & GitHub Actions Android APK workflow

---

## Local Development

```bash
# 1. Install dependencies
npm install

# 2. Run web dev server
npm run dev

# 3. Type-check and build web bundle
npm run build

# 4. Build & sync into the Capacitor Android project
npm run cap:sync

# 5. Open in Android Studio (optional)
npm run cap:open
```

---

## Building the Android APK

Every push to `main` (or manual trigger in **Actions → Build Android APK**) builds `MoneyManager-v<version>.apk` and uploads it as a downloadable artifact.

To build a **signed release APK**, add these 4 repository secrets:
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

---

## Project Structure

```text
android/          # Capacitor Android project (Warm Paper icon, splash, edge-to-edge fix)
src/
├── components/   # Screens, FormSheets, AppLockGate, CalculatorKeypad, Help & FAQ, Privacy Policy
├── db/           # Dexie.js schema, atomic transactions, sample data, system categories
├── utils/        # safeSpend, neroEngine, insightsEngine, alerts, nativeNotifications, backup, currency
├── App.tsx       # 5-tab navigation shell, lazy-loaded views, swipe-back, App Lock & UndoToast
└── main.tsx      # Native StatusBar & Android hardware back-button setup
```

---

## Reporting Issues & Contributing

Contributions, bug reports, and feature ideas are welcome:

- **GitHub Issues**: [github.com/pkbehera-dev/Money-manager/issues](https://github.com/pkbehera-dev/Money-manager/issues)
- **Email**: [hello@pkbehera.in](mailto:hello@pkbehera.in)

Please include the app version (`More → Help & FAQ`) and Android version/device model when reporting bugs.

---

## License

Released under the [MIT License](./LICENSE) © 2026 Pradyumna Behera · Made in India 🇮🇳.
