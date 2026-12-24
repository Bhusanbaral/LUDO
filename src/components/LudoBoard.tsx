import React, { useMemo } from 'react';
import {
  COLOR_META,
  HOME_LANE_COORDS,
  OUTER_TRACK,
  PLAYER_COLORS,
  PublicPlayerSeat,
  PlayerColor,
  STAR_SAFE_INDICES,
  START_INDICES,
  YARD_TOKEN_COORDS,
  getTokenCenterCoord,
} from '../shared/ludo.ts';

interface LudoBoardProps {
  seats: PublicPlayerSeat[];
  currentTurnSeatId: string | null;
  mySeatId: string | null;
  movableTokenIndices: number[];
  phase: 'rolling' | 'moving';
  onMoveToken: (tokenIndex: number) => void;
  interactive?: boolean;
}

interface PositionedToken {
  key: string;
  seatId: string;
  color: PlayerColor;
  tokenIndex: number;
  steps: number;
  baseX: number;
  baseY: number;
  x: number;
  y: number;
  scale: number;
  isMovable: boolean;
  isFinished: boolean;
  stackCount: number;
}

const STAR_PATH =
  'M 0 -0.28 L 0.08 -0.09 L 0.28 -0.09 L 0.12 0.04 L 0.18 0.25 L 0 0.12 L -0.18 0.25 L -0.12 0.04 L -0.28 -0.09 L -0.08 -0.09 Z';

const YARD_ORIGINS: Record<PlayerColor, { x: number; y: number }> = {
  red: { x: 0, y: 0 },
  green: { x: 9, y: 0 },
  yellow: { x: 9, y: 9 },
  blue: { x: 0, y: 9 },
};

const PIVOT_ARROWS: Array<{ x: number; y: number; rotate: number; color: PlayerColor }> = [
  { x: 0.5, y: 7.5, rotate: 0, color: 'red' },
  { x: 7.5, y: 0.5, rotate: 90, color: 'green' },
  { x: 14.5, y: 7.5, rotate: 180, color: 'yellow' },
  { x: 7.5, y: 14.5, rotate: 270, color: 'blue' },
];

