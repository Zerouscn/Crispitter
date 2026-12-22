import type { IndentDeformer, PhysicsProfile } from '../types';

/**
 * Pure viscoelastic silicone indentation controller.
 * Uses an over-damped spring-damper (damping ratio > 1.15) so pressing creates a
 * plush hemispherical dimple with slow, syrupy silicone rebound and ZERO jelly jitter.
 */
export class ViscoelasticIndent {
  readonly deformers: IndentDeformer[] = [];
  private readonly maxDeformers: number;
  private activeSlot: IndentDeformer | null = null;
  private profile: PhysicsProfile;

  constructor(profile: PhysicsProfile, maxDeformers = 4) {
    this.profile = { ...profile };
    this.maxDeformers = maxDeformers;
    for (let i = 0; i < maxDeformers; i++) {
      this.deformers.push({
        x: 0,
        y: 0,
        depth: 0,
        targetDepth: 0,
        velocity: 0,
        radius: profile.pressRadius,
        bulgeStrength: 0.55,
        active: false,
      });
    }
  }

  configure(profile: PhysicsProfile): void {
    this.profile = { ...profile };
    this.reset();
  }

  reset(): void {
    this.activeSlot = null;
    for (const d of this.deformers) {
      d.depth = 0;
      d.targetDepth = 0;
      d.velocity = 0;
      d.active = false;
      d.radius = this.profile.pressRadius;
    }
  }

  beginPress(x: number, y: number): void {
    const slot = this.acquireSlot();
    slot.x = x;
    slot.y = y;
    slot.radius = this.profile.pressRadius * 0.92;
    slot.bulgeStrength = 0.48 + this.profile.squishStrength * 0.16;
    slot.targetDepth = Math.min(0.42, 0.24 + this.profile.squishStrength * 0.11);
    slot.active = true;
    this.activeSlot = slot;
  }

  movePress(x: number, y: number, pressure = 1.0): void {
    if (!this.activeSlot) {
      this.beginPress(x, y);
      return;
    }
    // Smoothly track finger position; if finger moved far, spawn a fresh trailing dimple
    const dist = Math.hypot(x - this.activeSlot.x, y - this.activeSlot.y);
    if (dist > this.profile.pressRadius * 0.65) {
      this.activeSlot.targetDepth = 0;
      this.beginPress(x, y);
      return;
    }
    this.activeSlot.x += (x - this.activeSlot.x) * 0.52;
    this.activeSlot.y += (y - this.activeSlot.y) * 0.52;
    this.activeSlot.targetDepth = Math.min(
      0.46,
      (0.26 + this.profile.squishStrength * 0.12) * Math.max(0.5, Math.min(1.2, pressure)),
    );
  }

  endPress(): void {
    if (this.activeSlot) {
      this.activeSlot.targetDepth = 0;
      if (this.activeSlot.velocity > 0) {
        this.activeSlot.velocity = 0;
      }
      this.activeSlot = null;
    }
  }

  /**
   * Advance over-damped viscoelastic recovery.
   * Returns aggregate indentation energy (0..1) for audio/visual sync.
   */
  step(dt: number): number {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    if (clampedDt <= 0) return this.getEnergy();

    // Press-in is responsive; release rebound is slow, high-damping viscoelastic silicone
    const pressStiffness = 52;
    const pressDamping = 16.5; // Over-damped (2*sqrt(52) = 14.4) -> zero overshoot
    const reboundStiffness = Math.max(10, Math.min(26, this.profile.stiffness * 0.095));
    const reboundDamping = 2.35 * Math.sqrt(reboundStiffness); // Critically/over-damped

    let totalEnergy = 0;

    for (const d of this.deformers) {
      if (!d.active) continue;

      const isPressing = d.targetDepth > 0.001;
      const k = isPressing ? pressStiffness : reboundStiffness;
      const c = isPressing ? pressDamping : reboundDamping;

      // 2 sub-steps for rock-solid numerical stability
      const subDt = clampedDt * 0.5;
      for (let s = 0; s < 2; s++) {
        const accel = (d.targetDepth - d.depth) * k - d.velocity * c;
        d.velocity += accel * subDt;
        d.depth += d.velocity * subDt;
        if (d.depth < 0) {
          d.depth = 0;
          d.velocity = 0;
        }
      }

      if (!isPressing && d.depth < 0.0015 && Math.abs(d.velocity) < 0.004) {
        d.depth = 0;
        d.velocity = 0;
        d.active = false;
      } else {
        totalEnergy += d.depth * 1.8 + Math.abs(d.velocity) * 0.45;
      }
    }

    return Math.min(1, totalEnergy);
  }

  getEnergy(): number {
    let sum = 0;
    for (const d of this.deformers) {
      if (!d.active) continue;
      sum += d.depth * 1.8 + Math.abs(d.velocity) * 0.45;
    }
    return Math.min(1, sum);
  }

  private acquireSlot(): IndentDeformer {
    // Prefer an inactive slot
    for (const d of this.deformers) {
      if (!d.active) return d;
    }
    // Otherwise recycle the shallowest non-active-press slot
    let best = this.deformers[0];
    for (let i = 1; i < this.maxDeformers; i++) {
      const cand = this.deformers[i];
      if (cand !== this.activeSlot && cand.depth < best.depth) {
        best = cand;
      }
    }
    best.depth = 0;
    best.velocity = 0;
    return best;
  }
}
