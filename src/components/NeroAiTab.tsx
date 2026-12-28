import { useEffect, useRef, useState } from 'react';
import { Check, Copy, HelpCircle, Send, Sparkles, Trash2 } from 'lucide-react';
import {
  askNero,
  getNeroDailyBriefing,
  type NeroDailyBriefing,
  type NeroReply,
} from '../utils/neroEngine';
import { FormSheet } from './FormSheet';
import { hapticTap } from '../utils/haptics';

interface ChatMessage {
  id: string;
  role: 'user' | 'nero';
  text?: string;
  reply?: NeroReply;
}

const CHAT_STORAGE_KEY = 'mm_nero_chat';

const QUICK_PROMPTS = [
  'Safe today',
  'Am I in a good state?',
  'Upcoming bills',
  'Loan status',
  'Highest income',
  'Compare vs last month',
  'Budget & Goals',
];

const HELP_GROUPS = [
  {
    title: 'Balances, Banks & Cards',
    examples: ['Account list', 'Banks', 'Credit cards', 'HDFC', 'Total net worth'],
  },
  {
    title: 'Casual & Health Check',
    examples: ['Am I in a good state?', 'What did I do today?', 'Compare vs last month'],
  },
  {
    title: 'Spending, Income & Superlatives',
    examples: ['Highest income', 'Biggest expense last month', 'Recent transfers', 'Income & expense'],
  },
  {
    title: 'Budgets, Goals, Lent & Recurring',
    examples: ['Budget & Goals', 'Lent & borrowed', 'Recurring bills'],
  },
  {
    title: 'Loans, Investments & Card Utilization',
    examples: ['Loan status', 'Investments', 'How much to pay on card to get under 30%'],
  },
  {
    title: 'Affordability, Alerts & Quick Math',
    examples: ['Safe today', 'Can I afford ₹2,500?', 'Can I afford a laptop?', 'Upcoming bills', '50+89'],
  },
];

const QUICK_ADD_GROUPS = [
  {
    title: 'Expenses',
    desc: 'Auto-detects category (food, travel, bills, shopping, health...) & account (upi, card, cash, or bank name).',
    examples: ['180 lunch upi', '450 uber card', '2.5k groceries hdfc yesterday', '60 chai cash'],
  },
  {
    title: 'Income',
    desc: 'Use "+" or words like salary, bonus, freelance, refund, cashback, dividend.',
    examples: ['+50000 salary hdfc', '2500 freelance upi', '300 cashback card'],
  },
  {
    title: 'Transfers, Goals & Investments',
    desc: 'Use "to" or "->" between accounts, credit cards, goals, or mutual funds.',
    examples: ['5000 hdfc to axis', '2000 sbi -> nifty', '3k hdfc to vacation'],
  },
];

