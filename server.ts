import express from 'express';
import http from 'http';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { Server as SocketIOServer, Socket } from 'socket.io';
import {
  PLAYER_COLORS,
  PlayerColor,
  PlayerSeat,
  PublicRoomState,
  RoomState,
  HOME_STEP,
  SAFE_INDICES,
  getOuterTrackIndex,
  getMovableTokenIndices,
  canTokenMove,
  ActivityEntry,
  VoicePeerState,
} from './src/shared/ludo.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Friendly room code alphabet (no ambiguous 0/O, 1/I/L)
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const BOT_NAMES = ['Aarav', 'Maya', 'Leo', 'Priya', 'Noah', 'Sana', 'Theo', 'Zara'];

const rooms = new Map<string, RoomState>();
const socketMeta = new Map<string, { roomCode: string; seatId: string }>();
const botTimers = new Map<string, ReturnType<typeof setTimeout>>();

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 100; attempt++) {
    let code = '';
    for (let i = 0; i < 6; i++) {
      code += CODE_ALPHABET[crypto.randomInt(0, CODE_ALPHABET.length)];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function sanitizeName(raw: unknown): string {
  const cleaned = typeof raw === 'string' ? raw.trim().replace(/\s+/g, ' ') : '';
  return cleaned.slice(0, 18) || 'Player';
}

function normalizeCode(raw: unknown): string {
  return typeof raw === 'string' ? raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) : '';
}

function toPublicRoom(room: RoomState): PublicRoomState {
  return {
    ...room,
    seats: room.seats.map(({ sessionToken: _omit, ...rest }) => rest),
  };
}

function addActivity(
  room: RoomState,
  entry: Omit<ActivityEntry, 'id' | 'timestamp'>
): void {
  room.activity.push({
    id: makeId('act'),
    timestamp: Date.now(),
    ...entry,
  });
  if (room.activity.length > 60) {
    room.activity.splice(0, room.activity.length - 60);
  }
}

function getNextActiveColorSeat(room: RoomState, fromSeatId: string): PlayerSeat | null {
  const orderedSeats = PLAYER_COLORS.map((color) => room.seats.find((s) => s.color === color)).filter(
    (s): s is PlayerSeat => Boolean(s)
  );
  if (orderedSeats.length === 0) return null;

  const currentIdx = orderedSeats.findIndex((s) => s.id === fromSeatId);
  for (let offset = 1; offset <= orderedSeats.length; offset++) {
    const candidate = orderedSeats[(currentIdx + offset) % orderedSeats.length];
    if (candidate.finishedRank === null) {
      return candidate;
    }
  }
  return null;
}

function getAvailableColors(room: RoomState): PlayerColor[] {
  const used = new Set(room.seats.map((s) => s.color));
  return PLAYER_COLORS.filter((c) => !used.has(c));
}

function clearBotTimer(roomCode: string): void {
  const existing = botTimers.get(roomCode);
  if (existing) {
    clearTimeout(existing);
    botTimers.delete(roomCode);
  }
}

function getVoicePeers(room: RoomState): VoicePeerState[] {
  return room.seats
    .filter((s) => s.inVoice && s.connected && s.socketId)
    .map((s) => ({
      socketId: s.socketId!,
      seatId: s.id,
      name: s.name,
      color: s.color,
      isMuted: s.isMuted,
    }));
}

function chooseBestBotToken(room: RoomState, seat: PlayerSeat, dice: number): number {
  const movable = getMovableTokenIndices(seat.tokens, dice);
  if (movable.length === 1) return movable[0];

  let bestToken = movable[0];
  let bestScore = -1000;

  for (const tokenIdx of movable) {
    const from = seat.tokens[tokenIdx];
    const to = from === -1 ? 0 : from + dice;
    let score = 0;

    // Prioritize finishing a token
    if (to === HOME_STEP) score += 120;

    // Prioritize capturing an opponent token
    if (to >= 0 && to <= 50) {
      const targetOuter = getOuterTrackIndex(seat.color, to);
      if (targetOuter !== null && !SAFE_INDICES.has(targetOuter)) {
        const hitsOpponent = room.seats.some(
          (other) =>
            other.id !== seat.id &&
            other.tokens.some((t) => t >= 0 && t <= 50 && getOuterTrackIndex(other.color, t) === targetOuter)
        );
        if (hitsOpponent) score += 95;
      }
      // Reward landing on safe squares
      if (targetOuter !== null && SAFE_INDICES.has(targetOuter)) score += 25;
    }

    // Bringing a token out of yard
    if (from === -1) score += 60;

    // Entering home lane safely
    if (from <= 50 && to > 50) score += 50;

    // Prefer advancing further tokens slightly
    score += Math.max(0, to) * 0.5;

    if (score > bestScore) {
      bestScore = score;
      bestToken = tokenIdx;
    }
  }

  return bestToken;
}

const app = express();
app.use(express.json());

// Basic health check endpoint
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, activeRooms: rooms.size });
});

