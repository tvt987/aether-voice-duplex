/**
 * Wave 19F Opt-In Procedural Web Audio Abbey-Road Duplex Studio Foley Engine.
 *
 * Strictly muted by default (`enabled = false`): creates ZERO AudioContext until
 * the user explicitly clicks the Sound toggle pill. Synthesizes:
 *  1. Acoustically-damped control-room booth bed (filtered pink-ish room floor + 110 Hz warm desk hum)
 *  2. Dual-channel harmonic formant-pulse voice turn-taking busses (Human Caller vs AI Voice Host)
 *  3. Crisp AEC echo-canceller convergence double-tick on Echo Clean lock-in
 *  4. Instant Barge-In interrupt chime + genuine exponential fade-out ramp on AI downlink
 *
 * Auto-silences immediately on `tvt:pause-bg-webgl` (Docs drawer open),
 * `document.hidden` (tab switch), manual pause, or `dispose()`, with a safe
 * no-op fallback whenever Web Audio API is unavailable.
 */

import type { DuplexActivityPhaseId } from './duplexActivityDirector';

export interface StudioAudioParamLike {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  linearRampToValueAtTime(value: number, endTime: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
  setTargetAtTime?(target: number, startTime: number, timeConstant: number): unknown;
  cancelScheduledValues(cancelTime: number): unknown;
}

export interface StudioAudioNodeLike {
  connect(destination: StudioAudioNodeLike | StudioAudioParamLike): unknown;
  disconnect(): void;
}

export interface StudioGainNodeLike extends StudioAudioNodeLike {
  readonly gain: StudioAudioParamLike;
}

export interface StudioBiquadFilterLike extends StudioAudioNodeLike {
  type: BiquadFilterType;
  readonly frequency: StudioAudioParamLike;
  readonly Q: StudioAudioParamLike;
}

export interface StudioOscillatorLike extends StudioAudioNodeLike {
  type: OscillatorType;
  readonly frequency: StudioAudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface StudioBufferSourceLike extends StudioAudioNodeLike {
  buffer: AudioBuffer | null;
  loop: boolean;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface StudioAudioContextLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: AudioContextState | string;
  readonly destination: StudioAudioNodeLike;
  createGain(): StudioGainNodeLike;
  createOscillator(): StudioOscillatorLike;
  createBiquadFilter(): StudioBiquadFilterLike;
  createBuffer(numberOfChannels: number, length: number, sampleRate: number): AudioBuffer;
  createBufferSource(): StudioBufferSourceLike;
  resume(): Promise<void> | void;
  suspend(): Promise<void> | void;
  close(): Promise<void> | void;
}

export type AudioContextFactory = () => StudioAudioContextLike | null;

export interface StudioVoiceAudioFoleyOptions {
  readonly createContext?: AudioContextFactory;
  readonly initialPhase?: DuplexActivityPhaseId;
}

export interface StudioFoleyPhaseMix {
  readonly callerGain: number;
  readonly aiGain: number;
  readonly bedGain: number;
}

const PHASE_AUDIO_MIX: Readonly<Record<DuplexActivityPhaseId, StudioFoleyPhaseMix>> = {
  human_speaks: { callerGain: 0.055, aiGain: 0.004, bedGain: 0.016 },
  ai_reply: { callerGain: 0.004, aiGain: 0.068, bedGain: 0.016 },
  barge_in: { callerGain: 0.064, aiGain: 0.0002, bedGain: 0.018 },
  echo_clean: { callerGain: 0.026, aiGain: 0.032, bedGain: 0.014 },
};

export function resolvePhaseAudioMix(phase: DuplexActivityPhaseId): StudioFoleyPhaseMix {
  return PHASE_AUDIO_MIX[phase];
}

function defaultAudioContextFactory(): StudioAudioContextLike | null {
  if (typeof window === 'undefined') return null;
  const Ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor() as unknown as StudioAudioContextLike;
  } catch {
    return null;
  }
}

export class StudioVoiceAudioFoley {
  private readonly createContext: AudioContextFactory;
  private ctx: StudioAudioContextLike | null = null;
  private masterGain: StudioGainNodeLike | null = null;
  private bedGain: StudioGainNodeLike | null = null;
  private callerGain: StudioGainNodeLike | null = null;
  private aiGain: StudioGainNodeLike | null = null;

