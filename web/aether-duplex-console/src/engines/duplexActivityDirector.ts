/**
 * Pure TypeScript Choreography Engine for the Wave 18 Full-Duplex Living Studio Stage.
 * Drives the 3D Human Caller Avatar, 3D AI Voice Host Avatar, dual brushed-steel desk
 * condenser mics, bidirectional golden/cyan waveform rings, <300ms VAD Barge-In shield,
 * and 100% AEC Echo Clean verification halos with deterministic clamped delta-time math.
 */

export type DuplexActivityPhaseId =
  | 'human_speaks'
  | 'ai_reply'
  | 'barge_in'
  | 'echo_clean';

export type DuplexAccentTone = 'gold' | 'cyan' | 'amber' | 'emerald';

export type DeskMicRingMode =
  | 'on_air_gold'
  | 'on_air_cyan'
  | 'listening'
  | 'barge_takeover'
  | 'barge_muted'
  | 'aec_clean';

export interface DuplexPhaseDescriptor {
  readonly id: DuplexActivityPhaseId;
  readonly index: number;
  readonly stepCode: string;
  readonly durationSec: number;
  readonly labelEn: string;
  readonly labelVi: string;
  readonly badgeEn: string;
  readonly badgeVi: string;
  readonly captionEn: string;
  readonly captionVi: string;
  readonly accent: DuplexAccentTone;
  readonly callerSpeaking: number;
  readonly aiSpeaking: number;
  readonly callerWaveGain: number;
  readonly aiWaveGain: number;
  readonly bargeShieldGain: number;
  readonly aecHaloGain: number;
  readonly callerMicMode: DeskMicRingMode;
  readonly aiMicMode: DeskMicRingMode;
  readonly targetLatencyMs: number;
}

export const DUPLEX_ACTIVITY_PHASES: readonly DuplexPhaseDescriptor[] = [
  {
    id: 'human_speaks',
    index: 0,
    stepCode: '01',
    durationSec: 5.5,
    labelEn: 'Human Speaks',
    labelVi: 'Khách Đặt Câu Hỏi',
    badgeEn: 'CALLER TX · 50MS VAD',
    badgeVi: 'KHÁCH PHÁT · VAD 50MS',
    captionEn:
      'Human caller speaks with golden waveform rings streaming left-to-right; AI host nods attentively listening.',
    captionVi:
      'Khách đặt câu hỏi với vòng sóng âm vàng truyền trái-sang-phải; AI Host gật đầu lắng nghe.',
    accent: 'gold',
    callerSpeaking: 1.0,
    aiSpeaking: 0.0,
    callerWaveGain: 1.0,
    aiWaveGain: 0.14,
    bargeShieldGain: 0.0,
    aecHaloGain: 0.0,
    callerMicMode: 'on_air_gold',
    aiMicMode: 'listening',
    targetLatencyMs: 50,
  },
  {
    id: 'ai_reply',
    index: 1,
    stepCode: '02',
    durationSec: 5.5,
    labelEn: 'AI Duplex Reply',
    labelVi: 'AI Đáp Lời 180ms',
    badgeEn: 'AI S2S · 180MS TURN',
    badgeVi: 'AI S2S · ĐỘ TRỄ 180MS',
    captionEn:
      'AI Voice Host responds fluently at 180ms with vibrant cyan acoustic ribbons while caller listens.',
    captionVi:
      'AI Voice Host phản hồi mượt 180ms bằng dải sóng cyan rực rỡ trong khi khách lắng nghe.',
    accent: 'cyan',
    callerSpeaking: 0.0,
    aiSpeaking: 1.0,
    callerWaveGain: 0.14,
    aiWaveGain: 1.0,
    bargeShieldGain: 0.0,
    aecHaloGain: 0.0,
    callerMicMode: 'listening',
    aiMicMode: 'on_air_cyan',
    targetLatencyMs: 180,
  },
  {
    id: 'barge_in',
    index: 2,
    stepCode: '03',
    durationSec: 5.0,
    labelEn: '300ms Barge-In',
    labelVi: 'Ngắt Lời Tức Thì',
    badgeEn: 'VAD CUT <300MS · FLOOR RETURNED',
    badgeVi: 'NGẮT VAD <300MS · TRẢ QUYỀN NÓI',
    captionEn:
      'Human caller interrupts mid-sentence; amber-emerald VAD shield mutes AI stream and returns floor instantly.',
    captionVi:
      'Khách ngắt lời giữa câu; lá chắn VAD vàng-ngọc lập tức tắt luồng AI và trả quyền nói tức thì.',
    accent: 'amber',
    callerSpeaking: 1.0,
    aiSpeaking: 0.0,
    callerWaveGain: 1.3,
    aiWaveGain: 0.55,
    bargeShieldGain: 1.0,
    aecHaloGain: 0.0,
    callerMicMode: 'barge_takeover',
    aiMicMode: 'barge_muted',
    targetLatencyMs: 145,
  },
  {
    id: 'echo_clean',
    index: 3,
    stepCode: '04',
    durationSec: 5.5,
    labelEn: 'Echo Clean',
    labelVi: 'Triệt Vọng AEC 100%',
    badgeEn: 'AEC ERLE 100% · ZERO FEEDBACK',
    badgeVi: 'AEC ERLE 100% · 0% VỌNG ÂM',
    captionEn:
      'Emerald acoustic-echo-cancellation verification halos crown both studio booths confirming zero feedback.',
    captionVi:
      'Vòng hào quang xanh ngọc phủ cả hai cabin phòng thu xác nhận triệt vọng AEC 100% không hồi tiếp.',
    accent: 'emerald',
    callerSpeaking: 0.34,
    aiSpeaking: 0.34,
    callerWaveGain: 0.68,
    aiWaveGain: 0.68,
    bargeShieldGain: 0.18,
    aecHaloGain: 1.0,
    callerMicMode: 'aec_clean',
    aiMicMode: 'aec_clean',
    targetLatencyMs: 26,
  },
] as const;

