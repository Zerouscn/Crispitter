import type {
  CrackLine,
  FractureStamp,
  ShellCellState,
  ShellProfile,
  Vec2,
} from '../types';

export interface FractureEvent {
  stamp: FractureStamp;
  x: number;
  y: number;
  intensity: number;
}

interface ShellCell {
  nx: number;
  ny: number;
  state: ShellCellState;
  stress: number;
}

export class CrispShellModel {
  readonly gridSize: number;
  private cells: ShellCell[] = [];
  private profile: ShellProfile;
  private activeCellCount = 0;
  private brokenCellCount = 0;
  private crackCount = 0;
  private nextCrackId = 1;
  private nextStampId = 1;
  private revision = 1;
  private readonly crackLines: CrackLine[] = [];
  private readonly fractureStamps: FractureStamp[] = [];
  private readonly rng: () => number;

  constructor(
    profile: ShellProfile,
    containsPoint: (nx: number, ny: number) => boolean,
    gridSize = 22,
    rng: () => number = Math.random,
  ) {
    this.gridSize = gridSize;
    this.profile = { ...profile };
    this.rng = rng;
    this.rebuild(profile, containsPoint);
  }

  rebuild(
    profile: ShellProfile,
    containsPoint: (nx: number, ny: number) => boolean,
  ): void {
    this.profile = { ...profile };
    this.cells = [];
    this.activeCellCount = 0;
    this.brokenCellCount = 0;
    this.crackCount = 0;
    this.crackLines.length = 0;
    this.fractureStamps.length = 0;
    this.revision++;

    const step = 2 / this.gridSize;
    for (let r = 0; r < this.gridSize; r++) {
      const ny = -1 + (r + 0.5) * step;
      for (let c = 0; c < this.gridSize; c++) {
        const nx = -1 + (c + 0.5) * step;
        const inside = containsPoint(nx, ny);
        if (inside) this.activeCellCount++;
        this.cells.push({
          nx,
          ny,
          state: inside ? 'intact' : 'outside',
          stress: 0,
        });
      }
    }
  }

  /**
   * Restore / recoat the crispy shell to 100% intact.
   */
  restore(): void {
    this.brokenCellCount = 0;
    this.crackLines.length = 0;
    this.fractureStamps.length = 0;
    this.revision++;

    for (const cell of this.cells) {
      if (cell.state !== 'outside') {
        cell.state = 'intact';
        cell.stress = 0;
      }
    }
  }

  /**
   * Apply local stress around (nx, ny). Cells transition:
   * intact -> precracked (spawns jagged crack lines) -> broken (irreversible fracture stamp).
   */
  applyStress(
    nx: number,
    ny: number,
    amount: number,
    radius = 0.28,
  ): FractureEvent[] {
    if (amount <= 0 || this.activeCellCount === 0) return [];

    const events: FractureEvent[] = [];
    const radiusSq = radius * radius;
    const brittlenessBoost = 0.7 + this.profile.brittleness * 0.65;

    // Limit how many stamps can trigger in a single call to keep fractures crisp & natural
    let stampsThisCall = 0;
    const maxStampsPerCall = 3;

    for (const cell of this.cells) {
      if (cell.state === 'outside' || cell.state === 'broken') continue;

      const dx = cell.nx - nx;
      const dy = cell.ny - ny;
      const distSq = dx * dx + dy * dy;
      if (distSq > radiusSq) continue;

      const falloff = 1 - Math.sqrt(distSq) / radius;
      const deltaStress = amount * falloff * brittlenessBoost;
      cell.stress += deltaStress;

      if (
        cell.state === 'intact' &&
        cell.stress >= this.profile.preCrackThreshold
      ) {
        cell.state = 'precracked';
        this.spawnPreCrackLines(cell.nx, cell.ny);
      }

      if (cell.stress >= this.profile.breakThreshold) {
        cell.state = 'broken';
        this.brokenCellCount++;

        if (stampsThisCall < maxStampsPerCall) {
          stampsThisCall++;
          this.crackCount++;
          const intensity = Math.min(1, 0.45 + amount * 0.65);
          const stamp = this.createFractureStamp(cell.nx, cell.ny, intensity);
          this.fractureStamps.push(stamp);
          events.push({
            stamp,
            x: cell.nx,
            y: cell.ny,
            intensity,
          });

          // Mark immediate micro-neighbors inside the stamp radius as broken too
          // so breakage percentage matches the visible erased hole accurately
          this.markNeighborsBroken(cell.nx, cell.ny, stamp.radius * 0.68);
        }
      }
    }

    return events;
  }

