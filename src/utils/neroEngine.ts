import Decimal from 'decimal.js';
import { db, type Account, type Category, type GoalRecord, type InvestmentRecord, type TransactionType } from '../db/schema';
import { scanAllAlerts } from './alerts';
import { formatINR, toDecimal } from './currency';
import { computeInsightsReport } from './insightsEngine';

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

  const matchedAccount = accounts.find((a) => {
    const words = a.name.toLowerCase().split(/\s+/).filter((w) => w.length >= 3);
    return q.includes(a.name.toLowerCase()) || words.some((w) => q.includes(w));
  });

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
  const [accounts, categories, transactions, budgets, investments, alerts] = await Promise.all([
    db.accounts.toArray(),
    db.categories.toArray(),
    db.transactions.toArray(),
    db.budgets.toArray(),
    db.investments.toArray(),
    scanAllAlerts(),
  ]);

  const report = computeInsightsReport({
    accounts,
    categories,
    transactions,
    budgets,
    investments,
    timeframe: '1M',
  });

  const shortfall = alerts.find((a) => a.id.includes('shortfall'));
  const upcoming = alerts.find((a) => a.tier === 'upcoming' || a.tier === 'critical');

  return {
    safeDailySpend:
      report.projection.safeDailySpend !== null
        ? `${formatINR(report.projection.safeDailySpend)}/day`
        : 'Set budgets',
    nextDueTitle: shortfall?.title ?? upcoming?.title ?? 'All clear',
    nextDueDetail: shortfall?.detail ?? upcoming?.detail ?? 'No urgent bills or EMIs due.',
    hasShortfall: Boolean(shortfall),
    healthScore: report.healthScore,
    healthBand: report.healthBand,
  };
}