const PHASE_LOOKUP: Readonly<Record<DuplexActivityPhaseId, DuplexPhaseDescriptor>> = {
  human_speaks: DUPLEX_ACTIVITY_PHASES[0],
  ai_reply: DUPLEX_ACTIVITY_PHASES[1],
  barge_in: DUPLEX_ACTIVITY_PHASES[2],
  echo_clean: DUPLEX_ACTIVITY_PHASES[3],
};

export interface DuplexDirectorState {
  readonly phase: DuplexActivityPhaseId;
  readonly autoCycle: boolean;
  readonly phaseElapsedSec: number;
  readonly transitionCount: number;
}

export interface DuplexChoreographyFrame {
  readonly phase: DuplexActivityPhaseId;
  readonly callerMouthOpen: number;
  readonly aiMouthOpen: number;
  readonly callerLeanForward: number;
  readonly aiLeanForward: number;
  readonly callerHeadNod: number;
  readonly aiHeadNod: number;
  readonly callerGestureEnergy: number;
  readonly aiGestureEnergy: number;
  readonly callerBrowLift: number;
  readonly aiBrowLift: number;
  readonly callerWaveGain: number;
  readonly aiWaveGain: number;
  readonly aiStreamCutMix: number;
  readonly bargeShieldPulse: number;
  readonly aecHaloPulse: number;
  readonly callerMicMode: DeskMicRingMode;
  readonly aiMicMode: DeskMicRingMode;
  readonly latencyPulseRate: number;
}

export function clampDirectorDelta(rawDtSec: number, maxDtSec = 0.05): number {
  if (!Number.isFinite(rawDtSec) || rawDtSec <= 0) return 0;
  return rawDtSec > maxDtSec ? maxDtSec : rawDtSec;
}

export function getPhaseDescriptor(phase: DuplexActivityPhaseId): DuplexPhaseDescriptor {
  return PHASE_LOOKUP[phase];
}

export function getNextPhaseId(phase: DuplexActivityPhaseId): DuplexActivityPhaseId {
  const current = PHASE_LOOKUP[phase];
  const nextIndex = (current.index + 1) % DUPLEX_ACTIVITY_PHASES.length;
  return DUPLEX_ACTIVITY_PHASES[nextIndex].id;
}

export function createInitialDirectorState(
  phase: DuplexActivityPhaseId = 'human_speaks',
  autoCycle = true,
): DuplexDirectorState {
  return {
    phase,
    autoCycle,
    phaseElapsedSec: 0,
    transitionCount: 0,
  };
}

export function selectDirectorPhase(
  state: DuplexDirectorState,
  phase: DuplexActivityPhaseId,
  disableAutoCycle = true,
): DuplexDirectorState {
  return {
    phase,
    autoCycle: disableAutoCycle ? false : state.autoCycle,
    phaseElapsedSec: 0,
    transitionCount: state.transitionCount + 1,
  };
}

export function toggleDirectorAutoCycle(state: DuplexDirectorState): DuplexDirectorState {
  return {
    ...state,
    autoCycle: !state.autoCycle,
  };
}

export function advanceDirectorState(
  state: DuplexDirectorState,
  rawDtSec: number,
): DuplexDirectorState {
  const dt = clampDirectorDelta(rawDtSec, 0.05);
  if (dt <= 0) return state;

  const nextElapsed = state.phaseElapsedSec + dt;
  const descriptor = PHASE_LOOKUP[state.phase];

  if (state.autoCycle && nextElapsed >= descriptor.durationSec) {
    return {
      phase: getNextPhaseId(state.phase),
      autoCycle: true,
      phaseElapsedSec: Math.max(0, nextElapsed - descriptor.durationSec),
      transitionCount: state.transitionCount + 1,
    };
  }

  return {
    ...state,
    phaseElapsedSec: nextElapsed,
  };
}