  private activeOscs: StudioOscillatorLike[] = [];
  private activeBuffers: StudioBufferSourceLike[] = [];
  private recoverTimer: ReturnType<typeof setTimeout> | null = null;
  private stopTimer: ReturnType<typeof setTimeout> | null = null;

  private enabled = false;
  private isDocumentHidden = false;
  private isModalPaused = false;
  private isExternalPaused = false;
  private isDisposed = false;
  private listenersAttached = false;
  private currentPhase: DuplexActivityPhaseId;
  private bargeInCueCount = 0;
  private aecTickCount = 0;
  private tourCueCount = 0;

  public constructor(options: StudioVoiceAudioFoleyOptions = {}) {
    this.createContext = options.createContext ?? defaultAudioContextFactory;
    this.currentPhase = options.initialPhase ?? 'human_speaks';
  }

  public get isEnabled(): boolean {
    return this.enabled;
  }

  public get hasAudioContext(): boolean {
    return this.ctx !== null;
  }

  public get isSilenced(): boolean {
    return !this.enabled || this.isDocumentHidden || this.isModalPaused || this.isExternalPaused;
  }

  public get phase(): DuplexActivityPhaseId {
    return this.currentPhase;
  }

  public get telemetryCounts(): {
    readonly bargeInCues: number;
    readonly aecTicks: number;
    readonly tourCues: number;
  } {
    return {
      bargeInCues: this.bargeInCueCount,
      aecTicks: this.aecTickCount,
      tourCues: this.tourCueCount,
    };
  }

  public attachLifecycleListeners(): void {
    if (this.listenersAttached || this.isDisposed) return;
    this.listenersAttached = true;

    if (typeof document !== 'undefined') {
      this.isDocumentHidden = Boolean(document.hidden);
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('tvt:pause-bg-webgl', this.handleModalPause);
    }
  }

  public detachLifecycleListeners(): void {
    if (!this.listenersAttached) return;
    this.listenersAttached = false;

    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('tvt:pause-bg-webgl', this.handleModalPause);
    }
  }

  public enable(): boolean {
    if (this.isDisposed) return false;
    this.attachLifecycleListeners();

    if (!this.ctx) {
      const created = this.createContext();
      if (!created) {
        this.enabled = false;
        return false;
      }
      this.ctx = created;
    }

    if (this.stopTimer !== null) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }

    if (!this.masterGain) {
      this.buildStudioGraph(this.ctx);
    }

