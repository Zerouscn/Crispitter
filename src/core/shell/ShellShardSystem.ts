import type { CrumbProfile, ShellProfile, ShellShard, Vec2 } from '../types';

export interface DetachedShardEvent {
  shard: ShellShard;
  x: number;
  y: number;
  intensity: number;
}

export interface ShardStepEvents {
  bounces: number;
  maxBounceIntensity: number;
  sweptCount: number;
}

/**
 * Clips a convex polygon against the half-plane dot(p - mid, normal) <= 0.
 * Used to build exact convex Voronoi cells in pure TypeScript with zero external deps.
 */
function clipPolygonHalfPlane(
  poly: Vec2[],
  midX: number,
  midY: number,
  nx: number,
  ny: number,
): Vec2[] {
  if (poly.length < 3) return [];
  const out: Vec2[] = [];
  const count = poly.length;

  for (let i = 0; i < count; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % count];
    const da = (a.x - midX) * nx + (a.y - midY) * ny;
    const db = (b.x - midX) * nx + (b.y - midY) * ny;
    const aIn = da <= 1e-6;
    const bIn = db <= 1e-6;

    if (aIn && bIn) {
      out.push(b);
    } else if (aIn && !bIn) {
      const t = da / (da - db);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
    } else if (!aIn && bIn) {
      const t = da / (da - db);
      out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
      out.push(b);
    }
  }
  return out;
}

/**
 * Pure 3D Voronoi crisp shell shard system.
 * Generates tightly-fitting irregular polygonal shards conforming to the snack silhouette,
 * handles pre-crack seam splitting + outward tilt/lift, and simulates 3D rigid-body
 * detachment, tumbling, bouncing, settling, and tray sweeping.
 */
export class ShellShardSystem {
  readonly shards: ShellShard[] = [];
  private profile: ShellProfile;
  private readonly rng: () => number;
  private trayHalfW = 1.65;
  private trayHalfH = 2.4;
  private revision = 1;
  private detachedCount = 0;
  private crackCount = 0;

  constructor(
    profile: ShellProfile,
    containsPoint: (nx: number, ny: number) => boolean,
    rng: () => number = Math.random,
  ) {
    this.profile = { ...profile };
    this.rng = rng;
    this.rebuild(profile, containsPoint);
  }

  setTrayBounds(halfWidth: number, halfHeight: number): void {
    this.trayHalfW = Math.max(1.2, halfWidth);
    this.trayHalfH = Math.max(1.5, halfHeight);
  }

