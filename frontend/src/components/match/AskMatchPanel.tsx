'use client';

import { AlertCircle, Send, Sparkles } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { api, ApiClientError } from '@/lib/api';

interface QaMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: 'gemini' | 'fallback';
}

const SUGGESTED_QUESTIONS = [
  'Who is the top scorer?',
  'What is the current run rate?',
  'How many wickets have fallen?',
  'How many extras have been conceded?',
];

export function AskMatchPanel({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [conversation, setConversation] = useState<QaMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: 'Ask anything about the live match — answers are strictly grounded in real stored statistics.',
    },
  ]);

  const submitQuestion = async (rawQuestion: string) => {
    const trimmed = rawQuestion.trim();
    if (trimmed.length < 2 || loading) return;

    setError(null);
    setQuestion('');
    const userMsg: QaMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
    };
    setConversation((prev) => [...prev, userMsg]);
    setLoading(true);

    try {
      const res = await api.askMatch(matchId, trimmed);
      setConversation((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          source: res.source,
        },
      ]);
    } catch (err) {
      setError(
        err instanceof ApiClientError
          ? err.message
          : 'Unable to reach Ask the Match right now. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void submitQuestion(question);
  };

  return (
    <div className="space-y-4">
      {/* Suggested chips */}
      <div className="flex flex-wrap gap-2">
        {SUGGESTED_QUESTIONS.map((q) => (
          <button
            key={q}
            type="button"
            disabled={loading}
            onClick={() => void submitQuestion(q)}
            className="cursor-pointer rounded-full border border-slate-700/80 bg-slate-950/60 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-sky-500/40 hover:bg-sky-500/10 hover:text-sky-200 disabled:opacity-50"
          >
            {q}
          </button>
        ))}
      </div>

      {/* Conversation History */}
      <div className="feed-scroll max-h-[380px] space-y-3 overflow-y-auto rounded-xl border border-slate-800/80 bg-slate-950/50 p-4">
        {conversation.map((item) => (
          <div
            key={item.id}
            className={`flex ${item.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm leading-relaxed ${
                item.role === 'user'
                  ? 'bg-emerald-500/20 text-emerald-100 border border-emerald-500/30'
                  : 'bg-slate-900 text-slate-200 border border-slate-800'
              }`}
            >
              {item.role === 'assistant' && item.source && (
                <div className="mb-1">
                  <Badge variant="sky" className="px-1.5 py-0 text-[10px]">
                    <Sparkles className="h-2.5 w-2.5" aria-hidden="true" />
                    {item.source === 'gemini' ? 'Gemini Grounded' : 'Stats Engine'}
                  </Badge>
                </div>
              )}
              <p>{item.text}</p>
            </div>
          </div>
        ))}
        {loading && (
          <div className="flex justify-start">
            <div className="rounded-2xl border border-slate-800 bg-slate-900 px-4 py-2.5 text-xs text-slate-400">
              Checking match database...
            </div>
          </div>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-center gap-2 rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200"
        >
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Input */}
      <form onSubmit={handleSubmit} className="flex gap-2">
        <label htmlFor="ask-input" className="sr-only">
          Ask a question about this match
        </label>
        <input
          id="ask-input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={300}
          placeholder="Ask about top scorer, run rate, wickets..."
          className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950/80 px-3.5 py-2.5 text-sm text-white placeholder-slate-500 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/30"
        />
        <Button type="submit" disabled={loading || question.trim().length < 2}>
          <Send className="h-4 w-4" aria-hidden="true" />
          Ask
        </Button>
      </form>
    </div>
  );
}
