import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { VoicePeerState } from '../shared/ludo.ts';

const ICE_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

type PeerSignal =
  | { type: 'offer'; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; sdp: RTCSessionDescriptionInit }
  | { type: 'candidate'; candidate: RTCIceCandidateInit };

export interface UseVoiceChatResult {
  inVoice: boolean;
  isJoining: boolean;
  isMuted: boolean;
  isDeafened: boolean;
  localLevel: number;
  error: string | null;
  peers: VoicePeerState[];
  speakingSeatIds: Record<string, boolean>;
  peerConnectionStates: Record<string, RTCPeerConnectionState>;
  mutedPeerSeatIds: Record<string, boolean>;
  joinVoice: () => Promise<void>;
  leaveVoice: () => void;
  toggleMute: () => void;
  toggleDeafen: () => void;
  togglePeerMute: (seatId: string) => void;
}

export function useVoiceChat(socket: Socket | null, mySeatId: string | null): UseVoiceChatResult {
  const [inVoice, setInVoice] = useState(false);
  const [isJoining, setIsJoining] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [isDeafened, setIsDeafened] = useState(false);
  const [localLevel, setLocalLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [peers, setPeers] = useState<VoicePeerState[]>([]);
  const [speakingSeatIds, setSpeakingSeatIds] = useState<Record<string, boolean>>({});
  const [peerConnectionStates, setPeerConnectionStates] = useState<Record<string, RTCPeerConnectionState>>({});
  const [mutedPeerSeatIds, setMutedPeerSeatIds] = useState<Record<string, boolean>>({});

  const localStreamRef = useRef<MediaStream | null>(null);
  const pcMapRef = useRef<Map<string, RTCPeerConnection>>(new Map());
  const audioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const peerSeatMapRef = useRef<Map<string, string>>(new Map());
  const audioCtxRef = useRef<AudioContext | null>(null);
  const meterTimerRef = useRef<number | null>(null);
  const inVoiceRef = useRef(false);
  const isMutedRef = useRef(false);
  const isDeafenedRef = useRef(false);
  const mutedPeersRef = useRef<Record<string, boolean>>({});
  const lastSpeakingRef = useRef(false);

  useEffect(() => {
    inVoiceRef.current = inVoice;
  }, [inVoice]);

  useEffect(() => {
    isMutedRef.current = isMuted;
  }, [isMuted]);

  useEffect(() => {
    isDeafenedRef.current = isDeafened;
    audioElsRef.current.forEach((audio, peerSocketId) => {
      const seatId = peerSeatMapRef.current.get(peerSocketId);
      audio.muted = isDeafened || Boolean(seatId && mutedPeersRef.current[seatId]);
    });
  }, [isDeafened]);

  useEffect(() => {
    mutedPeersRef.current = mutedPeerSeatIds;
    audioElsRef.current.forEach((audio, peerSocketId) => {
      const seatId = peerSeatMapRef.current.get(peerSocketId);
      audio.muted = isDeafenedRef.current || Boolean(seatId && mutedPeerSeatIds[seatId]);
    });
  }, [mutedPeerSeatIds]);

  const cleanupPeer = useCallback((peerSocketId: string) => {
    const pc = pcMapRef.current.get(peerSocketId);
    if (pc) {
      pc.onicecandidate = null;
      pc.ontrack = null;
      pc.onconnectionstatechange = null;
      pc.close();
      pcMapRef.current.delete(peerSocketId);
    }
    const audio = audioElsRef.current.get(peerSocketId);
    if (audio) {
      audio.srcObject = null;
      audio.remove();
      audioElsRef.current.delete(peerSocketId);
    }
    const seatId = peerSeatMapRef.current.get(peerSocketId);
    peerSeatMapRef.current.delete(peerSocketId);
    setPeerConnectionStates((prev) => {
      if (!(peerSocketId in prev)) return prev;
      const next = { ...prev };
      delete next[peerSocketId];
      return next;
    });
    if (seatId) {
      setSpeakingSeatIds((prev) => {
        if (!prev[seatId]) return prev;
        return { ...prev, [seatId]: false };
      });
    }
  }, []);

  const stopMeter = useCallback(() => {
    if (meterTimerRef.current !== null) {
      window.clearInterval(meterTimerRef.current);
      meterTimerRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setLocalLevel(0);
    if (lastSpeakingRef.current && socket && mySeatId) {
      lastSpeakingRef.current = false;
      socket.emit('voice:speaking', { speaking: false });
      setSpeakingSeatIds((prev) => ({ ...prev, [mySeatId]: false }));
    }
  }, [socket, mySeatId]);

  const tearDownAll = useCallback(() => {
    stopMeter();
    Array.from(pcMapRef.current.keys()).forEach(cleanupPeer);
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
  }, [cleanupPeer, stopMeter]);

  const createPeerConnection = useCallback(
    (peerSocketId: string, peerSeatId: string): RTCPeerConnection => {
      const existing = pcMapRef.current.get(peerSocketId);
      if (existing) return existing;

      peerSeatMapRef.current.set(peerSocketId, peerSeatId);
      const pc = new RTCPeerConnection(ICE_CONFIG);
      pcMapRef.current.set(peerSocketId, pc);

      if (localStreamRef.current) {
        localStreamRef.current.getTracks().forEach((track) => {
          pc.addTrack(track, localStreamRef.current!);
        });
      }

      pc.onicecandidate = (event) => {
        if (event.candidate && socket) {
          socket.emit('voice:signal', {
            to: peerSocketId,
            signal: { type: 'candidate', candidate: event.candidate.toJSON() } satisfies PeerSignal,
          });
        }
      };

      pc.onconnectionstatechange = () => {
        setPeerConnectionStates((prev) => ({
          ...prev,
          [peerSocketId]: pc.connectionState,
        }));
      };

      pc.ontrack = (event) => {
        let audio = audioElsRef.current.get(peerSocketId);
        if (!audio) {
          audio = document.createElement('audio');
          audio.autoplay = true;
          audio.setAttribute('playsinline', 'true');
          audio.muted = isDeafenedRef.current || Boolean(mutedPeersRef.current[peerSeatId]);
          document.body.appendChild(audio);
          audioElsRef.current.set(peerSocketId, audio);
        }
        const [stream] = event.streams;
        if (stream && audio.srcObject !== stream) {
          audio.srcObject = stream;
          audio.play().catch(() => {
            // Autoplay fallback handled by user interaction elsewhere
          });
        }
      };

      return pc;
    },
    [socket]
  );

  const callPeer = useCallback(
    async (peerSocketId: string, peerSeatId: string) => {
      if (!socket || !inVoiceRef.current) return;
      const pc = createPeerConnection(peerSocketId, peerSeatId);
      try {
        const offer = await pc.createOffer({ offerToReceiveAudio: true });
        await pc.setLocalDescription(offer);
        socket.emit('voice:signal', {
          to: peerSocketId,
          signal: { type: 'offer', sdp: offer } satisfies PeerSignal,
        });
      } catch {
        // Ignore transient signaling errors
      }
    },
    [socket, createPeerConnection]
  );

  const startLocalMeter = useCallback(
    (stream: MediaStream) => {
      stopMeter();
      try {
        const AudioCtx =
          window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.6;
        source.connect(analyser);

        const data = new Uint8Array(analyser.frequencyBinCount);
        meterTimerRef.current = window.setInterval(() => {
          if (!inVoiceRef.current || isMutedRef.current) {
            setLocalLevel(0);
            if (lastSpeakingRef.current) {
              lastSpeakingRef.current = false;
              socket?.emit('voice:speaking', { speaking: false });
              if (mySeatId) {
                setSpeakingSeatIds((prev) => ({ ...prev, [mySeatId]: false }));
              }
            }
            return;
          }
          analyser.getByteTimeDomainData(data);
          let sumSq = 0;
          for (let i = 0; i < data.length; i++) {
            const norm = (data[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / data.length);
          const level = Math.min(1, rms * 5.2);
          setLocalLevel(level);
          const speaking = rms > 0.032;
          if (speaking !== lastSpeakingRef.current) {
            lastSpeakingRef.current = speaking;
            socket?.emit('voice:speaking', { speaking });
            if (mySeatId) {
              setSpeakingSeatIds((prev) => ({ ...prev, [mySeatId]: speaking }));
            }
          }
        }, 90);
      } catch {
        // Level meter optional if AudioContext blocked
      }
    },
    [socket, mySeatId, stopMeter]
  );

  const joinVoice = useCallback(async () => {
    if (!socket || inVoiceRef.current || isJoining) return;
    setIsJoining(true);
    setError(null);

    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        throw new Error('Microphone access is not supported in this browser.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      localStreamRef.current = stream;
      setInVoice(true);
      inVoiceRef.current = true;
      setIsMuted(false);
      isMutedRef.current = false;
      startLocalMeter(stream);

      socket.emit('voice:join', { muted: false }, (res?: { ok: boolean; peers?: VoicePeerState[] }) => {
        if (!res?.ok) {
          setError('Could not join room voice chat.');
          tearDownAll();
          setInVoice(false);
          inVoiceRef.current = false;
          return;
        }
        const existingPeers = res.peers ?? [];
        for (const peer of existingPeers) {
          if (peer.socketId !== socket.id) {
            // Newly joined peer initiates offers to existing peers
            callPeer(peer.socketId, peer.seatId);
          }
        }
      });
    } catch (err) {
      const msg =
        err instanceof DOMException && err.name === 'NotAllowedError'
          ? 'Microphone permission was denied. Allow mic access in your browser bar to talk.'
          : err instanceof DOMException && err.name === 'NotFoundError'
            ? 'No microphone was detected on this device.'
            : 'Could not start voice chat. Check your microphone and try again.';
      setError(msg);
      tearDownAll();
      setInVoice(false);
      inVoiceRef.current = false;
    } finally {
      setIsJoining(false);
    }
  }, [socket, isJoining, startLocalMeter, tearDownAll, callPeer]);

  const leaveVoice = useCallback(() => {
    if (socket && inVoiceRef.current) {
      socket.emit('voice:leave');
    }
    tearDownAll();
    setInVoice(false);
    inVoiceRef.current = false;
    setIsMuted(false);
    isMutedRef.current = false;
    setError(null);
  }, [socket, tearDownAll]);

  const toggleMute = useCallback(() => {
    if (!localStreamRef.current || !inVoiceRef.current) return;
    const nextMuted = !isMutedRef.current;
    localStreamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = !nextMuted;
    });
    setIsMuted(nextMuted);
    isMutedRef.current = nextMuted;
    socket?.emit('voice:mute', { muted: nextMuted });
  }, [socket]);

  const toggleDeafen = useCallback(() => {
    setIsDeafened((prev) => !prev);
  }, []);

  const togglePeerMute = useCallback((seatId: string) => {
    setMutedPeerSeatIds((prev) => ({
      ...prev,
      [seatId]: !prev[seatId],
    }));
  }, []);

  useEffect(() => {
    if (!socket) return;

    const handlePeers = (nextPeers: VoicePeerState[]) => {
      setPeers(nextPeers);
    };

    const handlePeerJoined = (peer: VoicePeerState) => {
      // Wait for the newcomer's offer; create passive PC if we're already in voice
      if (inVoiceRef.current && peer.socketId !== socket.id) {
        createPeerConnection(peer.socketId, peer.seatId);
      }
    };

    const handlePeerLeft = (payload: { socketId: string; seatId: string }) => {
      cleanupPeer(payload.socketId);
    };

    const handleSignal = async (payload: { from: string; seatId: string; signal: PeerSignal }) => {
      if (!inVoiceRef.current || !payload?.from || !payload?.signal) return;
      const pc = createPeerConnection(payload.from, payload.seatId);
      const { signal } = payload;

      try {
        if (signal.type === 'offer') {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          socket.emit('voice:signal', {
            to: payload.from,
            signal: { type: 'answer', sdp: answer } satisfies PeerSignal,
          });
        } else if (signal.type === 'answer') {
          await pc.setRemoteDescription(new RTCSessionDescription(signal.sdp));
        } else if (signal.type === 'candidate' && signal.candidate) {
          await pc.addIceCandidate(new RTCIceCandidate(signal.candidate));
        }
      } catch {
        // Ignore stale candidate or glare error
      }
    };

    const handleSpeaking = (payload: { seatId: string; speaking: boolean }) => {
      setSpeakingSeatIds((prev) => ({
        ...prev,
        [payload.seatId]: payload.speaking,
      }));
    };

    socket.on('voice:peers', handlePeers);
    socket.on('voice:peer-joined', handlePeerJoined);
    socket.on('voice:peer-left', handlePeerLeft);
    socket.on('voice:signal', handleSignal);
    socket.on('voice:speaking', handleSpeaking);

    return () => {
      socket.off('voice:peers', handlePeers);
      socket.off('voice:peer-joined', handlePeerJoined);
      socket.off('voice:peer-left', handlePeerLeft);
      socket.off('voice:signal', handleSignal);
      socket.off('voice:speaking', handleSpeaking);
    };
  }, [socket, cleanupPeer, createPeerConnection]);

  useEffect(() => {
    return () => {
      tearDownAll();
    };
  }, [tearDownAll]);

  return {
    inVoice,
    isJoining,
    isMuted,
    isDeafened,
    localLevel,
    error,
    peers,
    speakingSeatIds,
    peerConnectionStates,
    mutedPeerSeatIds,
    joinVoice,
    leaveVoice,
    toggleMute,
    toggleDeafen,
    togglePeerMute,
  };
}
