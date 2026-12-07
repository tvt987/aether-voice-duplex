import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import appSrc from '../App.tsx?raw';
import stageSrc from '../components/AcousticStudioStage.tsx?raw';
import runtimeSrc from '../graphics/studioStageRuntime.ts?raw';
import studioSrc from '../scene/buildAcousticStudio.ts?raw';
import cssSrc from '../styles/studio.css?raw';
import {
  LAZY_PRELOAD_EXCLUDES,
  resolveStudioManualChunk,
  resolveStudioPreloadDependencies,
} from '../../vite.config';
import {
  detectRenderTier,
  isIntegratedGpuRenderer,
  shouldEnableLazyBloom,
} from '../graphics/studioStageRuntime';
import {
  GUIDED_TOUR_STOPS,
  advanceGuidedTour,
  cancelGuidedTour,
  clampTourDelta,
  createIdleTourState,
  evaluateGuidedTourPose,
  jumpGuidedTourStop,
  smoothstepC2,
  startGuidedTour,
  wrapDeltaAngle,
} from './studioGuidedTour';
import {
  StudioVoiceAudioFoley,
  resolvePhaseAudioMix,
  type StudioAudioContextLike,
  type StudioAudioParamLike,
  type StudioBufferSourceLike,
  type StudioBiquadFilterLike,
  type StudioGainNodeLike,
  type StudioOscillatorLike,
} from './studioVoiceAudioFoley';
import { computeAnechoicStudioCutaway } from '../scene/buildAcousticStudio';

const EMOJI_OR_DINGBAT_RX = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

interface MockAudioParam extends StudioAudioParamLike {
  ramps: Array<{ kind: string; value: number; time: number }>;
}

interface MockGainNode extends StudioGainNodeLike {
  readonly gain: MockAudioParam;
}

interface MockOscNode extends StudioOscillatorLike {
  started: boolean;
  stopped: boolean;
}

interface MockBufNode extends StudioBufferSourceLike {
  started: boolean;
  stopped: boolean;
}

function createMockAudioParam(initial = 0): MockAudioParam {
  const ramps: Array<{ kind: string; value: number; time: number }> = [];
  return {
    value: initial,
    ramps,
    setValueAtTime(v: number, t: number) {
      this.value = v;
      ramps.push({ kind: 'set', value: v, time: t });
    },
    linearRampToValueAtTime(v: number, t: number) {
      this.value = v;
      ramps.push({ kind: 'linear', value: v, time: t });
    },
    exponentialRampToValueAtTime(v: number, t: number) {
      this.value = v;
      ramps.push({ kind: 'exp', value: v, time: t });
    },
    cancelScheduledValues() {
      // recorded implicitly
    },
  };
}