function syllabicSpeechEnvelope(timeSec: number, seed: number): number {
  const s1 = 0.5 + 0.5 * Math.sin(timeSec * 9.4 + seed);
  const s2 = 0.5 + 0.5 * Math.sin(timeSec * 15.2 + seed * 2.1);
  const phrasePause = 0.65 + 0.35 * Math.sin(timeSec * 2.1 + seed * 0.7);
  return Math.max(0.08, Math.min(1, (0.58 * s1 + 0.42 * s2) * phrasePause));
}

export function sampleDuplexChoreography(
  phase: DuplexActivityPhaseId,
  phaseElapsedSec: number,
  globalTimeSec: number,
): DuplexChoreographyFrame {
  const desc = PHASE_LOOKUP[phase];
  const t = Number.isFinite(globalTimeSec) ? globalTimeSec : 0;
  const pe = Math.max(0, Number.isFinite(phaseElapsedSec) ? phaseElapsedSec : 0);

  const callerCadence = syllabicSpeechEnvelope(t, 0.4);
  const aiCadence = syllabicSpeechEnvelope(t, 2.7);

  const callerMouthOpen = desc.callerSpeaking > 0.05 ? desc.callerSpeaking * callerCadence : 0.03;
  const aiMouthOpen = desc.aiSpeaking > 0.05 ? desc.aiSpeaking * aiCadence : 0.03;

  // Periodic VAD pulse wave while barge-in phase is active so both initial burst & sustained view are vivid
  const bargeCycle = (pe % 1.85) / 1.85;
  const bargeWaveBurst = Math.exp(-bargeCycle * 2.4);
  const bargeShieldPulse =
    phase === 'barge_in'
      ? 0.62 + 0.38 * bargeWaveBurst
      : desc.bargeShieldGain * (0.7 + 0.3 * Math.sin(t * 2.8));

  const aiStreamCutMix = phase === 'barge_in' ? 0.94 : 0.0;

  const aecHaloPulse =
    phase === 'echo_clean'
      ? 0.78 + 0.22 * (0.5 + 0.5 * Math.sin(t * 3.1))
      : desc.aecHaloGain * (0.75 + 0.25 * Math.sin(t * 1.9));

  const callerLeanForward =
    phase === 'barge_in'
      ? 0.14
      : phase === 'human_speaks'
        ? 0.09
        : phase === 'echo_clean'
          ? 0.04
          : -0.02;

  const aiLeanForward =
    phase === 'ai_reply'
      ? 0.1
      : phase === 'barge_in'
        ? -0.08
        : phase === 'echo_clean'
          ? 0.04
          : -0.02;

  const callerHeadNod =
    desc.callerSpeaking > 0.5
      ? Math.sin(t * 3.6) * 0.065
      : Math.sin(t * 1.85) * 0.05;

  const aiHeadNod =
    desc.aiSpeaking > 0.5
      ? Math.sin(t * 3.2 + 0.8) * 0.06
      : phase === 'barge_in'
        ? -0.04 + Math.sin(t * 2.6) * 0.035
        : Math.sin(t * 1.7 + 1.4) * 0.055;

  const callerGestureEnergy =
    phase === 'barge_in' ? 1.15 : desc.callerSpeaking > 0.5 ? 0.9 : 0.22;
  const aiGestureEnergy =
    desc.aiSpeaking > 0.5 ? 0.95 : phase === 'barge_in' ? 0.18 : 0.24;

  const callerBrowLift =
    phase === 'barge_in' ? 0.015 : desc.callerSpeaking > 0.5 ? 0.008 : 0.002;
  const aiBrowLift =
    phase === 'barge_in' ? 0.018 : desc.aiSpeaking > 0.5 ? 0.009 : 0.003;

  const latencyPulseRate =
    phase === 'barge_in' ? 4.2 : phase === 'ai_reply' ? 3.1 : phase === 'human_speaks' ? 2.6 : 1.8;

  return {
    phase,
    callerMouthOpen,
    aiMouthOpen,
    callerLeanForward,
    aiLeanForward,
    callerHeadNod,
    aiHeadNod,
    callerGestureEnergy,
    aiGestureEnergy,
    callerBrowLift,
    aiBrowLift,
    callerWaveGain: desc.callerWaveGain,
    aiWaveGain: desc.aiWaveGain,
    aiStreamCutMix,
    bargeShieldPulse,
    aecHaloPulse,
    callerMicMode: desc.callerMicMode,
    aiMicMode: desc.aiMicMode,
    latencyPulseRate,
  };
}
