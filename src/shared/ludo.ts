export type PlayerColor = 'red' | 'green' | 'yellow' | 'blue';

export const PLAYER_COLORS: readonly PlayerColor[] = ['red', 'green', 'yellow', 'blue'] as const;

export const COLOR_META: Record<
  PlayerColor,
  {
    label: string;
    primary: string;
    dark: string;
    light: string;
    softBg: string;
    ring: string;
    textOnPrimary: string;
    startIndex: number;
  }
> = {
  red: {
    label: 'Crimson',
    primary: '#d9382e',
    dark: '#9b1f18',
    light: '#f06a61',
    softBg: '#fbe7e5',
    ring: '#ff968f',
    textOnPrimary: '#ffffff',
    startIndex: 0,
  },
  green: {
    label: 'Forest',
    primary: '#1e8a55',
    dark: '#125e39',
    light: '#44b87e',
    softBg: '#e2f4ea',
    ring: '#7fe0ad',
    textOnPrimary: '#ffffff',
    startIndex: 13,
  },
  yellow: {
    label: 'Marigold',
    primary: '#df9c16',
    dark: '#9c6806',
    light: '#f5be4c',
    softBg: '#fdf2d6',
    ring: '#ffe08a',
    textOnPrimary: '#241700',
    startIndex: 26,
  },
  blue: {
    label: 'Cobalt',
    primary: '#2364aa',
    dark: '#154273',
    light: '#4f8fd4',
    softBg: '#e4eef9',
    ring: '#8ec0f5',
    textOnPrimary: '#ffffff',
    startIndex: 39,
  },
};

export interface GridCoord {
  col: number;
  row: number;
}

/**
 * Canonical 52-square clockwise outer track on a 15x15 Ludo board.
 * Index 0: Red start (1,6)
 * Index 13: Green start (8,1)
 * Index 26: Yellow start (13,8)
 * Index 39: Blue start (6,13)
 */
export const OUTER_TRACK: readonly GridCoord[] = [
  // Red arm top (heading right)
  { col: 1, row: 6 }, // 0 - Red start
  { col: 2, row: 6 }, // 1
  { col: 3, row: 6 }, // 2
  { col: 4, row: 6 }, // 3
  { col: 5, row: 6 }, // 4
  // Green arm left (heading up)
  { col: 6, row: 5 }, // 5
  { col: 6, row: 4 }, // 6
  { col: 6, row: 3 }, // 7
  { col: 6, row: 2 }, // 8 - Safe star
  { col: 6, row: 1 }, // 9
  { col: 6, row: 0 }, // 10
  // Green arm top pivot
  { col: 7, row: 0 }, // 11 - Green home lane pivot
  { col: 8, row: 0 }, // 12
  // Green arm right (heading down)
  { col: 8, row: 1 }, // 13 - Green start
  { col: 8, row: 2 }, // 14
  { col: 8, row: 3 }, // 15
  { col: 8, row: 4 }, // 16
  { col: 8, row: 5 }, // 17
  // Yellow arm top (heading right)
  { col: 9, row: 6 }, // 18
  { col: 10, row: 6 }, // 19
  { col: 11, row: 6 }, // 20
  { col: 12, row: 6 }, // 21 - Safe star
  { col: 13, row: 6 }, // 22
  { col: 14, row: 6 }, // 23
  // Yellow arm right pivot
  { col: 14, row: 7 }, // 24 - Yellow home lane pivot
  { col: 14, row: 8 }, // 25
  // Yellow arm bottom (heading left)
  { col: 13, row: 8 }, // 26 - Yellow start
  { col: 12, row: 8 }, // 27
  { col: 11, row: 8 }, // 28
  { col: 10, row: 8 }, // 29
  { col: 9, row: 8 }, // 30
  // Blue arm right (heading down)
  { col: 8, row: 9 }, // 31
  { col: 8, row: 10 }, // 32
  { col: 8, row: 11 }, // 33
  { col: 8, row: 12 }, // 34 - Safe star
  { col: 8, row: 13 }, // 35
  { col: 8, row: 14 }, // 36
  // Blue arm bottom pivot
  { col: 7, row: 14 }, // 37 - Blue home lane pivot
  { col: 6, row: 14 }, // 38
  // Blue arm left (heading up)
  { col: 6, row: 13 }, // 39 - Blue start
  { col: 6, row: 12 }, // 40
  { col: 6, row: 11 }, // 41
  { col: 6, row: 10 }, // 42
  { col: 6, row: 9 }, // 43
  // Red arm bottom (heading left)
  { col: 5, row: 8 }, // 44
  { col: 4, row: 8 }, // 45
  { col: 3, row: 8 }, // 46
  { col: 2, row: 8 }, // 47 - Safe star
  { col: 1, row: 8 }, // 48
  { col: 0, row: 8 }, // 49
  // Red arm left pivot
  { col: 0, row: 7 }, // 50 - Red home lane pivot
  { col: 0, row: 6 }, // 51
] as const;

