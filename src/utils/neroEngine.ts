import Decimal from 'decimal.js';
import { db, type Account, type Category, type GoalRecord, type InvestmentRecord, type TransactionType } from '../db/schema';
import { scanAllAlerts } from './alerts';
import { formatINR, toDecimal } from './currency';
import { computeInsightsReport } from './insightsEngine';
import { calculateSafeToday, getSavedSalaryDay } from './safeSpend';
import { evaluateDecimalExpression } from '../components/CalculatorKeypad';

export interface NeroMetric {
  label: string;
  value: string;
  tone?: 'default' | 'emerald' | 'terracotta';
}

export interface NeroReply {
  title: string;
  summary: string;
  metrics?: NeroMetric[];
  suggestions?: string[];
}

export interface NeroDailyBriefing {
  safeDailySpend: string;
  nextDueTitle: string;
  nextDueDetail: string;
  hasShortfall: boolean;
  healthScore: number;
  healthBand: string;
}

type ExtractedTimeframe =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'all_time';

type SuperlativeKind = 'max' | 'min' | 'avg' | 'count' | 'total';

interface ExtractedSlots {
  timeframe: ExtractedTimeframe;
  timeframeLabel: string;
  txType?: TransactionType;
  superlative?: SuperlativeKind;
  amount?: Decimal;
  matchedCategory?: Category;
  matchedAccount?: Account;
  matchedAccounts: Account[];
  matchedGoal?: GoalRecord;
}

function extractSlots(
  q: string,
  categories: Category[],
  accounts: Account[],
  goals: GoalRecord[]
): ExtractedSlots {
  let timeframe: ExtractedTimeframe = 'this_month';
  let timeframeLabel = 'This Month';

  if (q.includes('today')) {
    timeframe = 'today';
    timeframeLabel = 'Today';
  } else if (q.includes('yesterday')) {
    timeframe = 'yesterday';
    timeframeLabel = 'Yesterday';
  } else if (q.includes('this week') || q.includes('week')) {
    timeframe = 'this_week';
    timeframeLabel = 'This Week';
  } else if (q.includes('last month') || q.includes('previous month')) {
    timeframe = 'last_month';
    timeframeLabel = 'Last Month';
  } else if (q.includes('this year') || q.includes('year')) {
    timeframe = 'this_year';
    timeframeLabel = 'This Year';
  } else if (q.includes('all time') || q.includes('ever') || q.includes('overall')) {
    timeframe = 'all_time';
    timeframeLabel = 'All Time';
  }

  let txType: TransactionType | undefined;
  if (/\b(income|earned|salary|received|credit|credited)\b/.test(q)) {
    txType = 'Income';
  } else if (/\b(expense|expenses|spent|spend|paid|cost|bought|outgoing)\b/.test(q)) {
    txType = 'Expense';
  } else if (/\b(transfer|transfers|moved)\b/.test(q)) {
    txType = 'Transfer';
  }

  let superlative: SuperlativeKind | undefined;
  if (/\b(highest|biggest|largest|max|maximum|top|most)\b/.test(q)) {
    superlative = 'max';
  } else if (/\b(lowest|smallest|min|minimum|least)\b/.test(q)) {
    superlative = 'min';
  } else if (/\b(average|avg|mean)\b/.test(q)) {
    superlative = 'avg';
  } else if (/\b(count|how many|number of)\b/.test(q)) {
    superlative = 'count';
  } else if (/\b(total|sum)\b/.test(q)) {
    superlative = 'total';
  }

  const amtMatch = q.match(/₹?\s*([\d,]+(?:\.\d+)?)/);
  const amount = amtMatch ? toDecimal(amtMatch[1].replace(/,/g, '')) : undefined;

  const matchedCategory = categories.find((c) => {
    const words = c.name.toLowerCase().split(/[\s&]+/).filter((w) => w.length >= 3);
    return q.includes(c.name.toLowerCase()) || words.some((w) => q.includes(w));
  });

  const GENERIC_ACC_WORDS = new Set([
    'bank', 'banks', 'account', 'accounts', 'card', 'cards',
    'wallet', 'wallets', 'cash', 'savings', 'saving', 'credit', 'loan', 'loans', 'others',
    'balance', 'balances', 'money', 'true', 'my', 'total', 'all', 'list',
    'fund', 'funds', 'personal', 'home', 'car', 'auto', 'gold', 'pay', 'emi', 'emis',
  ]);
  const matchedAccounts = accounts.filter((a) => {
    const fullName = a.name.toLowerCase();
    if (q.includes(fullName)) return true;
    const words = fullName
      .split(/\s+/)
      .filter((w) => w.length >= 3 && !GENERIC_ACC_WORDS.has(w));
    return words.some((w) => new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(q));
  });
  const matchedAccount = matchedAccounts[0];

  const matchedGoal = goals.find((g) => {
    const words = g.name.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
    return q.includes(g.name.toLowerCase()) || words.some((w) => q.includes(w));
  });

  return {
    timeframe,
    timeframeLabel,
    txType,
    superlative,
    amount,
    matchedCategory,
    matchedAccount,
    matchedAccounts,
    matchedGoal,
  };
}

function filterByTimeframe(dateStr: string, tf: ExtractedTimeframe): boolean {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);
  if (tf === 'all_time') return true;
  if (tf === 'today') return dateStr === today;
  if (tf === 'yesterday') {
    const y = new Date(now);
    y.setDate(y.getDate() - 1);
    return dateStr === y.toISOString().slice(0, 10);
  }
  if (tf === 'this_week') {
    const w = new Date(now);
    w.setDate(w.getDate() - 6);
    return dateStr >= w.toISOString().slice(0, 10) && dateStr <= today;
  }
  if (tf === 'this_month') return dateStr.startsWith(today.slice(0, 7));
  if (tf === 'last_month') {
    const lm = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    return dateStr.startsWith(lm.toISOString().slice(0, 7));
  }
  if (tf === 'this_year') return dateStr.startsWith(String(now.getFullYear()));
  return true;
}

export async function getNeroDailyBriefing(): Promise<NeroDailyBriefing> {
  const [accounts, categories, transactions, budgets, investments, goals, recurring, alerts] =
    await Promise.all([
      db.accounts.toArray(),
      db.categories.toArray(),
      db.transactions.toArray(),
      db.budgets.toArray(),
      db.investments.toArray(),
      db.goals.toArray(),
      db.recurring.toArray(),
      scanAllAlerts(),
    ]);

  const salaryDayOverride = getSavedSalaryDay();
  const safeSpend = calculateSafeToday({
    accounts,
    recurring,
    investments,
    goals,
    categories,
    transactions,
    salaryDayOverride,
  });

  const report = computeInsightsReport({
    accounts,
    categories,
    transactions,
    budgets,
    investments,
    recurring,
    goals,
    salaryDayOverride,
    timeframe: '1M',
  });

  const shortfall = alerts.find((a) => a.id.includes('shortfall'));
  const upcoming = alerts.find((a) => a.tier === 'upcoming' || a.tier === 'critical');

  return {
    safeDailySpend: `${formatINR(safeSpend.safeToday)}/day`,
    nextDueTitle: safeSpend.shortfall.greaterThan(0)
      ? 'Upcoming shortfall'
      : shortfall?.title ?? upcoming?.title ?? 'All clear',
    nextDueDetail: safeSpend.shortfall.greaterThan(0)
      ? `Short by ${formatINR(safeSpend.shortfall)} before ${safeSpend.horizonLabel}.`
      : shortfall?.detail ?? upcoming?.detail ?? 'No urgent bills or EMIs due.',
    hasShortfall: safeSpend.shortfall.greaterThan(0) || Boolean(shortfall),
    healthScore: report.healthScore,
    healthBand: report.healthBand,
  };
}