  rebuild(
    profile: ShellProfile,
    containsPoint: (nx: number, ny: number) => boolean,
  ): void {
    this.profile = { ...profile };
    this.shards.length = 0;
    this.detachedCount = 0;
    this.crackCount = 0;
    this.revision++;

    // 1. Generate jittered Poisson-like Voronoi seeds covering [-1, 1]^2
    const gridN = 9;
    const cellStep = 2.0 / gridN;
    const seeds: { x: number; y: number; inside: boolean }[] = [];

    for (let r = 0; r < gridN; r++) {
      for (let c = 0; c < gridN; c++) {
        const sx = -1 + (c + 0.22 + this.rng() * 0.56) * cellStep;
        const sy = -1 + (r + 0.22 + this.rng() * 0.56) * cellStep;
        seeds.push({ x: sx, y: sy, inside: containsPoint(sx, sy) });
      }
    }

    // 2. Build clipped convex Voronoi cell for each inside seed
    let id = 1;
    for (let i = 0; i < seeds.length; i++) {
      const s = seeds[i];
      if (!s.inside) continue;

      const maxR = cellStep * 0.74;
      let poly: Vec2[] = [
        { x: s.x - maxR, y: s.y - maxR },
        { x: s.x + maxR, y: s.y - maxR },
        { x: s.x + maxR, y: s.y + maxR },
        { x: s.x - maxR, y: s.y + maxR },
      ];

      // Clip against all nearby seeds (including outside seeds for natural outer silhouette edge)
      for (let j = 0; j < seeds.length; j++) {
        if (i === j) continue;
        const other = seeds[j];
        const dx = other.x - s.x;
        const dy = other.y - s.y;
        const dist = Math.hypot(dx, dy);
        if (dist > cellStep * 2.2 || dist < 1e-5) continue;

        const midX = (s.x + other.x) * 0.5;
        const midY = (s.y + other.y) * 0.5;
        poly = clipPolygonHalfPlane(poly, midX, midY, dx / dist, dy / dist);
        if (poly.length < 3) break;
      }

      if (poly.length < 3) continue;

      // Compute polygon centroid and shrink slightly (~3%) for subtle crisp seam definition
      let cx = 0;
      let cy = 0;
      for (const v of poly) {
        cx += v.x;
        cy += v.y;
      }
      cx /= poly.length;
      cy /= poly.length;

      // Pull any vertex sticking outside the silhouette gently inward
      const localPoly: Vec2[] = [];
      let maxRadius = 0;
      for (const v of poly) {
        let vx = cx + (v.x - cx) * 0.965;
        let vy = cy + (v.y - cy) * 0.965;
        if (!containsPoint(vx, vy)) {
          // Binary search inward toward centroid so shard conforms closely to silhouette
          let lo = 0;
          let hi = 1;
          for (let step = 0; step < 5; step++) {
            const mid = (lo + hi) * 0.5;
            const tx = cx + (vx - cx) * mid;
            const ty = cy + (vy - cy) * mid;
            if (containsPoint(tx, ty)) lo = mid;
            else hi = mid;
          }
          vx = cx + (vx - cx) * Math.max(0.25, lo);
          vy = cy + (vy - cy) * Math.max(0.25, lo);
        }
        const rx = vx - cx;
        const ry = vy - cy;
        maxRadius = Math.max(maxRadius, Math.hypot(rx, ry));
        localPoly.push({ x: rx, y: ry });
      }

      if (maxRadius < 0.03) continue;

      this.shards.push({
        id: id++,
        cx,
        cy,
        polygon: localPoly,
        radius: maxRadius,
        state: 'intact',
        stress: 0,
        tiltAngle: 0,
        tiltAxisX: 1,
        tiltAxisY: 0,
        liftHeight: 0,
        x: cx,
        y: cy,
        z: 0.4,
        vx: 0,
        vy: 0,
        vz: 0,
        rx: 0,
        ry: 0,
        rz: 0,
        vrx: 0,
        vry: 0,
        vrz: 0,
        settled: false,
        active: true,
        colorIndex: Math.floor(this.rng() * 4),
      });
    }
  }

  restore(): void {
    this.detachedCount = 0;
    this.revision++;
    for (const sh of this.shards) {
      sh.state = 'intact';
      sh.stress = 0;
      sh.tiltAngle = 0;
      sh.liftHeight = 0;
      sh.x = sh.cx;
      sh.y = sh.cy;
      sh.z = 0.4;
      sh.vx = 0;
      sh.vy = 0;
      sh.vz = 0;
      sh.rx = 0;
      sh.ry = 0;
      sh.rz = 0;
      sh.vrx = 0;
      sh.vry = 0;
      sh.vrz = 0;
      sh.settled = false;
      sh.active = true;
    }
  }

