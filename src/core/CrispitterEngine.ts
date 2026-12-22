import { AudioScheduler } from './audio/AudioScheduler';
import { CrumbPool } from './particles/CrumbPool';
import { SoftBodyMesh } from './physics/SoftBodyMesh';
import { ViscoelasticIndent } from './physics/ViscoelasticIndent';
import type { IAudioEngine, IHapticsAdapter } from './platform/interfaces';
import { getNextPresetId, getPresetById, PRESETS } from './presets/presets';
import { CrispShellModel } from './shell/CrispShellModel';
import { ShellShardSystem } from './shell/ShellShardSystem';
import type {
  AudioMode,
  GameSnapshot,
  GameStats,
  InteractionMode,
  PresetConfig,
  PresetId,
  SweepTrailPoint,
  Vec2,
} from './types';

export interface CrispitterEngineOptions {
  initialPreset?: PresetId;
  audioEngine: IAudioEngine;
  haptics: IHapticsAdapter;
  crumbCapacity?: number;
  rng?: () => number;
}

export class CrispitterEngine {
  private preset: PresetConfig;
  private readonly mesh: SoftBodyMesh;
  private readonly indent: ViscoelasticIndent;
  private readonly shell: CrispShellModel;
  private readonly shards: ShellShardSystem;
  private readonly crumbs: CrumbPool;
  private readonly audio: AudioScheduler;
  private readonly haptics: IHapticsAdapter;
  private readonly rng: () => number;

  private interactionMode: InteractionMode = 'idle';
  private pointerDown = false;
  private pointerPos: Vec2 | null = null;
  private prevPointerPos: Vec2 | null = null;
  private pointerVelocity: Vec2 = { x: 0, y: 0 };

  private simTimeMs = 0;
  private shakeIntensity = 0;
  private shakeOffset: Vec2 = { x: 0, y: 0 };
  private recoatFlash = 0;
  private squeezeCount = 0;
  private crumbsSwept = 0;
  private hasInteracted = false;
  private readonly sweepTrail: SweepTrailPoint[] = [];

  constructor(options: CrispitterEngineOptions) {
    this.rng = options.rng ?? Math.random;
    this.preset = getPresetById(options.initialPreset ?? 'tanghulu');
    this.mesh = new SoftBodyMesh(this.preset.physics, this.preset.containsPoint);
    this.indent = new ViscoelasticIndent(this.preset.physics);
    this.shell = new CrispShellModel(
      this.preset.shell,
      this.preset.containsPoint,
      22,
      this.rng,
    );
    this.shards = new ShellShardSystem(
      this.preset.shell,
      this.preset.containsPoint,
      this.rng,
    );
    this.crumbs = new CrumbPool(options.crumbCapacity ?? 220, this.rng);
    this.audio = new AudioScheduler(options.audioEngine, {}, this.rng);
    this.haptics = options.haptics;

    this.audio.preparePreset(this.preset.id, this.preset.audio);
  }

  setTrayBounds(halfWidth: number, halfHeight: number): void {
    this.crumbs.setTrayBounds(halfWidth, halfHeight);
    this.shards.setTrayBounds(halfWidth, halfHeight);
  }

  selectPreset(id: PresetId): void {
    if (this.preset.id === id) return;
    this.preset = getPresetById(id);
    this.mesh.configure(this.preset.physics, this.preset.containsPoint);
    this.indent.configure(this.preset.physics);
    this.shell.rebuild(this.preset.shell, this.preset.containsPoint);
    this.shards.rebuild(this.preset.shell, this.preset.containsPoint);
    this.crumbs.clear();
    this.sweepTrail.length = 0;
    this.interactionMode = 'idle';
    this.pointerDown = false;
    this.pointerPos = null;
    this.prevPointerPos = null;
    this.recoatFlash = 0.7;
    this.audio.preparePreset(this.preset.id, this.preset.audio);
    this.haptics.trigger('light');
  }

  nextPreset(): PresetId {
    const nextId = getNextPresetId(this.preset.id);
    this.selectPreset(nextId);
    return nextId;
  }

  restoreShell(): void {
    this.shell.restore();
    this.shards.restore();
    this.mesh.reset();
    this.indent.reset();
    this.recoatFlash = 1.0;
    this.audio.triggerRestore();
    this.haptics.trigger('medium');
  }

  sweepTray(): number {
    const count = this.crumbs.sweepAll() + this.shards.sweepAll();
    if (count > 0) {
      this.crumbsSwept += count;
      this.audio.triggerCrumb(
        this.simTimeMs,
        this.preset.id,
        this.preset.audio,
        0.85,
        true,
      );
      this.haptics.trigger('sweep');
    }
    return count;
  }

  cycleAudioMode(): AudioMode {
    const mode = this.audio.cycleMode();
    this.haptics.trigger('light');
    return mode;
  }