function createMockAudioContext() {
  let state: 'running' | 'suspended' | 'closed' = 'running';
  const gains: MockGainNode[] = [];
  const oscs: MockOscNode[] = [];
  const bufs: MockBufNode[] = [];
  const suspendSpy = vi.fn(() => {
    state = 'suspended';
  });
  const resumeSpy = vi.fn(() => {
    state = 'running';
  });
  const closeSpy = vi.fn(() => {
    state = 'closed';
  });

  function createMockGain(): MockGainNode {
    const node: MockGainNode = {
      gain: createMockAudioParam(0.0001),
      connect: vi.fn(),
      disconnect: vi.fn(),
    };
    gains.push(node);
    return node;
  }

  function createMockOsc(): MockOscNode {
    const node: MockOscNode = {
      type: 'sine',
      frequency: createMockAudioParam(440),
      started: false,
      stopped: false,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(() => {
        node.started = true;
      }),
      stop: vi.fn(() => {
        node.stopped = true;
      }),
    };
    oscs.push(node);
    return node;
  }

  function createMockBuf(): MockBufNode {
    const node: MockBufNode = {
      buffer: null,
      loop: false,
      started: false,
      stopped: false,
      connect: vi.fn(),
      disconnect: vi.fn(),
      start: vi.fn(() => {
        node.started = true;
      }),
      stop: vi.fn(() => {
        node.stopped = true;
      }),
    };
    bufs.push(node);
    return node;
  }

  const ctx: StudioAudioContextLike = {
    currentTime: 1.0,
    sampleRate: 44100,
    get state() {
      return state;
    },
    destination: { connect: vi.fn(), disconnect: vi.fn() },
    createGain: createMockGain,
    createOscillator: createMockOsc,
    createBiquadFilter(): StudioBiquadFilterLike {
      return {
        type: 'lowpass',
        frequency: createMockAudioParam(500),
        Q: createMockAudioParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
    },
    createBuffer(_ch: number, len: number) {
      const data = new Float32Array(Math.min(len, 512));
      return {
        getChannelData: () => data,
      } as unknown as AudioBuffer;
    },
    createBufferSource: createMockBuf,
    resume: resumeSpy,
    suspend: suspendSpy,
    close: closeSpy,
  };

  return { ctx, gains, oscs, bufs, suspendSpy, resumeSpy, closeSpy };
}

describe('Wave 19F — Zero-Lag Bundle Hygiene, Shadow Clamping & React INP Hardening', () => {
  it('excludes lazy docs, workbench-deep, and postprocessing chunks from modulePreload', () => {
    expect(LAZY_PRELOAD_EXCLUDES).toContain('ProjectDocsDrawer');
    expect(LAZY_PRELOAD_EXCLUDES).toContain('workbench-deep');
    expect(LAZY_PRELOAD_EXCLUDES).toContain('postprocessing');
    expect(LAZY_PRELOAD_EXCLUDES).toContain('three-postprocessing');

    const deps = [
      'assets/vendor-react-123.js',
      'assets/ProjectDocsDrawer-abc.js',
      'assets/workbench-deep-def.js',
      'assets/three-postprocessing-ghi.js',
      'assets/postprocessing-jkl.js',
      'assets/index-css.css',
    ];
    expect(resolveStudioPreloadDependencies('index.html', deps)).toEqual([
      'assets/vendor-react-123.js',
      'assets/index-css.css',
    ]);
  });

  it('keeps vite/preload-helper inside lightweight vendor-react and isolates 3D/postprocessing chunks', () => {
    expect(resolveStudioManualChunk('\0vite/preload-helper.js')).toBe('vendor-react');
    expect(resolveStudioManualChunk('node_modules\\react\\index.js')).toBe('vendor-react');
    expect(
      resolveStudioManualChunk('node_modules/three/examples/jsm/postprocessing/EffectComposer.js'),
    ).toBe('three-postprocessing');
    expect(
      resolveStudioManualChunk('node_modules/three/examples/jsm/shaders/LuminosityHighPassShader.js'),
    ).toBe('three-postprocessing');
    expect(resolveStudioManualChunk('node_modules/three/build/three.module.js')).toBe('vendor-three');
    expect(resolveStudioManualChunk('C:/repo/src/engines/studioGuidedTour.ts')).toBe('studio-3d');
    expect(resolveStudioManualChunk('C:/repo/src/engines/studioVoiceAudioFoley.ts')).toBe('studio-3d');
    // Core App dependencies must NOT be hoisted into studio-3d (keeps T=0 lean)
    expect(resolveStudioManualChunk('C:/repo/src/engines/duplexEngine.ts')).toBeUndefined();
    expect(resolveStudioManualChunk('C:/repo/src/i18n/translations.ts')).toBeUndefined();
    expect(resolveStudioManualChunk('C:/repo/src/components/DeepWorkbench.tsx')).toBe('workbench-deep');
  });

  it('clamps shadow maps to 512 BasicShadowMap on SwiftShader and <=1024 on discrete GPU, and gates lazy bloom', () => {
    const swTier = detectRenderTier(null);
    expect(swTier.tier).toBe('balanced-swiftshader');
    expect(swTier.shadowMapSize).toBe(512);
    expect(swTier.shadowMapType).toBe(THREE.BasicShadowMap);
    expect(swTier.shadowAutoUpdate).toBe(false);

    const mockDiscreteGl = {
      RENDERER: 0x1f01,
      VENDOR: 0x1f00,
      getExtension: () => ({
        UNMASKED_RENDERER_WEBGL: 0x9246,
        UNMASKED_VENDOR_WEBGL: 0x9245,
      }),
      getParameter: (param: number) =>
        param === 0x9246 ? 'ANGLE (NVIDIA, NVIDIA GeForce RTX 4070 Direct3D11)' : 'Google Inc. (NVIDIA)',
    } as unknown as WebGL2RenderingContext;

    const hwTier = detectRenderTier(mockDiscreteGl);
    expect(hwTier.tier).toBe('high-gpu');
    expect(hwTier.shadowMapSize).toBe(1024);
    expect(hwTier.shadowMapType).toBe(THREE.PCFSoftShadowMap);

    expect(isIntegratedGpuRenderer('Intel(R) Iris(R) Xe Graphics')).toBe(true);
    expect(isIntegratedGpuRenderer('AMD Radeon(TM) Graphics')).toBe(true);
    expect(isIntegratedGpuRenderer('NVIDIA GeForce RTX 4070')).toBe(false);

    expect(shouldEnableLazyBloom('balanced-swiftshader', 'Google SwiftShader')).toBe(false);
    expect(shouldEnableLazyBloom('high-gpu', 'Intel(R) UHD Graphics 770')).toBe(false);
    expect(shouldEnableLazyBloom('high-gpu', 'AMD Radeon(TM) Vega 8 Graphics')).toBe(false);
    expect(shouldEnableLazyBloom('high-gpu', 'AMD Radeon(TM) Graphics')).toBe(false);
    expect(shouldEnableLazyBloom('high-gpu', 'NVIDIA GeForce RTX 4070')).toBe(true);
  });

  it('enforces 0 PointLights, 0 2048 shadow maps, 0 backdrop-filter, and useDeferredValue + startTransition in source', () => {
    expect(appSrc).toContain('useDeferredValue');
    expect(appSrc).toContain('startTransition');
    expect(studioSrc).not.toMatch(/new\s+THREE\.PointLight/);
    expect(studioSrc).not.toContain('2048');
    expect(runtimeSrc).not.toContain('shadowMapSize: 2048');
    expect(runtimeSrc).not.toMatch(/^import\s+.*EffectComposer/m);
    expect(cssSrc).not.toMatch(/backdrop-filter\s*:/i);
    expect(EMOJI_OR_DINGBAT_RX.test(stageSrc)).toBe(false);
  });
});

describe('Wave 19F — 4-Stop Guided Cinematic Camera Tour Engine', () => {
  it('defines 4 bilingual stops with zero emojis and valid linked choreography phases', () => {
    expect(GUIDED_TOUR_STOPS).toHaveLength(4);
    expect(GUIDED_TOUR_STOPS.map((s) => s.stepCode)).toEqual(['01', '02', '03', '04']);
    expect(GUIDED_TOUR_STOPS.map((s) => s.linkedPhase)).toEqual([
      'human_speaks',
      'ai_reply',
      'barge_in',
      'echo_clean',
    ]);

    for (const stop of GUIDED_TOUR_STOPS) {
      expect(stop.glideDurationSec).toBeGreaterThan(0.8);
      expect(stop.dwellDurationSec).toBeGreaterThan(2.0);
      expect(EMOJI_OR_DINGBAT_RX.test(stop.titleEn)).toBe(false);
      expect(EMOJI_OR_DINGBAT_RX.test(stop.titleVi)).toBe(false);
      expect(EMOJI_OR_DINGBAT_RX.test(stop.captionEn)).toBe(false);
      expect(EMOJI_OR_DINGBAT_RX.test(stop.captionVi)).toBe(false);
    }
  });

  it('satisfies C2 smoothstep boundary, symmetry, monotonicity, and shortest-arc wrapping', () => {
    expect(smoothstepC2(-0.5)).toBe(0);
    expect(smoothstepC2(0)).toBe(0);
    expect(smoothstepC2(0.5)).toBeCloseTo(0.5, 6);
    expect(smoothstepC2(1)).toBe(1);
    expect(smoothstepC2(1.4)).toBe(1);
    expect(smoothstepC2(0.2) + smoothstepC2(0.8)).toBeCloseTo(1, 6);
    expect(smoothstepC2(0.25)).toBeLessThan(smoothstepC2(0.5));
    expect(smoothstepC2(0.5)).toBeLessThan(smoothstepC2(0.75));

    // Near-zero derivative at boundaries (C1/C2 ease-in/out)
    expect(smoothstepC2(0.01)).toBeLessThan(1e-4);
    expect(1 - smoothstepC2(0.99)).toBeLessThan(1e-4);

    expect(wrapDeltaAngle(Math.PI * 1.75)).toBeCloseTo(-Math.PI * 0.25, 6);
    expect(wrapDeltaAngle(-Math.PI * 1.75)).toBeCloseTo(Math.PI * 0.25, 6);
    expect(clampTourDelta(0.25)).toBe(0.05);
    expect(clampTourDelta(-1)).toBe(0);
  });

  it('glides smoothly across all 4 stops via spherical interpolation, supports jump, and cancels cleanly', () => {
    const startPos = [0.35, 2.38, 7.65] as const;
    const startTarget = [0, 1.5, 0.12] as const;
    let state = startGuidedTour(startPos, startTarget, 0);
    expect(state.active).toBe(true);

    const outPos = { x: 0, y: 0, z: 0 };
    const outTarget = { x: 0, y: 0, z: 0 };

    // At t = 0, pose matches exact start position & target
    evaluateGuidedTourPose(state, outPos, outTarget);
    expect(outPos.x).toBeCloseTo(startPos[0], 4);
    expect(outPos.y).toBeCloseTo(startPos[1], 4);
    expect(outPos.z).toBeCloseTo(startPos[2], 4);

    // Step through full 4-stop cycle
    const visitedStops: number[] = [state.stopIndex];
    for (let i = 0; i < 600; i += 1) {
      const res = advanceGuidedTour(state, 0.05);
      state = res.state;
      if (res.stopChanged) {
        visitedStops.push(res.activeStop.index);
        if (visitedStops.length >= 5) break;
      }
    }
    expect(visitedStops).toEqual([0, 1, 2, 3, 0]);
    expect(state.cycleCount).toBe(1);

    // Jump directly to stop 2 (VAD Iris) and advance to dwell -> matches stop 2 coordinates exactly
    state = jumpGuidedTourStop(
      state,
      [outPos.x, outPos.y, outPos.z],
      [outTarget.x, outTarget.y, outTarget.z],
      2,
    );
    for (let i = 0; i < 40; i += 1) {
      state = advanceGuidedTour(state, 0.05).state;
    }
    evaluateGuidedTourPose(state, outPos, outTarget);
    const stop2 = GUIDED_TOUR_STOPS[2];
    expect(outPos.x).toBeCloseTo(stop2.position[0], 3);
    expect(outPos.y).toBeCloseTo(stop2.position[1], 3);
    expect(outPos.z).toBeCloseTo(stop2.position[2], 3);

    // Graceful manual drag cancellation freezes state
    const cancelled = cancelGuidedTour(state);
    expect(cancelled.active).toBe(false);
    expect(advanceGuidedTour(cancelled, 0.05).state).toBe(cancelled);
    expect(createIdleTourState().active).toBe(false);
  });
});

describe('Wave 19F — Opt-In Procedural Web Audio Duplex Studio Foley', () => {
  it('stays muted by default and creates ZERO AudioContext until enable() is called', () => {
    const factory = vi.fn(() => createMockAudioContext().ctx);
    const foley = new StudioVoiceAudioFoley({ createContext: factory });

    expect(foley.isEnabled).toBe(false);
    expect(foley.isSilenced).toBe(true);
    expect(foley.hasAudioContext).toBe(false);
    expect(factory).not.toHaveBeenCalled();

    // Phase changes and barge-in calls while muted must NOT create AudioContext
    foley.setPhase('barge_in');
    foley.triggerBargeIn(50, 15, 80);
    foley.triggerAecConvergenceTick();
    expect(factory).not.toHaveBeenCalled();
    expect(foley.hasAudioContext).toBe(false);
    foley.dispose();
  });

  it('synthesizes phase transitions, AEC ticks, barge-in cues, and auto-silences on pause/modal/dispose', () => {
    const mock = createMockAudioContext();
    const factory = vi.fn(() => mock.ctx);
    const foley = new StudioVoiceAudioFoley({
      createContext: factory,
      initialPhase: 'human_speaks',
    });

    expect(foley.enable()).toBe(true);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(foley.isEnabled).toBe(true);
    expect(foley.isSilenced).toBe(false);
    expect(mock.oscs.length).toBeGreaterThanOrEqual(7);
    expect(mock.bufs).toHaveLength(1);

    // Distinct formant balance across phases
    expect(resolvePhaseAudioMix('human_speaks').callerGain).toBeGreaterThan(
      resolvePhaseAudioMix('human_speaks').aiGain,
    );
    expect(resolvePhaseAudioMix('ai_reply').aiGain).toBeGreaterThan(
      resolvePhaseAudioMix('ai_reply').callerGain,
    );

    foley.setPhase('ai_reply', true);
    foley.setPhase('barge_in', true);
    foley.setPhase('echo_clean', true);
    foley.triggerTourStopCue(1);

    expect(foley.telemetryCounts.bargeInCues).toBe(1);
    expect(foley.telemetryCounts.aecTicks).toBe(1);
    expect(foley.telemetryCounts.tourCues).toBe(1);

    // Manual pause silences immediately & suspends context
    foley.setExternalPause(true);
    expect(foley.isSilenced).toBe(true);
    expect(mock.suspendSpy).toHaveBeenCalled();

    foley.setExternalPause(false);
    expect(foley.isSilenced).toBe(false);
    expect(mock.resumeSpy).toHaveBeenCalled();

    // Dispose closes AudioContext cleanly and prevents re-enabling
    foley.dispose();
    expect(mock.closeSpy).toHaveBeenCalledTimes(1);
    expect(foley.hasAudioContext).toBe(false);
    expect(foley.enable()).toBe(false);
  });

  it('silences automatically on tvt:pause-bg-webgl and document.hidden when DOM globals exist', () => {
    const listeners = new Map<string, EventListener>();
    const docListeners = new Map<string, EventListener>();
    let hiddenFlag = false;

    const fakeWin = {
      addEventListener: (ev: string, fn: EventListener) => listeners.set(ev, fn),
      removeEventListener: (ev: string) => listeners.delete(ev),
    };
    const fakeDoc = {
      get hidden() {
        return hiddenFlag;
      },
      addEventListener: (ev: string, fn: EventListener) => docListeners.set(ev, fn),
      removeEventListener: (ev: string) => docListeners.delete(ev),
    };

    const prevWin = globalThis.window;
    const prevDoc = globalThis.document;
    Object.defineProperty(globalThis, 'window', { value: fakeWin, configurable: true });
    Object.defineProperty(globalThis, 'document', { value: fakeDoc, configurable: true });

    try {
      const mock = createMockAudioContext();
      const foley = new StudioVoiceAudioFoley({ createContext: () => mock.ctx });
      expect(foley.enable()).toBe(true);
      expect(foley.isSilenced).toBe(false);

      // Docs drawer opens -> dispatches tvt:pause-bg-webgl { paused: true }
      listeners.get('tvt:pause-bg-webgl')?.({ detail: { paused: true } } as unknown as Event);
      expect(foley.isSilenced).toBe(true);

      listeners.get('tvt:pause-bg-webgl')?.({ detail: { paused: false } } as unknown as Event);
      expect(foley.isSilenced).toBe(false);

      // Browser tab hidden -> visibilitychange
      hiddenFlag = true;
      docListeners.get('visibilitychange')?.({} as Event);
      expect(foley.isSilenced).toBe(true);

      hiddenFlag = false;
      docListeners.get('visibilitychange')?.({} as Event);
      expect(foley.isSilenced).toBe(false);

      foley.dispose();
      expect(listeners.size).toBe(0);
      expect(docListeners.size).toBe(0);
    } finally {
      Object.defineProperty(globalThis, 'window', { value: prevWin, configurable: true });
      Object.defineProperty(globalThis, 'document', { value: prevDoc, configurable: true });
    }
  });

  it('provides a safe no-op fallback when AudioContext is unavailable', () => {
    const foley = new StudioVoiceAudioFoley({ createContext: () => null });
    expect(foley.enable()).toBe(false);
    expect(foley.toggle()).toBe(false);
    expect(foley.isEnabled).toBe(false);
    expect(foley.hasAudioContext).toBe(false);
    expect(() => {
      foley.setPhase('barge_in', true);
      foley.triggerBargeIn(50, 15, 80);
      foley.triggerAecConvergenceTick();
      foley.triggerTourStopCue(0);
      foley.disable();
      foley.dispose();
    }).not.toThrow();
  });

  it('computes Wave 22 360° directional anechoic room cutaway and unlocks unrestricted spherical orbit + pan + pinch', () => {
    const hero = computeAnechoicStudioCutaway(0.35, 2.38, 7.65);
    expect(hero.showBackWall).toBe(true);
    expect(hero.showLeftWall).toBe(true);
    expect(hero.showRightWall).toBe(true);
    expect(hero.showCeiling).toBe(true);

    const rear = computeAnechoicStudioCutaway(0.0, 2.4, -7.2);
    expect(rear.showBackWall).toBe(false);
    expect(rear.showCeiling).toBe(false);

    const east = computeAnechoicStudioCutaway(7.5, 2.4, 0.2);
    expect(east.showRightWall).toBe(false);
    expect(east.showLeftWall).toBe(true);

    const west = computeAnechoicStudioCutaway(-7.5, 2.4, 0.2);
    expect(west.showLeftWall).toBe(false);
    expect(west.showRightWall).toBe(true);

    const top = computeAnechoicStudioCutaway(0.02, 9.4, 1.6);
    expect(top.showCeiling).toBe(false);
    expect(top.showBackWall).toBe(true);

    expect(stageSrc).toContain('new THREE.Spherical()');
    expect(stageSrc).toContain('applyCameraCutaway');
    expect(stageSrc).toContain('setPointerCapture');
    expect(stageSrc).toContain('contextmenu');
    expect(stageSrc).not.toContain('Math.max(-1.05, Math.min(1.05');
  });
});