  /**
   * Apply local stress around (nx, ny).
   * - Stressed shards first split along seams and tilt/lift slightly outward ('precracked').
   * - Shards exceeding breakThreshold detach irreversibly into 3D rigid bodies ('detached').
   */
  applyStress(
    nx: number,
    ny: number,
    amount: number,
    radius = 0.32,
  ): DetachedShardEvent[] {
    if (amount <= 0 || this.shards.length === 0) return [];

    const detachedEvents: DetachedShardEvent[] = [];
    const radiusSq = radius * radius;
    const brittlenessBoost = 0.72 + this.profile.brittleness * 0.65;
    let detachedThisCall = 0;
    const maxDetachPerCall = 3;

    for (const sh of this.shards) {
      if (sh.state === 'detached') continue;

      const dx = sh.cx - nx;
      const dy = sh.cy - ny;
      const distSq = dx * dx + dy * dy;
      if (distSq > radiusSq) continue;

      const dist = Math.sqrt(distSq);
      const falloff = 1 - dist / radius;
      sh.stress += amount * falloff * brittlenessBoost;

      if (sh.stress >= this.profile.preCrackThreshold) {
        if (sh.state === 'intact') {
          sh.state = 'precracked';
          // Axis perpendicular to push direction so outer edge lifts up & tilts away from finger
          const len = dist > 0.001 ? dist : 1;
          sh.tiltAxisX = -dy / len;
          sh.tiltAxisY = dx / len;
        }
        const preProgress = Math.min(
          1,
          (sh.stress - this.profile.preCrackThreshold) /
            Math.max(0.08, this.profile.breakThreshold - this.profile.preCrackThreshold),
        );
        sh.tiltAngle = 0.08 + preProgress * 0.22;
        sh.liftHeight = 0.015 + preProgress * 0.042;
      }

      if (
        sh.stress >= this.profile.breakThreshold &&
        detachedThisCall < maxDetachPerCall
      ) {
        detachedThisCall++;
        sh.state = 'detached';
        sh.settled = false;
        sh.active = true;
        this.detachedCount++;
        this.crackCount++;

        const intensity = Math.min(1, 0.45 + amount * 0.62);
        const outLen = dist > 0.01 ? dist : 1;
        const outX = dist > 0.01 ? dx / outLen : Math.cos(this.rng() * Math.PI * 2);
        const outY = dist > 0.01 ? dy / outLen : Math.sin(this.rng() * Math.PI * 2);
        const launchSpeed = (0.75 + this.rng() * 1.15) * (0.7 + intensity * 0.45);

        sh.x = sh.cx;
        sh.y = sh.cy;
        sh.z = 0.36 + this.rng() * 0.14;
        sh.vx = outX * launchSpeed + (this.rng() - 0.5) * 0.45;
        sh.vy = outY * launchSpeed + (this.rng() - 0.5) * 0.45;
        sh.vz = 1.05 + this.rng() * 1.25 * (0.75 + intensity * 0.35);

        sh.rx = sh.tiltAngle * sh.tiltAxisX;
        sh.ry = sh.tiltAngle * sh.tiltAxisY;
        sh.rz = 0;
        sh.vrx = (this.rng() - 0.5) * 11;
        sh.vry = (this.rng() - 0.5) * 11;
        sh.vrz = (this.rng() - 0.5) * 9;

        detachedEvents.push({
          shard: sh,
          x: sh.cx,
          y: sh.cy,
          intensity,
        });
      }
    }

    return detachedEvents;
  }

  /**
   * Push detached 3D shards across the tray on finger swipe.
   */
  sweep(x: number, y: number, vx: number, vy: number, radius = 0.46): number {
    const rSq = radius * radius;
    const speed = Math.hypot(vx, vy);
    let pushed = 0;

    for (const sh of this.shards) {
      if (sh.state !== 'detached' || !sh.active) continue;
      const dx = sh.x - x;
      const dy = sh.y - y;
      const distSq = dx * dx + dy * dy;
      if (distSq > rSq) continue;

      const dist = Math.sqrt(distSq);
      const falloff = 1 - dist / radius;
      const nx = dist > 0.001 ? dx / dist : 0;
      const ny = dist > 0.001 ? dy / dist : 0;

      sh.vx += (vx * 0.68 + nx * (0.85 + speed * 0.22)) * (0.55 + falloff * 0.72);
      sh.vy += (vy * 0.68 + ny * (0.85 + speed * 0.22)) * (0.55 + falloff * 0.72);
      sh.vz = Math.max(sh.vz, 0.38 + falloff * 0.72);
      sh.vrx += (this.rng() - 0.5) * 8;
      sh.vry += (this.rng() - 0.5) * 8;
      sh.vrz += (this.rng() - 0.5) * 9;
      sh.settled = false;
      pushed++;
    }

    return pushed;
  }

