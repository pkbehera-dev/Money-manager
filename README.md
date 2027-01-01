# Money Manager

A **100% local-first, offline** personal finance app for **Android** (built with Capacitor 9, React 19, TypeScript, Tailwind CSS v4, Dexie.js, and `decimal.js`).

Your data never leaves your device — no login, no backend server, no analytics, and no tracking.

**Made in India 🇮🇳** · Part of the **[ipkb.in](https://ipkb.in)** ecosystem · Built for Indian personal finance (`₹`, EMIs, SIPs, FDs, EPF)

**Latest Release:** [GitHub Releases](https://github.com/pkbehera-dev/Money-manager/releases) · **License:** [MIT](./LICENSE)

---

## Features (`v1.4.0`)

- **Dashboard & Safe Today**: Available Balance / Net Worth toggle, compact **Income / Expense** cards with **`% vs last month`**, **Safe Today** calculator (4-tier Salary Day tracking, Bills, Loan EMIs, Credit Card billed due, SIPs & Goal slices with interactive Breakdown sheet), **Last 7 Days Spending** bar chart, and overall Monthly Budget progress bar.
- **Themes & Accent Colors**: **White** (Warm Paper), **Dark** (Warm Charcoal), and **AMOLED Black** (`#000000`) with automatic Android status bar sync, plus **Forest**, **Navy**, and **Slate** accent colors.
- **Flexible Budgets & Goals**: **Daily**, **Weekly**, **Monthly**, and **Yearly** budgets with per-budget insights (unbudgeted categories hidden), plus savings goals with target dates.
- **Credit Cards, Accounts, Loans & Investments**: Statement Date vs **Unbilled** split on Credit Cards, utilization tracking, Loans & EMIs (date-aware back-EMI tracking & exact 0% schedules), Mutual Funds/SIPs, FDs, and **EPF Balance History (Last 5)**.
- **Transactions & Smart Search**: Tactile `decimal.js` calculator keypad (native haptics + auto-closing keyboard coordination), smart payee/payer suggestions, 5-minute duplicate guard, 5-second Undo Toast, and fuzzy search (`>500`, `<200`, `uncategorized`).
- **NERO AI (100% Offline, Read-Only)**: Instant answers for `Safe today`, balances, multi-account & credit card lookup, **Budgets** vs **Goals**, **FD / EPF / Mutual Fund**, loans, lent/borrowed, recurring schedules, affordability checks, and exact math (`50+89`). Includes the Home **Quick Add** bar (`180 breakfast credit card`, `2.5k groceries hdfc yesterday`, `+50k salary`).
- **Insights**: Period switcher (`This Month`, `Last Month`, `3M`, `6M`, `All Time`), Savings Rate, Net Cash Flow, category breakdown, spending trend chart, and Financial Health Score.
- **Native Android Polish**:
  - **App Lock**: 4-digit PIN (SHA-256 hashed locally) + native **Fingerprint / Biometric** unlock toggle.
  - **Custom Daily Reminder**: Offline Android push notification at your chosen time with a **Send Test Notification** button.
  - **In-App Update Checker**: Privacy-safe manual **Check for Update** & direct **Download APK** button in **More → Settings**.
  - **Native Backup Share/Save**: JSON export via Android’s Share sheet and restore with `Now | File | Diff` preview (`Merge` or `Replace`).
  - **Instant Navigation**: Zero `"Loading..."` delays, smooth tab/sub-screen animations, Material 3 bottom nav pill, hardware Back-button modal stack, soft-keyboard nav hiding, and floating toasts.

---

## Tech Stack

- **App Shell**: Capacitor 9 (Android) — `@capacitor/app`, `@capacitor/status-bar`, `@capacitor/splash-screen`, `@capacitor/keyboard`, `@capacitor/filesystem`, `@capacitor/share`, `@capacitor/haptics`, `@capacitor/local-notifications`, `@capgo/capacitor-native-biometric`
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

## Building Signed Release APKs

Every push to `main` (or manual trigger in **Actions → Build Android APK**) builds `MoneyManager-v<version>.apk` and uploads it as a downloadable artifact.

Add these 4 repository secrets to produce permanently signed release APKs (R8 minified, ~1.8 MB, smooth in-place updates):
- `ANDROID_KEYSTORE_BASE64`
- `ANDROID_KEYSTORE_PASSWORD`
- `ANDROID_KEY_ALIAS`
- `ANDROID_KEY_PASSWORD`

---

## Project Structure

```text
android/          # Capacitor Android project (512px icon, splash, edge-to-edge fix, signing)
src/
├── components/   # Screens, FormSheets, AppLockGate, CalculatorKeypad, UndoToast, Help & Privacy
├── db/           # Dexie.js schema, atomic transactions, v1.4.0 sample data, system categories
├── utils/        # safeSpend, cardDates, neroEngine, insightsEngine, alerts, nativeNotifications, appUpdater, theme, haptics, backStack, backup
├── App.tsx       # 5-tab shell, instant static views, keyboard/splash handling, swipe-back & App Lock
└── main.tsx      # Native StatusBar, theme boot & Android hardware back-button setup
```

---

## Reporting Issues & Contributing

Contributions, bug reports, and feature ideas are welcome:

- **GitHub Issues**: [github.com/pkbehera-dev/Money-manager/issues](https://github.com/pkbehera-dev/Money-manager/issues)
- **Email**: [hello@ipkb.in](mailto:hello@ipkb.in)
- **Ecosystem**: [ipkb.in](https://ipkb.in) · **Author**: [pkbehera.in](https://pkbehera.in)

Please include the app version (`More → Settings → App Version`) and Android version/device model when reporting bugs.

---

## License

Released under the [MIT License](./LICENSE) © 2026 Pradyumna Behera · Part of [ipkb.in](https://ipkb.in) · Made in India 🇮🇳.
