import { useEffect, useRef, useState } from 'react';
import { HelpCircle, Send, Sparkles, Trash2 } from 'lucide-react';
import {
  askNero,
  getNeroDailyBriefing,
  type NeroDailyBriefing,
  type NeroReply,
} from '../utils/neroEngine';
import { FormSheet } from './FormSheet';

interface ChatMessage {
  id: string;
  role: 'user' | 'nero';
  text?: string;
  reply?: NeroReply;
}

const CHAT_STORAGE_KEY = 'mm_nero_chat';

const QUICK_PROMPTS = [
  'Am I in a good state?',
  'Highest income',
  'What did I do today?',
  'Compare vs last month',
  'Can I afford ₹2,500?',
  'Upcoming bills',
  'Budget & Goals',
];

const HELP_GROUPS = [
  {
    title: 'Casual & Health Check',
    examples: ['Am I in a good state?', 'What did I do today?', 'Compare vs last month'],
  },
  {
    title: 'Superlatives & Spending',
    examples: ['Highest income', 'Biggest expense last month', 'Recent transfers'],
  },
  {
    title: 'Balances, Budgets & Goals',
    examples: ['Total net worth', 'Budget & Goals', 'HDFC Savings balance'],
  },
  {
    title: 'Loans, Cards & Investments',
    examples: ['Loan status', 'Investments', 'How much to pay on card to get under 30%'],
  },
  {
    title: 'Affordability & Alerts',
    examples: ['Can I afford ₹2,500?', 'Safe to spend?', 'Upcoming bills'],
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
  const [thinking, setThinking] = useState(false);
  const bottomRef = useRef<HTMLDivElement | null>(null);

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
      <div className="fixed top-0 inset-x-0 z-30 bg-[#FAF8F5]/95 backdrop-blur-md border-b border-[#E8E3DC]/80 px-4 py-2.5">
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
                <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-[#1B4332] text-[#FAF8F5] px-4 py-2.5 text-sm">
                  {m.text}
                </div>
              </div>
            ) : (
              <div key={m.id} className="flex justify-start">
                <div className="w-full max-w-[92%] rounded-2xl rounded-bl-sm bg-[#FFFFFF] border border-[#E8E3DC] p-4 space-y-2.5">
                  <p className="text-sm font-semibold text-[#1C1917]">{m.reply?.title}</p>
                  <p className="text-xs text-[#78716C]">{m.reply?.summary}</p>
                  {m.reply?.metrics && m.reply.metrics.length > 0 && (
                    <div className="divide-y divide-[#E8E3DC] pt-1">
                      {m.reply.metrics.map((met, idx) => (
                        <div
                          key={idx}
                          className="py-2 flex items-center justify-between gap-2 text-xs"
                        >
                          <span className="text-[#78716C]">{met.label}</span>
                          <span
                            className={`font-semibold tabular-nums text-right ${
                              met.tone === 'emerald'
                                ? 'text-[#15803D]'
                                : met.tone === 'terracotta'
                                  ? 'text-[#C2410C]'
                                  : 'text-[#1C1917]'
                            }`}
                          >
                            {met.value}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                  {m.reply?.suggestions && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {m.reply.suggestions.map((s) => (
                        <button
                          key={s}
                          type="button"
                          onClick={() => void sendQuery(s)}
                          className="px-2.5 py-1 rounded-full bg-[#F4F0EA] border border-[#E8E3DC] text-[11px] font-medium text-[#1B4332]"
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
      <div className="fixed bottom-[calc(4rem+env(safe-area-inset-bottom))] inset-x-0 z-30 bg-[#FAF8F5]/95 backdrop-blur-md border-t border-[#E8E3DC] px-4 py-2">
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
        <div className="rounded-xl bg-[#ECFDF5] border border-[#15803D]/20 px-3.5 py-2.5 text-xs text-[#15803D]">
          100% offline &amp; read-only. Tap any example below to run it in chat.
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
      </FormSheet>
    </div>
  );
}
