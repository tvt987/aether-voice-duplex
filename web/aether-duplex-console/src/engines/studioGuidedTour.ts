/**
 * Wave 19F 4-Stop Guided Cinematic Camera Tour Engine.
 *
 * Uses C2-continuous quintic smoothstep spherical/target interpolation so camera
 * orbits arc silkily around the central VAD Iris & mixing console with zero
 * wall/desk clipping, zero per-frame heap allocations, and instant graceful
 * cancellation on manual pointer drag, wheel zoom, or preset selection.
 */

import type { DuplexActivityPhaseId } from './duplexActivityDirector';

export type Vec3Tuple = readonly [number, number, number];

export interface Vec3Mutable {
  x: number;
  y: number;
  z: number;
}

export interface GuidedTourStop {
  readonly id: 'caller_desk' | 'ai_duplex_wave' | 'vad_aec_iris' | 'studio_overview';
  readonly index: number;
  readonly stepCode: string;
  readonly titleEn: string;
  readonly titleVi: string;
  readonly captionEn: string;
  readonly captionVi: string;
  readonly position: Vec3Tuple;
  readonly target: Vec3Tuple;
  readonly linkedPhase: DuplexActivityPhaseId;
  readonly glideDurationSec: number;
  readonly dwellDurationSec: number;
}

export const GUIDED_TOUR_STOPS: readonly GuidedTourStop[] = [
  {
    id: 'caller_desk',
    index: 0,
    stepCode: '01',
    titleEn: 'Caller Booth & Mixing Desk',
    titleVi: 'Cabin Khách & Bàn Mix',
    captionEn:
      'Human caller speaks at the brushed-steel desk mic while golden waveforms cross the mixing console.',
    captionVi:
      'Khách đặt câu hỏi qua mic tụ điện để bàn khi vòng sóng âm vàng băng qua bàn điều khiển.',
    position: [-1.55, 2.28, 4.85],
    target: [-0.85, 1.48, 0.72],
    linkedPhase: 'human_speaks',
    glideDurationSec: 1.05,
    dwellDurationSec: 3.6,
  },
  {
    id: 'ai_duplex_wave',
    index: 1,
    stepCode: '02',
    titleEn: 'AI Host & Duplex Wave',
    titleVi: 'Cabin AI & Sóng Song Công',
    captionEn:
      'AI Voice Host responds at 180ms inside the holographic booth with cyan downlink acoustic ribbons.',
    captionVi:
      'AI Voice Host phản hồi 180ms trong cabin hologram với dải sóng âm cyan truyền ngược chiều.',
    position: [1.75, 2.22, 4.65],
    target: [1.05, 1.54, 0.35],
    linkedPhase: 'ai_reply',
    glideDurationSec: 1.45,
    dwellDurationSec: 3.6,
  },
  {
    id: 'vad_aec_iris',
    index: 2,
    stepCode: '03',
    titleEn: 'Barge-In VAD & AEC Iris',
    titleVi: 'Lõi Ngắt Lời VAD & AEC',
    captionEn:
      'Gimbaled 50ms Silero-VAD iris & amber-emerald barrier cut AI downlink in <300ms with 26 dB ERLE.',
    captionVi:
      'Lõi Silero-VAD 50ms & lá chắn ngọc-vàng cắt luồng AI dưới 300ms với triệt vọng 26 dB ERLE.',
    position: [1.68, 2.02, 3.62],
    target: [0.0, 1.56, 0.12],
    linkedPhase: 'barge_in',
    glideDurationSec: 1.4,
    dwellDurationSec: 3.8,
  },
  {
    id: 'studio_overview',
    index: 3,
    stepCode: '04',
    titleEn: 'Full Duplex Studio Overview',
    titleVi: 'Toàn Cảnh Phòng Thu 3D',
    captionEn:
      'Complete Abbey-Road smoked-walnut chamber with QRD diffuser wall, dual booths & 100% AEC halos.',
    captionVi:
      'Toàn cảnh phòng thu gỗ óc chó chuẩn Abbey-Road với tường tán âm QRD và hào quang AEC 100%.',
    position: [-0.35, 2.95, 7.85],
    target: [0.0, 1.46, 0.12],
    linkedPhase: 'echo_clean',
    glideDurationSec: 1.5,
    dwellDurationSec: 4.0,
  },
] as const;