export const LudoBoard: React.FC<LudoBoardProps> = ({
  seats,
  currentTurnSeatId,
  mySeatId,
  movableTokenIndices,
  phase,
  onMoveToken,
  interactive = true,
}) => {
  const isMyMovePhase = interactive && phase === 'moving' && mySeatId !== null && mySeatId === currentTurnSeatId;
  const activeSeat = seats.find((s) => s.id === currentTurnSeatId);

  const positionedTokens = useMemo<PositionedToken[]>(() => {
    const raw: PositionedToken[] = [];
    for (const seat of seats) {
      for (let tokenIndex = 0; tokenIndex < 4; tokenIndex++) {
        const steps = seat.tokens[tokenIndex];
        const center = getTokenCenterCoord(seat.color, tokenIndex, steps);
        const isMovable =
          isMyMovePhase && seat.id === mySeatId && movableTokenIndices.includes(tokenIndex);
        raw.push({
          key: `${seat.color}-${tokenIndex}`,
          seatId: seat.id,
          color: seat.color,
          tokenIndex,
          steps,
          baseX: center.col,
          baseY: center.row,
          x: center.col,
          y: center.row,
          scale: steps >= 56 ? 0.68 : 1,
          isMovable,
          isFinished: steps >= 56,
          stackCount: 1,
        });
      }
    }

    // Group tokens occupying the exact same square (except yard/finished which already have unique slots)
    const groups = new Map<string, PositionedToken[]>();
    for (const tok of raw) {
      if (tok.steps < 0 || tok.steps >= 56) continue;
      const cellKey = `${tok.baseX.toFixed(2)}_${tok.baseY.toFixed(2)}`;
      const list = groups.get(cellKey);
      if (list) list.push(tok);
      else groups.set(cellKey, [tok]);
    }

    const offsetPatterns: Record<number, Array<[number, number, number]>> = {
      2: [
        [-0.18, -0.06, 0.78],
        [0.18, 0.06, 0.78],
      ],
      3: [
        [-0.19, -0.14, 0.7],
        [0.19, -0.14, 0.7],
        [0, 0.17, 0.7],
      ],
      4: [
        [-0.19, -0.19, 0.64],
        [0.19, -0.19, 0.64],
        [-0.19, 0.19, 0.64],
        [0.19, 0.19, 0.64],
      ],
    };

    groups.forEach((list) => {
      if (list.length <= 1) return;
      const pattern = offsetPatterns[Math.min(4, list.length)];
      list.forEach((tok, idx) => {
        const [dx, dy, sc] = pattern[idx % pattern.length];
        tok.x = tok.baseX + dx;
        tok.y = tok.baseY + dy;
        tok.scale = sc;
        tok.stackCount = list.length;
      });
    });

    // Draw non-movable tokens first, movable tokens on top so they're always easy to click
    return raw.sort((a, b) => Number(a.isMovable) - Number(b.isMovable));
  }, [seats, isMyMovePhase, mySeatId, movableTokenIndices]);

  const startSquareColors = useMemo(() => {
    const map = new Map<number, PlayerColor>();
    for (const c of PLAYER_COLORS) {
      map.set(START_INDICES[c], c);
    }
    return map;
  }, []);

  return (
    <div className="relative w-full aspect-square select-none">
      {/* Walnut wooden board frame */}
      <div
        className="w-full h-full rounded-[22px] p-2.5 sm:p-3.5 shadow-[0_24px_60px_rgba(0,0,0,0.58),inset_0_1px_0_rgba(255,236,198,0.22)]"
        style={{
          background:
            'linear-gradient(145deg, #593822 0%, #3b2315 52%, #29170d 100%)',
        }}
      >
        <svg
          viewBox="0 0 15 15"
          className="w-full h-full rounded-[12px] overflow-hidden shadow-[inset_0_2px_6px_rgba(0,0,0,0.25)]"
          role="img"
          aria-label="Ludo game board"
        >
          <defs>
            {PLAYER_COLORS.map((color) => (
              <radialGradient key={`grad-${color}`} id={`token-grad-${color}`} cx="36%" cy="30%" r="68%">
                <stop offset="0%" stopColor={COLOR_META[color].light} />
                <stop offset="55%" stopColor={COLOR_META[color].primary} />
                <stop offset="100%" stopColor={COLOR_META[color].dark} />
              </radialGradient>
            ))}
            <filter id="token-shadow" x="-30%" y="-30%" width="160%" height="180%">
              <feDropShadow dx="0" dy="0.08" stdDeviation="0.07" floodColor="#18120a" floodOpacity="0.45" />
            </filter>
            <linearGradient id="board-ivory" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fdfaf1" />
              <stop offset="100%" stopColor="#f1e8d3" />
            </linearGradient>
          </defs>

          {/* Base ivory board */}
          <rect x="0" y="0" width="15" height="15" fill="url(#board-ivory)" />

          {/* Outer track squares */}
          {OUTER_TRACK.map((cell, idx) => {
            const startColor = startSquareColors.get(idx);
            const isStar = STAR_SAFE_INDICES.includes(idx);
            return (
              <g key={`outer-${idx}`}>
                <rect
                  x={cell.col}
                  y={cell.row}
                  width="1"
                  height="1"
                  fill={startColor ? COLOR_META[startColor].primary : '#fcf7eb'}
                  stroke="#cbb996"
                  strokeWidth="0.045"
                />
                {startColor && (
                  <circle
                    cx={cell.col + 0.5}
                    cy={cell.row + 0.5}
                    r="0.28"
                    fill="none"
                    stroke="rgba(255,255,255,0.68)"
                    strokeWidth="0.05"
                  />
                )}
                {isStar && (
                  <path
                    d={STAR_PATH}
                    transform={`translate(${cell.col + 0.5} ${cell.row + 0.5})`}
                    fill="#b89140"
                    opacity="0.88"
                  />
                )}
              </g>
            );
          })}

          {/* Colored home lane paths */}
          {PLAYER_COLORS.map((color) =>
            HOME_LANE_COORDS[color].map((cell, i) => (
              <rect
                key={`lane-${color}-${i}`}
                x={cell.col}
                y={cell.row}
                width="1"
                height="1"
                fill={COLOR_META[color].primary}
                stroke={COLOR_META[color].dark}
                strokeWidth="0.04"
                opacity="0.96"
              />
            ))
          )}

          {/* Directional entry chevrons on home lane pivot squares */}
          {PIVOT_ARROWS.map((arrow) => (
            <path
              key={`arrow-${arrow.color}`}
              d="M -0.16 -0.18 L 0.14 0 L -0.16 0.18"
              transform={`translate(${arrow.x} ${arrow.y}) rotate(${arrow.rotate})`}
              fill="none"
              stroke={COLOR_META[arrow.color].primary}
              strokeWidth="0.085"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}

          {/* 4 Corner Yards */}
          {PLAYER_COLORS.map((color) => {
            const origin = YARD_ORIGINS[color];
            const isActiveTurn = activeSeat?.color === color;
            const seatExists = seats.some((s) => s.color === color);
            return (
              <g key={`yard-${color}`}>
                <rect
                  x={origin.x}
                  y={origin.y}
                  width="6"
                  height="6"
                  fill={COLOR_META[color].primary}
                  stroke={COLOR_META[color].dark}
                  strokeWidth="0.06"
                />
                {/* Active turn warm highlight rim inside yard */}
                {isActiveTurn && (
                  <rect
                    x={origin.x + 0.16}
                    y={origin.y + 0.16}
                    width="5.68"
                    height="5.68"
                    rx="0.55"
                    fill="none"
                    stroke="#fff3c4"
                    strokeWidth="0.11"
                    opacity="0.92"
                  />
                )}
                {/* Inner ivory tray */}
                <rect
                  x={origin.x + 0.85}
                  y={origin.y + 0.85}
                  width="4.3"
                  height="4.3"
                  rx="0.48"
                  fill="#fdfaf1"
                  stroke="rgba(0,0,0,0.08)"
                  strokeWidth="0.05"
                />
                {/* 4 Recessed token pedestals */}
                {YARD_TOKEN_COORDS[color].map((coord, i) => (
                  <g key={`pedestal-${color}-${i}`}>
                    <circle
                      cx={coord.col + 0.5}
                      cy={coord.row + 0.5}
                      r="0.52"
                      fill={COLOR_META[color].softBg}
                      stroke={COLOR_META[color].primary}
                      strokeWidth="0.06"
                      opacity={seatExists ? 1 : 0.45}
                    />
                  </g>
                ))}
              </g>
            );
          })}

          {/* Center Home Triangles (6..9, 6..9) */}
          <g>
            <polygon points="6,6 6,9 7.5,7.5" fill={COLOR_META.red.primary} stroke="#fcf7eb" strokeWidth="0.05" />
            <polygon points="6,6 9,6 7.5,7.5" fill={COLOR_META.green.primary} stroke="#fcf7eb" strokeWidth="0.05" />
            <polygon points="9,6 9,9 7.5,7.5" fill={COLOR_META.yellow.primary} stroke="#fcf7eb" strokeWidth="0.05" />
            <polygon points="6,9 9,9 7.5,7.5" fill={COLOR_META.blue.primary} stroke="#fcf7eb" strokeWidth="0.05" />
            {/* Center brass medallion */}
            <circle cx="7.5" cy="7.5" r="0.34" fill="#fdfaf1" stroke="#b89140" strokeWidth="0.07" />
            <path
              d={STAR_PATH}
              transform="translate(7.5 7.5) scale(0.75)"
              fill="#b89140"
            />
          </g>

          {/* Subtle board border hairline */}
          <rect x="0.02" y="0.02" width="14.96" height="14.96" fill="none" stroke="#8a6c40" strokeWidth="0.04" />

          {/* Rendered tokens */}
          {positionedTokens.map((tok) => {
            const meta = COLOR_META[tok.color];
            return (
              <g
                key={tok.key}
                style={{
                  transform: `translate(${tok.x}px, ${tok.y}px) scale(${tok.scale})`,
                  transition: 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1)',
                  cursor: tok.isMovable ? 'pointer' : 'default',
                }}
                onClick={tok.isMovable ? () => onMoveToken(tok.tokenIndex) : undefined}
                role={tok.isMovable ? 'button' : undefined}
                tabIndex={tok.isMovable ? 0 : undefined}
                aria-label={
                  tok.isMovable
                    ? `Move ${meta.label} token ${tok.tokenIndex + 1}`
                    : `${meta.label} token ${tok.tokenIndex + 1}`
                }
                onKeyDown={
                  tok.isMovable
                    ? (e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onMoveToken(tok.tokenIndex);
                        }
                      }
                    : undefined
                }
              >
                {/* Invisible generous hit target for easy touch/click */}
                {tok.isMovable && (
                  <>
                    <circle cx="0" cy="0" r="0.56" fill="transparent" />
                    <circle
                      cx="0"
                      cy="0"
                      r="0.48"
                      fill="none"
                      stroke="#1f1407"
                      strokeWidth="0.09"
                      className="animate-token-pulse"
                    />
                    <circle
                      cx="0"
                      cy="0"
                      r="0.45"
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="0.07"
                      className="animate-token-pulse"
                    />
                  </>
                )}

                {/* Token enamel disc body */}
                <g filter="url(#token-shadow)">
                  <circle
                    cx="0"
                    cy="0"
                    r="0.34"
                    fill={`url(#token-grad-${tok.color})`}
                    stroke="#fdfaf1"
                    strokeWidth="0.055"
                  />
                  {/* Inner recessed jewel ring */}
                  <circle
                    cx="0"
                    cy="0"
                    r="0.18"
                    fill={meta.dark}
                    opacity="0.36"
                  />
                  <circle
                    cx="0"
                    cy="0"
                    r="0.14"
                    fill={tok.isMovable ? '#ffffff' : meta.light}
                    opacity={tok.isMovable ? 0.92 : 0.72}
                  />
                  {/* Top specular gloss */}
                  <ellipse
                    cx="-0.09"
                    cy="-0.14"
                    rx="0.11"
                    ry="0.055"
                    fill="#ffffff"
                    opacity="0.48"
                    transform="rotate(-24 -0.09 -0.14)"
                  />
                </g>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
};
