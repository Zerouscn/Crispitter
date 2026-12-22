import type { CrispitterEngine } from '../../core/CrispitterEngine';
import type { IInputAdapter } from '../../core/platform/interfaces';
import type { StageTransform } from './StageTransform';

export class WebInputAdapter implements IInputAdapter {
  private readonly canvas: HTMLCanvasElement;
  private readonly engine: CrispitterEngine;
  private readonly transform: StageTransform;
  private activePointerId: number | null = null;
  private lastMoveTime = 0;

  constructor(
    canvas: HTMLCanvasElement,
    engine: CrispitterEngine,
    transform: StageTransform,
  ) {
    this.canvas = canvas;
    this.engine = engine;
    this.transform = transform;
  }

  attach(): void {
    this.canvas.addEventListener('pointerdown', this.handlePointerDown, {
      passive: false,
    });
    this.canvas.addEventListener('pointermove', this.handlePointerMove, {
      passive: false,
    });
    this.canvas.addEventListener('pointerup', this.handlePointerUp);
    this.canvas.addEventListener('pointercancel', this.handlePointerUp);
    this.canvas.addEventListener('contextmenu', this.preventDefault);
  }

  detach(): void {
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('pointermove', this.handlePointerMove);
    this.canvas.removeEventListener('pointerup', this.handlePointerUp);
    this.canvas.removeEventListener('pointercancel', this.handlePointerUp);
    this.canvas.removeEventListener('contextmenu', this.preventDefault);
  }

  private readonly preventDefault = (e: Event): void => {
    e.preventDefault();
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    if (this.activePointerId !== null) return;
    e.preventDefault();
    this.activePointerId = e.pointerId;
    this.lastMoveTime = performance.now();

    try {
      this.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic pointer events in headless tests may not support capture
    }

    const rect = this.canvas.getBoundingClientRect();
    const local = this.transform.screenToLocal(e.clientX, e.clientY, rect);
    this.engine.onPointerDown(local.x, local.y);
  };

  private readonly handlePointerMove = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId) return;
    e.preventDefault();

    const now = performance.now();
    const dt = Math.max(0.004, Math.min(0.05, (now - this.lastMoveTime) / 1000));
    this.lastMoveTime = now;

    const rect = this.canvas.getBoundingClientRect();
    const local = this.transform.screenToLocal(e.clientX, e.clientY, rect);
    this.engine.onPointerMove(local.x, local.y, dt);
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    if (this.activePointerId !== e.pointerId) return;
    this.activePointerId = null;
    try {
      if (this.canvas.hasPointerCapture(e.pointerId)) {
        this.canvas.releasePointerCapture(e.pointerId);
      }
    } catch {
      // Ignore
    }
    this.engine.onPointerUp();
  };
}
