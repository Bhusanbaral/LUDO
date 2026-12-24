import React from 'react';
import { X } from 'lucide-react';

interface RulesModalProps {
  open: boolean;
  onClose: () => void;
}

export const RulesModal: React.FC<RulesModalProps> = ({ open, onClose }) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/65 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-title"
    >
      <div
        className="w-full max-w-lg rounded-2xl bg-[#0e2a1e] border border-[#fdfaf3]/16 shadow-[0_24px_70px_rgba(0,0,0,0.65)] p-6 text-[#fdfaf3]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-[#fdfaf3]/12">
          <div>
            <h2 id="rules-title" className="font-display text-2xl font-semibold leading-tight">
              How to Play
            </h2>
            <p className="text-xs text-[#fdfaf3]/65 mt-1">Classic 4-color Ludo rules & voice setup</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close rules"
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg hover:bg-[#fdfaf3]/10 text-[#fdfaf3]/80 hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 space-y-3.5 text-sm text-[#fdfaf3]/85 leading-relaxed">
          <div>
            <h3 className="font-semibold text-[#e0b85c] text-sm mb-1">
              01. Leaving Home Base
            </h3>
            <p>
              Roll a <strong>6</strong> to bring a piece out of your yard onto your colored start square. Every roll of 6 also earns a bonus roll (three consecutive 6s pass the turn when enabled by the host).
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-[#e0b85c] text-sm mb-1">
              02. Capturing & Safe Stars
            </h3>
            <p>
              Land on an opponent&apos;s piece on any unmarked square to send it back to their yard and earn a bonus turn. Colored start squares and <strong>star squares</strong> are safe zones where pieces cannot be captured.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-[#e0b85c] text-sm mb-1">
              03. Reaching the Center
            </h3>
            <p>
              Travel one full lap clockwise and turn into your matching home lane. You need an <strong>exact roll</strong> to land inside the center triangle. Bring all 4 pieces home first to win.
            </p>
          </div>
          <div>
            <h3 className="font-semibold text-[#e0b85c] text-sm mb-1">
              04. Voice Chat
            </h3>
            <p>
              Click <strong>Join Voice</strong> in the room lounge or during a match to speak directly with friends over real-time audio. Allow microphone access when prompted, and use mute/deafen controls anytime.
            </p>
          </div>
        </div>

        <div className="mt-6 flex justify-end">
          <button
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-lg bg-[#c89b3c] hover:bg-[#d8ad4d] text-[#1c1306] text-sm font-semibold transition-colors cursor-pointer"
          >
            Got it
          </button>
        </div>
      </div>
    </div>
  );
};
