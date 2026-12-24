import React, { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import { ActivityEntry, COLOR_META } from '../shared/ludo.ts';

interface ChatPanelProps {
  activity: ActivityEntry[];
  onSendMessage: (text: string) => void;
}

export const ChatPanel: React.FC<ChatPanelProps> = ({ activity, onSendMessage }) => {
  const [draft, setDraft] = useState('');
  const [tab, setTab] = useState<'all' | 'chat'>('all');
  const endRef = useRef<HTMLDivElement | null>(null);

  const visibleEntries =
    tab === 'chat' ? activity.filter((a) => a.kind === 'chat') : activity;

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [visibleEntries.length]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = draft.trim();
    if (!cleaned) return;
    onSendMessage(cleaned);
    setDraft('');
  };

  return (
    <div className="bg-[#0b2318]/90 border border-[#fdfaf3]/12 rounded-xl flex flex-col overflow-hidden h-[250px] lg:h-[268px]">
      <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 border-b border-[#fdfaf3]/10 shrink-0">
        <span className="text-sm font-semibold text-[#fdfaf3]">Room Feed</span>
        <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#fdfaf3]/8">
          <button
            type="button"
            onClick={() => setTab('all')}
            className={[
              'px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap',
              tab === 'all'
                ? 'bg-[#fdfaf3]/18 text-[#fdfaf3]'
                : 'text-[#fdfaf3]/60 hover:text-[#fdfaf3]',
            ].join(' ')}
          >
            Activity
          </button>
          <button
            type="button"
            onClick={() => setTab('chat')}
            className={[
              'px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap',
              tab === 'chat'
                ? 'bg-[#fdfaf3]/18 text-[#fdfaf3]'
                : 'text-[#fdfaf3]/60 hover:text-[#fdfaf3]',
            ].join(' ')}
          >
            Chat
          </button>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-3.5 py-2.5 space-y-2 parlor-scroll">
        {visibleEntries.length === 0 ? (
          <p className="text-xs text-[#fdfaf3]/45 py-4 text-center">
            {tab === 'chat' ? 'No messages yet. Say hi to your table!' : 'Room updates will appear here.'}
          </p>
        ) : (
          visibleEntries.map((entry) => {
            const accent = entry.color ? COLOR_META[entry.color].light : undefined;
            if (entry.kind === 'chat') {
              return (
                <div key={entry.id} className="text-xs leading-relaxed">
                  <span className="font-semibold" style={{ color: accent ?? '#e0b85c' }}>
                    {entry.author}:
                  </span>{' '}
                  <span className="text-[#fdfaf3]/92 break-words">{entry.text}</span>
                </div>
              );
            }
            return (
              <div
                key={entry.id}
                className={[
                  'text-xs leading-snug',
                  entry.kind === 'capture'
                    ? 'text-[#ffd0c9] font-medium'
                    : entry.kind === 'home' || entry.kind === 'win'
                      ? 'text-[#f5d57d] font-medium'
                      : 'text-[#fdfaf3]/65',
                ].join(' ')}
              >
                {entry.text}
              </div>
            );
          })
        )}
        <div ref={endRef} />
      </div>

      <form
        onSubmit={handleSubmit}
        className="flex items-center gap-2 px-3 py-2 border-t border-[#fdfaf3]/10 bg-[#071810]/60 shrink-0"
      >
        <input
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={160}
          placeholder="Message friends..."
          className="flex-1 min-w-0 bg-transparent text-xs text-[#fdfaf3] placeholder:text-[#fdfaf3]/40 focus:outline-none py-1"
        />
        <button
          type="submit"
          disabled={!draft.trim()}
          aria-label="Send message"
          className="inline-flex items-center justify-center w-8 h-8 rounded-lg bg-[#fdfaf3]/10 hover:bg-[#c89b3c] hover:text-[#1c1306] text-[#fdfaf3] transition-colors cursor-pointer disabled:opacity-35 disabled:cursor-default shrink-0"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </form>
    </div>
  );
};