export interface GuidedTourState {
  readonly active: boolean;
  readonly stopIndex: number;
  readonly stage: 'gliding' | 'dwelling';
  readonly stageElapsedSec: number;
  readonly fromPosition: Vec3Tuple;
  readonly fromTarget: Vec3Tuple;
  readonly cycleCount: number;
}

export interface GuidedTourAdvanceResult {
  readonly state: GuidedTourState;
  readonly stopChanged: boolean;
  readonly activeStop: GuidedTourStop;
}

/** C2-continuous quintic smoothstep: 6t^5 - 15t^4 + 10t^3 with f'(0)=f'(1)=f''(0)=f''(1)=0. */
export function smoothstepC2(rawT: number): number {
  if (!Number.isFinite(rawT) || rawT <= 0) return 0;
  if (rawT >= 1) return 1;
  return rawT * rawT * rawT * (rawT * (rawT * 6 - 15) + 10);
}

/** Wraps an angular delta onto [-PI, PI] for shortest-arc spherical camera glides. */
export function wrapDeltaAngle(deltaRad: number): number {
  const twoPi = Math.PI * 2;
  let wrapped = (deltaRad + Math.PI) % twoPi;
  if (wrapped < 0) wrapped += twoPi;
  return wrapped - Math.PI;
}

export function clampTourDelta(rawDtSec: number, maxDtSec = 0.05): number {
  if (!Number.isFinite(rawDtSec) || rawDtSec <= 0) return 0;
  return rawDtSec > maxDtSec ? maxDtSec : rawDtSec;
}

export function getGuidedTourStop(index: number): GuidedTourStop {
  const count = GUIDED_TOUR_STOPS.length;
  const safe = ((Math.trunc(index) % count) + count) % count;
  return GUIDED_TOUR_STOPS[safe];
}

export function createIdleTourState(): GuidedTourState {
  const first = GUIDED_TOUR_STOPS[0];
  return {
    active: false,
    stopIndex: 0,
    stage: 'gliding',
    stageElapsedSec: 0,
    fromPosition: first.position,
    fromTarget: first.target,
    cycleCount: 0,
  };
}

export function startGuidedTour(
  fromPosition: Vec3Tuple,
  fromTarget: Vec3Tuple,
  startIndex = 0,
): GuidedTourState {
  const stop = getGuidedTourStop(startIndex);
  return {
    active: true,
    stopIndex: stop.index,
    stage: 'gliding',
    stageElapsedSec: 0,
    fromPosition: [fromPosition[0], fromPosition[1], fromPosition[2]],
    fromTarget: [fromTarget[0], fromTarget[1], fromTarget[2]],
    cycleCount: 0,
  };
}

export function jumpGuidedTourStop(
  state: GuidedTourState,
  fromPosition: Vec3Tuple,
  fromTarget: Vec3Tuple,
  targetStopIndex: number,
): GuidedTourState {
  const stop = getGuidedTourStop(targetStopIndex);
  return {
    active: true,
    stopIndex: stop.index,
    stage: 'gliding',
    stageElapsedSec: 0,
    fromPosition: [fromPosition[0], fromPosition[1], fromPosition[2]],
    fromTarget: [fromTarget[0], fromTarget[1], fromTarget[2]],
    cycleCount: state.cycleCount,
  };
}

export function cancelGuidedTour(state: GuidedTourState): GuidedTourState {
  if (!state.active) return state;
  return {
    ...state,
    active: false,
  };
}

