import { SimEvent } from '@conduit/engine';

// C4 minor pentatonic frequencies (Hz)
const PENTATONIC = [261.63, 311.13, 349.23, 392.0, 466.16, 523.25];

export class ProceduralAudio {
  private ctx: AudioContext | null = null;
  private filter: BiquadFilterNode | null = null;
  private masterGain: GainNode | null = null;
  private muted = true;
  private noteIndex = 0;

  isMuted(): boolean {
    return this.muted;
  }

  /**
   * Unmutes and creates AudioContext strictly inside a user gesture.
   */
  toggleMute(): boolean {
    this.muted = !this.muted;
    if (!this.muted) {
      this.ensureContext();
    } else if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  private ensureContext(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtor) return;
      this.ctx = new AudioCtor();
      this.filter = this.ctx.createBiquadFilter();
      this.filter.type = 'lowpass';
      this.filter.frequency.value = 2400;

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.22;

      this.filter.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    if (this.masterGain && !this.muted) {
      this.masterGain.gain.setTargetAtTime(0.22, this.ctx.currentTime, 0.02);
    }
  }

  updateCongestion(avgCongestion: number): void {
    if (this.muted || !this.ctx || !this.filter) return;
    const cutoff = 3200 - Math.min(1, Math.max(0, avgCongestion)) * 2100;
    this.filter.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.08);
  }

  handleEvents(events: SimEvent[]): void {
    if (this.muted || !this.ctx || !this.filter) return;

    for (const ev of events) {
      switch (ev.type) {
        case 'DELIVERED': {
          const freq = PENTATONIC[this.noteIndex % PENTATONIC.length]!;
          this.noteIndex += 1;
          const dur = (ev.weight ?? 1) > 1 ? 0.14 : 0.08;
          this.playTone(freq, 'sine', dur, (ev.weight ?? 1) > 1 ? 0.18 : 0.1);
          break;
        }
        case 'CACHE_HIT':
          this.playTone(783.99, 'triangle', 0.07, 0.1);
          break;
        case 'BATCH_EMIT':
          this.playTone(196.0, 'triangle', 0.11, 0.14);
          break;
        case 'OVERCLOCK':
          this.playSweep(220, 880, 0.28, 0.22);
          break;
        case 'COLLAPSED':
          this.playSweep(180, 58, 0.4, 0.26);
          break;
        case 'WAVE_CLEAR':
          this.playTone(523.25, 'sine', 0.18, 0.16);
          break;
        default:
          break;
      }
    }
  }

  private playTone(freq: number, type: OscillatorType, duration: number, peakGain: number): void {
    if (!this.ctx || !this.filter) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.filter);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playSweep(startFreq: number, endFreq: number, duration: number, peakGain: number): void {
    if (!this.ctx || !this.filter) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(startFreq, now);
    osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(peakGain, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(gain);
    gain.connect(this.filter);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.filter = null;
      this.masterGain = null;
    }
  }
}
