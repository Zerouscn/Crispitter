import type { CrumbParticle, CrumbProfile, Vec2 } from '../types';

export interface CrumbEvents {
  bounces: number;
  maxBounceIntensity: number;
  sweptCount: number;
}

export class CrumbPool {
  readonly capacity: number;
  readonly particles: CrumbParticle[] = [];
  private cursor = 0;
  private trayHalfW = 1.65;
  private trayHalfH = 2.4;
  private readonly rng: () => number;

  constructor(capacity = 200, rng: () => number = Math.random) {
    this.capacity = capacity;
    this.rng = rng;

    for (let i = 0; i < capacity; i++) {
      this.particles.push({
        id: i + 1,
        active: false,
        settled: false,
        x: 0,
        y: 0,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        angle: 0,
        vAngle: 0,
        rx: 0,
        ry: 0,
        vrx: 0,
        vry: 0,
        size: 0.04,
        color: '#e5a64b',
        highlightColor: '#fff5d6',
        shape: [],
        opacity: 1,
      });
    }
  }

  setTrayBounds(halfWidth: number, halfHeight: number): void {
    this.trayHalfW = Math.max(1.2, halfWidth);
    this.trayHalfH = Math.max(1.5, halfHeight);
  }

  /**
   * Spawn a burst of 2.5D crumbs flying parabolically from a fracture site.
   */
  spawnBurst(
    x: number,
    y: number,
    count: number,
    profile: CrumbProfile,
    intensity = 1,
  ): number {
    let spawned = 0;
    for (let i = 0; i < count; i++) {
      const p = this.acquireParticle();
      const angle = this.rng() * Math.PI * 2;
      const speed =
        profile.launchSpeed * (0.45 + this.rng() * 0.85) * (0.7 + intensity * 0.45);

      p.active = true;
      p.settled = false;
      p.x = x + (this.rng() - 0.5) * 0.12;
      p.y = y + (this.rng() - 0.5) * 0.12;
      p.z = 0.08 + this.rng() * 0.14;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.vz = 1.35 + this.rng() * 1.65 * (0.75 + intensity * 0.35);
      p.angle = this.rng() * Math.PI * 2;
      p.vAngle = (this.rng() - 0.5) * 14;
      p.rx = this.rng() * Math.PI * 2;
      p.ry = this.rng() * Math.PI * 2;
      p.vrx = (this.rng() - 0.5) * 14;
      p.vry = (this.rng() - 0.5) * 14;
      p.size =
        profile.minSize + this.rng() * (profile.maxSize - profile.minSize);
      p.color =
        profile.colors[Math.floor(this.rng() * profile.colors.length)] ??
        profile.colors[0];
      p.highlightColor = profile.highlightColor;
      p.shape = this.generateShardShape(profile.angularness);
      p.opacity = 1;
      spawned++;
    }
    return spawned;
  }

  private acquireParticle(): CrumbParticle {
    // First look for an inactive slot
    for (let i = 0; i < this.capacity; i++) {
      const idx = (this.cursor + i) % this.capacity;
      if (!this.particles[idx].active) {
        this.cursor = (idx + 1) % this.capacity;
        return this.particles[idx];
      }
    }
    // Pool is full: recycle oldest slot (ring buffer eviction)
    const recycled = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % this.capacity;
    return recycled;
  }

  private generateShardShape(angularness: number): Vec2[] {
    const verts = 4 + Math.floor(this.rng() * 3);
    const pts: Vec2[] = [];
    for (let i = 0; i < verts; i++) {
      const a = (i / verts) * Math.PI * 2 + (this.rng() - 0.5) * 0.45 * angularness;
      const r = 0.6 + this.rng() * (0.45 + angularness * 0.25);
      pts.push({ x: Math.cos(a) * r, y: Math.sin(a) * r });
    }
    return pts;
  }

