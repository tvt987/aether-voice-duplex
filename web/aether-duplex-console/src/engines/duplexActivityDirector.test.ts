import { describe, expect, it } from 'vitest';
import {
  DUPLEX_ACTIVITY_PHASES,
  advanceDirectorState,
  clampDirectorDelta,
  createInitialDirectorState,
  getNextPhaseId,
  getPhaseDescriptor,
  sampleDuplexChoreography,
  selectDirectorPhase,
  toggleDirectorAutoCycle,
} from './duplexActivityDirector';

const EMOJI_OR_DINGBAT_PATTERN = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

describe('Wave 18 Full-Duplex Living World Activity Director', () => {
  it('defines all 4 bilingual choreography phases with zero Unicode emojis or dingbats', () => {
    expect(DUPLEX_ACTIVITY_PHASES).toHaveLength(4);
    expect(DUPLEX_ACTIVITY_PHASES.map((p) => p.id)).toEqual([
      'human_speaks',
      'ai_reply',
      'barge_in',
      'echo_clean',
    ]);
    expect(DUPLEX_ACTIVITY_PHASES.map((p) => p.labelEn)).toEqual([
      'Human Speaks',
      'AI Duplex Reply',
      '300ms Barge-In',
      'Echo Clean',
    ]);
    expect(DUPLEX_ACTIVITY_PHASES.map((p) => p.labelVi)).toEqual([
      'Khách Đặt Câu Hỏi',
      'AI Đáp Lời 180ms',
      'Ngắt Lời Tức Thì',
      'Triệt Vọng AEC 100%',
    ]);

    for (const p of DUPLEX_ACTIVITY_PHASES) {
      expect(p.durationSec).toBeGreaterThan(2);
      expect(EMOJI_OR_DINGBAT_PATTERN.test(p.labelEn)).toBe(false);
      expect(EMOJI_OR_DINGBAT_PATTERN.test(p.labelVi)).toBe(false);
      expect(EMOJI_OR_DINGBAT_PATTERN.test(p.badgeEn)).toBe(false);
      expect(EMOJI_OR_DINGBAT_PATTERN.test(p.badgeVi)).toBe(false);
      expect(EMOJI_OR_DINGBAT_PATTERN.test(p.captionEn)).toBe(false);
      expect(EMOJI_OR_DINGBAT_PATTERN.test(p.captionVi)).toBe(false);
    }
  });

  it('clamps delta time to [0, 0.05] and ignores negative or non-finite steps', () => {
    expect(clampDirectorDelta(0.016)).toBeCloseTo(0.016, 6);
    expect(clampDirectorDelta(0.5)).toBe(0.05);
    expect(clampDirectorDelta(-0.2)).toBe(0);
    expect(clampDirectorDelta(Number.NaN)).toBe(0);
    expect(clampDirectorDelta(Number.POSITIVE_INFINITY)).toBe(0);
  });

  it('auto-cycles sequentially through all 4 phases and wraps back to human_speaks', () => {
    let state = createInitialDirectorState('human_speaks', true);
    expect(state.phase).toBe('human_speaks');
    expect(state.autoCycle).toBe(true);

    const visited = [state.phase];
    for (let step = 0; step < 500; step += 1) {
      const next = advanceDirectorState(state, 0.05);
      if (next.phase !== state.phase) {
        visited.push(next.phase);
      }
      state = next;
      if (visited.length >= 5) break;
    }

    expect(visited).toEqual([
      'human_speaks',
      'ai_reply',
      'barge_in',
      'echo_clean',
      'human_speaks',
    ]);
    expect(state.transitionCount).toBe(4);
  });

  it('locks onto manually selected phase and allows re-enabling Auto-Cycle', () => {
    let state = createInitialDirectorState('human_speaks', true);
    state = selectDirectorPhase(state, 'barge_in', true);
    expect(state.phase).toBe('barge_in');
    expect(state.autoCycle).toBe(false);
    expect(state.phaseElapsedSec).toBe(0);
    expect(state.transitionCount).toBe(1);

    // Advance well past durationSec: stays locked because autoCycle is false
    for (let i = 0; i < 200; i += 1) {
      state = advanceDirectorState(state, 0.05);
    }
    expect(state.phase).toBe('barge_in');
    expect(state.phaseElapsedSec).toBeGreaterThan(8);

    // Re-enable auto-cycle: next tick immediately advances to echo_clean
    state = toggleDirectorAutoCycle(state);
    expect(state.autoCycle).toBe(true);
    state = advanceDirectorState(state, 0.05);
    expect(state.phase).toBe('echo_clean');
    expect(getNextPhaseId('echo_clean')).toBe('human_speaks');
  });

  it('produces distinct physical actor & acoustic choreography envelopes for each phase', () => {
    const humanFrame = sampleDuplexChoreography('human_speaks', 1.2, 2.0);
    expect(humanFrame.callerMouthOpen).toBeGreaterThan(humanFrame.aiMouthOpen);
    expect(humanFrame.callerWaveGain).toBeGreaterThan(humanFrame.aiWaveGain);
    expect(humanFrame.callerMicMode).toBe('on_air_gold');
    expect(humanFrame.aiMicMode).toBe('listening');
    expect(humanFrame.aiStreamCutMix).toBe(0);

    const aiFrame = sampleDuplexChoreography('ai_reply', 1.2, 2.0);
    expect(aiFrame.aiMouthOpen).toBeGreaterThan(aiFrame.callerMouthOpen);
    expect(aiFrame.aiWaveGain).toBeGreaterThan(aiFrame.callerWaveGain);
    expect(aiFrame.aiMicMode).toBe('on_air_cyan');
    expect(aiFrame.callerMicMode).toBe('listening');

    const bargeFrame = sampleDuplexChoreography('barge_in', 0.2, 2.0);
    expect(bargeFrame.callerMouthOpen).toBeGreaterThan(bargeFrame.aiMouthOpen);
    expect(bargeFrame.bargeShieldPulse).toBeGreaterThan(0.6);
    expect(bargeFrame.aiStreamCutMix).toBeGreaterThan(0.8);
    expect(bargeFrame.callerMicMode).toBe('barge_takeover');
    expect(bargeFrame.aiMicMode).toBe('barge_muted');
    expect(bargeFrame.aiLeanForward).toBeLessThan(0);

    const echoFrame = sampleDuplexChoreography('echo_clean', 1.0, 2.0);
    expect(echoFrame.aecHaloPulse).toBeGreaterThan(0.75);
    expect(echoFrame.callerMicMode).toBe('aec_clean');
    expect(echoFrame.aiMicMode).toBe('aec_clean');
    expect(getPhaseDescriptor('echo_clean').targetLatencyMs).toBeLessThan(50);
  });
});
