// src/components/AiWaiterSheet.tsx
import { useEffect, useRef, useState } from 'react';
import { BellRing, Loader2, Send, Sparkles, X } from 'lucide-react';
import { getCopy } from '../utils/i18n';
import type { AppLang, ChatMessage } from '../shared/types';

interface AiWaiterSheetProps {
  isOpen: boolean;
  tableNumber: number;
  lang: AppLang;
  onClose: () => void;
  onCallWaiter: () => void;
}

export function AiWaiterSheet({
  isOpen,
  tableNumber,
  lang,
  onClose,
  onCallWaiter,
}: AiWaiterSheetProps) {
  const copy = getCopy(lang);
  const [messages, setMessages] = useState<ChatMessage[]>(() => [
    {
      id: 'welcome',
      role: 'assistant',
      content: copy.aiWelcome(tableNumber),
      timestamp: new Date().toISOString(),
    },
  ]);
  const [input, setInput] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  // Keep welcome message synced with language when no user messages have been sent yet
  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].id === 'welcome') {
        return [{ ...prev[0], content: getCopy(lang).aiWelcome(tableNumber) }];
      }
      return prev;
    });
  }, [lang, tableNumber]);

  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [isOpen, messages, isSending]);

  if (!isOpen) return null;

  async function submitQuestion(text: string) {
    const trimmed = text.trim();
    if (!trimmed || isSending) return;

    setError(null);
    const userMsg: ChatMessage = {
      id: `user_${Date.now()}`,
      role: 'user',
      content: trimmed,
      timestamp: new Date().toISOString(),
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setIsSending(true);

    try {
      const res = await fetch('/api/ai/waiter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          question: trimmed,
          tableNumber,
          lang,
          history: messages
            .filter((m) => m.id !== 'welcome')
            .map((m) => ({ role: m.role, content: m.content })),
        }),
      });

      const data = (await res.json()) as { reply?: string; error?: string };
      if (!res.ok || !data.reply) {
        setError(data.error ?? 'The AI Waiter could not respond right now.');
        return;
      }

      const assistantMsg: ChatMessage = {
        id: `ai_${Date.now()}`,
        role: 'assistant',
        content: data.reply,
        timestamp: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, assistantMsg]);
    } catch {
      setError('Connection error reaching the AI Waiter. Please retry or summon a server.');
    } finally {
      setIsSending(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={copy.aiTitle}
    >
      <div className="flex h-[84vh] sm:h-[640px] w-full sm:max-w-lg flex-col rounded-t-3xl sm:rounded-2xl bg-[#0F172A] border border-white/10 shadow-2xl overflow-hidden">
        <div className="flex justify-center pt-2.5 sm:hidden">
          <div className="h-1 w-10 rounded-full bg-white/20" />
        </div>

        <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
          <div className="flex items-center gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#D4AF37]/15 text-[#D4AF37]">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-xl font-semibold text-[#F8FAFC] leading-tight">
                {copy.aiTitle}
              </h2>
              <p className="text-xs text-[#94A3B8] truncate">
                Table {tableNumber} · {copy.aiSub}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close AI Waiter"
            className="flex h-11 w-11 items-center justify-center rounded-xl text-[#94A3B8] hover:bg-white/5 hover:text-[#F8FAFC] transition-colors"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-[#D4AF37] text-[#0B1120] font-medium'
                    : 'bg-[#162036] text-[#F8FAFC] border border-white/[0.07]'
                }`}
              >
                {msg.content}
              </div>
            </div>
          ))}

          {isSending && (
            <div className="flex justify-start">
              <div className="flex items-center gap-2.5 rounded-2xl bg-[#162036] border border-white/[0.07] px-4 py-3 text-sm text-[#94A3B8]">
                <Loader2 className="h-4 w-4 animate-spin text-[#D4AF37]" />
                <span>{copy.aiThinking}</span>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-xl bg-red-950/60 border border-red-500/30 p-3.5 text-sm text-red-200 space-y-2.5">
              <p>{error}</p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onCallWaiter();
                }}
                className="inline-flex items-center gap-2 text-xs font-medium text-[#D4AF37] hover:underline"
              >
                <BellRing className="h-3.5 w-3.5" />
                <span>{copy.aiCallHuman}</span>
              </button>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>

        {messages.length <= 2 && (
          <div className="px-5 pb-2 flex gap-2 overflow-x-auto">
            {copy.aiSuggestions.map((q) => (
              <button
                key={q}
                type="button"
                disabled={isSending}
                onClick={() => void submitQuestion(q)}
                className="shrink-0 rounded-lg bg-[#162036] border border-white/10 px-3 py-2 text-xs text-[#E2E8F0] hover:border-[#D4AF37]/50 hover:text-[#D4AF37] transition-colors whitespace-nowrap"
              >
                {q}
              </button>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void submitQuestion(input);
          }}
          className="flex items-center gap-2 border-t border-white/[0.08] bg-[#0B1120] px-4 py-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={copy.aiPlaceholder}
            maxLength={400}
            className="h-11 flex-1 rounded-xl bg-[#131C31] border border-white/10 px-4 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-[#D4AF37] focus:outline-none"
          />
          <button
            type="submit"
            disabled={isSending || input.trim().length < 2}
            aria-label="Send question"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#D4AF37] text-[#0B1120] hover:bg-[#E5C158] disabled:opacity-40 transition-colors"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
