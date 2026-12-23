import Decimal from 'decimal.js';
import { db, type Account, type Category, type GoalRecord, type TransactionType } from '../db/schema';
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
    | 'entity_lookup'
    | 'budgets_goals'
    | 'loans_emi'
    | 'investments';

  const scores: Record<IntentId, number> = {
    affordability_check: 0,
    health_check: 0,
    period_compare: 0,
    superlative_tx: 0,
    recent_activity: 0,
    alerts_dues: 0,
    card_30: 0,
    net_worth: 0,
    entity_lookup: 0,
    budgets_goals: 0,
    loans_emi: 0,
    investments: 0,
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

  if (/\b(net worth|total balance|credit card owed)\b/.test(q)) {
    scores.net_worth += 3;
  }

  if (slots.matchedAccount || slots.matchedCategory || slots.matchedGoal) {
    scores.entity_lookup += 2;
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
          'Am I in a good state?',
          'Highest income',
          'What did I do today?',
          'Can I afford ₹2,500?',
          'Compare vs last month',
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
      summary: `Tracking ${activeInv.length} active investment${activeInv.length === 1 ? '' : 's'}.`,
      metrics: [
        { label: 'Current Value', value: formatINR(totalCur), tone: 'emerald' },
        { label: 'Total Invested', value: formatINR(totalInv) },
        { label: 'Gain/Loss', value: `${gain.isNegative() ? '-' : '+'}${formatINR(gain.abs())}`, tone: gain.isNegative() ? 'terracotta' : 'emerald' },
      ],
    };
  }

  if (bestIntent === 'budgets_goals') {
    const totalSaved = goals.reduce((s, g) => s.plus(toDecimal(g.savedAmount)), new Decimal(0));
    const totalTarget = goals.reduce((s, g) => s.plus(toDecimal(g.targetAmount)), new Decimal(0));
    return {
      title: 'Budgets & Goals',
      summary: `Tracking ${budgets.length} monthly budgets and ${goals.length} savings goals.`,
      metrics: [
        { label: 'Goals Saved', value: `${formatINR(totalSaved)} / ${formatINR(totalTarget)}`, tone: 'emerald' },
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