    this.enabled = true;
    this.syncMasterOutput();
    this.applyPhaseGains(this.currentPhase, 0.14);
    return true;
  }

  public disable(): void {
    if (!this.enabled && !this.masterGain) return;
    this.enabled = false;
    this.clearTimers();

    if (this.ctx && this.masterGain) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.cancelScheduledValues(now);
      this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.055);
    }

    const oscs = this.activeOscs;
    const bufs = this.activeBuffers;
    this.activeOscs = [];
    this.activeBuffers = [];
    this.masterGain = null;
    this.bedGain = null;
    this.callerGain = null;
    this.aiGain = null;

    this.stopTimer = setTimeout(() => {
      this.stopTimer = null;
      this.teardownSources(oscs, bufs);
      if (!this.enabled && this.ctx && this.ctx.state === 'running') {
        try {
          void this.ctx.suspend();
        } catch {
          // Safe no-op
        }
      }
    }, 70);
  }

  public toggle(): boolean {
    if (this.enabled) {
      this.disable();
      return false;
    }
    return this.enable();
  }

  public setExternalPause(paused: boolean): void {
    if (this.isExternalPaused === paused) return;
    this.isExternalPaused = paused;
    this.syncMasterOutput();
  }

  public setPhase(nextPhase: DuplexActivityPhaseId, triggerTransitionCue = true): void {
    const prevPhase = this.currentPhase;
    this.currentPhase = nextPhase;

    if (this.isSilenced || !this.ctx || !this.masterGain) return;

    this.applyPhaseGains(nextPhase, 0.16);
    if (!triggerTransitionCue || prevPhase === nextPhase) return;

    if (nextPhase === 'barge_in') {
      this.triggerBargeIn(50, 15, 80);
    } else if (nextPhase === 'echo_clean') {
      this.triggerAecConvergenceTick();
    } else {
      this.playSoftTurnMarker(nextPhase === 'ai_reply' ? 587.33 : 440);
    }
  }

  /**
   * Fires a crisp barge-in interrupt chime and executes a genuine exponential
   * fade-out ramp on the AI formant downlink bus after vadMs + flushMs.
   */
  public triggerBargeIn(vadDetectionMs: number, bufferFlushMs: number, fadeOutMs: number): void {
    if (this.isSilenced || !this.ctx || !this.masterGain || !this.aiGain) return;
    const now = this.ctx.currentTime;
    this.bargeInCueCount += 1;

    // 1. Instant two-step human uplink barge-in interrupt chime (340 Hz -> 520 Hz -> 660 Hz)
    const cueOsc = this.ctx.createOscillator();
    const cueGain = this.ctx.createGain();
    cueOsc.type = 'triangle';
    cueOsc.frequency.setValueAtTime(340, now);
    cueOsc.frequency.exponentialRampToValueAtTime(520, now + 0.036);
    cueOsc.frequency.exponentialRampToValueAtTime(660, now + 0.072);
    cueGain.gain.setValueAtTime(0.0001, now);
    cueGain.gain.linearRampToValueAtTime(0.075, now + 0.01);
    cueGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
    cueOsc.connect(cueGain);
    cueGain.connect(this.masterGain);
    cueOsc.start(now);
    cueOsc.stop(now + 0.105);

    // 2. Real exponential gain fade-out on AI downlink bus after VAD + buffer flush latency
    const cutStart = now + Math.max(0.01, (vadDetectionMs + bufferFlushMs) / 1000);
    const fadeSec = Math.max(0.01, fadeOutMs / 1000);
    this.aiGain.gain.cancelScheduledValues(now);
    const curAi = Math.max(0.0001, this.aiGain.gain.value);
    this.aiGain.gain.setValueAtTime(curAi, cutStart);
    this.aiGain.gain.exponentialRampToValueAtTime(0.0001, cutStart + fadeSec);

    // 3. Smoothly restore phase mix if still enabled and not locked in barge_in
    if (this.recoverTimer !== null) {
      clearTimeout(this.recoverTimer);
    }
    const holdMs = Math.max(200, Math.round(vadDetectionMs + bufferFlushMs + fadeOutMs + 950));
    this.recoverTimer = setTimeout(() => {
      this.recoverTimer = null;
      if (!this.isSilenced && this.ctx && this.aiGain && this.currentPhase !== 'barge_in') {
        this.applyPhaseGains(this.currentPhase, 0.24);
      }
    }, holdMs);
  }

  /** Fires a crisp dual-pulse AEC echo-canceller convergence tick (1320 Hz -> 1760 Hz). */
  public triggerAecConvergenceTick(): void {
    if (this.isSilenced || !this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.aecTickCount += 1;

    const notes: ReadonlyArray<{ offset: number; freq: number; gain: number }> = [
      { offset: 0, freq: 1320, gain: 0.042 },
      { offset: 0.055, freq: 1760, gain: 0.052 },
    ];
    for (const note of notes) {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(note.freq, now + note.offset);
      g.gain.setValueAtTime(0.0001, now + note.offset);
      g.gain.linearRampToValueAtTime(note.gain, now + note.offset + 0.006);
      g.gain.exponentialRampToValueAtTime(0.0001, now + note.offset + 0.045);
      osc.connect(g);
      g.connect(this.masterGain);
      osc.start(now + note.offset);
      osc.stop(now + note.offset + 0.052);
    }
  }

  /** Plays a subtle Abbey-Road rotary detent harmonic cue on Guided Tour stop changes. */
  public triggerTourStopCue(stopIndex: number): void {
    if (this.isSilenced || !this.ctx || !this.masterGain) return;
    const freqs = [392.0, 493.88, 587.33, 659.25] as const;
    const freq = freqs[((stopIndex % freqs.length) + freqs.length) % freqs.length];
    this.tourCueCount += 1;
    this.playSoftTurnMarker(freq);
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.enabled = false;
    this.detachLifecycleListeners();
    this.clearTimers();

    const oscs = this.activeOscs;
    const bufs = this.activeBuffers;
    this.activeOscs = [];
    this.activeBuffers = [];
    this.teardownSources(oscs, bufs);

    this.masterGain = null;
    this.bedGain = null;
    this.callerGain = null;
    this.aiGain = null;

    if (this.ctx) {
      try {
        void this.ctx.close();
      } catch {
        // Safe no-op
      }
      this.ctx = null;
    }
  }

  private readonly handleVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    this.isDocumentHidden = Boolean(document.hidden);
    this.syncMasterOutput();
  };

  private readonly handleModalPause = (ev: Event): void => {
    const paused = Boolean((ev as CustomEvent<{ paused?: boolean }>).detail?.paused);
    if (paused === this.isModalPaused) return;
    this.isModalPaused = paused;
    this.syncMasterOutput();
  };

  private clearTimers(): void {
    if (this.recoverTimer !== null) {
      clearTimeout(this.recoverTimer);
      this.recoverTimer = null;
    }
    if (this.stopTimer !== null) {
      clearTimeout(this.stopTimer);
      this.stopTimer = null;
    }
  }

  private teardownSources(
    oscs: readonly StudioOscillatorLike[],
    bufs: readonly StudioBufferSourceLike[],
  ): void {
    for (const osc of oscs) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // already stopped
      }
    }
    for (const src of bufs) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
  }

  private buildStudioGraph(ctx: StudioAudioContextLike): void {
    const now = ctx.currentTime;
    const oscs: StudioOscillatorLike[] = [];
    const bufs: StudioBufferSourceLike[] = [];

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.connect(ctx.destination);

    // 1. Quiet acoustically-damped Abbey-Road vocal booth bed (filtered room noise + warm 110 Hz desk floor)
    const bedGain = ctx.createGain();
    bedGain.gain.setValueAtTime(0.014, now);
    bedGain.connect(master);

    const sampleRate = Math.max(8000, ctx.sampleRate || 44100);
    const frameLen = Math.min(sampleRate * 2, 96000);
    const noiseBuf = ctx.createBuffer(1, frameLen, sampleRate);
    if (typeof noiseBuf.getChannelData === 'function') {
      const ch = noiseBuf.getChannelData(0);
      // Deterministic Lehmer PRNG + one-pole pinking filter for silky damped room tone
      let seed = 1337;
      let pink = 0;
      for (let i = 0; i < ch.length; i += 1) {
        seed = (seed * 48271) % 2147483647;
        const white = (seed / 2147483647) * 2 - 1;
        pink = pink * 0.94 + white * 0.06;
        ch[i] = pink;
      }
    }
    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuf;
    noiseSrc.loop = true;

    const roomFilter = ctx.createBiquadFilter();
    roomFilter.type = 'bandpass';
    roomFilter.frequency.setValueAtTime(340, now);
    roomFilter.Q.setValueAtTime(0.85, now);

    noiseSrc.connect(roomFilter);
    roomFilter.connect(bedGain);
    noiseSrc.start(now);
    bufs.push(noiseSrc);

    const humOsc = ctx.createOscillator();
    const humGain = ctx.createGain();
    humOsc.type = 'sine';
    humOsc.frequency.setValueAtTime(110, now);
    humGain.gain.setValueAtTime(0.18, now);
    humOsc.connect(humGain);
    humGain.connect(bedGain);
    humOsc.start(now);
    oscs.push(humOsc);

    // 2. Human Caller warm baritone formant-pulse bus (146.8 Hz D3 -> 520 Hz bandpass + 3.4 Hz syllabic LFO)
    const callerBus = ctx.createGain();
    callerBus.gain.setValueAtTime(0.0001, now);
    callerBus.connect(master);

    const callerFormant = ctx.createBiquadFilter();
    callerFormant.type = 'bandpass';
    callerFormant.frequency.setValueAtTime(520, now);
    callerFormant.Q.setValueAtTime(2.1, now);
    callerFormant.connect(callerBus);

    const callerLfo = ctx.createOscillator();
    const callerLfoDepth = ctx.createGain();
    callerLfo.type = 'sine';
    callerLfo.frequency.setValueAtTime(3.4, now);
    callerLfoDepth.gain.setValueAtTime(125, now);
    callerLfo.connect(callerLfoDepth);
    callerLfoDepth.connect(callerFormant.frequency);
    callerLfo.start(now);
    oscs.push(callerLfo);

    for (const partial of [
      { freq: 146.83, type: 'sawtooth' as OscillatorType, gain: 0.42 },
      { freq: 293.66, type: 'triangle' as OscillatorType, gain: 0.34 },
    ]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = partial.type;
      osc.frequency.setValueAtTime(partial.freq, now);
      g.gain.setValueAtTime(partial.gain, now);
      osc.connect(g);
      g.connect(callerFormant);
      osc.start(now);
      oscs.push(osc);
    }

    // 3. AI Voice Host resonant neural-vocoder formant bus (A3/E4/A4 triad -> 980 Hz lowpass + 4.1 Hz LFO)
    const aiBus = ctx.createGain();
    aiBus.gain.setValueAtTime(0.0001, now);
    aiBus.connect(master);

    const aiFilter = ctx.createBiquadFilter();
    aiFilter.type = 'lowpass';
    aiFilter.frequency.setValueAtTime(980, now);
    aiFilter.Q.setValueAtTime(1.4, now);
    aiFilter.connect(aiBus);

    const aiLfo = ctx.createOscillator();
    const aiLfoDepth = ctx.createGain();
    aiLfo.type = 'sine';
    aiLfo.frequency.setValueAtTime(4.1, now);
    aiLfoDepth.gain.setValueAtTime(160, now);
    aiLfo.connect(aiLfoDepth);
    aiLfoDepth.connect(aiFilter.frequency);
    aiLfo.start(now);
    oscs.push(aiLfo);

    for (const partial of [
      { freq: 220, type: 'triangle' as OscillatorType, gain: 0.46 },
      { freq: 329.63, type: 'sine' as OscillatorType, gain: 0.28 },
      { freq: 440, type: 'sine' as OscillatorType, gain: 0.16 },
    ]) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = partial.type;
      osc.frequency.setValueAtTime(partial.freq, now);
      g.gain.setValueAtTime(partial.gain, now);
      osc.connect(g);
      g.connect(aiFilter);
      osc.start(now);
      oscs.push(osc);
    }

    this.masterGain = master;
    this.bedGain = bedGain;
    this.callerGain = callerBus;
    this.aiGain = aiBus;
    this.activeOscs = oscs;
    this.activeBuffers = bufs;
  }

  private syncMasterOutput(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const shouldSilence = this.isSilenced;

    this.masterGain.gain.cancelScheduledValues(now);
    const cur = Math.max(0.0001, this.masterGain.gain.value);
    this.masterGain.gain.setValueAtTime(cur, now);

    if (shouldSilence) {
      this.masterGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.045);
      if (this.ctx.state === 'running') {
        try {
          void this.ctx.suspend();
        } catch {
          // Safe no-op
        }
      }
    } else {
      if (this.ctx.state === 'suspended') {
        try {
          void this.ctx.resume();
        } catch {
          // Safe no-op
        }
      }
      this.masterGain.gain.exponentialRampToValueAtTime(0.85, now + 0.1);
    }
  }

  private applyPhaseGains(phase: DuplexActivityPhaseId, rampSec: number): void {
    if (!this.ctx || !this.bedGain || !this.callerGain || !this.aiGain) return;
    const mix = PHASE_AUDIO_MIX[phase];
    const now = this.ctx.currentTime;
    const end = now + Math.max(0.03, rampSec);

    for (const [node, target] of [
      [this.bedGain, mix.bedGain],
      [this.callerGain, mix.callerGain],
      [this.aiGain, mix.aiGain],
    ] as const) {
      node.gain.cancelScheduledValues(now);
      node.gain.setValueAtTime(Math.max(0.0001, node.gain.value), now);
      node.gain.exponentialRampToValueAtTime(Math.max(0.0001, target), end);
    }
  }

  private playSoftTurnMarker(freqHz: number): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freqHz, now);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(0.028, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.065);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.075);
  }
}
