'use client';

import { AlertCircle, Send, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/Button';
import { api, ApiClientError } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatChatTime } from '@/lib/matchHelpers';
import type { ChatMessage } from '@/lib/types';

export function FanChatPanel({
  matchId,
  messages,
  onMessageSent,
}: {
  matchId: string;
  messages: ChatMessage[];
  onMessageSent: (msg: ChatMessage) => void;
}) {
  const { token, user, isAuthenticated } = useAuth();
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<{
    kind: 'rate_limit' | 'moderation' | 'error';
    message: string;
  } | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, [messages.length]);

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    if (!token) return;
    const trimmed = text.trim();
    if (!trimmed) return;

    setError(null);
    setSending(true);
    try {
      const res = await api.sendChatMessage(matchId, trimmed, token);
      onMessageSent(res.data);
      setText('');
    } catch (err) {
      if (err instanceof ApiClientError) {
        if (err.status === 429) {
          setError({
            kind: 'rate_limit',
            message: err.retryAfterSeconds
              ? `Slow down! Try again in ${err.retryAfterSeconds}s.`
              : err.message,
          });
        } else if (err.status === 422) {
          setError({
            kind: 'moderation',
            message: 'Message blocked by AI moderation. Keep chat respectful!',
          });
        } else {
          setError({ kind: 'error', message: err.message });
        }
      } else {
        setError({ kind: 'error', message: 'Failed to send message. Please try again.' });
      }
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="flex h-[420px] flex-col">
      {/* Messages List */}
      <div className="feed-scroll flex-1 space-y-2.5 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <div className="py-12 text-center text-xs text-slate-400">
            No messages yet. Start the match banter!
          </div>
        ) : (
          messages.map((msg) => {
            const isMine = user?.id === msg.userId;
            return (
              <div
                key={msg.id}
                className={`rounded-xl border p-2.5 text-sm ${
                  isMine
                    ? 'border-emerald-500/30 bg-emerald-500/10'
                    : 'border-slate-800/80 bg-slate-950/50'
                }`}
              >
                <div className="mb-0.5 flex items-baseline justify-between gap-2">
                  <span className="truncate text-xs font-semibold text-emerald-300">
                    {msg.username}
                    {msg.handle && (
                      <span className="ml-1 font-normal text-slate-500">@{msg.handle}</span>
                    )}
                  </span>
                  <span className="shrink-0 text-[10px] tabular-nums text-slate-500">
                    {formatChatTime(msg.timestamp)}
                  </span>
                </div>
                <p className="break-words text-xs leading-relaxed text-slate-200">{msg.text}</p>
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {/* Feedback Banner */}
      {error && (
        <div
          role="alert"
          className={`mt-2 flex items-start gap-2 rounded-xl border p-2.5 text-xs ${
            error.kind === 'moderation'
              ? 'border-rose-500/40 bg-rose-500/10 text-rose-200'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-200'
          }`}
        >
          {error.kind === 'moderation' ? (
            <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>{error.message}</span>
        </div>
      )}

      {/* Input Area */}
      <div className="mt-3 border-t border-slate-800/80 pt-3">
        {isAuthenticated ? (
          <form onSubmit={handleSend} className="flex gap-2">
            <label htmlFor="chat-input" className="sr-only">
              Chat message
            </label>
            <input
              id="chat-input"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={500}
              placeholder="Say something about the match..."
              className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950/80 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
            />
            <Button
              type="submit"
              size="sm"
              disabled={sending || !text.trim()}
              aria-label="Send message"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
            </Button>
          </form>
        ) : (
          <p className="text-center text-xs text-slate-400">
            <Link href="/login" className="font-semibold text-emerald-400 hover:text-emerald-300">
              Sign in
            </Link>{' '}
            to join the live fan chat.
          </p>
        )}
      </div>
    </div>
  );
}