export async function askNero(rawQuery: string): Promise<NeroReply> {
  const q = rawQuery.trim().toLowerCase();

  // Fast-path 1: Built-in safe decimal.js calculator (e.g., "50+89", "calc 1200*3", "5000 / 4")
  const mathStripped = q
    .replace(/^(calc|calculate|what is|what's|=)\s+/i, '')
    .replace(/[₹,]/g, '')
    .replace(/\s+/g, '')
    .replace(/-/g, '−')
    .replace(/\*/g, '×')
    .replace(/\//g, '÷');
  if (/^\d+(?:\.\d+)?(?:[+−×÷]\d+(?:\.\d+)?)+$/.test(mathStripped)) {
    const result = evaluateDecimalExpression(mathStripped);
    if (result !== '') {
      return {
        title: `${mathStripped} = ${result}`,
        summary: `Exact calculation using decimal.js: ${formatINR(result)}`,
        metrics: [{ label: 'Result', value: formatINR(result), tone: 'emerald' }],
      };
    }
  }

  // Fast-path 2: Friendly greetings, small talk & sign-offs
  if (
    /^(h+i+|h+e+l+o+|h+e+y+|y+o+|namaste|hola|sup|wassup|good\s+(morning|afternoon|evening|night)|how\s+are\s+you|who\s+are\s+you)\b/.test(
      q
    )
  ) {
    const hr = new Date().getHours();
    const salute =
      hr < 12 ? 'Good morning!' : hr < 17 ? 'Good afternoon!' : hr < 21 ? 'Good evening!' : 'Hello!';
    return {
      title: `${salute} I’m NERO AI`,
      summary:
        'Your offline read-only money assistant. Ask about balances, cards, investments (FD/EPF/MF), loans, affordability, or quick math like "50+89".',
      suggestions: ['My balance', 'Account list', 'Net worth', 'Am I in a good state?', 'Investments'],
    };
  }
  if (/^(thanks|thank you|thx|bye|goodbye)\b/.test(q)) {
    return {
      title: 'Happy to help!',
      summary: 'Ask anytime about your finances or quick calculations.',
      suggestions: ['Net worth', 'Account list', 'Upcoming bills'],
    };
  }

  const [accounts, categories, transactions, budgets, goals, investments, lentBorrowed, recurring, alerts] =
    await Promise.all([
      db.accounts.toArray(),
      db.categories.toArray(),
      db.transactions.toArray(),
      db.budgets.toArray(),
      db.goals.toArray(),
      db.investments.toArray(),
      db.lentBorrowed.toArray(),
      db.recurring.toArray(),
      scanAllAlerts(),
    ]);

  const activeAccounts = accounts.filter((a) => !a.archived);
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const slots = extractSlots(q, categories, activeAccounts, goals);

  // Layer 3: Weighted Confidence Scoring Router
  type IntentId =
    | 'safe_today'
    | 'affordability_check'
    | 'health_check'
    | 'period_compare'
    | 'superlative_tx'
    | 'recent_activity'
    | 'alerts_dues'
    | 'card_30'
    | 'net_worth'
    | 'accounts_list'
    | 'lent_borrowed'
    | 'recurring_list'
    | 'income_expense'
    | 'entity_lookup'
    | 'budgets_goals'
    | 'loans_emi'
    | 'investments'
    | 'greeting';

  const scores: Record<IntentId, number> = {
    safe_today: 0,
    affordability_check: 0,
    health_check: 0,
    period_compare: 0,
    superlative_tx: 0,
    recent_activity: 0,
    alerts_dues: 0,
    card_30: 0,
    net_worth: 0,
    accounts_list: 0,
    lent_borrowed: 0,
    recurring_list: 0,
    income_expense: 0,
    entity_lookup: 0,
    budgets_goals: 0,
    loans_emi: 0,
    investments: 0,
    greeting: 0,
  };

  const asksCategorySpend = /\b(spent|spend|spending|expense|expenses|income|earned|total|sum|average|avg|highest|biggest|lowest|smallest|how much did i spend)\b/.test(
    q
  );

  if (
    /\b(safe today|safe spend|safe to spend|daily limit|spend today|today limit|daily safe|safe daily|how much can i spend today)\b/.test(
      q
    )
  ) {
    scores.safe_today += 10;
  }

  if (/\b(afford|can i buy|buy a|buy an|purchase|want to buy|should i buy)\b/.test(q)) {
    scores.affordability_check += 5;
  }
  if (slots.amount && q.includes('afford')) scores.affordability_check += 2;

  if (/\b(am i good|good state|doing well|am i okay|how am i doing|overspending|situation|health|score|status)\b/.test(q)) {
    scores.health_check += 4;
  }

  if (/\b(compare|vs|versus|more or less|than last month)\b/.test(q)) {
    scores.period_compare += 5;
  }

  if (slots.superlative && (slots.txType || slots.matchedCategory || /\b(tx|transaction|category)\b/.test(q))) {
    scores.superlative_tx += 5;
  }

  if (/\b(what did i do|recap|summary|history|recent)\b/.test(q)) {
    scores.recent_activity += 4;
  }

  if (/\b(alert|alerts|upcoming bill|upcoming bills|bill|bills|due|dues|upcoming|shortfall|overdue)\b/.test(q)) {
    // Only let category spend steal "bills" if user explicitly asks how much they spent on bills
    scores.alerts_dues += asksCategorySpend ? 2 : 8;
  }

  if (q.includes('30%') || (q.includes('card') && (q.includes('pay') || q.includes('util')))) {
    scores.card_30 += 8;
  }

  if (/\b(net\s*worth|networkth|netwrth|total balance|overall balance|credit card owed|wealth|total worth|my worth)\b/.test(q)) {
    scores.net_worth += 7;
  }

  if (/\b(lent|lend|borrowed|borrow|owe|owes|who owes|receivable|payable|debt to me|people owe)\b/.test(q)) {
    scores.lent_borrowed += 8;
  }

  if (/\b(recurring|subscription|subscriptions|subs|autopay|auto pay|monthly bills)\b/.test(q)) {
    scores.recurring_list += 8;
  }

  if (
    /\b(account|accounts|bank|banks|balance|balances|wallet|wallets|cash|card|cards|credit card|credit cards|debit|list accounts|all accounts|my money)\b/.test(q) ||
    q.includes('how much do i have') ||
    q.includes('how much money')
  ) {
    scores.accounts_list += 7;
  }

  if (/\b(income|salary|earned|expense|expenses|spent|spending|cashflow|cash flow)\b/.test(q)) {
    scores.income_expense += 2;
  }

  if (/^(h+i+|h+e+l+o+|h+e+y+|help|y+o+|namaste)\b/.test(q.trim())) {
    scores.greeting += 4;
  }

  if (slots.matchedAccounts.length > 0) {
    scores.entity_lookup += 6;
  } else if (slots.matchedGoal) {
    scores.entity_lookup += 5;
  } else if (slots.matchedCategory) {
    // Only boost category lookup when user actually asks about category spending/income,
    // so categories named "Loan & EMI", "Bills & Utilities", "SIP", etc. never hijack core intents.
    scores.entity_lookup += asksCategorySpend ? 7 : 3;
  }

  if (/\b(budget|budgets|goal|goals)\b/.test(q)) scores.budgets_goals += asksCategorySpend ? 2 : 7;
  if (/\b(loan|loans|emi|emis|prepay|loan list|my loans)\b/.test(q)) {
    scores.loans_emi += asksCategorySpend ? 2 : 8;
  }
  if (/\b(invest|investments|investment|mutual|mutual fund|mf|fd|fds|fixed deposit|epf|pf|provident|sip|sips)\b/.test(q)) {
    scores.investments += asksCategorySpend ? 2 : 8;
  }

  const ranked = (Object.entries(scores) as [IntentId, number][]).sort((a, b) => b[1] - a[1]);
  const [bestIntent, bestScore] = ranked[0];

  if (bestScore < 2) {
    const KNOWN_BANKS = [
      'hdfc', 'icici', 'sbi', 'axis', 'kotak', 'pnb', 'bob', 'canara', 'indusind',
      'yes bank', 'federal', 'idfc', 'rbl', 'citi', 'amex', 'onecard', 'slice',
      'jupiter', 'fi', 'au', 'union', 'hsbc', 'standard chartered',
    ];
    const missingBank = KNOWN_BANKS.find((b) => new RegExp(`\\b${b}\\b`).test(q));
    if (missingBank) {
      return {
        title: `No "${missingBank.toUpperCase()}" Account Found`,
        summary: `You don't have an active bank account or card matching "${missingBank.toUpperCase()}" yet.`,
        suggestions: ['Account list', 'Banks', 'Credit cards'],
      };
    }

    const smartSuggestions = slots.matchedCategory
      ? [
          `Total ${slots.matchedCategory.name} spend`,
          `Highest ${slots.matchedCategory.name} expense`,
          'Budget & Goals',
        ]
      : [
          'My balance',
          'Account list',
          'Am I in a good state?',
          'Can I afford a laptop?',
          'Investments',
        ];
    return {
      title: 'Ask NERO AI',
      summary: 'I couldn’t find a matching account or topic. Try asking about your balances, cards, FD/EPF/MF, loans, or affordability.',
      suggestions: smartSuggestions,
    };
  }

  // Intent Handlers
  if (bestIntent === 'safe_today') {
    const safeSpend = calculateSafeToday({
      accounts,
      recurring,
      investments,
      goals,
      categories,
      transactions,
      salaryDayOverride: getSavedSalaryDay(),
    });
    const metrics: NeroMetric[] = [
      {
        label: 'Safe Today',
        value: `${formatINR(safeSpend.safeToday)}/day`,
        tone: safeSpend.shortfall.greaterThan(0) ? 'terracotta' : 'emerald',
      },
      { label: 'Liquid Balance', value: formatINR(safeSpend.liquidBalance) },
      {
        label: `Reserved Dues & Goals (${safeSpend.upcomingDuesCount})`,
        value: `−${formatINR(safeSpend.upcomingDuesTotal)}`,
        tone: safeSpend.upcomingDuesTotal.greaterThan(0) ? 'terracotta' : 'default',
      },
      {
        label: `Days to ${safeSpend.horizonLabel}`,
        value: `${safeSpend.daysLeft} day${safeSpend.daysLeft === 1 ? '' : 's'}`,
      },
    ];
    if (safeSpend.dailyPace.greaterThan(0)) {
      metrics.push({
        label: '14-Day Spending Pace',
        value: `${formatINR(safeSpend.dailyPace)}/day`,
      });
    }
    return {
      title: `Safe Today: ${formatINR(safeSpend.safeToday)}`,
      summary: safeSpend.insights[0]?.text ?? `Synced with Dashboard & Insights (${safeSpend.horizonSourceNote}).`,
      metrics,
      suggestions: ['Upcoming bills', 'Loan list', 'My balance'],
    };
  }

  if (bestIntent === 'affordability_check') {
    const reqAmt = slots.amount ?? new Decimal(0);
    const liquid = activeAccounts
      .filter((a) => a.type === 'Bank' || a.type === 'Cash' || a.type === 'Others')
      .reduce((s, a) => s.plus(toDecimal(a.balance)), new Decimal(0));
    const cardDues = activeAccounts
      .filter((a) => a.type === 'Credit Card')
      .reduce((s, a) => s.plus(toDecimal(a.balance)), new Decimal(0));
    const freeCash = liquid.minus(cardDues);

    if (reqAmt.isZero()) {
      if (slots.matchedGoal) {
        const g = slots.matchedGoal;
        const target = toDecimal(g.targetAmount);
        const saved = toDecimal(g.savedAmount);
        const remaining = Decimal.max(0, target.minus(saved));
        const coversGap = freeCash.greaterThanOrEqualTo(remaining);
        return {
          title: `${g.icon || '🎯'} ${g.name} Affordability`,
          summary: coversGap
            ? `You've saved ${formatINR(saved)} of ${formatINR(target)}, and your free liquid buffer (${formatINR(freeCash)}) covers the remaining ${formatINR(remaining)}.`
            : `You've saved ${formatINR(saved)} of ${formatINR(target)}. You still need ${formatINR(remaining)}, while your free liquid buffer is ${formatINR(freeCash)}.`,
          metrics: [
            { label: 'Goal Saved / Target', value: `${formatINR(saved)} / ${formatINR(target)}` },
            { label: 'Remaining Needed', value: formatINR(remaining), tone: remaining.isZero() ? 'emerald' : 'terracotta' },
            { label: 'Free Liquid Buffer', value: formatINR(freeCash), tone: coversGap ? 'emerald' : 'terracotta' },
          ],
        };
      }

      const report = computeInsightsReport({
        accounts,
        categories,
        transactions,
        budgets,
        investments,
        timeframe: '1M',
      });
      const currentMonthKey = new Date().toISOString().slice(0, 7);
      const budgetedCategoryIds = new Set(budgets.map((b) => b.categoryId));
      const budgetedCurExpense = transactions
        .filter(
          (t) =>
            t.type === 'Expense' &&
            t.date.startsWith(currentMonthKey) &&
            t.categoryId !== undefined &&
            budgetedCategoryIds.has(t.categoryId)
        )
        .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
      const totalBudget = budgets.reduce((s, b) => s.plus(toDecimal(b.limit)), new Decimal(0));
      const remBudget = totalBudget.greaterThan(0)
        ? Decimal.max(0, totalBudget.minus(budgetedCurExpense))
        : null;
      const monthlySurplus = Decimal.max(0, report.totalPeriodIncome.minus(report.totalPeriodExpense));

      const tierSuggestions = q.includes('phone') || q.includes('mobile')
        ? ['Can I afford ₹15,000?', 'Can I afford ₹25,000?', 'Can I afford ₹50,000?']
        : q.includes('laptop') || q.includes('macbook')
          ? ['Can I afford ₹40,000?', 'Can I afford ₹60,000?', 'Can I afford ₹80,000?']
          : q.includes('bike') || q.includes('scooter')
            ? ['Can I afford ₹80,000?', 'Can I afford ₹1,20,000?', 'Can I afford ₹1,80,000?']
            : q.includes('trip') || q.includes('travel') || q.includes('vacation')
              ? ['Can I afford ₹10,000?', 'Can I afford ₹25,000?', 'Can I afford ₹50,000?']
              : ['Can I afford ₹5,000?', 'Can I afford ₹15,000?', 'Can I afford ₹50,000?'];

      return {
        title: 'Your Buying Power Today',
        summary: 'Tap a price tier below to test an exact amount against your liquid buffer.',
        metrics: [
          { label: 'Safe Cash Ceiling Today', value: formatINR(freeCash), tone: freeCash.isNegative() ? 'terracotta' : 'emerald' },
          { label: 'Remaining Monthly Budget', value: remBudget !== null ? formatINR(remBudget) : 'No budgets set' },
          { label: 'Monthly Surplus Headroom', value: formatINR(monthlySurplus), tone: 'emerald' },
        ],
        suggestions: tierSuggestions,
      };
    }

    const canAfford = freeCash.greaterThanOrEqualTo(reqAmt);
    return {
      title: canAfford ? `Yes, you can afford ${formatINR(reqAmt)}` : `Tight for ${formatINR(reqAmt)}`,
      summary: canAfford
        ? `After accounting for active card dues, you have ${formatINR(freeCash)} in liquid buffer.`
        : `Your liquid balance minus active card dues leaves ${formatINR(freeCash)}.`,
      metrics: [
        { label: 'Liquid Balance', value: formatINR(liquid) },
        { label: 'Active Card Dues', value: formatINR(cardDues), tone: 'terracotta' },
        { label: 'Free Buffer', value: formatINR(freeCash), tone: canAfford ? 'emerald' : 'terracotta' },
      ],
    };
  }

  if (bestIntent === 'health_check') {
    const report = computeInsightsReport({
      accounts,
      categories,
      transactions,
      budgets,
      investments,
      timeframe: '1M',
    });
    const net = report.totalPeriodIncome.minus(report.totalPeriodExpense);
    return {
      title: `Health Score: ${report.healthScore}/100 (${report.healthBand})`,
      summary:
        report.healthScore >= 80
          ? 'You are in a strong financial state with healthy savings and controlled debt.'
          : report.healthScore >= 60
            ? 'You are steady, though tightening budgets or card utilization will boost your score.'
            : 'Needs attention: check over-budget categories, card utilization, or cashflow.',
      metrics: [
        { label: 'Net Cashflow (1M)', value: `${net.isNegative() ? '-' : '+'}${formatINR(net.abs())}`, tone: net.isNegative() ? 'terracotta' : 'emerald' },
        ...report.pillars.map((p) => ({ label: p.label, value: `${p.score}/${p.max}` })),
      ],
    };
  }

  if (bestIntent === 'period_compare') {
    const thisM = transactions.filter((t) => filterByTimeframe(t.date, 'this_month'));
    const lastM = transactions.filter((t) => filterByTimeframe(t.date, 'last_month'));
    const thisExp = thisM.filter((t) => t.type === 'Expense').reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
    const lastExp = lastM.filter((t) => t.type === 'Expense').reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
    const diff = thisExp.minus(lastExp);
    return {
      title: 'This Month vs. Last Month',
      summary: diff.isNegative()
        ? `You've spent ${formatINR(diff.abs())} less than last month so far.`
        : `You've spent ${formatINR(diff)} more than last month.`,
      metrics: [
        { label: 'This Month Expense', value: formatINR(thisExp), tone: 'terracotta' },
        { label: 'Last Month Expense', value: formatINR(lastExp) },
        { label: 'Difference', value: `${diff.isNegative() ? '-' : '+'}${formatINR(diff.abs())}`, tone: diff.isNegative() ? 'emerald' : 'terracotta' },
      ],
    };
  }

  if (bestIntent === 'superlative_tx') {
    const targetType = slots.txType ?? 'Expense';
    const scoped = transactions.filter(
      (t) =>
        t.type === targetType &&
        filterByTimeframe(t.date, slots.timeframe) &&
        (!slots.matchedCategory || t.categoryId === slots.matchedCategory.id)
    );
    if (scoped.length === 0) {
      return {
        title: `No ${targetType}s Found`,
        summary: `No matching ${targetType.toLowerCase()} transactions found for ${slots.timeframeLabel}.`,
      };
    }
    const sorted = [...scoped].sort((a, b) => toDecimal(b.amount).minus(toDecimal(a.amount)).toNumber());
    const total = scoped.reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));

    if (slots.superlative === 'count') {
      return {
        title: `${scoped.length} ${targetType}${scoped.length === 1 ? '' : 's'} (${slots.timeframeLabel})`,
        summary: `Totaling ${formatINR(total)}.`,
      };
    }
    if (slots.superlative === 'avg') {
      return {
        title: `Average ${targetType} (${slots.timeframeLabel})`,
        summary: `Across ${scoped.length} transactions.`,
        metrics: [{ label: 'Average', value: formatINR(total.div(scoped.length)) }],
      };
    }
    if (slots.superlative === 'total') {
      return {
        title: `Total ${targetType} (${slots.timeframeLabel})`,
        summary: `Across ${scoped.length} transactions.`,
        metrics: [{ label: 'Total', value: formatINR(total), tone: targetType === 'Income' ? 'emerald' : 'terracotta' }],
      };
    }

    const picked = slots.superlative === 'min' ? sorted[sorted.length - 1] : sorted[0];
    const catName = picked.categoryId ? catMap.get(picked.categoryId)?.name : undefined;
    return {
      title: `${slots.superlative === 'min' ? 'Lowest' : 'Highest'} ${targetType} (${slots.timeframeLabel})`,
      summary: `${catName || picked.payee || picked.note || targetType} on ${picked.date}`,
      metrics: [
        {
          label: picked.note || picked.payee || catName || targetType,
          value: formatINR(picked.amount),
          tone: targetType === 'Income' ? 'emerald' : 'terracotta',
        },
      ],
    };
  }

  if (bestIntent === 'recent_activity') {
    const scoped = transactions
      .filter((t) => filterByTimeframe(t.date, slots.timeframe))
      .sort((a, b) => (b.date !== a.date ? b.date.localeCompare(a.date) : b.createdAt - a.createdAt));
    const inc = scoped.filter((t) => t.type === 'Income').reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
    const exp = scoped.filter((t) => t.type === 'Expense').reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));

    return {
      title: `Activity Recap (${slots.timeframeLabel})`,
      summary: `${scoped.length} transaction${scoped.length === 1 ? '' : 's'} • In: ${formatINR(inc)} • Out: ${formatINR(exp)}`,
      metrics: scoped.slice(0, 3).map((t) => ({
        label: `${t.date} • ${(t.categoryId && catMap.get(t.categoryId)?.name) || t.note || t.type}`,
        value: `${t.type === 'Income' ? '+' : t.type === 'Expense' ? '-' : ''}${formatINR(t.amount)}`,
        tone: t.type === 'Income' ? 'emerald' : t.type === 'Expense' ? 'terracotta' : 'default',
      })),
    };
  }

  if (bestIntent === 'card_30') {
    const cards = activeAccounts.filter((a) => a.type === 'Credit Card');
    if (cards.length === 0) return { title: 'No Credit Cards', summary: 'No active credit cards found.' };
    return {
      title: 'Credit Card 30% Utilization Check',
      summary: 'Paying down to ≤30% utilization helps your credit score.',
      metrics: cards.map((c) => {
        const owed = toDecimal(c.balance);
        const lim = toDecimal(c.cardLimit ?? '0');
        const payAmt = Decimal.max(0, owed.minus(lim.times(0.3)));
        return {
          label: c.name,
          value: lim.greaterThan(0) ? (payAmt.isZero() ? 'Already ≤30%' : `Pay ${formatINR(payAmt)}`) : formatINR(owed),
          tone: payAmt.greaterThan(0) ? 'terracotta' : 'emerald',
        };
      }),
    };
  }

  if (bestIntent === 'greeting') {
    return {
      title: 'Hi! I’m NERO AI',
      summary: 'Strictly read-only offline assistant. Ask me anything about your accounts, balances, spending, budgets, loans, or investments.',
      suggestions: ['Account list', 'Net worth', 'Am I in a good state?', 'Upcoming bills', 'Investments'],
    };
  }

  if (bestIntent === 'accounts_list') {
    if (activeAccounts.length === 0) {
      return {
        title: 'No Accounts Yet',
        summary: 'Add a Bank, Cash, Wallet, or Credit Card account in More → Accounts & Cards.',
      };
    }

    const wantBanks = /\b(bank|banks)\b/.test(q);
    const wantCards = /\b(card|cards|credit)\b/.test(q);
    const wantCash = /\b(cash|wallet|wallets|others)\b/.test(q);

    const list = wantBanks && !wantCards && !wantCash
      ? activeAccounts.filter((a) => a.type === 'Bank')
      : wantCards && !wantBanks && !wantCash
        ? activeAccounts.filter((a) => a.type === 'Credit Card')
        : wantCash && !wantBanks && !wantCards
          ? activeAccounts.filter((a) => a.type === 'Cash' || a.type === 'Others')
          : activeAccounts.filter((a) => a.type !== 'Loan');

    const totalLiquid = activeAccounts
      .filter((a) => a.type === 'Bank' || a.type === 'Cash' || a.type === 'Others')
      .reduce((s, a) => s.plus(toDecimal(a.balance)), new Decimal(0));
    const totalCardOwed = activeAccounts
      .filter((a) => a.type === 'Credit Card')
      .reduce((s, a) => s.plus(toDecimal(a.balance)), new Decimal(0));

    return {
      title: wantBanks
        ? `Bank Accounts (${list.length})`
        : wantCards
          ? `Credit Cards (${list.length})`
          : wantCash
            ? `Cash & Wallets (${list.length})`
            : `Accounts & Balances (${list.length})`,
      summary:
        list.length === 0
          ? 'No matching active accounts found.'
          : `Liquid cash: ${formatINR(totalLiquid)}${totalCardOwed.greaterThan(0) ? ` • Card owed: ${formatINR(totalCardOwed)}` : ''}`,
      metrics: list.map((a) => ({
        label: `${a.name}${a.last4 ? ` ••${a.last4}` : ''} (${a.type})`,
        value: formatINR(a.balance),
        tone: a.type === 'Credit Card' ? 'terracotta' : 'emerald',
      })),
      suggestions: ['Net worth', 'Investments', 'Loan status'],
    };
  }

  if (bestIntent === 'lent_borrowed') {
    const pendingLent = lentBorrowed.filter((r) => r.type === 'Lent' && !r.settled);
    const pendingBorrowed = lentBorrowed.filter((r) => r.type === 'Borrowed' && !r.settled);
    const totalLent = pendingLent.reduce((s, r) => s.plus(toDecimal(r.amount)), new Decimal(0));
    const totalBorrowed = pendingBorrowed.reduce((s, r) => s.plus(toDecimal(r.amount)), new Decimal(0));
    if (pendingLent.length === 0 && pendingBorrowed.length === 0) {
      return {
        title: 'Lent & Borrowed',
        summary: 'All settled! You have no pending lent or borrowed records.',
        suggestions: ['Account list', 'Net worth', 'Upcoming bills'],
      };
    }
    return {
      title: 'Lent & Borrowed (Pending)',
      summary: `To receive: ${formatINR(totalLent)} • To pay: ${formatINR(totalBorrowed)}`,
      metrics: [
        ...pendingLent.slice(0, 4).map((r) => ({
          label: `Lent to ${r.person}`,
          value: formatINR(r.amount),
          tone: 'emerald' as const,
        })),
        ...pendingBorrowed.slice(0, 4).map((r) => ({
          label: `Borrowed from ${r.person}`,
          value: formatINR(r.amount),
          tone: 'terracotta' as const,
        })),
      ],
      suggestions: ['Net worth', 'Account list', 'Health score'],
    };
  }

  if (bestIntent === 'recurring_list') {
    if (recurring.length === 0) {
      return {
        title: 'Recurring & Subscriptions',
        summary: 'No recurring payments or subscriptions set up yet.',
      };
    }
    return {
      title: `Recurring & Subscriptions (${recurring.length})`,
      summary: 'Active recurring schedules (manual PAY / Skip in notifications).',
      metrics: recurring.slice(0, 6).map((r) => ({
        label: `${r.name} (${r.frequency} • ${r.nextDate})`,
        value: formatINR(r.amount),
        tone: r.type === 'Income' ? ('emerald' as const) : ('terracotta' as const),
      })),
      suggestions: ['Upcoming bills', 'Net worth'],
    };
  }

  if (bestIntent === 'income_expense') {
    const tfTx = transactions.filter((t) => filterByTimeframe(t.date, slots.timeframe));
    const inc = tfTx.filter((t) => t.type === 'Income').reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
    const exp = tfTx.filter((t) => t.type === 'Expense').reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
    const net = inc.minus(exp);
    return {
      title: `Income & Expense (${slots.timeframeLabel})`,
      summary: `${tfTx.length} transactions in this period.`,
      metrics: [
        { label: 'Income', value: formatINR(inc), tone: 'emerald' },
        { label: 'Expense', value: formatINR(exp), tone: 'terracotta' },
        { label: 'Net Cash Flow', value: `${net.isNegative() ? '-' : '+'}${formatINR(net.abs())}`, tone: net.isNegative() ? 'terracotta' : 'emerald' },
      ],
      suggestions: ['Compare vs last month', 'Am I in a good state?', 'Budget & Goals'],
    };
  }

  if (bestIntent === 'net_worth') {
    const liquid = activeAccounts
      .filter((a) => a.type === 'Bank' || a.type === 'Cash' || a.type === 'Others')
      .reduce((s, a) => s.plus(toDecimal(a.balance)), new Decimal(0));
    const inv = investments.filter((i) => i.status !== 'closed').reduce((s, i) => s.plus(toDecimal(i.currentValue)), new Decimal(0));
    const debt = activeAccounts.filter((a) => a.type === 'Credit Card' || a.type === 'Loan').reduce((s, a) => s.plus(toDecimal(a.balance)), new Decimal(0));
    const nw = liquid.plus(inv).minus(debt);
    return {
      title: 'Net Worth Summary',
      summary: 'Liquid Cash + Investments − Loans & Cards.',
      metrics: [
        { label: 'Total Net Worth', value: formatINR(nw), tone: nw.isNegative() ? 'terracotta' : 'emerald' },
        { label: 'Liquid Cash', value: formatINR(liquid) },
        { label: 'Investments', value: formatINR(inv), tone: 'emerald' },
        { label: 'Loans & Cards', value: formatINR(debt), tone: 'terracotta' },
      ],
    };
  }

  if (bestIntent === 'alerts_dues') {
    if (alerts.length === 0) return { title: 'No Active Alerts', summary: 'All bills, EMIs, and budgets are on track.' };
    return {
      title: `${alerts.length} Active Alert${alerts.length === 1 ? '' : 's'}`,
      summary: 'Top priority alerts:',
      metrics: alerts.slice(0, 4).map((a) => ({
        label: a.title,
        value: a.detail,
        tone: a.tier === 'critical' ? 'terracotta' : 'default',
      })),
    };
  }

  if (bestIntent === 'loans_emi') {
    const loans = activeAccounts.filter((a) => a.type === 'Loan');
    if (loans.length === 0) return { title: 'No Active Loans', summary: 'You have no active loans tracked.' };
    return {
      title: 'Loans & EMI Status',
      summary: `Tracking ${loans.length} active loan${loans.length === 1 ? '' : 's'}.`,
      metrics: loans.map((l) => ({
        label: `${l.name} (EMI ${l.monthlyEmi ? formatINR(l.monthlyEmi) : '—'})`,
        value: formatINR(l.balance),
        tone: 'terracotta',
      })),
    };
  }

  if (bestIntent === 'investments') {
    const activeInv = investments.filter((i) => i.status !== 'closed');
    const wantFd = /\b(fd|fds|fixed deposit|fixed deposits)\b/.test(q);
    const wantEpf = /\b(epf|pf|provident)\b/.test(q);
    const wantMf = /\b(mutual|mutual fund|mutual funds|mf|sip|sips)\b/.test(q);
    const specificCount = Number(wantFd) + Number(wantEpf) + Number(wantMf);

    if (specificCount === 1) {
      const targetType: InvestmentRecord['type'] = wantFd
        ? 'FD'
        : wantEpf
          ? 'EPF'
          : 'Mutual Fund';
      const filtered = activeInv.filter((i) => i.type === targetType);

      if (filtered.length === 0) {
        return {
          title: `No ${targetType} Found`,
          summary: `You don't have any active ${targetType} investments tracked right now.`,
          suggestions: ['Investments', 'Net worth', 'Account list'],
        };
      }

      if (targetType === 'EPF') {
        const totalEpf = filtered.reduce((s, i) => s.plus(toDecimal(i.currentValue)), new Decimal(0));
        return {
          title: `EPF Balance (${filtered.length})`,
          summary: `Total active EPF balance: ${formatINR(totalEpf)}.`,
          metrics: [
            { label: 'Total EPF', value: formatINR(totalEpf), tone: 'emerald' },
            ...filtered.flatMap((i) => {
              const rows: NeroMetric[] = [
                { label: i.name, value: formatINR(i.currentValue), tone: 'emerald' },
              ];
              if (i.monthlyEmployee && toDecimal(i.monthlyEmployee).greaterThan(0)) {
                rows.push({
                  label: `Monthly Contribution`,
                  value: `${formatINR(i.monthlyEmployee)}${i.monthlyEmployer && toDecimal(i.monthlyEmployer).greaterThan(0) ? ` + ${formatINR(i.monthlyEmployer)} emp` : ''}`,
                });
              }
              return rows;
            }),
          ],
          suggestions: ['Investments', 'FD', 'Mutual Funds'],
        };
      }

      if (targetType === 'FD') {
        const totalFdCur = filtered.reduce((s, i) => s.plus(toDecimal(i.currentValue)), new Decimal(0));
        const totalFdMat = filtered.reduce(
          (s, i) => s.plus(toDecimal(i.maturityValue || i.currentValue)),
          new Decimal(0)
        );
        return {
          title: `Fixed Deposits (${filtered.length})`,
          summary: `Current value: ${formatINR(totalFdCur)} • Maturity value: ${formatINR(totalFdMat)}.`,
          metrics: filtered.map((i) => ({
            label: `${i.name}${i.interestRate ? ` (${i.interestRate}%)` : ''}${i.maturityDate ? ` • Matures ${i.maturityDate}` : ''}`,
            value: formatINR(i.currentValue),
            tone: 'emerald' as const,
          })),
          suggestions: ['Investments', 'EPF', 'Mutual Funds'],
        };
      }

      // Mutual Funds / SIPs
      const mfInv = filtered.reduce((s, i) => s.plus(toDecimal(i.investedAmount)), new Decimal(0));
      const mfCur = filtered.reduce((s, i) => s.plus(toDecimal(i.currentValue)), new Decimal(0));
      const mfGain = mfCur.minus(mfInv);
      return {
        title: `Mutual Funds (${filtered.length})`,
        summary: `Invested: ${formatINR(mfInv)} • Gain/Loss: ${mfGain.isNegative() ? '-' : '+'}${formatINR(mfGain.abs())}.`,
        metrics: [
          { label: 'Current Value', value: formatINR(mfCur), tone: 'emerald' },
          { label: 'Total Invested', value: formatINR(mfInv) },
          {
            label: 'Gain / Loss',
            value: `${mfGain.isNegative() ? '-' : '+'}${formatINR(mfGain.abs())}`,
            tone: mfGain.isNegative() ? 'terracotta' : 'emerald',
          },
          ...filtered.map((i) => ({
            label: `${i.name}${i.mfMode === 'SIP' && i.monthlySipAmount ? ` (SIP ${formatINR(i.monthlySipAmount)})` : ''}`,
            value: formatINR(i.currentValue),
            tone: 'default' as const,
          })),
        ],
        suggestions: ['Investments', 'FD', 'EPF'],
      };
    }

    const totalInv = activeInv.reduce((s, i) => s.plus(toDecimal(i.investedAmount)), new Decimal(0));
    const totalCur = activeInv.reduce((s, i) => s.plus(toDecimal(i.currentValue)), new Decimal(0));
    const gain = totalCur.minus(totalInv);
    return {
      title: 'Investments Portfolio',
      summary:
        activeInv.length === 0
          ? 'No active investments tracked yet.'
          : `Tracking ${activeInv.length} active investment${activeInv.length === 1 ? '' : 's'}.`,
      metrics: [
        { label: 'Current Value', value: formatINR(totalCur), tone: 'emerald' },
        { label: 'Total Invested', value: formatINR(totalInv) },
        { label: 'Gain/Loss', value: `${gain.isNegative() ? '-' : '+'}${formatINR(gain.abs())}`, tone: gain.isNegative() ? 'terracotta' : 'emerald' },
        ...activeInv.slice(0, 5).map((i) => ({
          label: `${i.name} (${i.type})`,
          value: formatINR(i.currentValue),
          tone: 'default' as const,
        })),
      ],
      suggestions: ['Mutual Funds', 'FD', 'EPF'],
    };
  }

  if (bestIntent === 'budgets_goals') {
    const wantBudgets = /\b(budget|budgets)\b/.test(q);
    const wantGoals = /\b(goal|goals)\b/.test(q);
    const activeGoals = goals.filter((g) => g.status !== 'completed');

    // Compute per-budget metrics using each budget's period
    const budgetRows: NeroMetric[] = budgets.map((b) => {
      const catName = catMap.get(b.categoryId)?.name ?? 'Category';
      const period = b.period ?? 'Monthly';
      const nowD = new Date();
      const todayIso = toLocalIsoDate(nowD);
      let spent = new Decimal(0);
      if (period === 'Daily') {
        spent = transactions
          .filter((t) => t.type === 'Expense' && t.categoryId === b.categoryId && t.date === todayIso)
          .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
      } else if (period === 'Weekly') {
        const dow = (nowD.getDay() + 6) % 7;
        const start = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate() - dow);
        const startIso = toLocalIsoDate(start);
        spent = transactions
          .filter((t) => t.type === 'Expense' && t.categoryId === b.categoryId && t.date >= startIso && t.date <= todayIso)
          .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
      } else if (period === 'Yearly') {
        const yr = String(nowD.getFullYear());
        spent = transactions
          .filter((t) => t.type === 'Expense' && t.categoryId === b.categoryId && t.date.startsWith(yr))
          .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
      } else {
        const mKey = todayIso.slice(0, 7);
        spent = transactions
          .filter((t) => t.type === 'Expense' && t.categoryId === b.categoryId && t.date.startsWith(mKey))
          .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
      }
      const limit = toDecimal(b.limit);
      const pct = limit.greaterThan(0) ? spent.div(limit).times(100).toDecimalPlaces(0).toNumber() : 0;
      const isOver = spent.greaterThan(limit);
      return {
        label: `${catName} (${period} • ${pct}%)`,
        value: `${formatINR(spent)} / ${formatINR(limit)}`,
        tone: isOver ? ('terracotta' as const) : pct >= 80 ? ('default' as const) : ('emerald' as const),
      };
    });

    if (wantBudgets && !wantGoals) {
      if (budgets.length === 0) {
        return {
          title: 'No Budgets Set Yet',
          summary: 'Set Daily, Weekly, Monthly, or Yearly category limits in More → Budgets & Goals.',
          suggestions: ['Goals', 'Safe today', 'Am I in a good state?'],
        };
      }
      return {
        title: `Budgets (${budgets.length})`,
        summary: `Tracking ${budgets.length} active category budget${budgets.length === 1 ? '' : 's'}.`,
        metrics: budgetRows.slice(0, 8),
        suggestions: ['Goals', 'Safe today', 'Upcoming bills'],
      };
    }

    if (wantGoals && !wantBudgets) {
      if (activeGoals.length === 0) {
        return {
          title: 'No Active Goals',
          summary: 'Create a savings goal in More → Budgets & Goals to track progress here.',
          suggestions: ['Budgets', 'Investments', 'Net worth'],
        };
      }
      const totalSaved = activeGoals.reduce((s, g) => s.plus(toDecimal(g.savedAmount)), new Decimal(0));
      const totalTarget = activeGoals.reduce((s, g) => s.plus(toDecimal(g.targetAmount)), new Decimal(0));
      return {
        title: `Savings Goals (${activeGoals.length})`,
        summary: `Saved ${formatINR(totalSaved)} of ${formatINR(totalTarget)}.`,
        metrics: activeGoals.slice(0, 8).map((g) => {
          const s = toDecimal(g.savedAmount);
          const t = toDecimal(g.targetAmount);
          const pct = t.greaterThan(0) ? s.div(t).times(100).toDecimalPlaces(0).toNumber() : 0;
          return {
            label: `${g.icon ? `${g.icon} ` : ''}${g.name} (${pct}%)`,
            value: `${formatINR(s)} / ${formatINR(t)}`,
            tone: pct >= 100 ? ('emerald' as const) : ('default' as const),
          };
        }),
        suggestions: ['Budgets', 'Safe today', 'Net worth'],
      };
    }

    const totalSaved = activeGoals.reduce((s, g) => s.plus(toDecimal(g.savedAmount)), new Decimal(0));
    const totalTarget = activeGoals.reduce((s, g) => s.plus(toDecimal(g.targetAmount)), new Decimal(0));
    return {
      title: 'Budgets & Goals',
      summary: `Tracking ${budgets.length} budget${budgets.length === 1 ? '' : 's'} and ${activeGoals.length} active goal${activeGoals.length === 1 ? '' : 's'}.`,
      metrics: [
        ...budgetRows.slice(0, 4),
        { label: 'Goals Saved', value: `${formatINR(totalSaved)} / ${formatINR(totalTarget)}`, tone: 'emerald' },
        ...activeGoals.slice(0, 3).map((g) => ({
          label: `${g.icon ? `${g.icon} ` : ''}${g.name}`,
          value: `${formatINR(g.savedAmount)} / ${formatINR(g.targetAmount)}`,
          tone: 'default' as const,
        })),
      ],
      suggestions: ['Budgets', 'Goals', 'Safe today'],
    };
  }

  // entity_lookup
  if (slots.matchedAccounts.length > 0) {
    if (slots.matchedAccounts.length === 1) {
      const acc = slots.matchedAccounts[0];
      const metrics: NeroMetric[] = [
        {
          label: acc.type === 'Credit Card' || acc.type === 'Loan' ? 'Amount Owed' : 'Current Balance',
          value: formatINR(acc.balance),
          tone: acc.type === 'Credit Card' || acc.type === 'Loan' ? 'terracotta' : 'emerald',
        },
      ];
      if (acc.type === 'Credit Card' && acc.cardLimit && toDecimal(acc.cardLimit).greaterThan(0)) {
        const limit = toDecimal(acc.cardLimit);
        const owed = toDecimal(acc.balance);
        const util = owed.div(limit).times(100).toDecimalPlaces(1).toNumber();
        metrics.push({ label: 'Credit Limit', value: formatINR(limit) });
        metrics.push({
          label: 'Utilization',
          value: `${util}%`,
          tone: util >= 30 ? 'terracotta' : 'emerald',
        });
      }
      return {
        title: acc.name,
        summary: `${acc.type}${acc.last4 ? ` ••${acc.last4}` : ''}`,
        metrics,
        suggestions: ['Account list', 'Credit cards', 'Net worth'],
      };
    }

    const totalAsset = slots.matchedAccounts
      .filter((a) => a.type !== 'Credit Card' && a.type !== 'Loan')
      .reduce((s, a) => s.plus(toDecimal(a.balance)), new Decimal(0));
    const totalOwed = slots.matchedAccounts
      .filter((a) => a.type === 'Credit Card' || a.type === 'Loan')
      .reduce((s, a) => s.plus(toDecimal(a.balance)), new Decimal(0));
    const summaryParts: string[] = [];
    if (totalAsset.greaterThan(0)) summaryParts.push(`Balance: ${formatINR(totalAsset)}`);
    if (totalOwed.greaterThan(0)) summaryParts.push(`Owed: ${formatINR(totalOwed)}`);

    return {
      title: `Matching Accounts (${slots.matchedAccounts.length})`,
      summary: summaryParts.length > 0 ? summaryParts.join(' • ') : 'All accounts matching your query.',
      metrics: slots.matchedAccounts.map((a) => ({
        label: `${a.name}${a.last4 ? ` ••${a.last4}` : ''} (${a.type})`,
        value: formatINR(a.balance),
        tone: a.type === 'Credit Card' || a.type === 'Loan' ? 'terracotta' : 'emerald',
      })),
      suggestions: ['Credit cards', 'Account list', 'Net worth'],
    };
  }

  if (slots.matchedCategory) {
    const cat = slots.matchedCategory;
    const total = transactions
      .filter((t) => t.categoryId === cat.id && filterByTimeframe(t.date, slots.timeframe))
      .reduce((s, t) => s.plus(toDecimal(t.amount)), new Decimal(0));
    return {
      title: `${cat.name} (${slots.timeframeLabel})`,
      summary: `Total ${cat.type.toLowerCase()} in this category.`,
      metrics: [{ label: 'Total', value: formatINR(total), tone: cat.type === 'Income' ? 'emerald' : 'terracotta' }],
    };
  }

  if (slots.matchedGoal) {
    const g = slots.matchedGoal;
    return {
      title: `${g.icon || '🎯'} ${g.name}`,
      summary: `Saved ${formatINR(g.savedAmount)} of ${formatINR(g.targetAmount)}.`,
    };
  }

  return {
    title: 'Ask NERO AI',
    summary: 'Try asking about your balances, spending, budgets, loans, or investments.',
    suggestions: ['Am I in a good state?', 'Highest income', 'What did I do today?'],
  };
}