  sweepAll(): number {
    let count = 0;
    for (const sh of this.shards) {
      if (sh.state !== 'detached' || !sh.active) continue;
      const dir = sh.x >= 0 ? 1 : -1;
      sh.vx = dir * (4.4 + this.rng() * 2.4);
      sh.vy = -1.1 + this.rng() * 2.2;
      sh.vz = 0.85 + this.rng() * 1.05;
      sh.vrx = (this.rng() - 0.5) * 12;
      sh.vry = (this.rng() - 0.5) * 12;
      sh.vrz = (this.rng() - 0.5) * 14;
      sh.settled = false;
      count++;
    }
    return count;
  }

  /**
   * Advance 3D rigid-body physics for all detached shards: gravity, 3D tumble,
   * tray bounce, flat settling, and off-tray cleanup.
   */
  step(dt: number, profile: CrumbProfile): ShardStepEvents {
    const clampedDt = Math.min(Math.max(dt, 0), 0.05);
    const events: ShardStepEvents = {
      bounces: 0,
      maxBounceIntensity: 0,
      sweptCount: 0,
    };
    if (clampedDt <= 0) return events;

    const gravity = 8.6;
    const maxX = this.trayHalfW + 0.35;
    const maxY = this.trayHalfH + 0.35;

    for (const sh of this.shards) {
      if (sh.state !== 'detached' || !sh.active) continue;

      if (!sh.settled) {
        sh.x += sh.vx * clampedDt;
        sh.y += sh.vy * clampedDt;
        sh.z += sh.vz * clampedDt;
        sh.vz -= gravity * clampedDt;

        sh.rx += sh.vrx * clampedDt;
        sh.ry += sh.vry * clampedDt;
        sh.rz += sh.vrz * clampedDt;

        if (sh.z <= 0) {
          sh.z = 0;
          const impact = Math.abs(sh.vz);

          if (impact > 0.52) {
            sh.vz = impact * Math.max(0.25, profile.bounciness * 0.85);
            sh.vx *= profile.friction;
            sh.vy *= profile.friction;
            sh.vrx *= 0.62;
            sh.vry *= 0.62;
            sh.vrz *= 0.72;
            events.bounces++;
            events.maxBounceIntensity = Math.max(
              events.maxBounceIntensity,
              Math.min(1, impact / 3.0),
            );
          } else {
            sh.vz = 0;
            const drag = Math.pow(profile.friction, clampedDt * 60);
            sh.vx *= drag;
            sh.vy *= drag;
            sh.vrx *= drag * 0.75;
            sh.vry *= drag * 0.75;
            sh.vrz *= drag;

            // Gently flatten rx & ry onto nearest flat face (0 or PI) on the tray
            const flatRx = Math.round(sh.rx / Math.PI) * Math.PI;
            const flatRy = Math.round(sh.ry / Math.PI) * Math.PI;
            sh.rx += (flatRx - sh.rx) * Math.min(1, clampedDt * 14);
            sh.ry += (flatRy - sh.ry) * Math.min(1, clampedDt * 14);

            if (
              Math.hypot(sh.vx, sh.vy) < 0.04 &&
              Math.abs(sh.rx - flatRx) < 0.03 &&
              Math.abs(sh.ry - flatRy) < 0.03
            ) {
              sh.vx = 0;
              sh.vy = 0;
              sh.vrx = 0;
              sh.vry = 0;
              sh.vrz = 0;
              sh.rx = flatRx;
              sh.ry = flatRy;
              sh.settled = true;
            }
          }
        }
      }

      if (Math.abs(sh.x) > maxX || Math.abs(sh.y) > maxY) {
        sh.active = false;
        sh.settled = false;
        events.sweptCount++;
      }
    }

    return events;
  }

  getBreakagePercent(): number {
    if (this.shards.length === 0) return 0;
    return Math.round(Math.min(1, this.detachedCount / this.shards.length) * 100);
  }

  getDetachedCount(): number {
    return this.detachedCount;
  }

  getCrackCount(): number {
    return this.crackCount;
  }

  getRevision(): number {
    return this.revision;
  }
}
