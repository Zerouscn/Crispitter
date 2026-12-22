import type { IRenderer } from '../../core/platform/interfaces';
import type {
  CrackLine,
  FractureStamp,
  GameSnapshot,
  MeshNode,
  PresetConfig,
  Vec2,
} from '../../core/types';
import {
  renderFillingTexture,
  renderShellTexture,
  renderSnackPropsBack,
  renderSnackPropsFront,
  traceSnackPath,
} from './ProceduralTextures';
import type { StageTransform } from './StageTransform';

const TEX_SIZE = 512;
const TEX_CENTER = TEX_SIZE * 0.5;
const TEX_RADIUS = TEX_SIZE * 0.45;

export class Canvas2DRenderer implements IRenderer {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly transform: StageTransform;

  // Offscreen textures:
  // - fillingCanvas: procedural inner filling
  // - shellCanvas: procedural crisp shell masked with destination-out + source-atop cracks/bevels
  // - compositeCanvas: unified filling + 3D shell drop-shadow + shell (warped once per frame)
  private readonly fillingCanvas: HTMLCanvasElement;
  private readonly fillingCtx: CanvasRenderingContext2D;
  private readonly shellCanvas: HTMLCanvasElement;
  private readonly shellCtx: CanvasRenderingContext2D;
  private readonly compositeCanvas: HTMLCanvasElement;
  private readonly compositeCtx: CanvasRenderingContext2D;

  private dpr = 1;
  private lastShellRevision = -1;
  private appliedFractureCount = 0;
  private appliedCrackCount = 0;

  constructor(canvas: HTMLCanvasElement, transform: StageTransform) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.transform = transform;

