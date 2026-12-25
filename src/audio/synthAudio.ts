/**
 * Procedural Web Audio API synthesizer for ByteMon Academy SFX and ambient RPG chords.
 * Zero external audio files -> zero 404 errors and works 100% offline.
 */

export class SynthAudio {
  private ctx: AudioContext | null = null;
  private musicTimer: number | null = null;
  private stepIdx = 0;
  public muted = false;
  public musicEnabled = true;

  private ensureContext(): AudioContext | null {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
  }

  private playTone(
    freq: number,
    duration: number,
    type: OscillatorType = 'triangle',
    gainPeak = 0.08,
    endFreq?: number,
    delay = 0,
  ): void {
    const ctx = this.ensureContext();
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
    gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.03);
  }

  public playClick(): void {
    this.playTone(540, 0.06, 'sine', 0.05, 680);
  }

  public playPortal(): void {
    this.playTone(260, 0.25, 'triangle', 0.09, 620, 0);
    this.playTone(390, 0.28, 'sine', 0.07, 780, 0.07);
  }

  public playHit(isCrit = false): void {
    if (isCrit) {
      this.playTone(440, 0.12, 'sawtooth', 0.07, 880, 0);
      this.playTone(660, 0.18, 'triangle', 0.08, 1120, 0.08);
    } else {
      this.playTone(240, 0.13, 'square', 0.055, 110, 0);
    }
  }

  public playMiss(): void {
    this.playTone(220, 0.16, 'sawtooth', 0.05, 130);
    this.playTone(165, 0.22, 'triangle', 0.05, 100, 0.08);
  }

  public playCapture(): void {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((n, idx) => this.playTone(n, 0.18, 'triangle', 0.08, undefined, idx * 0.09));
  }

  public playVictory(): void {
    const notes = [523.25, 659.25, 783.99, 659.25, 1046.5];
    const times = [0, 0.1, 0.2, 0.34, 0.44];
    notes.forEach((n, idx) => this.playTone(n, idx === 4 ? 0.42 : 0.14, 'triangle', 0.09, undefined, times[idx]));
  }

  public playBattleStart(): void {
    this.playTone(330, 0.1, 'square', 0.045, 440, 0);
    this.playTone(440, 0.1, 'square', 0.045, 587, 0.09);
    this.playTone(587, 0.22, 'sawtooth', 0.045, 220, 0.18);
  }

  public playFootstep(): void {
    this.playTone(95 + Math.random() * 24, 0.045, 'triangle', 0.018, 52);
  }

  public playBallWobble(): void {
    this.playTone(320, 0.09, 'sine', 0.055, 210, 0);
    this.playTone(280, 0.09, 'sine', 0.055, 380, 0.12);
  }

  public playPunch(heavy = false): void {
    this.playTone(heavy ? 160 : 210, heavy ? 0.14 : 0.09, 'sawtooth', heavy ? 0.11 : 0.08, 48);
    this.playTone(heavy ? 320 : 420, 0.07, 'square', 0.045, 90, 0.02);
  }

  public playWhoosh(): void {
    this.playTone(460, 0.15, 'triangle', 0.06, 140, 0);
    this.playTone(280, 0.14, 'sine', 0.04, 620, 0.03);
  }

  public playSlam(): void {
    this.playTone(125, 0.28, 'sawtooth', 0.13, 36, 0);
    this.playTone(82, 0.34, 'triangle', 0.12, 30, 0.02);
    this.playTone(520, 0.14, 'square', 0.035, 110, 0.04);
  }

  public playParry(): void {
    this.playTone(720, 0.12, 'triangle', 0.09, 1280, 0);
    this.playTone(1040, 0.18, 'sine', 0.08, 1520, 0.04);
  }

  public startAmbient(): void {
    if (this.musicTimer !== null || !this.musicEnabled || this.muted) return;
    const chords = [
      [220, 261.63, 329.63, 392.0],
      [174.61, 220, 261.63, 329.63],
      [196.0, 246.94, 293.66, 392.0],
      [164.81, 196.0, 246.94, 329.63],
    ];
    this.musicTimer = window.setInterval(() => {
      if (this.muted || !this.musicEnabled || !this.ctx || this.ctx.state !== 'running') return;
      const chord = chords[this.stepIdx % chords.length];
      this.stepIdx++;
      chord.forEach((freq, i) => {
        this.playTone(freq, 1.35, i === 0 ? 'triangle' : 'sine', i === 0 ? 0.018 : 0.012, undefined, i * 0.14);
      });
    }, 2400);
  }

  public stopAmbient(): void {
    if (this.musicTimer !== null) {
      window.clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
  }

  public dispose(): void {
    this.stopAmbient();
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
