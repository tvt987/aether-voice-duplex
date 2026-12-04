/**
 * Real Web Audio API Studio Test-Tone Synthesizer for Full-Duplex Barge-In Verification.
 *
 * Generates a warm low-pass-filtered harmonic AI downlink carrier (A3/E4/A4 triad)
 * and executes a genuine exponential gain fade-out ramp (default 80ms) after the
 * configured Silero VAD detection window when Human Barge-In fires.
 */

export class DuplexAudioSynthesizer {
  private ctx: AudioContext | null = null;
  private aiGain: GainNode | null = null;
  private oscList: OscillatorNode[] = [];
  private lfoOsc: OscillatorNode | null = null;
  private isPlaying = false;
  private recoverTimer: number | null = null;

  public start(): boolean {
    if (typeof window === "undefined") {
      return false;
    }
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) {
      return false;
    }

    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") {
      void this.ctx.resume();
    }
    if (this.isPlaying) {
      return true;
    }

    const now = this.ctx.currentTime;
    const filter = this.ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(980, now);
    filter.Q.setValueAtTime(1.2, now);

    const masterGain = this.ctx.createGain();
    masterGain.gain.setValueAtTime(0.0001, now);
    masterGain.gain.exponentialRampToValueAtTime(0.11, now + 0.14);

    // Subtle vocal formant amplitude cadence (3.8 Hz syllable envelope)
    const modGain = this.ctx.createGain();
    modGain.gain.setValueAtTime(0.025, now);
    const lfo = this.ctx.createOscillator();
    lfo.type = "sine";
    lfo.frequency.setValueAtTime(3.8, now);
    lfo.connect(modGain);
    modGain.connect(filter.frequency);
    lfo.start(now);
    this.lfoOsc = lfo;

    const partials: Array<{ freq: number; type: OscillatorType; gain: number }> = [
      { freq: 220, type: "triangle", gain: 0.48 },
      { freq: 329.63, type: "sine", gain: 0.3 },
      { freq: 440, type: "sine", gain: 0.18 },
    ];

    this.oscList = partials.map((p) => {
      const osc = this.ctx!.createOscillator();
      const g = this.ctx!.createGain();
      osc.type = p.type;
      osc.frequency.setValueAtTime(p.freq, now);
      g.gain.setValueAtTime(p.gain, now);
      osc.connect(g);
      g.connect(filter);
      osc.start(now);
      return osc;
    });

    filter.connect(masterGain);
    masterGain.connect(this.ctx.destination);

    this.aiGain = masterGain;
    this.isPlaying = true;
    return true;
  }

  public stop(): void {
    if (this.recoverTimer !== null) {
      window.clearTimeout(this.recoverTimer);
      this.recoverTimer = null;
    }
    if (this.ctx && this.aiGain) {
      const now = this.ctx.currentTime;
      this.aiGain.gain.cancelScheduledValues(now);
      this.aiGain.gain.setValueAtTime(Math.max(0.0001, this.aiGain.gain.value), now);
      this.aiGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.05);
    }
    const oscs = this.oscList;
    const lfo = this.lfoOsc;
    this.oscList = [];
    this.lfoOsc = null;
    this.isPlaying = false;

    window.setTimeout(() => {
      for (const osc of oscs) {
        try {
          osc.stop();
          osc.disconnect();
        } catch {
          // already stopped
        }
      }
      if (lfo) {
        try {
          lfo.stop();
          lfo.disconnect();
        } catch {
          // already stopped
        }
      }
    }, 65);
  }

  /**
   * Fires a short cyan uplink burst cue and executes a real exponential
   * fade-out ramp on the AI downlink gain node after vadDetectionMs + flushMs.
   */
  public triggerBargeIn(vadDetectionMs: number, bufferFlushMs: number, fadeOutMs: number): void {
    if (!this.isPlaying || !this.ctx || !this.aiGain) {
      return;
    }
    const now = this.ctx.currentTime;

    // 1. Crisp 65ms human uplink transient cue (340Hz -> 520Hz)
    const cueOsc = this.ctx.createOscillator();
    const cueGain = this.ctx.createGain();
    cueOsc.type = "sine";
    cueOsc.frequency.setValueAtTime(340, now);
    cueOsc.frequency.exponentialRampToValueAtTime(520, now + 0.065);
    cueGain.gain.setValueAtTime(0.0001, now);
    cueGain.gain.linearRampToValueAtTime(0.085, now + 0.012);
    cueGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.085);
    cueOsc.connect(cueGain);
    cueGain.connect(this.ctx.destination);
    cueOsc.start(now);
    cueOsc.stop(now + 0.095);

    // 2. Real exponential fade-out on AI downlink after VAD + flush latency
    const cutStart = now + Math.max(0.01, (vadDetectionMs + bufferFlushMs) / 1000);
    const fadeSec = Math.max(0.01, fadeOutMs / 1000);

    this.aiGain.gain.cancelScheduledValues(now);
    const currentGain = Math.max(0.0001, this.aiGain.gain.value);
    this.aiGain.gain.setValueAtTime(currentGain, cutStart);
    this.aiGain.gain.exponentialRampToValueAtTime(0.0001, cutStart + fadeSec);
    this.aiGain.gain.linearRampToValueAtTime(0.0, cutStart + fadeSec + 0.005);

    // 3. Smoothly resume AI carrier after turn-yield hold (1.7s)
    if (this.recoverTimer !== null) {
      window.clearTimeout(this.recoverTimer);
    }
    const holdTotalMs = vadDetectionMs + bufferFlushMs + fadeOutMs + 1500;
    this.recoverTimer = window.setTimeout(() => {
      if (!this.isPlaying || !this.ctx || !this.aiGain) {
        return;
      }
      const resumeAt = this.ctx.currentTime;
      this.aiGain.gain.cancelScheduledValues(resumeAt);
      this.aiGain.gain.setValueAtTime(0.0001, resumeAt);
      this.aiGain.gain.exponentialRampToValueAtTime(0.11, resumeAt + 0.28);
    }, holdTotalMs);
  }

  public dispose(): void {
    this.stop();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