  /**
   * Sweep crumbs near (x, y) along swipe velocity (vx, vy).
   * Returns number of crumbs pushed.
   */
  sweep(
    x: number,
    y: number,
    vx: number,
    vy: number,
    radius = 0.42,
  ): number {
    const rSq = radius * radius;
    const speed = Math.hypot(vx, vy);
    let pushed = 0;

    for (const p of this.particles) {
      if (!p.active) continue;
      const dx = p.x - x;
      const dy = p.y - y;
      const distSq = dx * dx + dy * dy;
      if (distSq > rSq) continue;

      const dist = Math.sqrt(distSq);
      const falloff = 1 - dist / radius;
      const nx = dist > 0.001 ? dx / dist : 0;
      const ny = dist > 0.001 ? dy / dist : 0;

      // Push along swipe vector + gentle radial scatter
      p.vx += (vx * 0.65 + nx * (0.8 + speed * 0.2)) * (0.55 + falloff * 0.7);
      p.vy += (vy * 0.65 + ny * (0.8 + speed * 0.2)) * (0.55 + falloff * 0.7);
      p.vz = Math.max(p.vz, 0.45 + falloff * 0.85);
      p.vAngle += (this.rng() - 0.5) * 10;
      p.settled = false;
      pushed++;
    }

    return pushed;
  }

  /**
   * Sweep all crumbs cleanly off the tray (used by the "扫净桌面" action button).
   */
  sweepAll(): number {
    let count = 0;
    for (const p of this.particles) {
      if (!p.active) continue;
      const dir = p.x >= 0 ? 1 : -1;
      p.vx = dir * (4.2 + this.rng() * 2.5);
      p.vy = -1.2 + this.rng() * 2.4;
      p.vz = 0.9 + this.rng() * 1.1;
      p.vAngle = (this.rng() - 0.5) * 16;
      p.settled = false;
      count++;
    }
    return count;
  }

  /**
   * Clear all crumbs immediately (e.g. when switching snack presets).
   */
  clear(): void {
    for (const p of this.particles) {
      p.active = false;
      p.settled = false;
    }
  }

  /**
   * Advance 2.5D parabolic physics, landing bounces, settling, and off-tray recycling.
   */
  step(dt: number, profile: CrumbProfile): CrumbEvents {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    const events: CrumbEvents = {
      bounces: 0,
      maxBounceIntensity: 0,
      sweptCount: 0,
    };

    if (clampedDt <= 0) return events;

    const gravity = 8.4;
    const margin = 0.25;
    const maxX = this.trayHalfW + margin;
    const maxY = this.trayHalfH + margin;

    for (const p of this.particles) {
      if (!p.active) continue;

      if (!p.settled) {
        p.x += p.vx * clampedDt;
        p.y += p.vy * clampedDt;
        p.z += p.vz * clampedDt;
        p.vz -= gravity * clampedDt;
        p.angle += p.vAngle * clampedDt;
        p.rx += p.vrx * clampedDt;
        p.ry += p.vry * clampedDt;

        // Ground collision & bounce
        if (p.z <= 0) {
          p.z = 0;
          const impactSpeed = Math.abs(p.vz);

          if (impactSpeed > 0.55) {
            p.vz = impactSpeed * profile.bounciness;
            p.vx *= profile.friction;
            p.vy *= profile.friction;
            p.vAngle *= 0.72;
            p.vrx *= 0.65;
            p.vry *= 0.65;
            events.bounces++;
            events.maxBounceIntensity = Math.max(
              events.maxBounceIntensity,
              Math.min(1, impactSpeed / 3.2),
            );
          } else {
            p.vz = 0;
            // Sliding friction on tray surface
            const drag = Math.pow(profile.friction, clampedDt * 60);
            p.vx *= drag;
            p.vy *= drag;
            p.vAngle *= drag;
            p.vrx *= drag;
            p.vry *= drag;

            if (Math.hypot(p.vx, p.vy) < 0.04) {
              p.vx = 0;
              p.vy = 0;
              p.vAngle = 0;
              p.vrx = 0;
              p.vry = 0;
              p.settled = true;
            }
          }
        }
      }

      // Recycle crumbs swept outside the visible tray
      if (Math.abs(p.x) > maxX || Math.abs(p.y) > maxY) {
        p.active = false;
        p.settled = false;
        events.sweptCount++;
      }
    }

    return events;
  }

  getActiveCount(): number {
    let count = 0;
    for (const p of this.particles) {
      if (p.active) count++;
    }
    return count;
  }

  getSettledCount(): number {
    let count = 0;
    for (const p of this.particles) {
      if (p.active && p.settled) count++;
    }
    return count;
  }
}