export const START_INDICES: Record<PlayerColor, number> = {
  red: 0,
  green: 13,
  yellow: 26,
  blue: 39,
};

export const STAR_SAFE_INDICES: readonly number[] = [8, 21, 34, 47] as const;

export const SAFE_INDICES: ReadonlySet<number> = new Set([0, 8, 13, 21, 26, 34, 39, 47]);

/**
 * 5 colored home-stretch squares (relative steps 51..55).
 * Step 56 is the center finish triangle!
 */
export const HOME_LANE_COORDS: Record<PlayerColor, readonly GridCoord[]> = {
  red: [
    { col: 1, row: 7 },
    { col: 2, row: 7 },
    { col: 3, row: 7 },
    { col: 4, row: 7 },
    { col: 5, row: 7 },
  ],
  green: [
    { col: 7, row: 1 },
    { col: 7, row: 2 },
    { col: 7, row: 3 },
    { col: 7, row: 4 },
    { col: 7, row: 5 },
  ],
  yellow: [
    { col: 13, row: 7 },
    { col: 12, row: 7 },
    { col: 11, row: 7 },
    { col: 10, row: 7 },
    { col: 9, row: 7 },
  ],
  blue: [
    { col: 7, row: 13 },
    { col: 7, row: 12 },
    { col: 7, row: 11 },
    { col: 7, row: 10 },
    { col: 7, row: 9 },
  ],
};

/** Center finish slot coordinates (in 0..15 unit space, center is 7.5, 7.5) */
export const HOME_FINISH_COORDS: Record<PlayerColor, readonly GridCoord[]> = {
  red: [
    { col: 5.95, row: 6.75 },
    { col: 5.95, row: 7.25 },
    { col: 6.45, row: 6.75 },
    { col: 6.45, row: 7.25 },
  ],
  green: [
    { col: 6.75, row: 5.95 },
    { col: 7.25, row: 5.95 },
    { col: 6.75, row: 6.45 },
    { col: 7.25, row: 6.45 },
  ],
  yellow: [
    { col: 8.05, row: 6.75 },
    { col: 8.05, row: 7.25 },
    { col: 7.55, row: 6.75 },
    { col: 7.55, row: 7.25 },
  ],
  blue: [
    { col: 6.75, row: 8.05 },
    { col: 7.25, row: 8.05 },
    { col: 6.75, row: 7.55 },
    { col: 7.25, row: 7.55 },
  ],
};

/** Exact yard pedestal centers for each of the 4 tokens (in cell-center coordinates where cell i center is i + 0.5) */
export const YARD_TOKEN_COORDS: Record<PlayerColor, readonly GridCoord[]> = {
  red: [
    { col: 1.5, row: 1.5 },
    { col: 3.5, row: 1.5 },
    { col: 1.5, row: 3.5 },
    { col: 3.5, row: 3.5 },
  ],
  green: [
    { col: 10.5, row: 1.5 },
    { col: 12.5, row: 1.5 },
    { col: 10.5, row: 3.5 },
    { col: 12.5, row: 3.5 },
  ],
  yellow: [
    { col: 10.5, row: 10.5 },
    { col: 12.5, row: 10.5 },
    { col: 10.5, row: 12.5 },
    { col: 12.5, row: 12.5 },
  ],
  blue: [
    { col: 1.5, row: 10.5 },
    { col: 3.5, row: 10.5 },
    { col: 1.5, row: 12.5 },
    { col: 3.5, row: 12.5 },
  ],
};

export const HOME_STEP = 56;
export const LAST_OUTER_STEP = 50;

