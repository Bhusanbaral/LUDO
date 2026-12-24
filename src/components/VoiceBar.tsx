import React from 'react';
import { Mic, MicOff, PhoneCall, PhoneOff, Volume2, VolumeX } from 'lucide-react';
import { COLOR_META, PublicPlayerSeat } from '../shared/ludo.ts';
import type { UseVoiceChatResult } from '../hooks/useVoiceChat.ts';

interface VoiceBarProps {
  voice: UseVoiceChatResult;
  seats: PublicPlayerSeat[];
  mySeatId: string | null;
  compact?: boolean;
}

export const VoiceBar: React.FC<VoiceBarProps> = ({ voice, seats, mySeatId, compact = false }) => {
  const voiceSeats = seats.filter((s) => s.inVoice && !s.isBot);

  return (
    <div className="bg-[#0b2318]/90 border border-[#fdfaf3]/12 rounded-xl p-4">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="text-sm font-semibold text-[#fdfaf3] leading-tight">Voice Chat</h3>
          <p className="text-xs text-[#fdfaf3]/60 mt-0.5 tabular-nums">
            {voice.inVoice
              ? `${voiceSeats.length} connected · Live audio`
              : voiceSeats.length > 0
                ? `${voiceSeats.length} talking in room`
                : 'Ready to join'}
          </p>
        </div>

        {!voice.inVoice ? (
          <button
            type="button"
            onClick={voice.joinVoice}
            disabled={voice.isJoining}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-[#c89b3c] hover:bg-[#d8ad4d] active:scale-[0.98] text-[#1c1306] text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>{voice.isJoining ? 'Joining...' : 'Join Voice'}</span>
          </button>
        ) : (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={voice.toggleMute}
              title={voice.isMuted ? 'Unmute microphone' : 'Mute microphone'}
              aria-label={voice.isMuted ? 'Unmute microphone' : 'Mute microphone'}
              className={[
                'inline-flex items-center justify-center w-9 h-9 rounded-lg transition-colors cursor-pointer',
                voice.isMuted
                  ? 'bg-[#d9382e] text-white hover:bg-[#c02d24]'
                  : 'bg-[#fdfaf3]/12 text-[#fdfaf3] hover:bg-[#fdfaf3]/20',
              ].join(' ')}
            >
              {voice.isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={voice.toggleDeafen}
              title={voice.isDeafened ? 'Unmute speakers' : 'Mute speakers'}
              aria-label={voice.isDeafened ? 'Unmute speakers' : 'Mute speakers'}
              className={[
                'inline-flex items-center justify-center w-9 h-9 rounded-lg transition-colors cursor-pointer',
                voice.isDeafened
                  ? 'bg-[#d9382e]/90 text-white hover:bg-[#c02d24]'
                  : 'bg-[#fdfaf3]/12 text-[#fdfaf3] hover:bg-[#fdfaf3]/20',
              ].join(' ')}
            >
              {voice.isDeafened ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={voice.leaveVoice}
              title="Leave voice chat"
              aria-label="Leave voice chat"
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg bg-[#fdfaf3]/8 text-[#f29d98] hover:bg-[#d9382e] hover:text-white transition-colors cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* Live local microphone input bar */}
      {voice.inVoice && (
        <div className="mt-3 flex items-center gap-2.5">
          <span className="text-[11px] font-medium text-[#fdfaf3]/65 shrink-0 w-10">
            {voice.isMuted ? 'Muted' : 'Mic'}
          </span>
          <div className="flex-1 h-1.5 rounded-full bg-[#fdfaf3]/10 overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-75"
              style={{
                width: `${voice.isMuted ? 0 : Math.max(4, Math.round(voice.localLevel * 100))}%`,
                backgroundColor: voice.localLevel > 0.16 ? '#44b87e' : '#c89b3c',
              }}
            />
          </div>
        </div>
      )}

      {/* Microphone / connection error fallback */}
      {voice.error && (
        <div className="mt-3 rounded-lg bg-[#d9382e]/15 border border-[#d9382e]/35 px-3 py-2 text-xs text-[#ffd7d4] flex items-center justify-between gap-2">
          <span>{voice.error}</span>
          <button
            type="button"
            onClick={voice.joinVoice}
            className="text-xs font-semibold underline underline-offset-2 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {/* Connected participants list */}
      {!compact && voiceSeats.length > 0 && (
        <div className="mt-3 pt-3 border-t border-[#fdfaf3]/10 space-y-2">
          {voiceSeats.map((seat) => {
            const isMe = seat.id === mySeatId;
            const speaking = Boolean(voice.speakingSeatIds[seat.id]) && !seat.isMuted;
            const peerMutedByMe = Boolean(voice.mutedPeerSeatIds[seat.id]);
            const connState = seat.socketId ? voice.peerConnectionStates[seat.socketId] : undefined;

            return (
              <div
                key={seat.id}
                className="flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{
                      backgroundColor: COLOR_META[seat.color].primary,
                      boxShadow: speaking ? `0 0 0 3px ${COLOR_META[seat.color].ring}88` : undefined,
                    }}
                  />
                  <span className="text-[#fdfaf3] truncate font-medium">
                    {seat.name}
                    {isMe ? ' (You)' : ''}
                  </span>
                  {speaking && (
                    <span className="inline-flex items-end gap-[2px] h-3 shrink-0" aria-label="Speaking">
                      <span className="w-[2px] h-full bg-[#44b87e] animate-voice-bar" />
                      <span className="w-[2px] h-full bg-[#44b87e] animate-voice-bar" style={{ animationDelay: '150ms' }} />
                      <span className="w-[2px] h-full bg-[#44b87e] animate-voice-bar" style={{ animationDelay: '300ms' }} />
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0 text-[#fdfaf3]/55">
                  {!isMe && connState === 'connecting' && <span>Connecting</span>}
                  {seat.isMuted ? (
                    <MicOff className="w-3.5 h-3.5 text-[#f29d98]" />
                  ) : !isMe && voice.inVoice ? (
                    <button
                      type="button"
                      onClick={() => voice.togglePeerMute(seat.id)}
                      title={peerMutedByMe ? 'Unmute player' : 'Mute player'}
                      aria-label={peerMutedByMe ? `Unmute ${seat.name}` : `Mute ${seat.name}`}
                      className="p-1 rounded hover:bg-[#fdfaf3]/10 text-[#fdfaf3]/70 hover:text-white cursor-pointer"
                    >
                      {peerMutedByMe ? (
                        <VolumeX className="w-3.5 h-3.5 text-[#f29d98]" />
                      ) : (
                        <Volume2 className="w-3.5 h-3.5" />
                      )}
                    </button>
                  ) : (
                    <Mic className="w-3.5 h-3.5 text-[#7fe0ad]" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