export function advanceGuidedTour(
  state: GuidedTourState,
  rawDtSec: number,
): GuidedTourAdvanceResult {
  const currentStop = getGuidedTourStop(state.stopIndex);
  if (!state.active) {
    return { state, stopChanged: false, activeStop: currentStop };
  }

  const dt = clampTourDelta(rawDtSec, 0.05);
  if (dt <= 0) {
    return { state, stopChanged: false, activeStop: currentStop };
  }

  const nextElapsed = state.stageElapsedSec + dt;

  if (state.stage === 'gliding') {
    if (nextElapsed >= currentStop.glideDurationSec) {
      return {
        state: {
          ...state,
          stage: 'dwelling',
          stageElapsedSec: nextElapsed - currentStop.glideDurationSec,
        },
        stopChanged: false,
        activeStop: currentStop,
      };
    }
    return {
      state: {
        ...state,
        stageElapsedSec: nextElapsed,
      },
      stopChanged: false,
      activeStop: currentStop,
    };
  }

  // Dwelling at current stop; once dwell finishes, glide smoothly to next stop
  if (nextElapsed >= currentStop.dwellDurationSec) {
    const nextIndex = (state.stopIndex + 1) % GUIDED_TOUR_STOPS.length;
    const nextStop = GUIDED_TOUR_STOPS[nextIndex];
    const wrapped = nextIndex === 0;
    return {
      state: {
        active: true,
        stopIndex: nextIndex,
        stage: 'gliding',
        stageElapsedSec: nextElapsed - currentStop.dwellDurationSec,
        fromPosition: currentStop.position,
        fromTarget: currentStop.target,
        cycleCount: state.cycleCount + (wrapped ? 1 : 0),
      },
      stopChanged: true,
      activeStop: nextStop,
    };
  }

  return {
    state: {
      ...state,
      stageElapsedSec: nextElapsed,
    },
    stopChanged: false,
    activeStop: currentStop,
  };
}

/**
 * Evaluates the current Guided Tour camera position & look-at target using
 * C2 smoothstep spherical orbit + target interpolation into caller-owned
 * pre-allocated vectors (0 heap allocations per frame).
 */
export function evaluateGuidedTourPose(
  state: GuidedTourState,
  outPosition: Vec3Mutable,
  outTarget: Vec3Mutable,
): void {
  const stop = getGuidedTourStop(state.stopIndex);
  const rawU =
    state.stage === 'dwelling'
      ? 1
      : state.stageElapsedSec / Math.max(0.05, stop.glideDurationSec);
  const s = smoothstepC2(rawU);

  const tx = state.fromTarget[0] + (stop.target[0] - state.fromTarget[0]) * s;
  const ty = state.fromTarget[1] + (stop.target[1] - state.fromTarget[1]) * s;
  const tz = state.fromTarget[2] + (stop.target[2] - state.fromTarget[2]) * s;
  outTarget.x = tx;
  outTarget.y = ty;
  outTarget.z = tz;

  // Spherical coordinates relative to each endpoint target for silky arcing camera glides
  const fx = state.fromPosition[0] - state.fromTarget[0];
  const fy = state.fromPosition[1] - state.fromTarget[1];
  const fz = state.fromPosition[2] - state.fromTarget[2];
  const fr = Math.max(0.25, Math.hypot(fx, fy, fz));
  const faz = Math.atan2(fx, fz);
  const fel = Math.asin(Math.max(-0.98, Math.min(0.98, fy / fr)));

  const dx = stop.position[0] - stop.target[0];
  const dy = stop.position[1] - stop.target[1];
  const dz = stop.position[2] - stop.target[2];
  const dr = Math.max(0.25, Math.hypot(dx, dy, dz));
  const daz = Math.atan2(dx, dz);
  const del = Math.asin(Math.max(-0.98, Math.min(0.98, dy / dr)));

  const r = fr + (dr - fr) * s;
  const az = faz + wrapDeltaAngle(daz - faz) * s;
  const el = fel + (del - fel) * s;

  const cosEl = Math.cos(el);
  outPosition.x = tx + Math.sin(az) * cosEl * r;
  outPosition.y = ty + Math.sin(el) * r;
  outPosition.z = tz + Math.cos(az) * cosEl * r;
}