export function NeroAiTab() {
  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const raw = localStorage.getItem(CHAT_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });
  const [input, setInput] = useState('');
  const [briefing, setBriefing] = useState<NeroDailyBriefing | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [helpTab, setHelpTab] = useState<'chat' | 'quick'>('chat');
  const [copiedEx, setCopiedEx] = useState<string | null>(null);
  const [thinking, setThinking] = useState(false);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onKb = (e: Event) => {
      setKeyboardOpen(Boolean((e as CustomEvent<boolean>).detail));
    };
    window.addEventListener('mm-keyboard-open', onKb);
    return () => window.removeEventListener('mm-keyboard-open', onKb);
  }, []);

  useEffect(() => {
    void getNeroDailyBriefing().then(setBriefing);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CHAT_STORAGE_KEY, JSON.stringify(messages.slice(-30)));
    } catch {
      // ignore
    }
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendQuery = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || thinking) return;
    hapticTap();
    setInput('');
    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setMessages((prev) => [...prev, userMsg]);
    setThinking(true);
    try {
      const reply = await askNero(trimmed);
      setMessages((prev) => [
        ...prev,
        { id: `n-${Date.now()}`, role: 'nero', reply },
      ]);
    } finally {
      setThinking(false);
    }
  };

  const clearChat = () => {
    setMessages([]);
    localStorage.removeItem(CHAT_STORAGE_KEY);
  };

  return (
    <div className="flex flex-col pt-14 pb-44 space-y-3">
      {/* Fixed Top Header */}
      <div className="fixed top-0 inset-x-0 z-30 bg-[#FAF8F5]/95 backdrop-blur-md border-b border-[#E8E3DC]/80 px-2.5 sm:px-4 py-2.5">
        <div className="mx-auto max-w-lg flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#1B4332] text-[#FAF8F5] flex items-center justify-center">
              <Sparkles size={16} />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#1C1917] leading-tight">NERO AI</h1>
              <p className="text-[11px] text-[#78716C]">100% offline • Read-only assistant</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={clearChat}
                className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-xl text-[#78716C] hover:text-[#C2410C] active:scale-[0.98]"
                aria-label="Clear chat"
              >
                <Trash2 size={17} />
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowHelp(true)}
              className="min-w-[44px] min-h-[44px] -mr-2 flex items-center justify-center rounded-xl text-[#78716C] hover:text-[#1C1917] active:scale-[0.98]"
              aria-label="How to use NERO AI"
            >
              <HelpCircle size={20} />
            </button>
          </div>
        </div>
      </div>

      {/* Daily Briefing Header Card */}
      {briefing && (
        <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-3.5 space-y-2.5">
          <div className="grid grid-cols-2 gap-2.5 text-xs">
            <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] p-2.5">
              <p className="text-[11px] text-[#78716C]">Safe Daily Spend</p>
              <p className="text-sm font-bold text-[#1B4332] tabular-nums mt-0.5">
                {briefing.safeDailySpend}
              </p>
            </div>
            <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] p-2.5">
              <p className="text-[11px] text-[#78716C]">Health Score</p>
              <p className="text-sm font-bold text-[#1C1917] tabular-nums mt-0.5">
                {briefing.healthScore}/100 • {briefing.healthBand}
              </p>
            </div>
          </div>
          <div
            className={`rounded-xl px-3 py-2 text-xs border ${
              briefing.hasShortfall
                ? 'bg-[#FFF7ED] border-[#C2410C]/20 text-[#C2410C]'
                : 'bg-[#F4F0EA] border-[#E8E3DC] text-[#1C1917]'
            }`}
          >
            <span className="font-semibold">{briefing.nextDueTitle}:</span>{' '}
            <span className="text-[#78716C]">{briefing.nextDueDetail}</span>
          </div>
        </div>
      )}

      {/* Chat Messages or Empty-State Starter Grid */}
      <div className="flex-1 space-y-3">
        {messages.length === 0 ? (
          <div className="rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3">
            <p className="text-xs font-semibold text-[#1C1917]">Try asking NERO</p>
            <div className="grid grid-cols-2 gap-2">
              {QUICK_PROMPTS.slice(0, 6).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => void sendQuery(p)}
                  className="text-left p-3 rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] text-xs font-medium text-[#1C1917] hover:bg-[#F4F0EA] active:scale-[0.98] transition-transform"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((m) =>
            m.role === 'user' ? (
              <div key={m.id} className="flex justify-end">
                <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-[#1B4332] text-[#FAF8F5] px-4 py-2.5 text-sm break-words overflow-hidden">
                  {m.text}
                </div>
              </div>
            ) : (
              <div key={m.id} className="flex justify-start">
                <div className="w-full max-w-[94%] rounded-2xl rounded-bl-sm bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-3 overflow-hidden">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <div className="w-7 h-7 rounded-xl bg-[#ECFDF5] border border-[#15803D]/20 flex items-center justify-center shrink-0 mt-0.5">
                      <Sparkles size={14} className="text-[#1B4332]" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[#1C1917] leading-snug break-words">
                        {m.reply?.title}
                      </p>
                      <p className="text-xs text-[#78716C] mt-0.5 leading-relaxed break-words">
                        {m.reply?.summary}
                      </p>
                    </div>
                  </div>
                  {m.reply?.metrics && m.reply.metrics.length > 0 && (
                    <div className="rounded-xl bg-[#FAF8F5] border border-[#E8E3DC] divide-y divide-[#E8E3DC] px-3 overflow-hidden">
                      {m.reply.metrics.map((met, idx) => {
                        const isLongValue = met.value.length > 26;
                        const toneClass =
                          met.tone === 'emerald'
                            ? 'text-[#15803D]'
                            : met.tone === 'terracotta'
                              ? 'text-[#C2410C]'
                              : 'text-[#1C1917]';
                        if (isLongValue) {
                          return (
                            <div key={idx} className="py-2.5 space-y-0.5 text-xs">
                              <p className={`font-semibold break-words ${toneClass}`}>
                                {met.label}
                              </p>
                              <p className="text-[#78716C] leading-relaxed break-words">
                                {met.value}
                              </p>
                            </div>
                          );
                        }
                        return (
                          <div
                            key={idx}
                            className="py-2.5 flex items-start justify-between gap-3 text-xs min-w-0"
                          >
                            <span className="text-[#78716C] min-w-0 flex-1 break-words leading-snug">
                              {met.label}
                            </span>
                            <span
                              className={`font-semibold tabular-nums text-right shrink-0 ${toneClass}`}
                            >
                              {met.value}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}
                  {m.reply?.suggestions && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {m.reply.suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => void sendQuery(s)}
                          className="px-3 py-1 rounded-full bg-[#F4F0EA] border border-[#E8E3DC] text-[11px] font-medium text-[#1B4332] hover:bg-[#ECFDF5] hover:border-[#15803D]/25 active:scale-[0.98] transition"
                        >
                          {s}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )
          )
        )}
        <div ref={bottomRef} />
      </div>

      {/* Fixed Bottom Quick-Tap Prompt Chips + Input Bar */}
      <div
        className={`fixed inset-x-0 z-30 bg-[#FAF8F5]/95 backdrop-blur-md border-t border-[#E8E3DC] px-2.5 sm:px-4 py-2 ${
          keyboardOpen ? 'bottom-0' : 'bottom-[calc(68px+env(safe-area-inset-bottom))]'
        }`}
      >
        <div className="mx-auto max-w-lg space-y-2">
          <div className="flex items-center gap-1.5 overflow-x-auto snap-x snap-mandatory touch-pan-x no-scrollbar">
            {QUICK_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => void sendQuery(p)}
                className="shrink-0 snap-start px-3 py-1.5 rounded-full bg-[#F4F0EA] border border-[#E8E3DC] text-xs font-medium text-[#1C1917] active:scale-[0.98]"
              >
                {p}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendQuery(input);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              placeholder="Ask NERO about balances, budgets, loans..."
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-[#FFFFFF] border border-[#E8E3DC] text-sm text-[#1C1917] placeholder:text-[#78716C] focus:outline-none focus:border-[#1B4332]"
            />
            <button
              type="submit"
              disabled={!input.trim() || thinking}
              className="min-w-[44px] min-h-[44px] shrink-0 rounded-2xl bg-[#1B4332] disabled:opacity-40 text-[#FAF8F5] flex items-center justify-center active:scale-[0.98] transition-transform"
              aria-label="Send"
            >
              <Send size={18} />
            </button>
          </form>
        </div>
      </div>

      {/* How to Use Cheatsheet FormSheet */}
      <FormSheet
        isOpen={showHelp}
        title="How to Use NERO AI"
        submitLabel="Done"
        onClose={() => setShowHelp(false)}
        onSubmit={(e) => {
          e.preventDefault();
          setShowHelp(false);
        }}
      >
        {/* Mode Switcher: Chat NERO | Quick Add */}
        <div className="grid grid-cols-2 p-1 rounded-full bg-[#F4F0EA] border border-[#E8E3DC]">
          <button
            type="button"
            onClick={() => setHelpTab('chat')}
            className={`py-2 rounded-full text-xs font-semibold transition-all ${
              helpTab === 'chat'
                ? 'bg-[#1B4332] text-[#FAF8F5]'
                : 'text-[#78716C] hover:text-[#1C1917]'
            }`}
          >
            Chat NERO
          </button>
          <button
            type="button"
            onClick={() => setHelpTab('quick')}
            className={`py-2 rounded-full text-xs font-semibold transition-all ${
              helpTab === 'quick'
                ? 'bg-[#1B4332] text-[#FAF8F5]'
                : 'text-[#78716C] hover:text-[#1C1917]'
            }`}
          >
            Quick Add (Home)
          </button>
        </div>

        {helpTab === 'chat' ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-[#ECFDF5] border border-[#15803D]/20 px-3.5 py-2.5 text-xs text-[#15803D]">
              100% offline &amp; read-only. Tap any example below to run it immediately in chat.
            </div>
            <div className="space-y-2.5">
              {HELP_GROUPS.map((grp) => (
                <div
                  key={grp.title}
                  className="rounded-2xl bg-[#FAF8F5] border border-[#E8E3DC] p-3 space-y-2"
                >
                  <p className="text-xs font-semibold text-[#1C1917]">{grp.title}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {grp.examples.map((ex) => (
                      <button
                        key={ex}
                        type="button"
                        onClick={() => {
                          setShowHelp(false);
                          void sendQuery(ex);
                        }}
                        className="px-3 py-1.5 rounded-full bg-[#FFFFFF] border border-[#E8E3DC] text-xs font-medium text-[#1B4332] hover:bg-[#F4F0EA] active:scale-[0.98] transition-transform"
                      >
                        {ex}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="rounded-xl bg-[#F4F0EA] border border-[#E8E3DC] px-3.5 py-2.5 text-xs text-[#1C1917] leading-relaxed">
              Use the <span className="font-semibold text-[#1B4332]">Quick Add bar on Home</span> to log transactions in one line. Supports <span className="font-semibold">k</span> shorthand (<span className="tabular-nums">2.5k</span>), <span className="font-semibold">yesterday</span>, smart categories, and account aliases (<span className="font-semibold">upi, card, cash</span>).
            </div>
            <div className="space-y-2.5">
              {QUICK_ADD_GROUPS.map((grp) => (
                <div
                  key={grp.title}
                  className="rounded-2xl bg-[#FAF8F5] border border-[#E8E3DC] p-3 space-y-2"
                >
                  <div>
                    <p className="text-xs font-semibold text-[#1C1917]">{grp.title}</p>
                    <p className="text-[11px] text-[#78716C] mt-0.5 leading-snug">{grp.desc}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {grp.examples.map((ex) => {
                      const isCopied = copiedEx === ex;
                      return (
                        <button
                          key={ex}
                          type="button"
                          onClick={() => {
                            try {
                              void navigator.clipboard?.writeText(ex);
                            } catch {
                              // ignore
                            }
                            setCopiedEx(ex);
                            window.setTimeout(() => setCopiedEx(null), 1500);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#FFFFFF] border border-[#E8E3DC] text-xs font-medium text-[#1B4332] hover:bg-[#ECFDF5] active:scale-[0.98] transition-transform"
                        >
                          <span>{ex}</span>
                          {isCopied ? <Check size={12} /> : <Copy size={11} className="opacity-60" />}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
            <p className="text-[11px] text-[#78716C] px-1">
              Tip: Tap any Quick Add chip to copy it, then paste into the Home Quick Add bar.
            </p>
          </div>
        )}
      </FormSheet>
    </div>
  );
}