  private markNeighborsBroken(cx: number, cy: number, r: number): void {
    const rSq = r * r;
    for (const cell of this.cells) {
      if (cell.state === 'outside' || cell.state === 'broken') continue;
      const dx = cell.nx - cx;
      const dy = cell.ny - cy;
      if (dx * dx + dy * dy <= rSq) {
        cell.state = 'broken';
        this.brokenCellCount++;
      }
    }
  }

  private spawnPreCrackLines(cx: number, cy: number): void {
    // Keep pre-crack list bounded for performance
    if (this.crackLines.length > 140) return;

    const branches = 2 + Math.floor(this.rng() * 2);
    for (let b = 0; b < branches; b++) {
      const angle = this.rng() * Math.PI * 2;
      const segments = 2 + Math.floor(this.rng() * 3);
      const points: Vec2[] = [{ x: cx, y: cy }];
      let px = cx;
      let py = cy;
      let curAngle = angle;

      for (let s = 0; s < segments; s++) {
        const len = 0.045 + this.rng() * 0.065;
        curAngle += (this.rng() - 0.5) * 0.9;
        px += Math.cos(curAngle) * len;
        py += Math.sin(curAngle) * len;
        points.push({ x: px, y: py });
      }

      this.crackLines.push({
        id: this.nextCrackId++,
        points,
        opacity: 0.55 + this.rng() * 0.35,
        width: 1.0 + this.rng() * 1.1,
      });
    }
  }

  private createFractureStamp(
    cx: number,
    cy: number,
    intensity: number,
  ): FractureStamp {
    const baseRadius =
      this.profile.fractureRadius * (0.78 + this.rng() * 0.45) * (0.85 + intensity * 0.25);
    const vertexCount = 7 + Math.floor(this.rng() * 4);
    const vertices: Vec2[] = [];
    const rotation = this.rng() * Math.PI * 2;

    for (let i = 0; i < vertexCount; i++) {
      const a = (i / vertexCount) * Math.PI * 2 + (this.rng() - 0.5) * 0.28;
      // Jagged irregular shard silhouette
      const jitter = 0.68 + this.rng() * 0.52;
      const r = baseRadius * jitter;
      vertices.push({
        x: Math.cos(a + rotation) * r,
        y: Math.sin(a + rotation) * r,
      });
    }

    return {
      id: this.nextStampId++,
      x: cx,
      y: cy,
      radius: baseRadius,
      rotation,
      vertices,
      intensity,
    };
  }

  getBreakageRatio(): number {
    if (this.activeCellCount === 0) return 0;
    return Math.min(1, this.brokenCellCount / this.activeCellCount);
  }

  getBreakagePercent(): number {
    return Math.round(this.getBreakageRatio() * 100);
  }

  getCrackCount(): number {
    return this.crackCount;
  }

  getRevision(): number {
    return this.revision;
  }

  getCrackLines(): readonly CrackLine[] {
    return this.crackLines;
  }

  getFractureStamps(): readonly FractureStamp[] {
    return this.fractureStamps;
  }

  getCellStatesSummary(): { intact: number; precracked: number; broken: number } {
    let intact = 0;
    let precracked = 0;
    let broken = 0;
    for (const c of this.cells) {
      if (c.state === 'intact') intact++;
      else if (c.state === 'precracked') precracked++;
      else if (c.state === 'broken') broken++;
    }
    return { intact, precracked, broken };
  }
}
