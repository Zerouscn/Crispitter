import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CrispitterEngine } from '../../src/core/CrispitterEngine';
import type { IAudioEngine, IHapticsAdapter } from '../../src/core/platform/interfaces';
import { PRESETS } from '../../src/core/presets/presets';

const FORBIDDEN_GLOBALS = [
  /\bwindow\b/,
  /\bdocument\b/,
  /\bnavigator\b/,
  /\bHTMLElement\b/,
  /\bHTMLCanvasElement\b/,
  /\bCanvasRenderingContext2D\b/,
  /\bAudioContext\b/,
  /\bPointerEvent\b/,
  /\brequestAnimationFrame\b/,
  /\bperformance\.now\b/,
  /\bthree\b/i,
  /\bWebGLRenderingContext\b/,
];

function collectTsFiles(dir: string): string[] {
  const results: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      results.push(...collectTsFiles(full));
    } else if (full.endsWith('.ts')) {
      results.push(full);
    }
  }
  return results;
}

describe('Core Layer Purity & Engine Integration', () => {
  it('has ZERO DOM/browser global references anywhere inside src/core/', () => {
    const coreDir = resolve(process.cwd(), 'src/core');
    const files = collectTsFiles(coreDir);
    expect(files.length).toBeGreaterThan(5);

    for (const file of files) {
      const content = readFileSync(file, 'utf-8');
      for (const pattern of FORBIDDEN_GLOBALS) {
        expect(
          pattern.test(content),
          `Forbidden browser/DOM symbol ${pattern} found in ${file}`,
        ).toBe(false);
      }
    }
  });

  it('runs CrispitterEngine end-to-end across all 5 presets in pure Node', () => {
    const audioEngine: IAudioEngine = {
      unlock: vi.fn(),
      preparePreset: vi.fn(),
      playCrack: vi.fn(),
      playCrumb: vi.fn(),
      updateSquish: vi.fn(),
      playRestore: vi.fn(),
      dispose: vi.fn(),
    };
    const haptics: IHapticsAdapter = { trigger: vi.fn() };

    const engine = new CrispitterEngine({
      initialPreset: 'tanghulu',
      audioEngine,
      haptics,
    });

    expect(PRESETS.length).toBe(5);

    // Squeeze and crack current snack
    engine.onPointerDown(0, 0);
    for (let i = 0; i < 12; i++) {
      engine.onPointerMove(0.03 * i, -0.02 * i, 1 / 60);
      engine.step(1 / 60);
    }
    engine.onPointerUp();

    expect(engine.getStats().breakagePercent).toBeGreaterThan(0);
    expect(engine.getStats().crackCount).toBeGreaterThan(0);

    // Restore shell
    engine.restoreShell();
    expect(engine.getStats().breakagePercent).toBe(0);

    // Cycle through all 5 presets
    const seen = new Set<string>([engine.getStats().presetId]);
    for (let i = 0; i < 4; i++) {
      seen.add(engine.nextPreset());
    }
    expect(seen.size).toBe(5);
  });
});
