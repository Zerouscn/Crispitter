import type {
  CrackSoundParams,
  CrumbSoundParams,
  IAudioEngine,
  SquishSoundParams,
} from '../../core/platform/interfaces';
import type { AudioMode, AudioProfile, PresetId } from '../../core/types';

const CRACK_VARIANT_COUNT = 6;

const AUDIO_ASSET_URLS = {
  crack: [
    './assets/audio/crack-1.mp3',
    './assets/audio/crack-2.mp3',
    './assets/audio/crack-3.mp3',
    './assets/audio/crack-4.mp3',
  ],
  squish: ['./assets/audio/squish-1.mp3', './assets/audio/squish-2.mp3'],
  crumb: ['./assets/audio/crumb-1.mp3', './assets/audio/crumb-2.mp3'],
} as const;

/**
 * Hybrid Web Audio ASMR Engine:
 * - Asynchronously loads real CC BY 4.0 / CC0 sampled ASMR audio from `./assets/audio/`
 *   (relative paths compatible with GitHub Pages `base: './'`).
 * - Seamlessly falls back to an upgraded physical-modeling synthesizer (wax/chocolate snap
 *   resonant-cavity model + viscoelastic silicone air-pocket "boji/squish" model) if any
 *   asset is unavailable or still decoding.
 */
