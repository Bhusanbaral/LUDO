import React, { useEffect, useState } from 'react';
import { COLOR_META, PlayerColor } from '../shared/ludo.ts';

interface DiceProps {
  value: number | null;
  rollId: number;
  canRoll: boolean;
  onRoll: () => void;
  activeColor?: PlayerColor;
  size?: 'sm' | 'md' | 'lg';
}

const PIP_POSITIONS: Record<number, Array<[number, number]>> = {
  1: [[50, 50]],
  2: [
    [28, 28],
    [72, 72],
  ],
  3: [
    [28, 28],
    [50, 50],
    [72, 72],
  ],
  4: [
    [28, 28],
    [72, 28],
    [28, 72],
    [72, 72],
  ],
  5: [
    [28, 28],
    [72, 28],
    [50, 50],
    [28, 72],
    [72, 72],
  ],
  6: [
    [28, 24],
    [72, 24],
    [28, 50],
    [72, 50],
    [28, 76],
    [72, 76],
  ],
};

export const Dice: React.FC<DiceProps> = ({
  value,
  rollId,
  canRoll,
  onRoll,
  activeColor = 'red',
  size = 'md',
}) => {
  const [animating, setAnimating] = useState(false);
  const [displayValue, setDisplayValue] = useState<number>(value ?? 6);

  useEffect(() => {
    if (rollId === 0) return;
    setAnimating(true);
    let step = 0;
    const interval = window.setInterval(() => {
      step += 1;
      setDisplayValue(((rollId + step * 2) % 6) + 1);
      if (step >= 5) {
        window.clearInterval(interval);
        setDisplayValue(value ?? 1);
        setAnimating(false);
      }
    }, 55);
    return () => {
      window.clearInterval(interval);
      setAnimating(false);
    };
  }, [rollId, value]);

  useEffect(() => {
    if (!animating && value !== null) {
      setDisplayValue(value);
    }
  }, [value, animating]);

  const sizeClasses =
    size === 'sm' ? 'w-11 h-11 rounded-[10px]' : size === 'lg' ? 'w-16 h-16 rounded-[14px]' : 'w-14 h-14 rounded-[12px]';

  const meta = COLOR_META[activeColor];
  const pips = PIP_POSITIONS[displayValue] ?? PIP_POSITIONS[6];

  return (
    <button
      type="button"
      onClick={canRoll ? onRoll : undefined}
      disabled={!canRoll}
      aria-label={canRoll ? 'Roll dice' : `Dice showing ${value ?? 'waiting'}`}
      className={[
        'relative shrink-0 inline-flex items-center justify-center transition-transform duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e0b85c] focus-visible:ring-offset-2 focus-visible:ring-offset-[#0e2c1f]',
        sizeClasses,
        canRoll
          ? 'cursor-pointer hover:-translate-y-0.5 active:translate-y-0.5 active:scale-95 shadow-[0_10px_22px_rgba(0,0,0,0.42),inset_0_2px_0_rgba(255,255,255,0.95)]'
          : 'cursor-default opacity-90 shadow-[0_5px_12px_rgba(0,0,0,0.32),inset_0_1px_0_rgba(255,255,255,0.8)]',
        animating ? 'animate-dice-shake' : '',
      ].join(' ')}
      style={{
        background: 'linear-gradient(155deg, #fffdf8 0%, #f1e8d4 100%)',
        border: canRoll ? `2px solid ${meta.ring}` : '1.5px solid #cbb996',
      }}
    >
      <svg viewBox="0 0 100 100" className="w-full h-full">
        {pips.map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r={displayValue === 1 ? 12 : 9.5}
            fill={displayValue === 1 || displayValue === 6 ? meta.dark : '#261a10'}
          />
        ))}
      </svg>
    </button>
  );
};