export interface ParsedQuickTx {
  type: 'Income' | 'Expense' | 'Transfer';
  amount: string;
  accountId: number;
  toAccountId?: number;
  investmentId?: number;
  goalId?: number;
  externalDir?: 'in' | 'out';
  categoryId?: number;
  date?: string;
  note: string;
  summary: string;
}

const QUICK_CATEGORY_ALIASES: Record<string, string[]> = {
  food: ['food', 'lunch', 'dinner', 'breakfast', 'brunch', 'snack', 'snacks', 'chai', 'tea', 'coffee', 'cafe', 'restaurant', 'swiggy', 'zomato', 'pizza', 'burger', 'biryani', 'grocery', 'groceries', 'milk', 'veg', 'vegetables', 'fruit', 'fruits'],
  travel: ['travel', 'uber', 'ola', 'rapido', 'cab', 'taxi', 'auto', 'rickshaw', 'metro', 'bus', 'train', 'irctc', 'flight', 'petrol', 'diesel', 'fuel', 'parking', 'toll'],
  bills: ['bill', 'bills', 'electricity', 'power', 'water', 'gas', 'recharge', 'jio', 'airtel', 'vi', 'wifi', 'broadband', 'internet', 'rent', 'maintenance', 'utility', 'utilities'],
  shopping: ['shopping', 'amazon', 'flipkart', 'myntra', 'ajio', 'meesho', 'clothes', 'shirt', 'shoes', 'dress', 'mall', 'order'],
  health: ['health', 'medicine', 'med', 'medical', 'pharmacy', 'doctor', 'hospital', 'clinic', 'checkup', 'test', 'gym'],
  entertainment: ['movie', 'cinema', 'netflix', 'spotify', 'hotstar', 'prime', 'game', 'gaming', 'party', 'outing', 'concert'],
  education: ['book', 'books', 'course', 'tuition', 'college', 'school', 'exam', 'fee', 'fees', 'stationery'],
  salary: ['salary', 'paycheck', 'stipend', 'wage', 'wages'],
  freelance: ['freelance', 'client', 'project', 'consulting', 'gig'],
  bonus: ['bonus', 'incentive', 'reward'],
  refund: ['refund', 'cashback', 'reimburse', 'reimbursement', 'return'],
  interest: ['interest', 'dividend'],
};