app.get('/api/rooms/:code', (req, res) => {
  const code = normalizeCode(req.params.code);
  const room = rooms.get(code);
  if (!room) {
    res.status(404).json({ exists: false, message: 'Room not found.' });
    return;
  }
  res.json({
    exists: true,
    code: room.code,
    status: room.status,
    playerCount: room.seats.length,
    isFull: room.seats.length >= 4,
  });
});

const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: true,
    credentials: true,
  },
  transports: ['websocket', 'polling'],
  pingTimeout: 25000,
  pingInterval: 10000,
});

function broadcastRoom(room: RoomState, soundEvent?: { type: string; diceValue?: number; color?: PlayerColor }): void {
  io.to(room.code).emit('room:state', toPublicRoom(room));
  if (soundEvent) {
    io.to(room.code).emit('game:sound', soundEvent);
  }
}

function broadcastVoicePeers(room: RoomState): void {
  io.to(room.code).emit('voice:peers', getVoicePeers(room));
}

function scheduleBotIfNeeded(room: RoomState): void {
  clearBotTimer(room.code);
  if (room.status !== 'playing' || !room.currentTurnSeatId) return;

  const activeSeat = room.seats.find((s) => s.id === room.currentTurnSeatId);
  if (!activeSeat || !activeSeat.isBot) return;

  const delay = room.phase === 'rolling' ? 850 : 900;
  const timer = setTimeout(() => {
    const liveRoom = rooms.get(room.code);
    if (!liveRoom || liveRoom.status !== 'playing') return;
    if (liveRoom.currentTurnSeatId !== activeSeat.id) return;

    if (liveRoom.phase === 'rolling') {
      performRoll(liveRoom, activeSeat);
    } else if (liveRoom.phase === 'moving' && liveRoom.diceValue !== null) {
      const movable = getMovableTokenIndices(activeSeat.tokens, liveRoom.diceValue);
      if (movable.length > 0) {
        const chosen = chooseBestBotToken(liveRoom, activeSeat, liveRoom.diceValue);
        performMove(liveRoom, activeSeat, chosen);
      } else {
        advanceTurn(liveRoom, activeSeat.id);
      }
    }
  }, delay);

  botTimers.set(room.code, timer);
}

function advanceTurn(room: RoomState, currentSeatId: string): void {
  const nextSeat = getNextActiveColorSeat(room, currentSeatId);
  room.diceValue = null;
  room.phase = 'rolling';
  room.consecutiveSixes = 0;
  room.movableTokenIndices = [];

  if (!nextSeat) {
    room.status = 'finished';
    room.currentTurnSeatId = null;
    broadcastRoom(room, { type: 'win' });
    return;
  }

  room.currentTurnSeatId = nextSeat.id;
  broadcastRoom(room);
  scheduleBotIfNeeded(room);
}

function checkGameOver(room: RoomState): boolean {
  const unfinished = room.seats.filter((s) => s.finishedRank === null);
  if (unfinished.length <= 1) {
    if (unfinished.length === 1) {
      const last = unfinished[0];
      last.finishedRank = room.winnerOrder.length + 1;
      room.winnerOrder.push(last.id);
    }
    room.status = 'finished';
    room.currentTurnSeatId = null;
    room.movableTokenIndices = [];
    room.diceValue = null;
    room.phase = 'rolling';
    clearBotTimer(room.code);
    const champion = room.seats.find((s) => s.id === room.winnerOrder[0]);
    if (champion) {
      addActivity(room, {
        kind: 'win',
        color: champion.color,
        text: `${champion.name} won the match!`,
      });
    }
    broadcastRoom(room, { type: 'win', color: champion?.color });
    return true;
  }
  return false;
}