  setAudioMode(mode: AudioMode): void {
    this.audio.setMode(mode);
  }

  getAudioMode(): AudioMode {
    return this.audio.getMode();
  }

  getPresets(): readonly PresetConfig[] {
    return PRESETS;
  }

  onPointerDown(nx: number, ny: number): void {
    this.hasInteracted = true;
    this.audio.unlock();
    this.pointerDown = true;
    this.pointerPos = { x: nx, y: ny };
    this.prevPointerPos = { x: nx, y: ny };
    this.pointerVelocity = { x: 0, y: 0 };

    if (this.preset.containsPoint(nx, ny)) {
      this.interactionMode = 'squeeze';
      this.squeezeCount++;
      this.mesh.applyTapImpulse(nx, ny, 0.95);
      this.indent.beginPress(nx, ny);

      // Immediate press stress so crisp tapping (e.g. crème brûlée) feels responsive
      const fractures = this.shell.applyStress(nx, ny, 0.44, 0.25);
      const detached = this.shards.applyStress(nx, ny, 0.46, 0.34);
      this.handleFractures(fractures, detached);
    } else {
      this.interactionMode = 'sweep';
      this.sweepTrail.push({ x: nx, y: ny, life: 1 });
    }
  }

  onPointerMove(nx: number, ny: number, dt = 1 / 60): void {
    if (!this.pointerDown) return;
    const safeDt = Math.max(dt, 0.004);
    const prev = this.prevPointerPos ?? { x: nx, y: ny };
    const dx = nx - prev.x;
    const dy = ny - prev.y;
    const vx = Math.max(-18, Math.min(18, dx / safeDt));
    const vy = Math.max(-18, Math.min(18, dy / safeDt));

    this.pointerVelocity = { x: vx, y: vy };
    this.prevPointerPos = { x: nx, y: ny };
    this.pointerPos = { x: nx, y: ny };

    const speed = Math.hypot(vx, vy);

    if (this.interactionMode === 'squeeze') {
      const strain = this.mesh.applyPointerForce(nx, ny, vx, vy, 1.0);
      this.indent.movePress(nx, ny, 1.0);
      if (this.preset.containsPoint(nx, ny)) {
        const stressAmount = 0.08 + strain * 0.22 + Math.min(0.42, speed * 0.032);
        const fractures = this.shell.applyStress(nx, ny, stressAmount, 0.26);
        const detached = this.shards.applyStress(nx, ny, stressAmount * 1.1, 0.36);
        this.handleFractures(fractures, detached);
      }
    } else if (this.interactionMode === 'sweep') {
      this.sweepTrail.push({ x: nx, y: ny, life: 1 });
      if (this.sweepTrail.length > 22) {
        this.sweepTrail.shift();
      }
      const pushed =
        this.crumbs.sweep(nx, ny, vx, vy, 0.44) +
        this.shards.sweep(nx, ny, vx, vy, 0.48);
      if (pushed > 0 && speed > 0.35) {
        this.audio.triggerCrumb(
          this.simTimeMs,
          this.preset.id,
          this.preset.audio,
          Math.min(1, 0.28 + pushed * 0.09 + speed * 0.04),
          true,
        );
      }
    }
  }

  onPointerUp(): void {
    this.pointerDown = false;
    this.interactionMode = 'idle';
    this.prevPointerPos = null;
    this.pointerVelocity = { x: 0, y: 0 };
    this.indent.endPress();
  }