function toLocalIsoDate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function parseQuickTransaction(
  raw: string,
  accounts: Account[],
  categories: Category[],
  investments: InvestmentRecord[],
  goals: GoalRecord[]
): ParsedQuickTx | null {
  const input = raw.trim();
  if (!input) return null;

  const activeAccounts = accounts.filter((a) => !a.archived);
  if (activeAccounts.length === 0) return null;

  // Support amounts like "180", "₹1,250.50", "2.5k", "+50k", "rs 500"
  const amtMatch = input.match(/[+-]?\s*(?:₹|rs\.?)?\s*(\d[\d,]*(?:\.\d{1,2})?)\s*(k)?\b/i);
  if (!amtMatch) return null;
  const rawNum = amtMatch[1].replace(/,/g, '');
  let amtDec = toDecimal(rawNum);
  if (amtMatch[2]?.toLowerCase() === 'k') {
    amtDec = amtDec.times(1000);
  }
  if (!amtDec.isFinite() || amtDec.lessThanOrEqualTo(0)) return null;

  const lower = input.toLowerCase();
  const hasPlusPrefix = /^\s*\+/.test(input);

  // Extract optional date hint (today / yesterday)
  let parsedDate: string | undefined;
  let dateLabel = '';
  if (/\byesterday\b/.test(lower)) {
    const y = new Date();
    y.setDate(y.getDate() - 1);
    parsedDate = toLocalIsoDate(y);
    dateLabel = ' • Yesterday';
  } else if (/\btoday\b/.test(lower)) {
    parsedDate = toLocalIsoDate(new Date());
  }

  // Detect transfer phrasing: "2000 hdfc to axis", "transfer 500 sbi -> nifty", "1000 sip nifty"
  const isTransfer =
    /\b(transfer|move|send|repay)\b/.test(lower) ||
    /\bto\b/.test(lower) ||
    input.includes('->') ||
    input.includes('→');

  // Strip payment-method phrases like "credit card" before checking income keywords
  // so "180 breakfast credit card" is NEVER misclassified as Income.
  const lowerWithoutCardPhrases = lower.replace(/\b(credit\s*cards?|creditcard|debit\s*cards?)\b/g, ' ');

  const isIncome =
    !isTransfer &&
    (hasPlusPrefix ||
      /\b(salary|income|earned|received|credited|bonus|freelance|refund|cashback|dividend|interest|stipend)\b/.test(
        lowerWithoutCardPhrases
      ));

  const findAccountByText = (text: string) => {
    const t = text.toLowerCase();
    const nonLoan = activeAccounts.filter((a) => a.type !== 'Loan');
    const pool = nonLoan.length > 0 ? nonLoan : activeAccounts;

    // 1. Exact full name match
    const exact = pool.find((a) => t.includes(a.name.toLowerCase()));
    if (exact) return exact;

    // 2. Specific word match (e.g., "hdfc", "axis", "sbi")
    const wordMatch = pool.find((a) => {
      const words = a.name
        .toLowerCase()
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !['bank', 'savings', 'saving', 'account', 'card', 'credit'].includes(w));
      return words.some((w) => t.includes(w));
    });
    if (wordMatch) return wordMatch;

    // 3. Common payment rail aliases
    if (/\b(cc|credit\s*card|card)\b/.test(t)) {
      const card = pool.find((a) => a.type === 'Credit Card');
      if (card) return card;
    }
    if (/\bcash\b/.test(t)) {
      const cash = pool.find((a) => a.type === 'Cash');
      if (cash) return cash;
    }
    if (/\b(upi|gpay|phonepe|paytm|bank)\b/.test(t)) {
      const bank = pool.find((a) => a.type === 'Bank');
      if (bank) return bank;
    }
    return undefined;
  };

  const matchCategory = (txType: 'Income' | 'Expense'): Category | undefined => {
    const typedCats = categories.filter((c) => {
      if (c.type !== txType) return false;
      const n = c.name.toLowerCase();
      return n !== 'goals' && n !== 'investments';
    });

    // 1. Direct category name or first word match
    const direct = typedCats.find((c) => {
      const n = c.name.toLowerCase();
      const words = n.split(/[\s&]+/).filter((w) => w.length >= 3);
      return lower.includes(n) || words.some((w) => lower.includes(w));
    });
    if (direct) return direct;

    // 2. Keyword alias match
    for (const [aliasKey, keywords] of Object.entries(QUICK_CATEGORY_ALIASES)) {
      if (!keywords.some((kw) => new RegExp(`\\b${kw}\\b`).test(lower))) continue;
      const aliasCat = typedCats.find((c) => c.name.toLowerCase().includes(aliasKey));
      if (aliasCat) return aliasCat;
    }
    return undefined;
  };

  const stripMatchedAccountAndRails = (text: string, matched?: Account): string => {
    let s = text
      .replace(amtMatch[0], ' ')
      .replace(/\b(yesterday|today|via|using|from|on|with|by|rs\.?|inr)\b/gi, ' ')
      .replace(/\b(credit\s*cards?|creditcard|debit\s*cards?|cards?|cc|upi|gpay|phonepe|paytm|cash|bank|account)\b/gi, ' ');

    if (matched) {
      const fullEsc = matched.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      s = s.replace(new RegExp(fullEsc, 'gi'), ' ');
      const words = matched.name
        .split(/\s+/)
        .filter((w) => w.length >= 3 && !['bank', 'savings', 'saving', 'account', 'card', 'credit'].includes(w.toLowerCase()));
      for (const w of words) {
        const wEsc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        s = s.replace(new RegExp(`\\b${wEsc}\\b`, 'gi'), ' ');
      }
    }

    const collapsed = s.replace(/\s+/g, ' ').replace(/^[\s\-–—,:•]+|[\s\-–—,:•]+$/g, '').trim();
    if (!collapsed) return '';
    return collapsed.charAt(0).toUpperCase() + collapsed.slice(1);
  };

  const cleanNote = stripMatchedAccountAndRails(input);

  if (isTransfer) {
    const parts = input.split(/\bto\b|->|→/i);
    const leftText = parts[0] ?? input;
    const rightText = parts[1] ?? '';

    const srcAcc =
      findAccountByText(leftText) ??
      activeAccounts.find((a) => a.type === 'Bank') ??
      activeAccounts[0];

    const destAcc = rightText ? findAccountByText(rightText) : undefined;
    const activeInv = investments.filter((i) => i.status !== 'closed');
    const activeGoals = goals.filter((g) => g.status !== 'completed');

    const destInv = rightText
      ? activeInv.find((i) => {
          const n = i.name.toLowerCase();
          const fw = n.split(/\s+/)[0];
          return rightText.toLowerCase().includes(n) || (fw.length >= 3 && rightText.toLowerCase().includes(fw));
        })
      : undefined;
    const destGoal = rightText
      ? activeGoals.find((g) => {
          const n = g.name.toLowerCase();
          const fw = n.split(/\s+/)[0];
          return rightText.toLowerCase().includes(n) || (fw.length >= 3 && rightText.toLowerCase().includes(fw));
        })
      : undefined;

    if (destInv?.id && srcAcc?.id) {
      return {
        type: 'Transfer',
        amount: amtDec.toFixed(2),
        accountId: srcAcc.id,
        investmentId: destInv.id,
        externalDir: 'in',
        date: parsedDate,
        note: `Investment: ${destInv.name}`,
        summary: `Transfer ${formatINR(amtDec)} • ${srcAcc.name} → ${destInv.name}${dateLabel}`,
      };
    }
    if (destGoal?.id && srcAcc?.id) {
      return {
        type: 'Transfer',
        amount: amtDec.toFixed(2),
        accountId: srcAcc.id,
        goalId: destGoal.id,
        externalDir: 'in',
        date: parsedDate,
        note: `Goal Contribution: ${destGoal.name}`,
        summary: `Transfer ${formatINR(amtDec)} • ${srcAcc.name} → ${destGoal.name}${dateLabel}`,
      };
    }
    const targetAcc =
      destAcc && destAcc.id !== srcAcc?.id
        ? destAcc
        : activeAccounts.find((a) => a.id !== srcAcc?.id);

    if (srcAcc?.id && targetAcc?.id) {
      return {
        type: 'Transfer',
        amount: amtDec.toFixed(2),
        accountId: srcAcc.id,
        toAccountId: targetAcc.id,
        date: parsedDate,
        note: cleanNote,
        summary: `Transfer ${formatINR(amtDec)} • ${srcAcc.name} → ${targetAcc.name}${dateLabel}`,
      };
    }
  }

  const txType: 'Income' | 'Expense' = isIncome ? 'Income' : 'Expense';
  const matchedAcc =
    findAccountByText(lower) ??
    activeAccounts.find((a) => a.type === 'Bank') ??
    activeAccounts[0];

  const matchedCat = matchCategory(txType);
  const refinedNote = stripMatchedAccountAndRails(input, matchedAcc);

  return {
    type: txType,
    amount: amtDec.toFixed(2),
    accountId: matchedAcc.id!,
    categoryId: matchedCat?.id,
    date: parsedDate,
    note: refinedNote,
    summary: `${txType} ${formatINR(amtDec)}${matchedCat ? ` • ${matchedCat.name}` : ''} • ${matchedAcc.name}${dateLabel}`,
  };
}