function performRoll(room: RoomState, seat: PlayerSeat): void {
  if (room.status !== 'playing' || room.currentTurnSeatId !== seat.id || room.phase !== 'rolling') {
    return;
  }

  const dice = crypto.randomInt(1, 7);
  room.diceValue = dice;
  room.rollId += 1;

  if (dice === 6) {
    seat.sixesRolled += 1;
    room.consecutiveSixes += 1;
    if (room.settings.tripleSixPenalty && room.consecutiveSixes >= 3) {
      addActivity(room, {
        kind: 'roll',
        color: seat.color,
        text: `${seat.name} rolled a third 6 in a row — turn skipped.`,
      });
      room.movableTokenIndices = [];
      broadcastRoom(room, { type: 'tripleSix', diceValue: 6, color: seat.color });
      setTimeout(() => {
        const liveRoom = rooms.get(room.code);
        if (liveRoom && liveRoom.status === 'playing' && liveRoom.currentTurnSeatId === seat.id) {
          advanceTurn(liveRoom, seat.id);
        }
      }, 950);
      return;
    }
  } else {
    room.consecutiveSixes = 0;
  }

  const movable = getMovableTokenIndices(seat.tokens, dice);
  room.movableTokenIndices = movable;

  addActivity(room, {
    kind: 'roll',
    color: seat.color,
    text: `${seat.name} rolled a ${dice}.`,
  });

  if (movable.length === 0) {
    broadcastRoom(room, { type: dice === 6 ? 'six' : 'roll', diceValue: dice, color: seat.color });
    setTimeout(() => {
      const liveRoom = rooms.get(room.code);
      if (liveRoom && liveRoom.status === 'playing' && liveRoom.currentTurnSeatId === seat.id) {
        if (dice === 6) {
          liveRoom.phase = 'rolling';
          liveRoom.diceValue = null;
          liveRoom.movableTokenIndices = [];
          broadcastRoom(liveRoom);
          scheduleBotIfNeeded(liveRoom);
        } else {
          advanceTurn(liveRoom, seat.id);
        }
      }
    }, 900);
    return;
  }

  room.phase = 'moving';
  broadcastRoom(room, { type: dice === 6 ? 'six' : 'roll', diceValue: dice, color: seat.color });

  // If only 1 token can move and player is human, keep it snappy by still letting them click,
  // OR auto-move if it's a single forced move after a brief pause? Better: let players click their token
  // for tactile satisfaction, except bots auto-move via scheduleBotIfNeeded.
  scheduleBotIfNeeded(room);
}

