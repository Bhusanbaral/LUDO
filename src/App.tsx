import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io, Socket } from 'socket.io-client';
import {
  Check,
  Copy,
  Crown,
  Link2,
  LogOut,
  Plus,
  RotateCcw,
  Trash2,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  COLOR_META,
  HOME_STEP,
  PLAYER_COLORS,
  PlayerColor,
  PublicPlayerSeat,
  PublicRoomState,
  MoveSoundEvent,
} from './shared/ludo.ts';
import { LudoBoard } from './components/LudoBoard.tsx';
import { Dice } from './components/Dice.tsx';
import { VoiceBar } from './components/VoiceBar.tsx';
import { PlayerSeatCard } from './components/PlayerSeatCard.tsx';
import { ChatPanel } from './components/ChatPanel.tsx';
import { RulesModal } from './components/RulesModal.tsx';
import { useVoiceChat } from './hooks/useVoiceChat.ts';
import { soundEngine } from './lib/sounds.ts';

const PREVIEW_SEATS: PublicPlayerSeat[] = [
  {
    id: 'preview-red',
    socketId: null,
    name: 'Red',
    color: 'red',
    isHost: true,
    isBot: false,
    connected: true,
    tokens: [3, 18, -1, 56],
    finishedRank: null,
    captures: 1,
    sixesRolled: 2,
    inVoice: false,
    isMuted: false,
  },
  {
    id: 'preview-green',
    socketId: null,
    name: 'Green',
    color: 'green',
    isHost: false,
    isBot: false,
    connected: true,
    tokens: [0, 11, 52, -1],
    finishedRank: null,
    captures: 0,
    sixesRolled: 1,
    inVoice: false,
    isMuted: false,
  },
  {
    id: 'preview-yellow',
    socketId: null,
    name: 'Yellow',
    color: 'yellow',
    isHost: false,
    isBot: false,
    connected: true,
    tokens: [8, 25, -1, -1],
    finishedRank: null,
    captures: 0,
    sixesRolled: 1,
    inVoice: false,
    isMuted: false,
  },
  {
    id: 'preview-blue',
    socketId: null,
    name: 'Blue',
    color: 'blue',
    isHost: false,
    isBot: false,
    connected: true,
    tokens: [14, 38, 53, 56],
    finishedRank: null,
    captures: 2,
    sixesRolled: 3,
    inVoice: false,
    isMuted: false,
  },
];

const SESSION_KEY = 'ludo_parlor_session';
const NAME_KEY = 'ludo_parlor_name';

function readStoredSession(): { code: string; sessionToken: string } | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (typeof parsed?.code === 'string' && typeof parsed?.sessionToken === 'string') {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveSession(code: string, sessionToken: string): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ code, sessionToken }));
  } catch {
    // ignore storage quota
  }
}

function clearSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore
  }
}

function copyText(text: string): Promise<boolean> {
  if (navigator.clipboard?.writeText) {
    return navigator.clipboard
      .writeText(text)
      .then(() => true)
      .catch(() => false);
  }
  try {
    const el = document.createElement('textarea');
    el.value = text;
    el.style.position = 'fixed';
    el.style.opacity = '0';
    document.body.appendChild(el);
    el.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(el);
    return Promise.resolve(ok);
  } catch {
    return Promise.resolve(false);
  }
}

