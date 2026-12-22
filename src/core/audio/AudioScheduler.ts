import type { IAudioEngine } from '../platform/interfaces';
import type { AudioMode, AudioProfile, PresetId } from '../types';

export interface AudioSchedulerConfig {
  crackMinIntervalMs: number;
  maxConcurrentCracks: number;
  crackVoiceDurationMs: number;
  crumbMinIntervalMs: number;
  maxConcurrentCrumbs: number;
  crumbVoiceDurationMs: number;
  crackVariants: number;
}

const DEFAULT_CONFIG: AudioSchedulerConfig = {
  crackMinIntervalMs: 36,
  maxConcurrentCracks: 4,
  crackVoiceDurationMs: 110,
  crumbMinIntervalMs: 42,
  maxConcurrentCrumbs: 3,
  crumbVoiceDurationMs: 85,
  crackVariants: 6,
};

const AUDIO_MODE_ORDER: readonly AudioMode[] = ['real', 'extra_crisp', 'mute'];

export class AudioScheduler {
  private readonly engine: IAudioEngine;
  private readonly config: AudioSchedulerConfig;
  private readonly rng: () => number;
  private mode: AudioMode = 'real';

  private lastCrackTimeMs = -Infinity;
  private lastCrumbTimeMs = -Infinity;
  private lastVariantIndex = -1;
  private activeCrackEnds: number[] = [];
  private activeCrumbEnds: number[] = [];
  private smoothedSquish = 0;

  constructor(
    engine: IAudioEngine,
    config: Partial<AudioSchedulerConfig> = {},
    rng: () => number = Math.random,
  ) {
    this.engine = engine;
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.rng = rng;
  }

  unlock(): void {
    this.engine.unlock();
  }

  preparePreset(presetId: PresetId, profile: AudioProfile): void {
    this.engine.preparePreset(presetId, profile);
  }

  getMode(): AudioMode {
    return this.mode;
  }

  setMode(mode: AudioMode): void {
    this.mode = mode;
    if (mode === 'mute') {
      this.smoothedSquish = 0;
    }
  }

  cycleMode(): AudioMode {
    const idx = AUDIO_MODE_ORDER.indexOf(this.mode);
    const next = AUDIO_MODE_ORDER[(idx + 1) % AUDIO_MODE_ORDER.length];
    this.setMode(next);
    return next;
  }

  /**
   * Track A: Schedule a crisp crack sound respecting concurrency cap and rate-limiting.
   * Returns true if triggered, false if muted or rate-limited.
   */
  triggerCrack(
    nowMs: number,
    presetId: PresetId,
    profile: AudioProfile,
    intensity: number,
  ): boolean {
    if (this.mode === 'mute') return false;

    this.pruneEndedVoices(this.activeCrackEnds, nowMs);

    if (nowMs - this.lastCrackTimeMs < this.config.crackMinIntervalMs) {
      return false;
    }
    if (this.activeCrackEnds.length >= this.config.maxConcurrentCracks) {
      return false;
    }

    // Pick a random variant without repeating the exact previous variant
    let variantIndex = Math.floor(this.rng() * this.config.crackVariants);
    if (
      this.config.crackVariants > 1 &&
      variantIndex === this.lastVariantIndex
    ) {
      variantIndex = (variantIndex + 1) % this.config.crackVariants;
    }
    this.lastVariantIndex = variantIndex;

    const detuneCents = (this.rng() * 2 - 1) * profile.pitchDetuneCents;

    this.lastCrackTimeMs = nowMs;
    this.activeCrackEnds.push(nowMs + this.config.crackVoiceDurationMs);

    this.engine.playCrack({
      presetId,
      profile,
      variantIndex,
      detuneCents,
      intensity: Math.min(1, Math.max(0.15, intensity)),
      mode: this.mode,
    });
    return true;
  }

  /**
   * Track B: Schedule a granular crumb bounce or tray sweep sound with rate-limiting.
   */
  triggerCrumb(
    nowMs: number,
    presetId: PresetId,
    profile: AudioProfile,
    intensity: number,
    isSweep: boolean,
  ): boolean {
    if (this.mode === 'mute') return false;

    this.pruneEndedVoices(this.activeCrumbEnds, nowMs);

    if (nowMs - this.lastCrumbTimeMs < this.config.crumbMinIntervalMs) {
      return false;
    }
    if (this.activeCrumbEnds.length >= this.config.maxConcurrentCrumbs) {
      return false;
    }

    this.lastCrumbTimeMs = nowMs;
    this.activeCrumbEnds.push(nowMs + this.config.crumbVoiceDurationMs);

    this.engine.playCrumb({
      presetId,
      profile,
      intensity: Math.min(1, Math.max(0.1, intensity)),
      isSweep,
      mode: this.mode,
    });
    return true;
  }

  /**
   * Track C: Smoothly modulate real-time filling squish audio.
   */
  updateSquish(
    presetId: PresetId,
    profile: AudioProfile,
    rawIntensity: number,
    velocity: number,
    dt: number,
  ): void {
    const target = this.mode === 'mute' ? 0 : Math.min(1, Math.max(0, rawIntensity));
    const lerpRate = target > this.smoothedSquish ? 14 : 9;
    const alpha = Math.min(1, dt * lerpRate);
    this.smoothedSquish += (target - this.smoothedSquish) * alpha;
    if (this.smoothedSquish < 0.005) this.smoothedSquish = 0;

    this.engine.updateSquish({
      presetId,
      profile,
      intensity: this.smoothedSquish,
      velocity: Math.min(1, Math.max(0, velocity)),
      mode: this.mode,
    });
  }

  triggerRestore(): void {
    if (this.mode === 'mute') return;
    this.engine.playRestore(this.mode);
  }

  getActiveCrackVoiceCount(nowMs: number): number {
    this.pruneEndedVoices(this.activeCrackEnds, nowMs);
    return this.activeCrackEnds.length;
  }

  dispose(): void {
    this.engine.dispose();
  }

  private pruneEndedVoices(ends: number[], nowMs: number): void {
    let write = 0;
    for (let i = 0; i < ends.length; i++) {
      if (ends[i] > nowMs) {
        ends[write++] = ends[i];
      }
    }
    ends.length = write;
  }
}