    this.fillingCanvas = createOffscreen(TEX_SIZE);
    this.fillingCtx = this.fillingCanvas.getContext('2d')!;
    this.shellCanvas = createOffscreen(TEX_SIZE);
    this.shellCtx = this.shellCanvas.getContext('2d')!;
    this.compositeCanvas = createOffscreen(TEX_SIZE);
    this.compositeCtx = this.compositeCanvas.getContext('2d')!;
  }

  resize(width: number, height: number, dpr: number): void {
    this.dpr = Math.min(Math.max(dpr, 1), 2.5);
    this.transform.update(width, height);
    this.canvas.width = Math.round(width * this.dpr);
    this.canvas.height = Math.round(height * this.dpr);
    this.canvas.style.width = `${width}px`;
    this.canvas.style.height = `${height}px`;
  }

  render(snapshot: GameSnapshot): void {
    const ctx = this.ctx;
    const { width, height, centerX, centerY, snackScale } = this.transform;

    // Sync offscreen procedural textures, pre-cracks, and incremental destination-out fractures
    this.syncOffscreenLayers(snapshot);

    ctx.save();
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

    // 1. Cozy ceramic/linen tray background
    this.drawTrayBackground(ctx, width, height, snapshot.preset);

    // 2. Apply subtle screen micro-shake on cracks
    const shakePxX = snapshot.shakeOffset.x * 7.5;
    const shakePxY = snapshot.shakeOffset.y * 7.5;
    ctx.translate(shakePxX, shakePxY);

    // 3. Soft contact shadow beneath snack
    this.drawContactShadow(ctx, snapshot.preset, centerX, centerY, snackScale);

    // 4. Non-deforming props behind snack (sticks, bone, ramekin, liner)
    renderSnackPropsBack(ctx, snapshot.preset.id, centerX, centerY, snackScale);

    // 5. Deformed composite snack (filling + unified 3D fracture shadows + crisp shell)
    this.drawWarpedTexture(
      ctx,
      this.compositeCanvas,
      snapshot.meshCols,
      snapshot.meshRows,
      snapshot.meshNodes,
    );

    // 6. Foreground props (e.g. strawberry calyx leaves)
    renderSnackPropsFront(ctx, snapshot.preset.id, centerX, centerY, snackScale);

    // 7. Recoat shimmer flash on restore / preset switch
    if (snapshot.recoatFlash > 0.01) {
      this.drawRecoatFlash(ctx, snapshot);
    }

    // 8. Subtle finger sweep trail on empty tray
    if (snapshot.sweepTrail.length > 1) {
      this.drawSweepTrail(ctx, snapshot);
    }

    // 9. 2.5D crumbs with height-dependent ground shadows
    this.drawCrumbs(ctx, snapshot);

    ctx.restore();
  }

  dispose(): void {
    this.fillingCanvas.width = 1;
    this.shellCanvas.width = 1;
    this.compositeCanvas.width = 1;
  }

  private syncOffscreenLayers(snapshot: GameSnapshot): void {
    let dirty = false;

    if (snapshot.shellRevision !== this.lastShellRevision) {
      renderFillingTexture(this.fillingCtx, snapshot.preset, TEX_SIZE);
      renderShellTexture(this.shellCtx, snapshot.preset, TEX_SIZE);
      this.lastShellRevision = snapshot.shellRevision;
      this.appliedFractureCount = 0;
      this.appliedCrackCount = 0;
      dirty = true;
    }

    // Draw newly spawned pre-crack lines directly onto remaining intact shell (`source-atop`)
    if (snapshot.crackLines.length > this.appliedCrackCount) {
      for (let i = this.appliedCrackCount; i < snapshot.crackLines.length; i++) {
        this.applyCrackLine(snapshot.crackLines[i], snapshot.preset);
      }
      this.appliedCrackCount = snapshot.crackLines.length;
      dirty = true;
    }

    // Stamp newly created fractures via `destination-out` + 3D crisp edge bevels
    if (snapshot.fractureCount > this.appliedFractureCount) {
      const stamps = snapshot.fractureStamps;
      for (let i = this.appliedFractureCount; i < stamps.length; i++) {
        this.applyFractureStamp(stamps[i], snapshot.preset);
      }
      this.appliedFractureCount = stamps.length;
      dirty = true;
    }

    if (dirty) {
      this.rebuildComposite(snapshot.preset);
    }
  }

  /**
   * Draw pre-crack line onto intact shell only (`source-atop`), so once the shell
   * fractures and is erased via `destination-out`, crack lines vanish cleanly with it.
   */
  private applyCrackLine(line: CrackLine, preset: PresetConfig): void {
    if (line.points.length < 2) return;
    const ctx = this.shellCtx;
    ctx.save();
    ctx.globalCompositeOperation = 'source-atop';
    ctx.strokeStyle = preset.visual.crackLineColor;
    ctx.globalAlpha = line.opacity * 0.82;
    ctx.lineWidth = line.width * 1.35;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    for (let i = 0; i < line.points.length; i++) {
      const px = TEX_CENTER + line.points[i].x * TEX_RADIUS;
      const py = TEX_CENTER + line.points[i].y * TEX_RADIUS;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
    ctx.restore();
  }

  /**
   * Stamp an irreversible fracture onto `shellCanvas` using `destination-out`,
   * then highlight the newly exposed jagged rim on the remaining intact shell.
   */
  private applyFractureStamp(
    stamp: FractureStamp,
    preset: PresetConfig,
  ): void {
    const sx = TEX_CENTER + stamp.x * TEX_RADIUS;
    const sy = TEX_CENTER + stamp.y * TEX_RADIUS;

    const traceStamp = (
      ctx: CanvasRenderingContext2D,
      offsetX = 0,
      offsetY = 0,
    ) => {
      ctx.beginPath();
      stamp.vertices.forEach((v, idx) => {
        const vx = sx + v.x * TEX_RADIUS + offsetX;
        const vy = sy + v.y * TEX_RADIUS + offsetY;
        if (idx === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      });
      ctx.closePath();
    };

    // A. Erase the fractured shard from the crisp shell via `destination-out`
    this.shellCtx.save();
    this.shellCtx.globalCompositeOperation = 'destination-out';
    traceStamp(this.shellCtx);
    this.shellCtx.fillStyle = '#000000';
    this.shellCtx.fill();
    this.shellCtx.restore();

    // B. Crisp 3D edge thickness highlight clipped ONLY to remaining intact shell (`source-atop`)
    this.shellCtx.save();
    this.shellCtx.globalCompositeOperation = 'source-atop';
    traceStamp(this.shellCtx);
    this.shellCtx.strokeStyle = preset.visual.shellEdgeColor;
    this.shellCtx.lineWidth = preset.shell.edgeThickness * 2.2;
    this.shellCtx.lineJoin = 'round';
    this.shellCtx.stroke();

    // Subtle underside bevel contrast along intact rim
    traceStamp(this.shellCtx, -1.4, -1.4);
    this.shellCtx.strokeStyle = preset.visual.shellShadowColor;
    this.shellCtx.lineWidth = Math.max(1.8, preset.shell.edgeThickness * 0.85);
    this.shellCtx.stroke();
    this.shellCtx.restore();
  }

  /**
   * Composite the inner filling + unified 3D drop shadow cast by the remaining
   * crisp shell + the crisp shell itself into `compositeCanvas`.
   */
  private rebuildComposite(preset: PresetConfig): void {
    const ctx = this.compositeCtx;
    ctx.clearRect(0, 0, TEX_SIZE, TEX_SIZE);

    ctx.save();
    traceSnackPath(ctx, preset.id, TEX_CENTER, TEX_CENTER, TEX_RADIUS);
    ctx.clip();

    // 1. Opaque inner filling
    ctx.drawImage(this.fillingCanvas, 0, 0);

    // 2. Remaining crisp shell with unified 3D drop shadow cast onto exposed filling
    ctx.save();
    ctx.shadowColor = preset.visual.shellShadowColor;
    ctx.shadowBlur = 9;
    ctx.shadowOffsetX = 3;
    ctx.shadowOffsetY = 4;
    ctx.drawImage(this.shellCanvas, 0, 0);
    ctx.restore();

    ctx.restore();
  }

  private drawTrayBackground(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    preset: PresetConfig,
  ): void {
    const bgGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.44,
      24,
      width * 0.5,
      height * 0.48,
      Math.max(width, height) * 0.72,
    );
    bgGrad.addColorStop(0, '#fffdf9');
    bgGrad.addColorStop(0.58, preset.visual.trayTint);
    bgGrad.addColorStop(1, '#e9dfd2');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle matte ceramic plate outline in the center
    const plateR = Math.min(width * 0.44, height * 0.31, 215);
    ctx.save();
    ctx.beginPath();
    ctx.arc(
      this.transform.centerX,
      this.transform.centerY + 4,
      plateR,
      0,
      Math.PI * 2,
    );
    ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.shadowColor = 'rgba(116, 92, 68, 0.1)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 8;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.strokeStyle = 'rgba(216, 200, 182, 0.48)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Inner decorative ceramic ring
    ctx.beginPath();
    ctx.arc(
      this.transform.centerX,
      this.transform.centerY + 4,
      plateR * 0.88,
      0,
      Math.PI * 2,
    );
    ctx.strokeStyle = 'rgba(216, 200, 182, 0.25)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
  }

  private drawContactShadow(
    ctx: CanvasRenderingContext2D,
    preset: PresetConfig,
    cx: number,
    cy: number,
    r: number,
  ): void {
    ctx.save();
    ctx.translate(0, r * 0.08);
    traceSnackPath(ctx, preset.id, cx, cy, r * 0.98);
    ctx.fillStyle = 'rgba(84, 52, 28, 0.16)';
    ctx.shadowColor = 'rgba(72, 42, 20, 0.24)';
    ctx.shadowBlur = 24;
    ctx.shadowOffsetY = 10;
    ctx.fill();
    ctx.restore();
  }

  /**
   * Warp the unified composite texture onto the screen using the deformed soft-body grid.
   */
  private drawWarpedTexture(
    ctx: CanvasRenderingContext2D,
    source: HTMLCanvasElement,
    cols: number,
    rows: number,
    nodes: readonly MeshNode[],
  ): void {
    const { centerX, centerY, snackScale } = this.transform;

    const toSrc = (nx: number, ny: number): Vec2 => ({
      x: TEX_CENTER + nx * TEX_RADIUS,
      y: TEX_CENTER + ny * TEX_RADIUS,
    });
    const toDst = (nx: number, ny: number): Vec2 => ({
      x: centerX + nx * snackScale,
      y: centerY + ny * snackScale,
    });

    for (let r = 0; r < rows - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const n00 = nodes[r * cols + c];
        const n10 = nodes[r * cols + c + 1];
        const n01 = nodes[(r + 1) * cols + c];
        const n11 = nodes[(r + 1) * cols + c + 1];

        const s00 = toSrc(n00.restX, n00.restY);
        const s10 = toSrc(n10.restX, n10.restY);
        const s01 = toSrc(n01.restX, n01.restY);
        const s11 = toSrc(n11.restX, n11.restY);

        const d00 = toDst(n00.x, n00.y);
        const d10 = toDst(n10.x, n10.y);
        const d01 = toDst(n01.x, n01.y);
        const d11 = toDst(n11.x, n11.y);

        drawTexturedTriangle(ctx, source, s00, s10, s11, d00, d10, d11);
        drawTexturedTriangle(ctx, source, s00, s11, s01, d00, d11, d01);
      }
    }
  }

  private drawRecoatFlash(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
  ): void {
    const { centerX, centerY, snackScale } = this.transform;
    ctx.save();
    const alpha = snapshot.recoatFlash * 0.5;
    traceSnackPath(ctx, snapshot.preset.id, centerX, centerY, snackScale);
    ctx.fillStyle = `rgba(255, 250, 232, ${alpha.toFixed(3)})`;
    ctx.fill();
    ctx.restore();
  }

  private drawSweepTrail(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
  ): void {
    const trail = snapshot.sweepTrail;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      const a = this.transform.localToScreen(trail[i - 1].x, trail[i - 1].y);
      const b = this.transform.localToScreen(trail[i].x, trail[i].y);
      const life = trail[i].life;
      ctx.strokeStyle = `rgba(255, 255, 255, ${(life * 0.55).toFixed(3)})`;
      ctx.lineWidth = 4 + life * 14;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawCrumbs(
    ctx: CanvasRenderingContext2D,
    snapshot: GameSnapshot,
  ): void {
    const { centerX, centerY, snackScale } = this.transform;

    const active = snapshot.crumbs.filter((c) => c.active);
    if (active.length === 0) return;

    active.sort((a, b) => a.z - b.z);

    // Ground shadows
    ctx.save();
    for (const c of active) {
      const sx = centerX + c.x * snackScale + c.z * snackScale * 0.12 + 2;
      const sy = centerY + c.y * snackScale + c.z * snackScale * 0.14 + 3;
      const rad = c.size * snackScale * Math.max(0.55, 1 - c.z * 0.35);
      const shadowAlpha = Math.max(0.06, 0.24 - c.z * 0.14);
      ctx.fillStyle = `rgba(68, 42, 20, ${shadowAlpha.toFixed(3)})`;
      ctx.beginPath();
      ctx.ellipse(sx, sy, rad * 0.95, rad * 0.65, c.angle, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Elevated 2.5D crumb shards
    ctx.save();
    for (const c of active) {
      const liftScale = 1 + c.z * 0.45;
      const px = centerX + c.x * snackScale;
      const py = centerY + c.y * snackScale - c.z * snackScale * 0.36;
      const rad = c.size * snackScale * liftScale;

      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(c.angle);

      ctx.beginPath();
      c.shape.forEach((pt, idx) => {
        const vx = pt.x * rad;
        const vy = pt.y * rad;
        if (idx === 0) ctx.moveTo(vx, vy);
        else ctx.lineTo(vx, vy);
      });
      ctx.closePath();

      ctx.fillStyle = c.color;
      ctx.fill();

      ctx.strokeStyle = c.highlightColor;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.restore();
    }
    ctx.restore();
  }
}

function createOffscreen(size: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

/**
 * Affine-map a single triangle from source offscreen texture to destination coordinates.
 */
function drawTexturedTriangle(
  ctx: CanvasRenderingContext2D,
  img: HTMLCanvasElement,
  s0: Vec2,
  s1: Vec2,
  s2: Vec2,
  d0: Vec2,
  d1: Vec2,
  d2: Vec2,
): void {
  const denom =
    s0.x * (s1.y - s2.y) + s1.x * (s2.y - s0.y) + s2.x * (s0.y - s1.y);
  if (Math.abs(denom) < 1e-4) return;

  const a =
    (d0.x * (s1.y - s2.y) + d1.x * (s2.y - s0.y) + d2.x * (s0.y - s1.y)) /
    denom;
  const b =
    (d0.y * (s1.y - s2.y) + d1.y * (s2.y - s0.y) + d2.y * (s0.y - s1.y)) /
    denom;
  const c =
    (d0.x * (s2.x - s1.x) + d1.x * (s0.x - s2.x) + d2.x * (s1.x - s0.x)) /
    denom;
  const d =
    (d0.y * (s2.x - s1.x) + d1.y * (s0.x - s2.x) + d2.y * (s1.x - s0.x)) /
    denom;
  const e =
    (d0.x * (s1.x * s2.y - s2.x * s1.y) +
      d1.x * (s2.x * s0.y - s0.x * s2.y) +
      d2.x * (s0.x * s1.y - s1.x * s0.y)) /
    denom;
  const f =
    (d0.y * (s1.x * s2.y - s2.x * s1.y) +
      d1.y * (s2.x * s0.y - s0.x * s2.y) +
      d2.y * (s0.x * s1.y - s1.x * s0.y)) /
    denom;

  // Slightly expand clip triangle from centroid to eliminate sub-pixel hairline seams
  const cx = (d0.x + d1.x + d2.x) / 3;
  const cy = (d0.y + d1.y + d2.y) / 3;
  const expand = (p: Vec2): Vec2 => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return { x: p.x + (dx / len) * 0.6, y: p.y + (dy / len) * 0.6 };
  };

  const p0 = expand(d0);
  const p1 = expand(d1);
  const p2 = expand(d2);

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.closePath();
  ctx.clip();
  ctx.transform(a, b, c, d, e, f);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}