export async function askNero(rawQuery: string): Promise<NeroReply> {
  const q = rawQuery.trim().toLowerCase();
  const [accounts, categories, transactions, budgets, goals, investments, alerts] =
    await Promise.all([
      db.accounts.toArray(),
      db.categories.toArray(),
      db.transactions.toArray(),
      db.budgets.toArray(),
      db.goals.toArray(),
      db.investments.toArray(),
      scanAllAlerts(),
    ]);

  const activeAccounts = accounts.filter((a) => !a.archived);
  const catMap = new Map(categories.map((c) => [c.id, c]));
  const slots = extractSlots(q, categories, activeAccounts, goals);

  // Layer 3: Weighted Confidence Scoring Router
  type IntentId =
    | 'affordability_check'
    | 'health_check'
    | 'period_compare'
    | 'superlative_tx'
    | 'recent_activity'
    | 'alerts_dues'
    | 'card_30'
    | 'net_worth'
    | 'accounts_list'
    | 'entity_lookup'
    | 'budgets_goals'
    | 'loans_emi'
    | 'investments'
    | 'greeting';

  const scores: Record<IntentId, number> = {
    affordability_check: 0,
    health_check: 0,
    period_compare: 0,
    superlative_tx: 0,
    recent_activity: 0,
    alerts_dues: 0,
    card_30: 0,
    net_worth: 0,
    accounts_list: 0,
    entity_lookup: 0,
    budgets_goals: 0,
    loans_emi: 0,
    investments: 0,
    greeting: 0,
  };

  if (/\b(afford|safe to spend|can i buy)\b/.test(q)) scores.affordability_check += 3;
  if (slots.amount && q.includes('afford')) scores.affordability_check += 2;

  if (/\b(am i good|good state|doing well|am i okay|how am i doing|overspending|situation|health|score|status)\b/.test(q)) {
    scores.health_check += 3;
  }

  if (/\b(compare|vs|versus|more or less|than last month)\b/.test(q)) {
    scores.period_compare += 3;
  }

  if (slots.superlative && (slots.txType || slots.matchedCategory || /\b(tx|transaction|category)\b/.test(q))) {
    scores.superlative_tx += 3;
  }

  if (/\b(what did i do|recap|summary|history|recent)\b/.test(q)) {
    scores.recent_activity += 3;
  }

  if (/\b(alert|alerts|bill|bills|due|upcoming|shortfall|overdue)\b/.test(q)) {
    scores.alerts_dues += 3;
  }

  if (q.includes('30%') || (q.includes('card') && (q.includes('pay') || q.includes('util')))) {
    scores.card_30 += 4;
  }

  if (/\b(net worth|total balance|overall balance|credit card owed|wealth)\b/.test(q)) {
    scores.net_worth += 4;
  }

  if (
    /\b(account|accounts|bank|banks|balance|balances|wallet|wallets|cash|cards|list accounts|all accounts|my money)\b/.test(q) ||
    q.includes('how much do i have') ||
    q.includes('how much money')
  ) {
    scores.accounts_list += 3;
  }

  if (/^(hi|hello|hey|help|yo|namaste)\b/.test(q.trim())) {
    scores.greeting += 4;
  }

  if (slots.matchedAccount || slots.matchedCategory || slots.matchedGoal) {
    scores.entity_lookup += 4;
  }

  if (/\b(budget|budgets|goal|goals)\b/.test(q)) scores.budgets_goals += 2;
  if (/\b(loan|loans|emi|emis|prepay)\b/.test(q)) scores.loans_emi += 3;
  if (/\b(invest|investments|mutual|fd|epf|sip)\b/.test(q)) scores.investments += 3;

  const ranked = (Object.entries(scores) as [IntentId, number][]).sort((a, b) => b[1] - a[1]);
  const [bestIntent, bestScore] = ranked[0];

  if (bestScore < 2) {
    const smartSuggestions = slots.matchedCategory
      ? [
          `Total ${slots.matchedCategory.name} spend`,
          `Highest ${slots.matchedCategory.name} expense`,
          'Budget & Goals',
        ]
      : [
          'Account list',
          'My balance',
          'Am I in a good state?',
          'Highest income',
          'Can I afford ₹2,500?',
        ];
    return {
      title: 'Ask NERO AI',
      summary: 'I can answer questions about your local accounts, spending, budgets, loans, and investments.',
      suggestions: smartSuggestions,
    };
  }

  // Intent Handlers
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
    };
  }

  if (bestIntent === 'budgets_goals') {
    const activeGoals = goals.filter((g) => g.status !== 'completed');
    const totalSaved = activeGoals.reduce((s, g) => s.plus(toDecimal(g.savedAmount)), new Decimal(0));
    const totalTarget = activeGoals.reduce((s, g) => s.plus(toDecimal(g.targetAmount)), new Decimal(0));
    return {
      title: 'Budgets & Goals',
      summary: `Tracking ${budgets.length} monthly budgets and ${activeGoals.length} active savings goals.`,
      metrics: [
        { label: 'Goals Saved', value: `${formatINR(totalSaved)} / ${formatINR(totalTarget)}`, tone: 'emerald' },
        ...activeGoals.slice(0, 5).map((g) => ({
          label: `${g.icon ? `${g.icon} ` : ''}${g.name}`,
          value: `${formatINR(g.savedAmount)} / ${formatINR(g.targetAmount)}`,
          tone: 'default' as const,
        })),
      ],
    };
  }

  // entity_lookup
  if (slots.matchedAccount) {
    const acc = slots.matchedAccount;
    return {
      title: acc.name,
      summary: `${acc.type}${acc.last4 ? ` ••${acc.last4}` : ''}`,
      metrics: [
        {
          label: acc.type === 'Credit Card' ? 'Amount Owed' : 'Current Balance',
          value: formatINR(acc.balance),
          tone: acc.type === 'Credit Card' ? 'terracotta' : 'emerald',
        },
      ],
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
  note: string;
  summary: string;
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

  const amtMatch = input.match(/[+-]?\s*₹?\s*(\d[\d,]*(?:\.\d{1,2})?)/);
  if (!amtMatch) return null;
  const amount = amtMatch[1].replace(/,/g, '');
  const amtDec = toDecimal(amount);
  if (!amtDec.isFinite() || amtDec.lessThanOrEqualTo(0)) return null;

  const lower = input.toLowerCase();
  const hasPlusPrefix = /^\s*\+/.test(input);

  // Detect transfer phrasing: "2000 hdfc to axis", "transfer 500 sbi -> nifty"
  const isTransfer =
    /\b(transfer|move|send|repay)\b/.test(lower) ||
    /\bto\b/.test(lower) ||
    input.includes('->') ||
    input.includes('→');

  const isIncome =
    !isTransfer &&
    (hasPlusPrefix ||
      /\b(salary|income|earned|received|credit|credited|bonus|freelance|refund|cashback|dividend|interest)\b/.test(
        lower
      ));

  const findAccountByText = (text: string) => {
    const t = text.toLowerCase();
    return activeAccounts.find((a) => {
      const name = a.name.toLowerCase();
      const firstWord = name.split(/\s+/)[0];
      return t.includes(name) || (firstWord.length >= 3 && t.includes(firstWord));
    });
  };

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
        note: `Investment: ${destInv.name}`,
        summary: `Transfer ${formatINR(amtDec)} • ${srcAcc.name} → ${destInv.name}`,
      };
    }
    if (destGoal?.id && srcAcc?.id) {
      return {
        type: 'Transfer',
        amount: amtDec.toFixed(2),
        accountId: srcAcc.id,
        goalId: destGoal.id,
        externalDir: 'in',
        note: `Goal Contribution: ${destGoal.name}`,
        summary: `Transfer ${formatINR(amtDec)} • ${srcAcc.name} → ${destGoal.name}`,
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
        note: input.replace(amtMatch[0], '').trim(),
        summary: `Transfer ${formatINR(amtDec)} • ${srcAcc.name} → ${targetAcc.name}`,
      };
    }
  }

  const txType: 'Income' | 'Expense' = isIncome ? 'Income' : 'Expense';
  const matchedAcc =
    findAccountByText(lower) ??
    activeAccounts.find((a) => a.type === 'Bank') ??
    activeAccounts[0];

  const matchedCat = categories.find((c) => {
    if (c.type !== txType) return false;
    const n = c.name.toLowerCase();
    if (n === 'goals' || n === 'investments') return false;
    const fw = n.split(/\s+/)[0];
    return lower.includes(n) || (fw.length >= 3 && lower.includes(fw));
  });

  const cleanNote = input.replace(amtMatch[0], '').replace(/\s+/g, ' ').trim();

  return {
    type: txType,
    amount: amtDec.toFixed(2),
    accountId: matchedAcc.id!,
    categoryId: matchedCat?.id,
    note: cleanNote,
    summary: `${txType} ${formatINR(amtDec)}${matchedCat ? ` • ${matchedCat.name}` : ''} • ${matchedAcc.name}`,
  };
}