export function getOuterTrackIndex(color: PlayerColor, steps: number): number | null {
  if (steps < 0 || steps > LAST_OUTER_STEP) return null;
  return (START_INDICES[color] + steps) % 52;
}

/**
 * Returns the SVG unit coordinate (0..15) of a token center.
 * Grid cell (c, r) has its center at (c + 0.5, r + 0.5).
 */
export function getTokenCenterCoord(color: PlayerColor, tokenIndex: number, steps: number): GridCoord {
  if (steps < 0) {
    const base = YARD_TOKEN_COORDS[color][tokenIndex] ?? YARD_TOKEN_COORDS[color][0];
    return { col: base.col + 0.5, row: base.row + 0.5 };
  }
  if (steps >= HOME_STEP) {
    const finish = HOME_FINISH_COORDS[color][tokenIndex] ?? HOME_FINISH_COORDS[color][0];
    return { col: finish.col + 0.5, row: finish.row + 0.5 };
  }
  if (steps > LAST_OUTER_STEP) {
    const laneIdx = steps - (LAST_OUTER_STEP + 1);
    const cell = HOME_LANE_COORDS[color][laneIdx];
    return { col: cell.col + 0.5, row: cell.row + 0.5 };
  }
  const outerIdx = getOuterTrackIndex(color, steps)!;
  const cell = OUTER_TRACK[outerIdx];
  return { col: cell.col + 0.5, row: cell.row + 0.5 };
}

export function canTokenMove(steps: number, diceValue: number): boolean {
  if (diceValue < 1 || diceValue > 6) return false;
  if (steps >= HOME_STEP) return false;
  if (steps === -1) return diceValue === 6;
  return steps + diceValue <= HOME_STEP;
}

export function getMovableTokenIndices(tokens: readonly number[], diceValue: number): number[] {
  const movable: number[] = [];
  for (let i = 0; i < tokens.length; i++) {
    if (canTokenMove(tokens[i], diceValue)) {
      movable.push(i);
    }
  }
  return movable;
}

export type RoomStatus = 'waiting' | 'playing' | 'finished';
export type TurnPhase = 'rolling' | 'moving';

export interface PlayerSeat {
  id: string;
  sessionToken?: string; // stripped before sending to clients!
  socketId: string | null;
  name: string;
  color: PlayerColor;
  isHost: boolean;
  isBot: boolean;
  connected: boolean;
  tokens: [number, number, number, number]; // -1 yard, 0..50 outer, 51..55 home lane, 56 finished
  finishedRank: number | null; // 1, 2, 3, 4
  captures: number;
  sixesRolled: number;
  inVoice: boolean;
  isMuted: boolean;
}

export interface ActivityEntry {
  id: string;
  timestamp: number;
  kind: 'system' | 'roll' | 'capture' | 'home' | 'win' | 'chat';
  color?: PlayerColor;
  author?: string;
  text: string;
}

export interface RoomSettings {
  tripleSixPenalty: boolean;
  captureGrantsBonusTurn: boolean;
}

export interface RoomState {
  code: string;
  status: RoomStatus;
  seats: PlayerSeat[];
  currentTurnSeatId: string | null;
  phase: TurnPhase;
  diceValue: number | null;
  rollId: number;
  consecutiveSixes: number;
  movableTokenIndices: number[];
  winnerOrder: string[]; // seat ids in finish order
  settings: RoomSettings;
  activity: ActivityEntry[];
  lastMove?: {
    id: number;
    seatId: string;
    color: PlayerColor;
    tokenIndex: number;
    from: number;
    to: number;
    captured?: Array<{ color: PlayerColor; tokenIndex: number; from: number }>;
    reachedHome: boolean;
  };
  createdAt: number;
}

export type PublicPlayerSeat = Omit<PlayerSeat, 'sessionToken'>;

export interface PublicRoomState extends Omit<RoomState, 'seats'> {
  seats: PublicPlayerSeat[];
}

export interface VoicePeerState {
  socketId: string;
  seatId: string;
  name: string;
  color: PlayerColor;
  isMuted: boolean;
}

export interface MoveSoundEvent {
  type: 'roll' | 'move' | 'capture' | 'home' | 'win' | 'six' | 'tripleSix';
  diceValue?: number;
  color?: PlayerColor;
}
