import type { HapticStyle, IHapticsAdapter } from '../../core/platform/interfaces';

const PATTERNS: Record<HapticStyle, number | number[]> = {
  light: 10,
  medium: 18,
  heavy: [16, 18, 24],
  sweep: 8,
};

export class WebHapticsAdapter implements IHapticsAdapter {
  private readonly supported: boolean;

  constructor() {
    this.supported =
      typeof navigator !== 'undefined' &&
      typeof navigator.vibrate === 'function';
  }

  trigger(style: HapticStyle): void {
    if (!this.supported) return;
    try {
      navigator.vibrate(PATTERNS[style]);
    } catch {
      // Gracefully ignore in restricted browser contexts
    }
  }
}
