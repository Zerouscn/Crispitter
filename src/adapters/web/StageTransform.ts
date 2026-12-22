import type { Vec2 } from '../../core/types';

/**
 * Shared coordinate transform between viewport CSS pixels and the core engine's
 * dimensionless local space (where the snack occupies roughly [-1, 1]).
 */
export class StageTransform {
  width = 390;
  height = 844;
  centerX = 195;
  centerY = 410;
  snackScale = 135;

  update(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.centerX = this.width * 0.5;
    // Slightly above geometric center to leave ergonomic thumb room for bottom action bar
    this.centerY = this.height * 0.47;
    this.snackScale = Math.min(this.width * 0.37, this.height * 0.24, 178);
  }

  screenToLocal(clientX: number, clientY: number, rect: DOMRect): Vec2 {
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    return {
      x: (px - this.centerX) / this.snackScale,
      y: (py - this.centerY) / this.snackScale,
    };
  }

  localToScreen(nx: number, ny: number): Vec2 {
    return {
      x: this.centerX + nx * this.snackScale,
      y: this.centerY + ny * this.snackScale,
    };
  }

  getTrayHalfBounds(): { halfWidth: number; halfHeight: number } {
    return {
      halfWidth: this.width / (2 * this.snackScale),
      halfHeight: this.height / (2 * this.snackScale),
    };
  }
}