  step(dt: number): void {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    if (clampedDt <= 0) return;

    this.simTimeMs += clampedDt * 1000;

    // Sustained finger press gently squeezes & builds stress
    if (
      this.pointerDown &&
      this.interactionMode === 'squeeze' &&
      this.pointerPos
    ) {
      const { x, y } = this.pointerPos;
      this.mesh.applyPointerForce(
        x,
        y,
        this.pointerVelocity.x * 0.15,
        this.pointerVelocity.y * 0.15,
        0.48,
      );
      if (this.preset.containsPoint(x, y)) {
        const fractures = this.shell.applyStress(x, y, clampedDt * 1.15, 0.24);
        const detached = this.shards.applyStress(x, y, clampedDt * 1.25, 0.34);
        this.handleFractures(fractures, detached);
      }
      this.pointerVelocity.x *= 0.8;
      this.pointerVelocity.y *= 0.8;
    }

    // 1. Soft-body mesh & viscoelastic indentation physics
    const meshEnergy = this.mesh.step(clampedDt);
    const indentEnergy = this.indent.step(clampedDt);

    // 2. 3D crumb pool & detached Voronoi shard rigid-body physics
    const crumbEvents = this.crumbs.step(clampedDt, this.preset.crumb);
    const shardEvents = this.shards.step(clampedDt, this.preset.crumb);
    const sweptTotal = crumbEvents.sweptCount + shardEvents.sweptCount;
    if (sweptTotal > 0) {
      this.crumbsSwept += sweptTotal;
    }
    const bounceCount = crumbEvents.bounces + shardEvents.bounces;
    if (bounceCount > 0) {
      this.audio.triggerCrumb(
        this.simTimeMs,
        this.preset.id,
        this.preset.audio,
        Math.max(crumbEvents.maxBounceIntensity, shardEvents.maxBounceIntensity),
        false,
      );
    }

    // 3. Track C filling squish modulation
    const dragSpeed = Math.hypot(
      this.pointerVelocity.x,
      this.pointerVelocity.y,
    );
    const combinedEnergy = Math.max(meshEnergy, indentEnergy);
    const activeSquish =
      this.interactionMode === 'squeeze'
        ? Math.min(1, combinedEnergy * 0.95 + dragSpeed * 0.08)
        : combinedEnergy * 0.35;
    this.audio.updateSquish(
      this.preset.id,
      this.preset.audio,
      activeSquish,
      Math.min(1, dragSpeed / 6),
      clampedDt,
    );

    // 4. Micro-shake decay
    if (this.shakeIntensity > 0.001) {
      this.shakeIntensity *= Math.pow(0.0018, clampedDt);
      this.shakeOffset = {
        x: (this.rng() * 2 - 1) * this.shakeIntensity,
        y: (this.rng() * 2 - 1) * this.shakeIntensity,
      };
    } else {
      this.shakeIntensity = 0;
      this.shakeOffset = { x: 0, y: 0 };
    }

    // 5. Recoat flash decay
    if (this.recoatFlash > 0) {
      this.recoatFlash = Math.max(0, this.recoatFlash - clampedDt * 2.4);
    }

    // 6. Sweep trail decay
    for (let i = this.sweepTrail.length - 1; i >= 0; i--) {
      this.sweepTrail[i].life -= clampedDt * 4.5;
      if (this.sweepTrail[i].life <= 0) {
        this.sweepTrail.splice(i, 1);
      }
    }
  }

  private handleFractures(
    fractures: ReturnType<CrispShellModel['applyStress']>,
    detachedShards: ReturnType<ShellShardSystem['applyStress']> = [],
  ): void {
    if (fractures.length === 0 && detachedShards.length === 0) return;

    let maxIntensity = 0;
    const events =
      detachedShards.length > 0
        ? detachedShards.map((d) => ({ x: d.x, y: d.y, intensity: d.intensity }))
        : fractures.map((f) => ({ x: f.x, y: f.y, intensity: f.intensity }));

    for (const ev of events) {
      maxIntensity = Math.max(maxIntensity, ev.intensity);
      this.crumbs.spawnBurst(
        ev.x,
        ev.y,
        this.preset.shell.crumbsPerFracture,
        this.preset.crumb,
        ev.intensity,
      );
      this.audio.triggerCrack(
        this.simTimeMs,
        this.preset.id,
        this.preset.audio,
        ev.intensity,
      );
    }

    // Subtle screen micro-shake & haptic snap
    this.shakeIntensity = Math.min(
      1.0,
      this.shakeIntensity + 0.28 + maxIntensity * 0.32,
    );
    this.haptics.trigger(maxIntensity > 0.72 ? 'heavy' : 'medium');
  }

  getStats(): GameStats {
    return {
      presetId: this.preset.id,
      breakagePercent: Math.max(
        this.shards.getBreakagePercent(),
        this.shell.getBreakagePercent(),
      ),
      crackCount: Math.max(
        this.shards.getCrackCount(),
        this.shell.getCrackCount(),
      ),
      squeezeCount: this.squeezeCount,
      crumbsSwept: this.crumbsSwept,
      audioMode: this.audio.getMode(),
    };
  }

  getSnapshot(): GameSnapshot {
    return {
      preset: this.preset,
      stats: this.getStats(),
      interactionMode: this.interactionMode,
      pointerPos: this.pointerPos,
      pointerDown: this.pointerDown,
      shakeOffset: this.shakeOffset,
      recoatFlash: this.recoatFlash,
      meshCols: this.mesh.cols,
      meshRows: this.mesh.rows,
      meshNodes: this.mesh.nodes,
      indentations: this.indent.deformers,
      crackLines: this.shell.getCrackLines(),
      fractureStamps: this.shell.getFractureStamps(),
      shards: this.shards.shards,
      shellRevision: this.shell.getRevision(),
      shardRevision: this.shards.getRevision(),
      fractureCount: this.shell.getFractureStamps().length,
      crumbs: this.crumbs.particles,
      sweepTrail: this.sweepTrail,
      hasInteracted: this.hasInteracted,
    };
  }

  dispose(): void {
    this.audio.dispose();
  }
}
