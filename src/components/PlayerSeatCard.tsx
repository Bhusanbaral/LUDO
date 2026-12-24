import React from 'react';
import { Crown, Mic, MicOff } from 'lucide-react';
import { COLOR_META, HOME_STEP, PublicPlayerSeat } from '../shared/ludo.ts';

interface PlayerSeatCardProps {
  seat: PublicPlayerSeat;
  isCurrentTurn: boolean;
  isMe: boolean;
  isSpeaking: boolean;
  turnPhase: 'rolling' | 'moving';
}

export const PlayerSeatCard: React.FC<PlayerSeatCardProps> = ({
  seat,
  isCurrentTurn,
  isMe,
  isSpeaking,
  turnPhase,
}) => {
  const meta = COLOR_META[seat.color];
  const homeCount = seat.tokens.filter((t) => t === HOME_STEP).length;

  const subtitle = isCurrentTurn
    ? seat.isBot
      ? turnPhase === 'rolling'
        ? 'Rolling...'
        : 'Moving...'
      : turnPhase === 'rolling'
        ? isMe
          ? 'Your turn to roll'
          : 'Rolling dice'
        : isMe
          ? 'Pick a piece to move'
          : 'Choosing move'
    : seat.finishedRank !== null
      ? `Finished #${seat.finishedRank}`
      : !seat.connected
        ? 'Reconnecting...'
        : `${homeCount}/4 home`;

  return (
    <div
      className="rounded-xl px-3.5 py-3 transition-all duration-150 bg-[#0b2318]/88 border"
      style={{
        borderColor: isCurrentTurn
          ? meta.ring
          : isSpeaking
            ? '#44b87e'
            : 'rgba(253, 250, 243, 0.12)',
        boxShadow: isCurrentTurn
          ? `0 0 0 1px ${meta.ring}55, 0 10px 24px rgba(0,0,0,0.34)`
          : isSpeaking
            ? '0 0 0 2px rgba(68,184,126,0.32)'
            : '0 4px 12px rgba(0,0,0,0.2)',
      }}
    >
      <div className="flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Enamel color token badge */}
          <div
            className="w-9 h-9 rounded-full shrink-0 flex items-center justify-center shadow-[inset_0_2px_4px_rgba(255,255,255,0.35),0_3px_8px_rgba(0,0,0,0.38)] border-2 border-[#fdfaf3]/90"
            style={{
              background: `radial-gradient(circle at 35% 30%, ${meta.light}, ${meta.primary} 60%, ${meta.dark})`,
            }}
          >
            {seat.finishedRank === 1 ? (
              <Crown className="w-4 h-4 text-[#fff8dc]" />
            ) : (
              <span className="text-xs font-bold tabular-nums" style={{ color: meta.textOnPrimary }}>
                {homeCount}
              </span>
            )}
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold text-[#fdfaf3] truncate">{seat.name}</span>
              {isMe && (
                <span className="text-[11px] text-[#e0b85c] font-medium shrink-0">You</span>
              )}
            </div>
            <div className="flex items-center gap-1.5 text-xs text-[#fdfaf3]/65">
              <span className="truncate">{subtitle}</span>
              <span aria-hidden="true">·</span>
              <span className="shrink-0 tabular-nums">{homeCount}/4</span>
            </div>
          </div>
        </div>

        {/* Voice state icon */}
        <div className="shrink-0 flex items-center gap-1.5">
          {seat.inVoice && !seat.isBot && (
            <div
              className="flex items-center justify-center w-7 h-7 rounded-lg"
              style={{
                backgroundColor: seat.isMuted
                  ? 'rgba(217,56,46,0.18)'
                  : isSpeaking
                    ? 'rgba(68,184,126,0.28)'
                    : 'rgba(253,250,243,0.08)',
              }}
              title={seat.isMuted ? 'Muted in voice' : isSpeaking ? 'Speaking' : 'In voice chat'}
            >
              {seat.isMuted ? (
                <MicOff className="w-3.5 h-3.5 text-[#f29d98]" />
              ) : isSpeaking ? (
                <span className="inline-flex items-end gap-[2px] h-3">
                  <span className="w-[2px] h-full bg-[#44b87e] animate-voice-bar" />
                  <span className="w-[2px] h-full bg-[#44b87e] animate-voice-bar" style={{ animationDelay: '120ms' }} />
                  <span className="w-[2px] h-full bg-[#44b87e] animate-voice-bar" style={{ animationDelay: '240ms' }} />
                </span>
              ) : (
                <Mic className="w-3.5 h-3.5 text-[#fdfaf3]/75" />
              )}
            </div>
          )}
        </div>
      </div>

      {/* Subtle 4-dot token progress bar */}
      <div className="mt-2.5 flex items-center justify-between gap-2 text-[11px] text-[#fdfaf3]/55">
        <div className="flex items-center gap-1.5">
          {seat.tokens.map((steps, i) => (
            <span
              key={i}
              className="w-2.5 h-2.5 rounded-full border border-[#fdfaf3]/30"
              style={{
                backgroundColor:
                  steps === HOME_STEP
                    ? '#e0b85c'
                    : steps >= 0
                      ? meta.primary
                      : 'transparent',
              }}
              title={
                steps === HOME_STEP
                  ? `Piece ${i + 1}: Home`
                  : steps >= 0
                    ? `Piece ${i + 1}: On board`
                    : `Piece ${i + 1}: In yard`
              }
            />
          ))}
        </div>
        <span className="tabular-nums">
          {seat.captures > 0 ? `${seat.captures} captures` : `${seat.sixesRolled} sixes`}
        </span>
      </div>
    </div>
  );
};
