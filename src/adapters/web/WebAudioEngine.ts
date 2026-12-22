import type {
  CrackSoundParams,
  CrumbSoundParams,
  IAudioEngine,
  SquishSoundParams,
} from '../../core/platform/interfaces';
import type { AudioMode, AudioProfile, PresetId } from '../../core/types';

const CRACK_VARIANT_COUNT = 6;

export class WebAudioEngine implements IAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private highShelf: BiquadFilterNode | null = null;

  // Cached procedural Track A crack buffers per preset
  private readonly crackBuffers = new Map<PresetId, AudioBuffer[]>();
  private readonly pendingProfiles = new Map<PresetId, AudioProfile>();

  // Track C continuous squish nodes
  private squishNoiseNode: AudioBufferSourceNode | null = null;
  private squishFilter: BiquadFilterNode | null = null;
  private squishGain: GainNode | null = null;

  // Shared short noise buffer for Track B granular crumbs
  private crumbNoiseBuffer: AudioBuffer | null = null;

  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Ignore autoplay policy errors until next gesture
      });
    }
    this.buildPendingBuffers();
  }

  preparePreset(presetId: PresetId, profile: AudioProfile): void {
    this.pendingProfiles.set(presetId, profile);
    if (this.ctx && !this.crackBuffers.has(presetId)) {
      this.crackBuffers.set(
        presetId,
        this.synthesizeCrackVariants(this.ctx, profile),
      );
    }
  }

  playCrack(params: CrackSoundParams): void {
    if (params.mode === 'mute') return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.highShelf) return;

    this.applyModeEQ(params.mode);

    let variants = this.crackBuffers.get(params.presetId);
    if (!variants) {
      variants = this.synthesizeCrackVariants(ctx, params.profile);
      this.crackBuffers.set(params.presetId, variants);
    }

    const buffer = variants[params.variantIndex % variants.length];
    if (!buffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.detune.value = params.detuneCents;

    const filter = ctx.createBiquadFilter();
    filter.type = 'peaking';
    filter.frequency.value =
      params.profile.crackBaseFreq * (params.mode === 'extra_crisp' ? 1.18 : 1.0);
    filter.Q.value = 1.6;
    filter.gain.value = params.mode === 'extra_crisp' ? 6.5 : 2.5;

    const gain = ctx.createGain();
    const modeBoost = params.mode === 'extra_crisp' ? 1.28 : 1.0;
    gain.gain.value = Math.min(1.0, (0.38 + params.intensity * 0.52) * modeBoost);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.highShelf);

    src.start(now);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  playCrumb(params: CrumbSoundParams): void {
    if (params.mode === 'mute') return;
    const ctx = this.ensureContext();
    if (!ctx || !this.highShelf || !this.crumbNoiseBuffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.crumbNoiseBuffer;
    src.playbackRate.value = params.isSweep
      ? 0.8 + Math.random() * 0.55
      : 0.9 + Math.random() * 0.7;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = params.isSweep
      ? params.profile.crumbFreq * 0.72
      : params.profile.crumbFreq * (0.85 + Math.random() * 0.35);
    filter.Q.value = params.isSweep ? 1.8 : 4.2;

    const gain = ctx.createGain();
    const duration = params.isSweep ? 0.068 : 0.026;
    const peak =
      (params.isSweep ? 0.16 : 0.2) *
      params.intensity *
      (params.mode === 'extra_crisp' ? 1.25 : 1.0);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.002, peak), now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.highShelf);

    src.start(now, Math.random() * 0.08, duration + 0.01);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  updateSquish(params: SquishSoundParams): void {
    if (!this.ctx || !this.squishFilter || !this.squishGain) return;
    const now = this.ctx.currentTime;

    if (params.mode === 'mute' || params.intensity <= 0.01) {
      this.squishGain.gain.setTargetAtTime(0.0001, now, 0.045);
      return;
    }

    const [minCut, maxCut] = params.profile.squishCutoffRange;
    const targetCutoff =
      minCut +
      (maxCut - minCut) *
        Math.min(1, params.intensity * 0.7 + params.velocity * 0.45);
    const targetGain =
      Math.min(0.24, params.intensity * 0.19 * params.profile.squishCharacter) *
      (params.mode === 'extra_crisp' ? 0.85 : 1.0);

    this.squishFilter.frequency.setTargetAtTime(targetCutoff, now, 0.03);
    this.squishFilter.Q.setTargetAtTime(
      1.6 + params.profile.squishCharacter * 2.4,
      now,
      0.04,
    );
    this.squishGain.gain.setTargetAtTime(targetGain, now, 0.035);
  }

  playRestore(mode: AudioMode): void {
    if (mode === 'mute') return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    const now = ctx.currentTime;
    const freqs = [523.25, 659.25, 783.99];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.045);

      gain.gain.setValueAtTime(0.0001, now + idx * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.09, now + idx * 0.045 + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.045 + 0.18);

      osc.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.2);
    });
  }

  dispose(): void {
    try {
      this.squishNoiseNode?.stop();
    } catch {
      // Ignore already stopped
    }
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.masterGain = null;
    this.highShelf = null;
    this.squishNoiseNode = null;
    this.squishFilter = null;
    this.squishGain = null;
    this.crackBuffers.clear();
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) return this.ctx;
    if (typeof window === 'undefined') return null;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return null;

    try {
      const ctx = new AudioCtx();
      this.ctx = ctx;

      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -12;
      compressor.knee.value = 18;
      compressor.ratio.value = 4;
      compressor.attack.value = 0.003;
      compressor.release.value = 0.12;

      const masterGain = ctx.createGain();
      masterGain.gain.value = 0.85;

      const highShelf = ctx.createBiquadFilter();
      highShelf.type = 'highshelf';
      highShelf.frequency.value = 2800;
      highShelf.gain.value = 0;

      highShelf.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.masterGain = masterGain;
      this.highShelf = highShelf;

      this.initCrumbBuffer(ctx);
      this.initSquishTrack(ctx);
      this.buildPendingBuffers();
      return ctx;
    } catch {
      return null;
    }
  }

  private applyModeEQ(mode: AudioMode): void {
    if (!this.highShelf || !this.ctx) return;
    const targetShelfGain = mode === 'extra_crisp' ? 5.5 : 0.8;
    this.highShelf.gain.setTargetAtTime(
      targetShelfGain,
      this.ctx.currentTime,
      0.02,
    );
  }

  private buildPendingBuffers(): void {
    if (!this.ctx) return;
    for (const [presetId, profile] of this.pendingProfiles.entries()) {
      if (!this.crackBuffers.has(presetId)) {
        this.crackBuffers.set(
          presetId,
          this.synthesizeCrackVariants(this.ctx, profile),
        );
      }
    }
  }

  private initCrumbBuffer(ctx: AudioContext): void {
    const length = Math.floor(ctx.sampleRate * 0.2);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      // Sparse crisp impulse noise for granular crumb feel
      const n = Math.random() * 2 - 1;
      data[i] = Math.random() > 0.72 ? n : n * 0.25;
    }
    this.crumbNoiseBuffer = buffer;
  }

  private initSquishTrack(ctx: AudioContext): void {
    if (!this.masterGain) return;
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);

    // Pink-ish filtered noise for organic soft filling squish
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      data[i] = (b0 + b1 + b2 + white * 0.1848) * 0.14;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 420;
    filter.Q.value = 2.4;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();

    this.squishNoiseNode = src;
    this.squishFilter = filter;
    this.squishGain = gain;
  }

  /**
   * Procedurally synthesize 6 distinct crisp crack AudioBuffers tailored to a preset's
   * acoustic profile (glassy sugar snap, flaky pastry crunch, chocolate snap, fried batter).
   */
  private synthesizeCrackVariants(
    ctx: AudioContext,
    profile: AudioProfile,
  ): AudioBuffer[] {
    const variants: AudioBuffer[] = [];
    const sr = ctx.sampleRate;

    for (let v = 0; v < CRACK_VARIANT_COUNT; v++) {
      const dur = profile.crackDuration * (0.85 + v * 0.06);
      const length = Math.max(512, Math.floor(sr * (dur + 0.03)));
      const buffer = ctx.createBuffer(1, length, sr);
      const data = buffer.getChannelData(0);

      // 2-4 micro-fracture snaps clustered within the crack duration
      const snapCount = 2 + (v % 3);
      const snapTimes: number[] = [0];
      for (let s = 1; s < snapCount; s++) {
        snapTimes.push((s / snapCount) * dur * (0.55 + Math.random() * 0.4));
      }

      let prevNoise = 0;
      const baseOmega =
        (2 * Math.PI * profile.crackBaseFreq * (0.9 + v * 0.04)) / sr;

      for (let i = 0; i < length; i++) {
        const t = i / sr;
        let sample = 0;

        for (let s = 0; s < snapTimes.length; s++) {
          const dt = t - snapTimes[s];
          if (dt < 0) continue;

          const snapWeight = s === 0 ? 1.0 : 0.55 / s;
          const decay = Math.exp(-dt / (0.0055 + profile.crackDuration * 0.22));
          const white = Math.random() * 2 - 1;
          // High-pass differentiated noise for sharp crispness
          const hpNoise = white - prevNoise * 0.72;
          prevNoise = white;

          // Resonant brittle body ring
          const ring =
            Math.sin(i * baseOmega + s * 1.7) *
            Math.exp(-dt / (0.0035 + 0.004 * profile.crackCrispness));

          sample +=
            snapWeight *
            (hpNoise * decay * (0.68 + profile.crackCrispness * 0.25) +
              ring * 0.34);
        }

        // Subtle tactile low-mid thump on initial crack
        if (t < 0.018) {
          sample +=
            Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t / 0.005) * 0.22;
        }

        data[i] = Math.tanh(sample * 1.45) * 0.92;
      }

      variants.push(buffer);
    }

    return variants;
  }
}