export default function App() {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);

  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem(NAME_KEY) || '';
    } catch {
      return '';
    }
  });
  const [preferredColor, setPreferredColor] = useState<PlayerColor>('red');
  const [joinCode, setJoinCode] = useState<string>(() => {
    const params = new URLSearchParams(window.location.search);
    return (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  });
  const [lobbyMode, setLobbyMode] = useState<'create' | 'join'>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('room') ? 'join' : 'create';
  });

  const [room, setRoom] = useState<PublicRoomState | null>(null);
  const [mySeatId, setMySeatId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [sfxEnabled, setSfxEnabled] = useState(true);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const nameInputRef = useRef<HTMLInputElement | null>(null);
  const joinCodeRef = useRef<HTMLInputElement | null>(null);

  const voice = useVoiceChat(socket, mySeatId);

  useEffect(() => {
    soundEngine.setEnabled(sfxEnabled);
  }, [sfxEnabled]);

  useEffect(() => {
    try {
      if (playerName.trim()) {
        localStorage.setItem(NAME_KEY, playerName.trim());
      }
    } catch {
      // ignore
    }
  }, [playerName]);

  // Connect Socket.IO once on mount
  useEffect(() => {
    const s = io({
      transports: ['websocket', 'polling'],
      autoConnect: true,
      reconnection: true,
      reconnectionDelay: 600,
    });

    s.on('connect', () => {
      setConnected(true);
      const stored = readStoredSession();
      if (stored) {
        const storedName = (() => {
          try {
            return localStorage.getItem(NAME_KEY) || '';
          } catch {
            return '';
          }
        })();
        s.emit(
          'room:join',
          {
            code: stored.code,
            name: storedName || 'Player',
            sessionToken: stored.sessionToken,
          },
          (res?: { ok: boolean; room?: PublicRoomState; seatId?: string; sessionToken?: string }) => {
            if (res?.ok && res.room && res.seatId) {
              setRoom(res.room);
              setMySeatId(res.seatId);
              if (res.sessionToken) {
                saveSession(res.room.code, res.sessionToken);
              }
            } else {
              clearSession();
            }
          }
        );
      }
    });

    s.on('disconnect', () => {
      setConnected(false);
    });

    s.on('room:state', (nextRoom: PublicRoomState) => {
      setRoom(nextRoom);
    });

    s.on('game:sound', (evt: MoveSoundEvent) => {
      soundEngine.playEvent(evt);
    });

    setSocket(s);

    return () => {
      s.disconnect();
      setSocket(null);
    };
  }, []);

  // Keep URL query param in sync when entering/leaving a room
  useEffect(() => {
    const url = new URL(window.location.href);
    if (room) {
      if (url.searchParams.get('room') !== room.code) {
        url.searchParams.set('room', room.code);
        window.history.replaceState({}, '', url.toString());
      }
    } else if (url.searchParams.has('room') && !joinCode) {
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    }
  }, [room, joinCode]);

  const mySeat = useMemo(
    () => room?.seats.find((s) => s.id === mySeatId) ?? null,
    [room, mySeatId]
  );

  const activeSeat = useMemo(
    () => room?.seats.find((s) => s.id === room.currentTurnSeatId) ?? null,
    [room]
  );

  const isHost = Boolean(mySeat?.isHost);
  const isMyTurn = Boolean(room && mySeat && room.currentTurnSeatId === mySeat.id);
  const canRoll = Boolean(
    room?.status === 'playing' && isMyTurn && room.phase === 'rolling'
  );

  const handleRoll = useCallback(() => {
    if (!socket || !canRoll) return;
    socket.emit('game:roll');
  }, [socket, canRoll]);

  const handleMoveToken = useCallback(
    (tokenIndex: number) => {
      if (!socket || !room || !isMyTurn || room.phase !== 'moving') return;
      socket.emit('game:move', { tokenIndex });
    },
    [socket, room, isMyTurn]
  );

  // Spacebar shortcut to roll when it's your turn (if not typing in an input)
  useEffect(() => {
    if (!canRoll) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === 'Space') {
        e.preventDefault();
        handleRoll();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [canRoll, handleRoll]);

  const handleCreateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!socket || busy) return;
    const name = playerName.trim();
    if (!name) {
      setErrorMsg('Enter your display name to create a room.');
      nameInputRef.current?.focus();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    socket.emit(
      'room:create',
      { name, color: preferredColor },
      (res?: { ok: boolean; room?: PublicRoomState; seatId?: string; sessionToken?: string; error?: string }) => {
        setBusy(false);
        if (!res?.ok || !res.room || !res.seatId || !res.sessionToken) {
          setErrorMsg(res?.error || 'Could not create room. Please try again.');
          return;
        }
        saveSession(res.room.code, res.sessionToken);
        setRoom(res.room);
        setMySeatId(res.seatId);
      }
    );
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    if (!socket || busy) return;
    const name = playerName.trim();
    const code = joinCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!name) {
      setErrorMsg('Enter your display name first.');
      nameInputRef.current?.focus();
      return;
    }
    if (code.length !== 6) {
      setErrorMsg('Enter the 6-character room code.');
      joinCodeRef.current?.focus();
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    socket.emit(
      'room:join',
      { code, name },
      (res?: { ok: boolean; room?: PublicRoomState; seatId?: string; sessionToken?: string; error?: string }) => {
        setBusy(false);
        if (!res?.ok || !res.room || !res.seatId || !res.sessionToken) {
          setErrorMsg(res?.error || 'Could not join that room.');
          return;
        }
        saveSession(res.room.code, res.sessionToken);
        setRoom(res.room);
        setMySeatId(res.seatId);
      }
    );
  };

  const handleLeaveRoom = () => {
    voice.leaveVoice();
    socket?.emit('room:leave');
    clearSession();
    setRoom(null);
    setMySeatId(null);
    setErrorMsg(null);
    const url = new URL(window.location.href);
    url.searchParams.delete('room');
    window.history.replaceState({}, '', url.toString());
  };

  const handleCopyCode = async () => {
    if (!room) return;
    const ok = await copyText(room.code);
    if (ok) {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  const handleCopyInviteLink = async () => {
    if (!room) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${room.code}`;
    const ok = await copyText(url);
    if (ok) {
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    }
  };

  const handleSelectColor = (color: PlayerColor) => {
    if (!socket || !room) return;
    socket.emit('room:select-color', { color }, (res?: { ok: boolean; error?: string }) => {
      if (res && !res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleAddBot = () => {
    socket?.emit('room:add-bot');
  };

  const handleRemoveBot = (seatId: string) => {
    socket?.emit('room:remove-bot', { seatId });
  };

  const handleStartGame = () => {
    setErrorMsg(null);
    socket?.emit('game:start', (res?: { ok: boolean; error?: string }) => {
      if (res && !res.ok && res.error) setErrorMsg(res.error);
    });
  };

  const handleRematch = () => {
    socket?.emit('game:rematch');
  };

  const handleSendChat = (text: string) => {
    socket?.emit('chat:send', { text });
  };

  const orderedSeats = useMemo(() => {
    if (!room) return [];
    return PLAYER_COLORS.map((color) => room.seats.find((s) => s.color === color)).filter(
      (s): s is PublicPlayerSeat => Boolean(s)
    );
  }, [room]);

  const leftSeats = orderedSeats.filter((_, i) => i % 2 === 0);
  const rightSeats = orderedSeats.filter((_, i) => i % 2 === 1);

  const rankedSeats = useMemo(() => {
    if (!room) return [];
    return [...room.seats].sort((a, b) => (a.finishedRank ?? 99) - (b.finishedRank ?? 99));
  }, [room]);

  // ───────────────────────────── RENDER: LANDING / LOBBY ─────────────────────────────
  if (!room) {
    return (
      <div className="min-h-screen parlor-table-bg flex flex-col text-[#fdfaf3]">
        {/* Top Bar Contract: Brand | Nav Links | 1 Primary Action */}
        <header className="w-full max-w-[1240px] mx-auto px-5 sm:px-8 h-18 flex items-center justify-between gap-8">
          <a
            href="/"
            className="font-display text-2xl font-bold tracking-tight text-[#fdfaf3] whitespace-nowrap shrink-0"
          >
            Ludo Parlor
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#fdfaf3]/78">
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="hover:text-[#fdfaf3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Rules
            </button>
            <a
              href="#how-it-works"
              className="hover:text-[#fdfaf3] transition-colors whitespace-nowrap shrink-0"
            >
              How It Works
            </a>
            <button
              type="button"
              onClick={() => {
                setLobbyMode('join');
                setTimeout(() => joinCodeRef.current?.focus(), 60);
              }}
              className="hover:text-[#fdfaf3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Join Room
            </button>
          </nav>

          <button
            type="button"
            onClick={() => {
              setLobbyMode('create');
              setTimeout(() => nameInputRef.current?.focus(), 60);
            }}
            className="px-4 py-2 rounded-lg bg-[#c89b3c] hover:bg-[#d8ad4d] active:scale-[0.98] text-[#1c1306] text-sm font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer"
          >
            Create Room
          </button>
        </header>

        {/* Main 2-column Hero */}
        <main className="flex-1 w-full max-w-[1240px] mx-auto px-5 sm:px-8 py-6 sm:py-10 flex flex-col justify-center">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left column: headline + room card */}
            <div className="lg:col-span-6 space-y-6">
              <div className="space-y-3">
                <h1
                  className="font-display font-bold text-[#fdfaf3] leading-[1.08] tracking-tight"
                  style={{ fontSize: 'clamp(2.25rem, 4.2vw, 3.65rem)', textWrap: 'balance' }}
                >
                  Play Ludo online with friends and live voice.
                </h1>
                <p className="text-base text-[#fdfaf3]/78 max-w-[52ch] leading-relaxed">
                  Create a private table in one click, share the six-letter room code, and talk over clear voice chat while you race your pieces home.
                </p>
              </div>

              {/* Create / Join Room Panel */}
              <div className="rounded-2xl bg-[#0b2318]/92 border border-[#fdfaf3]/14 shadow-[0_24px_60px_rgba(0,0,0,0.45)] p-5 sm:p-6 max-w-md">
                {/* Segmented interactive control */}
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#06150e]/80 mb-5">
                  <button
                    type="button"
                    onClick={() => {
                      setLobbyMode('create');
                      setErrorMsg(null);
                    }}
                    className={[
                      'py-2 px-3 rounded-lg text-sm font-semibold transition-all cursor-pointer whitespace-nowrap',
                      lobbyMode === 'create'
                        ? 'bg-[#c89b3c] text-[#1c1306]'
                        : 'text-[#fdfaf3]/70 hover:text-[#fdfaf3]',
                    ].join(' ')}
                  >
                    Create Room
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLobbyMode('join');
                      setErrorMsg(null);
                    }}
                    className={[
                      'py-2 px-3 rounded-lg text-sm font-semibold transition-all cursor-pointer whitespace-nowrap',
                      lobbyMode === 'join'
                        ? 'bg-[#c89b3c] text-[#1c1306]'
                        : 'text-[#fdfaf3]/70 hover:text-[#fdfaf3]',
                    ].join(' ')}
                  >
                    Join with Code
                  </button>
                </div>

                <form
                  onSubmit={lobbyMode === 'create' ? handleCreateRoom : handleJoinRoom}
                  className="space-y-4"
                >
                  <div>
                    <label
                      htmlFor="player-name"
                      className="block text-xs font-medium text-[#fdfaf3]/78 mb-1.5"
                    >
                      Your name
                    </label>
                    <input
                      ref={nameInputRef}
                      id="player-name"
                      type="text"
                      value={playerName}
                      onChange={(e) => setPlayerName(e.target.value)}
                      maxLength={18}
                      placeholder="e.g. Rohan"
                      className="w-full h-11 px-3.5 rounded-lg bg-[#06160f]/90 border border-[#fdfaf3]/16 text-[#fdfaf3] placeholder:text-[#fdfaf3]/35 text-sm focus:outline-none focus:border-[#e0b85c]"
                    />
                  </div>

                  {lobbyMode === 'create' ? (
                    <div>
                      <span className="block text-xs font-medium text-[#fdfaf3]/78 mb-2">
                        Choose your piece color
                      </span>
                      <div className="grid grid-cols-4 gap-2">
                        {PLAYER_COLORS.map((color) => {
                          const meta = COLOR_META[color];
                          const selected = preferredColor === color;
                          return (
                            <button
                              key={color}
                              type="button"
                              onClick={() => setPreferredColor(color)}
                              className="h-10 rounded-lg border flex items-center justify-center gap-1.5 text-xs font-medium transition-all cursor-pointer"
                              style={{
                                backgroundColor: selected
                                  ? `${meta.primary}2c`
                                  : 'rgba(6, 22, 15, 0.6)',
                                borderColor: selected
                                  ? meta.ring
                                  : 'rgba(253, 250, 243, 0.14)',
                                color: selected ? '#fdfaf3' : 'rgba(253,250,243,0.72)',
                              }}
                            >
                              <span
                                className="w-3 h-3 rounded-full shrink-0 border border-white/80"
                                style={{ backgroundColor: meta.primary }}
                              />
                              <span className="capitalize">{color}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : (
                    <div>
                      <label
                        htmlFor="room-code"
                        className="block text-xs font-medium text-[#fdfaf3]/78 mb-1.5"
                      >
                        Room code
                      </label>
                      <input
                        ref={joinCodeRef}
                        id="room-code"
                        type="text"
                        value={joinCode}
                        onChange={(e) =>
                          setJoinCode(
                            e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6)
                          )
                        }
                        maxLength={6}
                        placeholder="ABC234"
                        className="w-full h-11 px-3.5 rounded-lg bg-[#06160f]/90 border border-[#fdfaf3]/16 text-[#fdfaf3] placeholder:text-[#fdfaf3]/30 font-mono text-base tracking-[0.25em] uppercase focus:outline-none focus:border-[#e0b85c]"
                      />
                    </div>
                  )}

                  {errorMsg && (
                    <p className="text-xs text-[#ffb8b2] bg-[#d9382e]/15 border border-[#d9382e]/35 rounded-lg px-3 py-2">
                      {errorMsg}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={busy || !connected}
                    className="w-full h-11 rounded-lg bg-[#c89b3c] hover:bg-[#d8ad4d] active:scale-[0.99] text-[#1c1306] text-sm font-semibold transition-all cursor-pointer disabled:opacity-55"
                  >
                    {!connected
                      ? 'Connecting...'
                      : busy
                        ? 'Opening table...'
                        : lobbyMode === 'create'
                          ? 'Create Private Room'
                          : 'Join Room'}
                  </button>
                </form>

                <div className="mt-4 pt-3.5 border-t border-[#fdfaf3]/10 flex items-center justify-between text-xs text-[#fdfaf3]/58">
                  <span>2–4 players</span>
                  <span aria-hidden="true">·</span>
                  <span>No account needed</span>
                  <span aria-hidden="true">·</span>
                  <span>Live voice chat</span>
                </div>
              </div>
            </div>

            {/* Right column: crisp showcase Ludo board */}
            <div className="lg:col-span-6 flex justify-center lg:justify-end">
              <div className="w-full max-w-[490px]">
                <LudoBoard
                  seats={PREVIEW_SEATS}
                  currentTurnSeatId="preview-red"
                  mySeatId={null}
                  movableTokenIndices={[]}
                  phase="rolling"
                  onMoveToken={() => {}}
                  interactive={false}
                />
              </div>
            </div>
          </div>

          {/* Concise 3-step explanation strip */}
          <section
            id="how-it-works"
            className="mt-14 pt-8 border-t border-[#fdfaf3]/12 grid grid-cols-1 md:grid-cols-3 gap-8"
          >
            <div>
              <h2 className="font-display text-lg font-semibold text-[#fdfaf3]">
                01. Start a private room
              </h2>
              <p className="text-sm text-[#fdfaf3]/70 mt-1.5 leading-relaxed">
                Pick your piece color and instantly get a unique 6-character code and shareable invite link.
              </p>
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-[#fdfaf3]">
                02. Share with friends
              </h2>
              <p className="text-sm text-[#fdfaf3]/70 mt-1.5 leading-relaxed">
                Up to four players join from any phone or laptop. Add computer players anytime to fill open seats.
              </p>
            </div>
            <div>
              <h2 className="font-display text-lg font-semibold text-[#fdfaf3]">
                03. Talk while you roll
              </h2>
              <p className="text-sm text-[#fdfaf3]/70 mt-1.5 leading-relaxed">
                Join room voice chat directly in the browser with mute, speaker controls, and live speaking highlights.
              </p>
            </div>
          </section>
        </main>

        <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </div>
    );
  }

  // ───────────────────────────── RENDER: PRIVATE ROOM LOUNGE ─────────────────────────────
  if (room.status === 'waiting') {
    const canAddBot = isHost && room.seats.length < 4;
    const canStart = isHost && room.seats.length >= 2;

    return (
      <div className="min-h-screen parlor-table-bg flex flex-col text-[#fdfaf3]">
        <header className="w-full max-w-[1160px] mx-auto px-5 sm:px-8 h-16 flex items-center justify-between gap-4 border-b border-[#fdfaf3]/10">
          <span className="font-display text-xl font-bold text-[#fdfaf3] whitespace-nowrap shrink-0">
            Ludo Parlor
          </span>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setRulesOpen(true)}
              className="text-sm font-medium text-[#fdfaf3]/78 hover:text-[#fdfaf3] px-2.5 py-1.5 whitespace-nowrap cursor-pointer"
            >
              Rules
            </button>
            <button
              type="button"
              onClick={handleLeaveRoom}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#fdfaf3]/18 text-xs font-medium text-[#fdfaf3]/85 hover:bg-[#fdfaf3]/10 transition-colors whitespace-nowrap cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Leave</span>
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1160px] mx-auto px-5 sm:px-8 py-8 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Left: Room Code Share Card + Seats */}
          <div className="lg:col-span-7 space-y-6">
            <div className="rounded-2xl bg-[#0b2318]/92 border border-[#fdfaf3]/14 p-6 shadow-[0_20px_50px_rgba(0,0,0,0.42)]">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
                <div>
                  <p className="text-xs font-medium text-[#fdfaf3]/65">Private Room Code</p>
                  <div className="mt-1 font-mono text-4xl font-bold tracking-[0.22em] text-[#f4cf72] tabular-nums">
                    {room.code}
                  </div>
                  <p className="text-xs text-[#fdfaf3]/60 mt-1.5">
                    Share this code or invite link so friends can join your table.
                  </p>
                </div>

                <div className="flex sm:flex-col gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#c89b3c] hover:bg-[#d8ad4d] text-[#1c1306] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {copiedCode ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedCode ? 'Copied Code' : 'Copy Code'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyInviteLink}
                    className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-[#fdfaf3]/10 hover:bg-[#fdfaf3]/18 text-[#fdfaf3] text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer"
                  >
                    {copiedLink ? <Check className="w-4 h-4 text-[#7fe0ad]" /> : <Link2 className="w-4 h-4" />}
                    <span>{copiedLink ? 'Link Copied' : 'Copy Invite Link'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* 4 Color Seats */}
            <div>
              <div className="flex items-center justify-between gap-3 mb-3">
                <h2 className="font-display text-xl font-semibold flex items-center gap-2">
                  <Users className="w-5 h-5 text-[#e0b85c]" />
                  <span>Players ({room.seats.length}/4)</span>
                </h2>
                {canAddBot && (
                  <button
                    type="button"
                    onClick={handleAddBot}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#fdfaf3]/10 hover:bg-[#fdfaf3]/18 text-xs font-semibold text-[#fdfaf3] transition-colors cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Bot</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PLAYER_COLORS.map((color) => {
                  const meta = COLOR_META[color];
                  const occupant = room.seats.find((s) => s.color === color);
                  const isMe = occupant?.id === mySeatId;

                  return (
                    <div
                      key={color}
                      className="rounded-xl p-4 bg-[#0b2318]/88 border transition-colors flex items-center justify-between gap-3"
                      style={{
                        borderColor: isMe ? meta.ring : 'rgba(253, 250, 243, 0.12)',
                      }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className="w-10 h-10 rounded-full shrink-0 border-2 border-[#fdfaf3]/85 shadow-[0_4px_12px_rgba(0,0,0,0.35)]"
                          style={{
                            background: `radial-gradient(circle at 35% 30%, ${meta.light}, ${meta.primary} 60%, ${meta.dark})`,
                          }}
                        />
                        <div className="min-w-0">
                          {occupant ? (
                            <>
                              <div className="flex items-center gap-1.5">
                                <span className="text-sm font-semibold text-[#fdfaf3] truncate">
                                  {occupant.name}
                                </span>
                                {occupant.isHost && (
                                  <Crown className="w-3.5 h-3.5 text-[#e0b85c] shrink-0" />
                                )}
                              </div>
                              <p className="text-xs text-[#fdfaf3]/60">
                                {meta.label}
                                {isMe ? ' · You' : occupant.isBot ? ' · Computer' : occupant.inVoice ? ' · In voice' : ''}
                              </p>
                            </>
                          ) : (
                            <>
                              <div className="text-sm font-medium text-[#fdfaf3]/55">
                                Open seat
                              </div>
                              <p className="text-xs text-[#fdfaf3]/40">{meta.label}</p>
                            </>
                          )}
                        </div>
                      </div>

                      {occupant ? (
                        isHost && occupant.isBot ? (
                          <button
                            type="button"
                            onClick={() => handleRemoveBot(occupant.id)}
                            aria-label={`Remove ${occupant.name}`}
                            className="inline-flex items-center justify-center w-8 h-8 rounded-lg hover:bg-[#d9382e]/20 text-[#fdfaf3]/60 hover:text-[#ffb8b2] transition-colors cursor-pointer shrink-0"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        ) : null
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSelectColor(color)}
                          className="px-3 py-1.5 rounded-lg text-xs font-medium bg-[#fdfaf3]/10 hover:bg-[#fdfaf3]/18 text-[#fdfaf3] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Switch
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Host Game Settings & Start Button */}
            <div className="rounded-xl bg-[#0b2318]/88 border border-[#fdfaf3]/12 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
                <label className="flex items-center gap-2.5 text-[#fdfaf3]/85 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={room.settings.tripleSixPenalty}
                    disabled={!isHost}
                    onChange={() => socket?.emit('room:toggle-setting', { key: 'tripleSixPenalty' })}
                    className="w-4 h-4 accent-[#c89b3c] rounded cursor-pointer disabled:opacity-50"
                  />
                  <span>Skip turn on three consecutive 6s</span>
                </label>
                <label className="flex items-center gap-2.5 text-[#fdfaf3]/85 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={room.settings.captureGrantsBonusTurn}
                    disabled={!isHost}
                    onChange={() => socket?.emit('room:toggle-setting', { key: 'captureGrantsBonusTurn' })}
                    className="w-4 h-4 accent-[#c89b3c] rounded cursor-pointer disabled:opacity-50"
                  />
                  <span>Bonus roll on capture</span>
                </label>
              </div>

              {errorMsg && (
                <p className="text-xs text-[#ffb8b2] bg-[#d9382e]/15 border border-[#d9382e]/35 rounded-lg px-3 py-2">
                  {errorMsg}
                </p>
              )}

              {isHost ? (
                <button
                  type="button"
                  onClick={handleStartGame}
                  disabled={!canStart}
                  className="w-full h-12 rounded-xl bg-[#c89b3c] hover:bg-[#d8ad4d] active:scale-[0.99] text-[#1c1306] text-base font-semibold transition-all cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
                >
                  {canStart ? `Start Game (${room.seats.length} Players)` : 'Waiting for at least 2 players (or add a bot)'}
                </button>
              ) : (
                <div className="h-12 rounded-xl bg-[#fdfaf3]/6 border border-[#fdfaf3]/10 flex items-center justify-center text-sm text-[#fdfaf3]/75">
                  Waiting for the host to start the match...
                </div>
              )}
            </div>
          </div>

          {/* Right: Voice Chat & Lounge Chat */}
          <div className="lg:col-span-5 space-y-4">
            <VoiceBar voice={voice} seats={room.seats} mySeatId={mySeatId} />
            <ChatPanel activity={room.activity} onSendMessage={handleSendChat} />
          </div>
        </main>

        <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
      </div>
    );
  }

  // ───────────────────────────── RENDER: ACTIVE GAME TABLE & VICTORY ─────────────────────────────
  const turnBannerText =
    room.status === 'finished'
      ? 'Match complete'
      : activeSeat
        ? isMyTurn
          ? room.phase === 'rolling'
            ? 'Your turn — roll the dice'
            : 'Choose a highlighted piece'
          : `${activeSeat.name}'s turn`
        : 'Playing';

  return (
    <div className="min-h-screen parlor-table-bg flex flex-col text-[#fdfaf3]">
      {/* Compact Active Game Top Bar */}
      <header className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between gap-4 border-b border-[#fdfaf3]/10 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-display text-lg font-bold text-[#fdfaf3] whitespace-nowrap shrink-0">
            Ludo Parlor
          </span>
          <span aria-hidden="true" className="text-[#fdfaf3]/25 hidden sm:inline">
            |
          </span>
          <button
            type="button"
            onClick={handleCopyInviteLink}
            title="Copy room invite link"
            className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono font-semibold text-[#f4cf72] hover:text-[#ffe49e] tracking-wider whitespace-nowrap cursor-pointer"
          >
            <span>{room.code}</span>
            {copiedLink ? <Check className="w-3.5 h-3.5 text-[#7fe0ad]" /> : <Copy className="w-3.5 h-3.5 opacity-80" />}
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setSfxEnabled((v) => !v)}
            title={sfxEnabled ? 'Mute sound effects' : 'Unmute sound effects'}
            aria-label={sfxEnabled ? 'Mute sound effects' : 'Unmute sound effects'}
            className="inline-flex items-center justify-center w-9 h-9 rounded-lg hover:bg-[#fdfaf3]/10 text-[#fdfaf3]/80 hover:text-white transition-colors cursor-pointer"
          >
            {sfxEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-[#f29d98]" />}
          </button>
          <button
            type="button"
            onClick={() => setRulesOpen(true)}
            className="text-xs font-medium text-[#fdfaf3]/80 hover:text-white px-2.5 py-1.5 rounded-lg hover:bg-[#fdfaf3]/10 whitespace-nowrap cursor-pointer"
          >
            Rules
          </button>
          <button
            type="button"
            onClick={handleLeaveRoom}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#fdfaf3]/16 text-xs font-medium text-[#fdfaf3]/85 hover:bg-[#fdfaf3]/10 transition-colors whitespace-nowrap cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Leave</span>
          </button>
        </div>
      </header>

      {/* Main Game Table Grid */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-4 grid grid-cols-1 xl:grid-cols-12 gap-4 xl:gap-6 items-start">
        {/* Left Column (desktop): 2 Player Seats + Dice Turn Control */}
        <div className="hidden xl:flex xl:col-span-3 flex-col gap-3">
          {leftSeats.map((seat) => (
            <PlayerSeatCard
              key={seat.id}
              seat={seat}
              isCurrentTurn={room.currentTurnSeatId === seat.id}
              isMe={seat.id === mySeatId}
              isSpeaking={Boolean(voice.speakingSeatIds[seat.id]) && !seat.isMuted}
              turnPhase={room.phase}
            />
          ))}

          {/* Tactile Dice & Turn Control Box */}
          <div className="rounded-xl bg-[#0b2318]/92 border border-[#fdfaf3]/14 p-5 flex flex-col items-center text-center gap-3.5 mt-1 shadow-[0_12px_32px_rgba(0,0,0,0.34)]">
            <div className="space-y-0.5">
              <p className="text-xs text-[#fdfaf3]/60">Current Turn</p>
              <p
                className="text-sm font-semibold"
                style={{
                  color: activeSeat ? COLOR_META[activeSeat.color].ring : '#fdfaf3',
                }}
              >
                {turnBannerText}
              </p>
            </div>

            <Dice
              value={room.diceValue}
              rollId={room.rollId}
              canRoll={canRoll}
              onRoll={handleRoll}
              activeColor={activeSeat?.color ?? 'red'}
              size="lg"
            />

            {canRoll ? (
              <button
                type="button"
                onClick={handleRoll}
                className="w-full py-2.5 rounded-lg bg-[#c89b3c] hover:bg-[#d8ad4d] active:scale-[0.98] text-[#1c1306] text-sm font-semibold transition-all cursor-pointer"
              >
                Roll Dice
              </button>
            ) : (
              <p className="text-xs text-[#fdfaf3]/55">
                {room.phase === 'moving' && isMyTurn
                  ? 'Click a glowing piece on the board'
                  : 'Press Space when it is your turn'}
              </p>
            )}
          </div>
        </div>

        {/* Center Hero: The Ludo Board */}
        <div className="xl:col-span-6 flex flex-col items-center gap-3">
          {/* Mobile / Tablet compact player strip */}
          <div className="w-full grid grid-cols-2 sm:grid-cols-4 gap-2 xl:hidden">
            {orderedSeats.map((seat) => (
              <PlayerSeatCard
                key={seat.id}
                seat={seat}
                isCurrentTurn={room.currentTurnSeatId === seat.id}
                isMe={seat.id === mySeatId}
                isSpeaking={Boolean(voice.speakingSeatIds[seat.id]) && !seat.isMuted}
                turnPhase={room.phase}
              />
            ))}
          </div>

          <div className="w-full max-w-[min(92vw,630px,calc(100vh-118px))]">
            <LudoBoard
              seats={room.seats}
              currentTurnSeatId={room.currentTurnSeatId}
              mySeatId={mySeatId}
              movableTokenIndices={room.movableTokenIndices}
              phase={room.phase}
              onMoveToken={handleMoveToken}
            />
          </div>

          {/* Mobile / Tablet compact Dice Dock */}
          <div className="w-full max-w-[630px] xl:hidden rounded-xl bg-[#0b2318]/92 border border-[#fdfaf3]/14 px-4 py-3 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-[11px] text-[#fdfaf3]/60">Current Turn</p>
              <p
                className="text-sm font-semibold truncate"
                style={{
                  color: activeSeat ? COLOR_META[activeSeat.color].ring : '#fdfaf3',
                }}
              >
                {turnBannerText}
              </p>
            </div>
            <div className="flex items-center gap-3 shrink-0">
              {canRoll && (
                <button
                  type="button"
                  onClick={handleRoll}
                  className="px-4 py-2 rounded-lg bg-[#c89b3c] text-[#1c1306] text-xs font-semibold cursor-pointer whitespace-nowrap"
                >
                  Roll Dice
                </button>
              )}
              <Dice
                value={room.diceValue}
                rollId={room.rollId}
                canRoll={canRoll}
                onRoll={handleRoll}
                activeColor={activeSeat?.color ?? 'red'}
                size="sm"
              />
            </div>
          </div>
        </div>

        {/* Right Column: Remaining Seats + Voice Chat + Live Feed */}
        <div className="xl:col-span-3 flex flex-col gap-3">
          <div className="hidden xl:flex flex-col gap-3">
            {rightSeats.map((seat) => (
              <PlayerSeatCard
                key={seat.id}
                seat={seat}
                isCurrentTurn={room.currentTurnSeatId === seat.id}
                isMe={seat.id === mySeatId}
                isSpeaking={Boolean(voice.speakingSeatIds[seat.id]) && !seat.isMuted}
                turnPhase={room.phase}
              />
            ))}
          </div>

          <VoiceBar voice={voice} seats={room.seats} mySeatId={mySeatId} />
          <ChatPanel activity={room.activity} onSendMessage={handleSendChat} />
        </div>
      </main>

      {/* Victory Podium Overlay */}
      {room.status === 'finished' && (
        <div
          className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-black/68 backdrop-blur-[3px]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="victory-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#0e2a1e] border border-[#e0b85c]/40 shadow-[0_28px_80px_rgba(0,0,0,0.7)] p-6 text-center">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-[#c89b3c]/20 border border-[#e0b85c]/50 mb-3">
              <Crown className="w-7 h-7 text-[#f4cf72]" />
            </div>
            <h2 id="victory-title" className="font-display text-3xl font-bold text-[#fdfaf3]">
              {rankedSeats[0]?.name} Wins
            </h2>
            <p className="text-xs text-[#fdfaf3]/65 mt-1">Final standings for room {room.code}</p>

            <div className="mt-5 space-y-2 text-left">
              {rankedSeats.map((seat, idx) => {
                const meta = COLOR_META[seat.color];
                return (
                  <div
                    key={seat.id}
                    className="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl bg-[#081c14]/85 border border-[#fdfaf3]/10"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="font-mono text-sm font-bold text-[#e0b85c] w-5 tabular-nums">
                        #{idx + 1}
                      </span>
                      <span
                        className="w-3.5 h-3.5 rounded-full shrink-0 border border-white/80"
                        style={{ backgroundColor: meta.primary }}
                      />
                      <span className="text-sm font-semibold text-[#fdfaf3] truncate">
                        {seat.name}
                      </span>
                    </div>
                    <span className="text-xs text-[#fdfaf3]/60 tabular-nums shrink-0">
                      {seat.tokens.filter((t) => t === HOME_STEP).length}/4 home · {seat.captures} cap
                    </span>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 flex items-center gap-3">
              {isHost ? (
                <button
                  type="button"
                  onClick={handleRematch}
                  className="flex-1 inline-flex items-center justify-center gap-2 h-11 rounded-xl bg-[#c89b3c] hover:bg-[#d8ad4d] text-[#1c1306] text-sm font-semibold transition-colors cursor-pointer"
                >
                  <RotateCcw className="w-4 h-4" />
                  <span>Play Again</span>
                </button>
              ) : (
                <div className="flex-1 h-11 rounded-xl bg-[#fdfaf3]/8 flex items-center justify-center text-xs text-[#fdfaf3]/75">
                  Waiting for host rematch
                </div>
              )}
              <button
                type="button"
                onClick={handleLeaveRoom}
                className="px-4 h-11 rounded-xl border border-[#fdfaf3]/18 text-sm font-medium text-[#fdfaf3]/85 hover:bg-[#fdfaf3]/10 transition-colors cursor-pointer"
              >
                Leave
              </button>
            </div>
          </div>
        </div>
      )}

      <RulesModal open={rulesOpen} onClose={() => setRulesOpen(false)} />
    </div>
  );
}
