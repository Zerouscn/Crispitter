import { describe, expect, it, vi } from 'vitest';
import { AudioScheduler } from '../../src/core/audio/AudioScheduler';
import type { IAudioEngine } from '../../src/core/platform/interfaces';
import { getPresetById } from '../../src/core/presets/presets';

function createMockAudioEngine(): IAudioEngine {
  return {
    unlock: vi.fn(),
    preparePreset: vi.fn(),
    playCrack: vi.fn(),
    playCrumb: vi.fn(),
    updateSquish: vi.fn(),
    playRestore: vi.fn(),
    dispose: vi.fn(),
  };
}

describe('AudioScheduler', () => {
  it('enforces Track A trigger rate-limiting and max concurrency cap', () => {
    const mockEngine = createMockAudioEngine();
    const scheduler = new AudioScheduler(mockEngine, {
      crackMinIntervalMs: 40,
      maxConcurrentCracks: 2,
      crackVoiceDurationMs: 120,
      crackVariants: 6,
    });
    const profile = getPresetById('tanghulu').audio;

    // First crack succeeds at t=0
    expect(scheduler.triggerCrack(0, 'tanghulu', profile, 0.9)).toBe(true);
    // Blocked by minIntervalMs (20 < 40)
    expect(scheduler.triggerCrack(20, 'tanghulu', profile, 0.9)).toBe(false);
    // Second crack succeeds at t=45 (2 active voices)
    expect(scheduler.triggerCrack(45, 'tanghulu', profile, 0.8)).toBe(true);
    // Blocked by maxConcurrentCracks (2 voices active until t=120)
    expect(scheduler.triggerCrack(95, 'tanghulu', profile, 0.9)).toBe(false);
    // After first voice finishes at t=125, next crack succeeds
    expect(scheduler.triggerCrack(125, 'tanghulu', profile, 0.9)).toBe(true);

    expect(mockEngine.playCrack).toHaveBeenCalledTimes(3);
  });

  it('cycles audio modes (real -> extra_crisp -> mute -> real) and silences when muted', () => {
    const mockEngine = createMockAudioEngine();
    const scheduler = new AudioScheduler(mockEngine);
    const profile = getPresetById('choco_bar').audio;

    expect(scheduler.getMode()).toBe('real');
    expect(scheduler.cycleMode()).toBe('extra_crisp');
    expect(scheduler.cycleMode()).toBe('mute');

    // Muted blocks cracks and crumbs and zeroes squish
    expect(scheduler.triggerCrack(100, 'choco_bar', profile, 1.0)).toBe(false);
    expect(scheduler.triggerCrumb(100, 'choco_bar', profile, 1.0, false)).toBe(
      false,
    );
    scheduler.updateSquish('choco_bar', profile, 1.0, 1.0, 0.016);
    expect(mockEngine.updateSquish).toHaveBeenLastCalledWith(
      expect.objectContaining({ intensity: 0, mode: 'mute' }),
    );

    expect(scheduler.cycleMode()).toBe('real');
  });

  it('rate-limits Track B crumb scatter sounds', () => {
    const mockEngine = createMockAudioEngine();
    const scheduler = new AudioScheduler(mockEngine, {
      crumbMinIntervalMs: 50,
      maxConcurrentCrumbs: 2,
      crumbVoiceDurationMs: 80,
    });
    const profile = getPresetById('pineapple_bun').audio;

    expect(scheduler.triggerCrumb(0, 'pineapple_bun', profile, 0.7, false)).toBe(true);
    expect(scheduler.triggerCrumb(25, 'pineapple_bun', profile, 0.7, false)).toBe(false);
    expect(scheduler.triggerCrumb(60, 'pineapple_bun', profile, 0.7, true)).toBe(true);
    expect(mockEngine.playCrumb).toHaveBeenCalledTimes(2);
  });
});