function performMove(room: RoomState, seat: PlayerSeat, tokenIndex: number): void {
  if (
    room.status !== 'playing' ||
    room.currentTurnSeatId !== seat.id ||
    room.phase !== 'moving' ||
    room.diceValue === null
  ) {
    return;
  }
  if (tokenIndex < 0 || tokenIndex > 3) return;

  const dice = room.diceValue;
  const from = seat.tokens[tokenIndex];
  if (!canTokenMove(from, dice)) return;

  const to = from === -1 ? 0 : from + dice;
  seat.tokens[tokenIndex] = to;

  const captured: Array<{ color: PlayerColor; tokenIndex: number; from: number }> = [];
  let reachedHome = false;
  let bonusTurn = dice === 6;

  if (to === HOME_STEP) {
    reachedHome = true;
    bonusTurn = true;
    addActivity(room, {
      kind: 'home',
      color: seat.color,
      text: `${seat.name} brought a piece home!`,
    });

    if (seat.tokens.every((t) => t === HOME_STEP)) {
      seat.finishedRank = room.winnerOrder.length + 1;
      room.winnerOrder.push(seat.id);
      addActivity(room, {
        kind: 'win',
        color: seat.color,
        text: `${seat.name} finished in place #${seat.finishedRank}!`,
      });
    }
  } else if (to >= 0 && to <= 50) {
    const outerIdx = getOuterTrackIndex(seat.color, to);
    if (outerIdx !== null && !SAFE_INDICES.has(outerIdx)) {
      for (const other of room.seats) {
        if (other.id === seat.id) continue;
        for (let i = 0; i < 4; i++) {
          const otherSteps = other.tokens[i];
          if (otherSteps >= 0 && otherSteps <= 50) {
            const otherOuter = getOuterTrackIndex(other.color, otherSteps);
            if (otherOuter === outerIdx) {
              captured.push({ color: other.color, tokenIndex: i, from: otherSteps });
              other.tokens[i] = -1;
              seat.captures += 1;
            }
          }
        }
      }

      if (captured.length > 0) {
        if (room.settings.captureGrantsBonusTurn) {
          bonusTurn = true;
        }
        const names = captured.map((c) => c.color.charAt(0).toUpperCase() + c.color.slice(1)).join(', ');
        addActivity(room, {
          kind: 'capture',
          color: seat.color,
          text: `${seat.name} captured ${names}'s token!`,
        });
      }
    }
  }

  room.lastMove = {
    id: (room.lastMove?.id ?? 0) + 1,
    seatId: seat.id,
    color: seat.color,
    tokenIndex,
    from,
    to,
    captured: captured.length > 0 ? captured : undefined,
    reachedHome,
  };

  room.movableTokenIndices = [];

  if (checkGameOver(room)) {
    return;
  }

  const soundType = reachedHome ? 'home' : captured.length > 0 ? 'capture' : 'move';

  if (seat.finishedRank !== null) {
    broadcastRoom(room, { type: soundType, color: seat.color });
    advanceTurn(room, seat.id);
    return;
  }

  if (bonusTurn) {
    room.phase = 'rolling';
    room.diceValue = null;
    broadcastRoom(room, { type: soundType, color: seat.color });
    scheduleBotIfNeeded(room);
  } else {
    room.phase = 'rolling';
    room.diceValue = null;
    const nextSeat = getNextActiveColorSeat(room, seat.id);
    room.consecutiveSixes = 0;
    room.currentTurnSeatId = nextSeat ? nextSeat.id : null;
    broadcastRoom(room, { type: soundType, color: seat.color });
    scheduleBotIfNeeded(room);
  }
}

function detachSocketFromRoom(socket: Socket, explicitLeave: boolean): void {
  const meta = socketMeta.get(socket.id);
  if (!meta) return;
  socketMeta.delete(socket.id);

  const room = rooms.get(meta.roomCode);
  if (!room) return;
  socket.leave(room.code);

  const seat = room.seats.find((s) => s.id === meta.seatId);
  if (!seat) return;

  const wasInVoice = seat.inVoice;
  seat.inVoice = false;
  seat.isMuted = false;

  if (wasInVoice) {
    io.to(room.code).emit('voice:peer-left', { socketId: socket.id, seatId: seat.id });
    broadcastVoicePeers(room);
  }

  if (explicitLeave) {
    const leavingHost = seat.isHost;
    room.seats = room.seats.filter((s) => s.id !== seat.id);
    addActivity(room, {
      kind: 'system',
      text: `${seat.name} left the room.`,
    });

    if (room.seats.filter((s) => !s.isBot).length === 0) {
      clearBotTimer(room.code);
      rooms.delete(room.code);
      return;
    }

    if (leavingHost) {
      const nextHost = room.seats.find((s) => !s.isBot);
      if (nextHost) nextHost.isHost = true;
    }

    if (room.status === 'playing' && room.currentTurnSeatId === seat.id) {
      advanceTurn(room, seat.id);
    } else if (room.status === 'playing' && room.seats.length < 2) {
      room.status = 'waiting';
      room.currentTurnSeatId = null;
      room.diceValue = null;
      room.movableTokenIndices = [];
      clearBotTimer(room.code);
      broadcastRoom(room);
    } else {
      broadcastRoom(room);
    }
  } else {
    seat.connected = false;
    seat.socketId = null;
    addActivity(room, {
      kind: 'system',
      text: `${seat.name} disconnected.`,
    });
    broadcastRoom(room);

    // Clean up empty all-disconnected rooms after 5 minutes
    setTimeout(() => {
      const liveRoom = rooms.get(meta.roomCode);
      if (!liveRoom) return;
      const anyConnectedHuman = liveRoom.seats.some((s) => !s.isBot && s.connected);
      if (!anyConnectedHuman) {
        clearBotTimer(meta.roomCode);
        rooms.delete(meta.roomCode);
      }
    }, 5 * 60 * 1000);
  }
}