export class WebAudioEngine implements IAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private highShelf: BiquadFilterNode | null = null;

  // Real sampled audio buffers (populated asynchronously after unlock)
  private readonly sampledCracks: AudioBuffer[] = [];
  private readonly sampledSquishes: AudioBuffer[] = [];
  private readonly sampledCrumbs: AudioBuffer[] = [];
  private samplesLoadingStarted = false;

  // Physical-modeling procedural fallback buffers per preset
  private readonly fallbackCrackBuffers = new Map<PresetId, AudioBuffer[]>();
  private readonly pendingProfiles = new Map<PresetId, AudioProfile>();
  private fallbackCrumbBuffer: AudioBuffer | null = null;

  // Track C continuous viscoelastic squish nodes
  private squishBedNode: AudioBufferSourceNode | null = null;
  private squishFilter: BiquadFilterNode | null = null;
  private squishGain: GainNode | null = null;
  private lastSquishGrainTime = 0;

  unlock(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {
        // Ignore autoplay policy errors until next user gesture
      });
    }
    this.buildPendingFallbackBuffers();
    this.loadRealSamples(ctx);
  }

  preparePreset(presetId: PresetId, profile: AudioProfile): void {
    this.pendingProfiles.set(presetId, profile);
    if (this.ctx && !this.fallbackCrackBuffers.has(presetId)) {
      this.fallbackCrackBuffers.set(
        presetId,
        this.synthesizeResonantCrackVariants(this.ctx, profile),
      );
    }
  }

  playCrack(params: CrackSoundParams): void {
    if (params.mode === 'mute') return;
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.highShelf) return;

    this.applyModeEQ(params.mode);

    const hasRealSamples = this.sampledCracks.length > 0;
    let buffer: AudioBuffer | undefined;

    if (hasRealSamples) {
      buffer = this.sampledCracks[params.variantIndex % this.sampledCracks.length];
    } else {
      let variants = this.fallbackCrackBuffers.get(params.presetId);
      if (!variants) {
        variants = this.synthesizeResonantCrackVariants(ctx, params.profile);
        this.fallbackCrackBuffers.set(params.presetId, variants);
      }
      buffer = variants[params.variantIndex % variants.length];
    }
    if (!buffer) return;

    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = buffer;

    // Tune playback pitch subtly per snack material + random detune
    const materialRate = this.getCrackPlaybackRate(params.presetId);
    src.playbackRate.value = materialRate;
    src.detune.value = params.detuneCents;

    // Resonant cavity EQ shaping to match each snack's crisp timbre
    const cavityFilter = ctx.createBiquadFilter();
    cavityFilter.type = 'peaking';
    cavityFilter.frequency.value =
      params.profile.crackBaseFreq * (params.mode === 'extra_crisp' ? 1.15 : 1.0);
    cavityFilter.Q.value = 1.45;
    cavityFilter.gain.value = params.mode === 'extra_crisp' ? 5.8 : 2.2;

    const gain = ctx.createGain();
    const modeBoost = params.mode === 'extra_crisp' ? 1.24 : 1.0;
    const peakGain = Math.min(1.0, (0.42 + params.intensity * 0.5) * modeBoost);
    gain.gain.setValueAtTime(peakGain, now);

    src.connect(cavityFilter);
    cavityFilter.connect(gain);
    gain.connect(this.highShelf);

    src.start(now);
    src.onended = () => {
      src.disconnect();
      cavityFilter.disconnect();
      gain.disconnect();
    };
  }

  playCrumb(params: CrumbSoundParams): void {
    if (params.mode === 'mute') return;
    const ctx = this.ensureContext();
    if (!ctx || !this.highShelf) return;

    const now = ctx.currentTime;
    const hasRealCrumbs = this.sampledCrumbs.length > 0;
    const buffer = hasRealCrumbs
      ? this.sampledCrumbs[Math.floor(Math.random() * this.sampledCrumbs.length)]
      : this.fallbackCrumbBuffer;
    if (!buffer) return;

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = params.isSweep
      ? 0.85 + Math.random() * 0.45
      : 1.05 + Math.random() * 0.65;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = params.isSweep
      ? params.profile.crumbFreq * 0.68
      : params.profile.crumbFreq * (0.88 + Math.random() * 0.28);
    filter.Q.value = params.isSweep ? 1.4 : 2.6;

    const gain = ctx.createGain();
    const duration = hasRealCrumbs
      ? Math.min(buffer.duration, params.isSweep ? 0.14 : 0.085)
      : params.isSweep
        ? 0.072
        : 0.032;
    const peak =
      (params.isSweep ? 0.22 : 0.26) *
      params.intensity *
      (params.mode === 'extra_crisp' ? 1.2 : 1.0);

    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.002, peak), now + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.highShelf);

    src.start(now, 0, duration + 0.015);
    src.onended = () => {
      src.disconnect();
      filter.disconnect();
      gain.disconnect();
    };
  }

  updateSquish(params: SquishSoundParams): void {
    if (!this.ctx || !this.squishFilter || !this.squishGain) return;
    const now = this.ctx.currentTime;

    if (params.mode === 'mute' || params.intensity <= 0.015) {
      this.squishGain.gain.setTargetAtTime(0.0001, now, 0.05);
      return;
    }

    const [minCut, maxCut] = params.profile.squishCutoffRange;
    const targetCutoff =
      minCut +
      (maxCut - minCut) *
        Math.min(1, params.intensity * 0.65 + params.velocity * 0.42);
    const targetGain =
      Math.min(0.2, params.intensity * 0.16 * params.profile.squishCharacter) *
      (params.mode === 'extra_crisp' ? 0.85 : 1.0);

    this.squishFilter.frequency.setTargetAtTime(targetCutoff, now, 0.035);
    this.squishFilter.Q.setTargetAtTime(
      1.8 + params.profile.squishCharacter * 1.9,
      now,
      0.045,
    );
    this.squishGain.gain.setTargetAtTime(targetGain, now, 0.04);

    // Layer subtle real-sample wet/silicone squish grains when actively pressing/dragging
    if (
      this.sampledSquishes.length > 0 &&
      params.intensity > 0.22 &&
      now - this.lastSquishGrainTime > 0.21
    ) {
      this.lastSquishGrainTime = now;
      this.triggerSquishSampleGrain(params);
    }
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
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, now + idx * 0.045);

      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 1800;

      gain.gain.setValueAtTime(0.0001, now + idx * 0.045);
      gain.gain.exponentialRampToValueAtTime(0.075, now + idx * 0.045 + 0.014);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.045 + 0.19);

      osc.connect(lp);
      lp.connect(gain);
      gain.connect(this.masterGain!);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.21);
    });
  }

  getLoadedSampleCounts(): { crack: number; squish: number; crumb: number } {
    return {
      crack: this.sampledCracks.length,
      squish: this.sampledSquishes.length,
      crumb: this.sampledCrumbs.length,
    };
  }

  dispose(): void {
    try {
      this.squishBedNode?.stop();
    } catch {
      // Ignore already stopped
    }
    this.ctx?.close().catch(() => {});
    this.ctx = null;
    this.masterGain = null;
    this.highShelf = null;
    this.squishBedNode = null;
    this.squishFilter = null;
    this.squishGain = null;
    this.fallbackCrackBuffers.clear();
    this.sampledCracks.length = 0;
    this.sampledSquishes.length = 0;
    this.sampledCrumbs.length = 0;
    this.samplesLoadingStarted = false;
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
      masterGain.gain.value = 0.88;

      const highShelf = ctx.createBiquadFilter();
      highShelf.type = 'highshelf';
      highShelf.frequency.value = 2800;
      highShelf.gain.value = 0;

      highShelf.connect(compressor);
      compressor.connect(masterGain);
      masterGain.connect(ctx.destination);

      this.masterGain = masterGain;
      this.highShelf = highShelf;

      this.initFallbackCrumbBuffer(ctx);
      this.initViscoelasticSquishTrack(ctx);
      this.buildPendingFallbackBuffers();
      this.loadRealSamples(ctx);
      return ctx;
    } catch {
      return null;
    }
  }

  private loadRealSamples(ctx: AudioContext): void {
    if (this.samplesLoadingStarted || typeof fetch === 'undefined') return;
    this.samplesLoadingStarted = true;

    const loadCategory = async (
      urls: readonly string[],
      target: AudioBuffer[],
    ): Promise<void> => {
      await Promise.all(
        urls.map(async (url) => {
          try {
            const res = await fetch(url);
            if (!res.ok) return;
            const arrayBuf = await res.arrayBuffer();
            const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
            target.push(decoded);
          } catch {
            // Gracefully fall back to physical-modeling synthesizer
          }
        }),
      );
    };

    void loadCategory(AUDIO_ASSET_URLS.crack, this.sampledCracks);
    void loadCategory(AUDIO_ASSET_URLS.squish, this.sampledSquishes);
    void loadCategory(AUDIO_ASSET_URLS.crumb, this.sampledCrumbs);
  }

  private triggerSquishSampleGrain(params: SquishSoundParams): void {
    if (!this.ctx || !this.masterGain || this.sampledSquishes.length === 0) return;
    const now = this.ctx.currentTime;
    const buf =
      this.sampledSquishes[Math.floor(Math.random() * this.sampledSquishes.length)];
    if (!buf) return;

    const src = this.ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = 0.78 + params.velocity * 0.28 + Math.random() * 0.14;

    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    const [minCut, maxCut] = params.profile.squishCutoffRange;
    lp.frequency.value = minCut + (maxCut - minCut) * 0.72;
    lp.Q.value = 1.4;

    const gain = this.ctx.createGain();
    const peak = Math.min(0.24, params.intensity * 0.22 * params.profile.squishCharacter);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.002, peak), now + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + Math.min(0.24, buf.duration));

    src.connect(lp);
    lp.connect(gain);
    gain.connect(this.masterGain);
    src.start(now);
    src.onended = () => {
      src.disconnect();
      lp.disconnect();
      gain.disconnect();
    };
  }

  private getCrackPlaybackRate(presetId: PresetId): number {
    switch (presetId) {
      case 'tanghulu':
        return 1.24; // Bright glassy candied sugar snap
      case 'creme_brulee':
        return 1.32; // Crisp torched caramelized sugar
      case 'choco_bar':
        return 0.88; // Deeper thick dark chocolate snap
      case 'pineapple_bun':
        return 0.96; // Warm flaky cookie crust
      case 'fried_chicken':
        return 1.06; // Layered crunchy fried batter
    }
  }

  private applyModeEQ(mode: AudioMode): void {
    if (!this.highShelf || !this.ctx) return;
    const targetShelfGain = mode === 'extra_crisp' ? 5.2 : 0.8;
    this.highShelf.gain.setTargetAtTime(
      targetShelfGain,
      this.ctx.currentTime,
      0.02,
    );
  }

  private buildPendingFallbackBuffers(): void {
    if (!this.ctx) return;
    for (const [presetId, profile] of this.pendingProfiles.entries()) {
      if (!this.fallbackCrackBuffers.has(presetId)) {
        this.fallbackCrackBuffers.set(
          presetId,
          this.synthesizeResonantCrackVariants(this.ctx, profile),
        );
      }
    }
  }

  /**
   * Physical-modeling fallback for ceramic tray crumb clatter (damped dual-mode micro-tap).
   */
  private initFallbackCrumbBuffer(ctx: AudioContext): void {
    const sr = ctx.sampleRate;
    const length = Math.floor(sr * 0.09);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);

    for (let i = 0; i < length; i++) {
      const t = i / sr;
      const mode1 = Math.sin(2 * Math.PI * 2450 * t) * Math.exp(-t / 0.0045);
      const mode2 = Math.sin(2 * Math.PI * 4120 * t + 0.6) * Math.exp(-t / 0.0028);
      const body = Math.sin(2 * Math.PI * 620 * t) * Math.exp(-t / 0.006) * 0.35;
      data[i] = Math.tanh((mode1 * 0.65 + mode2 * 0.45 + body) * 1.2) * 0.85;
    }
    this.fallbackCrumbBuffer = buffer;
  }

  /**
   * Physical-modeling viscoelastic silicone air-pocket "boji/squish" bed:
   * Synthesizes warm organic micro-bubble membrane pops & viscous friction without
   * harsh electronic white-noise hiss.
   */
  private initViscoelasticSquishTrack(ctx: AudioContext): void {
    if (!this.masterGain) return;
    const sr = ctx.sampleRate;
    const length = sr * 2;
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);

    // Seed organic viscous air-pocket micro-pops throughout the 2-second loop
    const popCount = 34;
    for (let p = 0; p < popCount; p++) {
      const startSample = Math.floor((p / popCount + Math.random() * 0.025) * length);
      const baseFreq = 160 + Math.random() * 240;
      const sweepEnd = baseFreq * (1.45 + Math.random() * 0.6);
      const dur = 0.018 + Math.random() * 0.028;
      const popSamples = Math.floor(dur * sr);
      const amp = 0.14 + Math.random() * 0.14;

      let phase = 0;
      for (let j = 0; j < popSamples; j++) {
        const idx = (startSample + j) % length;
        const u = j / popSamples;
        const freq = baseFreq + (sweepEnd - baseFreq) * u * u;
        phase += (2 * Math.PI * freq) / sr;
        const env = Math.sin(Math.PI * u) * Math.exp(-u * 2.1);
        data[idx] += Math.sin(phase) * env * amp;
      }
    }

    // Soft low-passed brownian membrane friction underneath
    let brown = 0;
    for (let i = 0; i < length; i++) {
      brown = brown * 0.96 + (Math.random() * 2 - 1) * 0.04;
      data[i] = Math.tanh((data[i] + brown * 0.35) * 1.1) * 0.72;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 520;
    filter.Q.value = 2.2;

    const gain = ctx.createGain();
    gain.gain.value = 0.0001;

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.masterGain);
    src.start();

    this.squishBedNode = src;
    this.squishFilter = filter;
    this.squishGain = gain;
  }

  /**
   * Upgraded physical-modeling fallback synthesizer:
   * Wax / chocolate snap resonant-cavity fracture model with 3 coupled damped modes
   * and organic micro-fracture cascades (zero harsh white-noise / electronic beep artifacts).
   */
  private synthesizeResonantCrackVariants(
    ctx: AudioContext,
    profile: AudioProfile,
  ): AudioBuffer[] {
    const variants: AudioBuffer[] = [];
    const sr = ctx.sampleRate;

    for (let v = 0; v < CRACK_VARIANT_COUNT; v++) {
      const dur = Math.max(0.055, profile.crackDuration * (0.9 + v * 0.06));
      const length = Math.max(1024, Math.floor(sr * (dur + 0.045)));
      const buffer = ctx.createBuffer(1, length, sr);
      const data = buffer.getChannelData(0);

      // 3-5 organic micro-fracture cascade impulses
      const snapCount = 3 + (v % 3);
      const snapTimes: number[] = [0.0005];
      for (let s = 1; s < snapCount; s++) {
        snapTimes.push((s / snapCount) * dur * (0.45 + Math.random() * 0.45));
      }

      // Three coupled resonant cavity modes (brittle shell + waxy body + tactile low thump)
      const fHigh = profile.crackBaseFreq * (0.88 + v * 0.045);
      const fMid = fHigh * 0.42;
      const fBody = 175 + (v % 3) * 35;

      // Simple one-pole bandpass state for crisp transient excitation
      let lp1 = 0;
      let lp2 = 0;

      for (let i = 0; i < length; i++) {
        const t = i / sr;
        let sample = 0;

        for (let s = 0; s < snapTimes.length; s++) {
          const dt = t - snapTimes[s];
          if (dt < 0) continue;

          const weight = s === 0 ? 1.0 : 0.62 / (s * 0.85 + 0.35);

          // Sub-millisecond brittle stress-release transient (filtered, no raw hiss)
          const rawImp = dt < 0.0018 ? (Math.random() * 2 - 1) * Math.exp(-dt / 0.0007) : 0;
          lp1 += (rawImp - lp1) * 0.48;
          lp2 += (lp1 - lp2) * 0.22;
          const crispClick = lp1 - lp2;

          // Damped resonant cavity modes with slight frequency dispersion
          const mHigh =
            Math.sin(2 * Math.PI * fHigh * dt + s * 1.1) *
            Math.exp(-dt / (0.0032 + 0.0022 * profile.crackCrispness));
          const mMid =
            Math.sin(2 * Math.PI * fMid * dt + s * 2.3) *
            Math.exp(-dt / (0.0065 + profile.crackDuration * 0.08));
          const mBody =
            Math.sin(2 * Math.PI * fBody * dt) * Math.exp(-dt / 0.0085);

          sample +=
            weight *
            (crispClick * 1.35 +
              mHigh * 0.38 * profile.crackCrispness +
              mMid * 0.42 +
              mBody * 0.28);
        }

        // Smooth 1.5ms attack + soft saturation
        const attack = Math.min(1, t / 0.0012);
        data[i] = Math.tanh(sample * 1.35) * attack * 0.88;
      }

      variants.push(buffer);
    }

    return variants;
  }
}
