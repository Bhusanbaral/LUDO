import type { MoveSoundEvent } from '../shared/ludo.ts';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  public isEnabled(): boolean {
    return this.enabled;
  }

  private getContext(): AudioContext | null {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private tone(
    freq: number,
    duration: number,
    type: OscillatorType = 'sine',
    volume = 0.08,
    delay = 0,
    endFreq?: number
  ): void {
    const ctx = this.getContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), now + duration);
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  public playDiceRoll(): void {
    // Soft wooden clacks simulating a dice tumble
    const clacks = [0, 0.055, 0.115, 0.175, 0.245];
    clacks.forEach((delay, idx) => {
      const freq = 320 + idx * 45 + (idx % 2 === 0 ? 35 : -25);
      this.tone(freq, 0.045, 'triangle', 0.075, delay, 160);
    });
  }

  public playSix(): void {
    this.playDiceRoll();
    this.tone(523.25, 0.14, 'triangle', 0.07, 0.28);
    this.tone(659.25, 0.16, 'triangle', 0.075, 0.36);
    this.tone(783.99, 0.24, 'sine', 0.08, 0.44);
  }

  public playTripleSix(): void {
    this.tone(330, 0.16, 'sawtooth', 0.045, 0, 260);
    this.tone(246.94, 0.25, 'sawtooth', 0.045, 0.14, 170);
  }

  public playMove(): void {
    this.tone(420, 0.075, 'sine', 0.08, 0, 560);
  }

  public playCapture(): void {
    this.tone(260, 0.11, 'triangle', 0.11, 0, 110);
    this.tone(520, 0.14, 'triangle', 0.08, 0.07, 740);
    this.tone(780, 0.18, 'sine', 0.07, 0.14);
  }

  public playHome(): void {
    this.tone(523.25, 0.14, 'sine', 0.085, 0);
    this.tone(659.25, 0.14, 'sine', 0.085, 0.09);
    this.tone(783.99, 0.16, 'sine', 0.085, 0.18);
    this.tone(1046.5, 0.34, 'triangle', 0.095, 0.28);
  }

  public playWin(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const times = [0, 0.11, 0.22, 0.34, 0.48, 0.6];
    notes.forEach((n, i) => {
      this.tone(n, i === notes.length - 1 ? 0.55 : 0.18, 'triangle', 0.09, times[i]);
    });
  }

  public playEvent(event: MoveSoundEvent): void {
    switch (event.type) {
      case 'roll':
        this.playDiceRoll();
        break;
      case 'six':
        this.playSix();
        break;
      case 'tripleSix':
        this.playTripleSix();
        break;
      case 'move':
        this.playMove();
        break;
      case 'capture':
        this.playCapture();
        break;
      case 'home':
        this.playHome();
        break;
      case 'win':
        this.playWin();
        break;
    }
  }
}

export const soundEngine = new SoundEngine();