io.on('connection', (socket) => {
  socket.on('room:create', (payload: { name?: string; color?: PlayerColor }, ack?: Function) => {
    try {
      detachSocketFromRoom(socket, true);
      const code = generateRoomCode();
      const seatId = makeId('seat');
      const sessionToken = makeId('tok');
      const name = sanitizeName(payload?.name);
      const chosenColor: PlayerColor = PLAYER_COLORS.includes(payload?.color as PlayerColor)
        ? (payload.color as PlayerColor)
        : 'red';

      const room: RoomState = {
        code,
        status: 'waiting',
        seats: [
          {
            id: seatId,
            sessionToken,
            socketId: socket.id,
            name,
            color: chosenColor,
            isHost: true,
            isBot: false,
            connected: true,
            tokens: [-1, -1, -1, -1],
            finishedRank: null,
            captures: 0,
            sixesRolled: 0,
            inVoice: false,
            isMuted: false,
          },
        ],
        currentTurnSeatId: null,
        phase: 'rolling',
        diceValue: null,
        rollId: 0,
        consecutiveSixes: 0,
        movableTokenIndices: [],
        winnerOrder: [],
        settings: {
          tripleSixPenalty: true,
          captureGrantsBonusTurn: true,
        },
        activity: [],
        createdAt: Date.now(),
      };

      addActivity(room, {
        kind: 'system',
        color: chosenColor,
        text: `${name} created private room ${code}.`,
      });

      rooms.set(code, room);
      socketMeta.set(socket.id, { roomCode: code, seatId });
      socket.join(code);

      ack?.({ ok: true, room: toPublicRoom(room), seatId, sessionToken });
      broadcastRoom(room);
    } catch {
      ack?.({ ok: false, error: 'Could not create room.' });
    }
  });

  socket.on(
    'room:join',
    (
      payload: { code?: string; name?: string; sessionToken?: string },
      ack?: Function
    ) => {
      try {
        const code = normalizeCode(payload?.code);
        const room = rooms.get(code);
        if (!room) {
          ack?.({ ok: false, error: `Room "${code || '?'}" was not found. Double-check the code.` });
          return;
        }

        // Check reconnection by sessionToken
        if (payload?.sessionToken) {
          const existingSeat = room.seats.find(
            (s) => !s.isBot && s.sessionToken === payload.sessionToken
          );
          if (existingSeat) {
            detachSocketFromRoom(socket, false);
            existingSeat.socketId = socket.id;
            existingSeat.connected = true;
            if (payload.name) {
              existingSeat.name = sanitizeName(payload.name);
            }
            socketMeta.set(socket.id, { roomCode: code, seatId: existingSeat.id });
            socket.join(code);
            addActivity(room, {
              kind: 'system',
              color: existingSeat.color,
              text: `${existingSeat.name} rejoined the table.`,
            });
            ack?.({
              ok: true,
              room: toPublicRoom(room),
              seatId: existingSeat.id,
              sessionToken: existingSeat.sessionToken,
            });
            broadcastRoom(room);
            broadcastVoicePeers(room);
            return;
          }
        }

        if (room.status !== 'waiting') {
          ack?.({ ok: false, error: 'This game has already started. Ask the host to start a new round.' });
          return;
        }

        const available = getAvailableColors(room);
        if (available.length === 0) {
          ack?.({ ok: false, error: 'This room is full (4/4 players).' });
          return;
        }

        detachSocketFromRoom(socket, true);

        const seatId = makeId('seat');
        const sessionToken = makeId('tok');
        const name = sanitizeName(payload?.name);
        const color = available[0];

        room.seats.push({
          id: seatId,
          sessionToken,
          socketId: socket.id,
          name,
          color,
          isHost: false,
          isBot: false,
          connected: true,
          tokens: [-1, -1, -1, -1],
          finishedRank: null,
          captures: 0,
          sixesRolled: 0,
          inVoice: false,
          isMuted: false,
        });

        socketMeta.set(socket.id, { roomCode: code, seatId });
        socket.join(code);

        addActivity(room, {
          kind: 'system',
          color,
          text: `${name} joined the room.`,
        });

        ack?.({ ok: true, room: toPublicRoom(room), seatId, sessionToken });
        broadcastRoom(room);
        broadcastVoicePeers(room);
      } catch {
        ack?.({ ok: false, error: 'Could not join room.' });
      }
    }
  );

  socket.on('room:leave', () => {
    detachSocketFromRoom(socket, true);
  });

  socket.on('room:select-color', (payload: { color?: PlayerColor }, ack?: Function) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room || room.status !== 'waiting') return;
    const seat = room.seats.find((s) => s.id === meta.seatId);
    if (!seat) return;
    const color = payload?.color;
    if (!color || !PLAYER_COLORS.includes(color)) return;
    const taken = room.seats.some((s) => s.id !== seat.id && s.color === color);
    if (taken) {
      ack?.({ ok: false, error: 'That color is already taken.' });
      return;
    }
    seat.color = color;
    broadcastRoom(room);
    broadcastVoicePeers(room);
    ack?.({ ok: true });
  });

  socket.on('room:toggle-setting', (payload: { key?: 'tripleSixPenalty' | 'captureGrantsBonusTurn' }) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room || room.status !== 'waiting') return;
    const seat = room.seats.find((s) => s.id === meta.seatId);
    if (!seat || !seat.isHost) return;
    if (payload?.key === 'tripleSixPenalty' || payload?.key === 'captureGrantsBonusTurn') {
      room.settings[payload.key] = !room.settings[payload.key];
      broadcastRoom(room);
    }
  });

  socket.on('room:add-bot', (ack?: Function) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room || room.status !== 'waiting') return;
    const seat = room.seats.find((s) => s.id === meta.seatId);
    if (!seat || !seat.isHost) return;
    const available = getAvailableColors(room);
    if (available.length === 0) {
      ack?.({ ok: false, error: 'Room is full.' });
      return;
    }
    const existingNames = new Set(room.seats.map((s) => s.name));
    const botName = BOT_NAMES.find((n) => !existingNames.has(n)) ?? `Bot ${room.seats.length + 1}`;
    room.seats.push({
      id: makeId('bot'),
      socketId: null,
      name: `${botName} (Bot)`,
      color: available[0],
      isHost: false,
      isBot: true,
      connected: true,
      tokens: [-1, -1, -1, -1],
      finishedRank: null,
      captures: 0,
      sixesRolled: 0,
      inVoice: false,
      isMuted: false,
    });
    addActivity(room, {
      kind: 'system',
      color: available[0],
      text: `Added ${botName} (Bot) to the table.`,
    });
    broadcastRoom(room);
    ack?.({ ok: true });
  });

  socket.on('room:remove-bot', (payload: { seatId?: string }) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room || room.status !== 'waiting') return;
    const host = room.seats.find((s) => s.id === meta.seatId);
    if (!host || !host.isHost) return;
    const target = room.seats.find((s) => s.id === payload?.seatId && s.isBot);
    if (!target) return;
    room.seats = room.seats.filter((s) => s.id !== target.id);
    addActivity(room, {
      kind: 'system',
      text: `Removed ${target.name}.`,
    });
    broadcastRoom(room);
  });

  socket.on('game:start', (ack?: Function) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const seat = room.seats.find((s) => s.id === meta.seatId);
    if (!seat || !seat.isHost) {
      ack?.({ ok: false, error: 'Only the host can start the game.' });
      return;
    }
    if (room.seats.length < 2) {
      ack?.({ ok: false, error: 'Need at least 2 players (or add a bot) to start.' });
      return;
    }

    for (const s of room.seats) {
      s.tokens = [-1, -1, -1, -1];
      s.finishedRank = null;
      s.captures = 0;
      s.sixesRolled = 0;
    }

    const ordered = PLAYER_COLORS.map((c) => room.seats.find((s) => s.color === c)).filter(
      (s): s is PlayerSeat => Boolean(s)
    );
    room.status = 'playing';
    room.currentTurnSeatId = ordered[0].id;
    room.phase = 'rolling';
    room.diceValue = null;
    room.consecutiveSixes = 0;
    room.movableTokenIndices = [];
    room.winnerOrder = [];
    room.lastMove = undefined;

    addActivity(room, {
      kind: 'system',
      color: ordered[0].color,
      text: `Game started! ${ordered[0].name} rolls first.`,
    });

    broadcastRoom(room, { type: 'roll' });
    scheduleBotIfNeeded(room);
    ack?.({ ok: true });
  });

  socket.on('game:rematch', () => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const seat = room.seats.find((s) => s.id === meta.seatId);
    if (!seat || !seat.isHost) return;
    clearBotTimer(room.code);
    for (const s of room.seats) {
      s.tokens = [-1, -1, -1, -1];
      s.finishedRank = null;
      s.captures = 0;
      s.sixesRolled = 0;
    }
    room.status = 'waiting';
    room.currentTurnSeatId = null;
    room.phase = 'rolling';
    room.diceValue = null;
    room.consecutiveSixes = 0;
    room.movableTokenIndices = [];
    room.winnerOrder = [];
    room.lastMove = undefined;
    addActivity(room, {
      kind: 'system',
      text: 'Returned to the room lounge for a rematch.',
    });
    broadcastRoom(room);
  });

  socket.on('game:roll', () => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const seat = room.seats.find((s) => s.id === meta.seatId);
    if (!seat || seat.isBot) return;
    performRoll(room, seat);
  });

  socket.on('game:move', (payload: { tokenIndex?: number }) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const seat = room.seats.find((s) => s.id === meta.seatId);
    if (!seat || seat.isBot) return;
    if (typeof payload?.tokenIndex !== 'number') return;
    performMove(room, seat, payload.tokenIndex);
  });

  socket.on('chat:send', (payload: { text?: string }) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const seat = room.seats.find((s) => s.id === meta.seatId);
    if (!seat) return;
    const text = typeof payload?.text === 'string' ? payload.text.trim().slice(0, 160) : '';
    if (!text) return;
    addActivity(room, {
      kind: 'chat',
      color: seat.color,
      author: seat.name,
      text,
    });
    broadcastRoom(room);
  });

  // ── WebRTC Voice Chat Signaling ──
  socket.on('voice:join', (payload: { muted?: boolean } = {}, ack?: Function) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const seat = room.seats.find((s) => s.id === meta.seatId);
    if (!seat) return;

    seat.inVoice = true;
    seat.isMuted = Boolean(payload?.muted);

    const peers = getVoicePeers(room).filter((p) => p.socketId !== socket.id);
    socket.to(room.code).emit('voice:peer-joined', {
      socketId: socket.id,
      seatId: seat.id,
      name: seat.name,
      color: seat.color,
      isMuted: seat.isMuted,
    });
    broadcastRoom(room);
    broadcastVoicePeers(room);
    ack?.({ ok: true, peers });
  });

  socket.on('voice:leave', () => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const seat = room.seats.find((s) => s.id === meta.seatId);
    if (!seat || !seat.inVoice) return;

    seat.inVoice = false;
    seat.isMuted = false;
    socket.to(room.code).emit('voice:peer-left', {
      socketId: socket.id,
      seatId: seat.id,
    });
    broadcastRoom(room);
    broadcastVoicePeers(room);
  });

  socket.on('voice:mute', (payload: { muted?: boolean }) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    const room = rooms.get(meta.roomCode);
    if (!room) return;
    const seat = room.seats.find((s) => s.id === meta.seatId);
    if (!seat) return;

    seat.isMuted = Boolean(payload?.muted);
    broadcastRoom(room);
    broadcastVoicePeers(room);
  });

  socket.on('voice:speaking', (payload: { speaking?: boolean }) => {
    const meta = socketMeta.get(socket.id);
    if (!meta) return;
    socket.to(meta.roomCode).emit('voice:speaking', {
      seatId: meta.seatId,
      speaking: Boolean(payload?.speaking),
    });
  });

  socket.on('voice:signal', (payload: { to: string; signal: unknown }) => {
    const meta = socketMeta.get(socket.id);
    if (!meta || !payload?.to) return;
    const targetMeta = socketMeta.get(payload.to);
    // Strict room isolation for WebRTC signaling
    if (!targetMeta || targetMeta.roomCode !== meta.roomCode) return;
    io.to(payload.to).emit('voice:signal', {
      from: socket.id,
      seatId: meta.seatId,
      signal: payload.signal,
    });
  });

  socket.on('disconnect', () => {
    detachSocketFromRoom(socket, false);
  });
});

async function startServer(): Promise<void> {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ludo Parlor listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
