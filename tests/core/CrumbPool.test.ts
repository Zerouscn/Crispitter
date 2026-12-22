import { describe, expect, it } from 'vitest';
import { CrumbPool } from '../../src/core/particles/CrumbPool';
import { getPresetById } from '../../src/core/presets/presets';

function seededRng(seed = 42): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('CrumbPool', () => {
  it('enforces fixed capacity object pool and recycles slots without growing', () => {
    const profile = getPresetById('pineapple_bun').crumb;
    const pool = new CrumbPool(20, seededRng(1));

    pool.spawnBurst(0, 0, 15, profile, 1);
    expect(pool.getActiveCount()).toBe(15);

    // Spawning 15 more should cap at capacity (20)
    pool.spawnBurst(0, 0, 15, profile, 1);
    expect(pool.particles.length).toBe(20);
    expect(pool.getActiveCount()).toBe(20);
  });

  it('simulates parabolic launch, landing bounce, and settling on the tray', () => {
    const profile = getPresetById('tanghulu').crumb;
    const pool = new CrumbPool(30, seededRng(2));
    pool.setTrayBounds(4, 4);

    pool.spawnBurst(0, 0, 8, profile, 0.9);
    expect(pool.getSettledCount()).toBe(0);

    let totalBounces = 0;
    for (let i = 0; i < 240; i++) {
      const ev = pool.step(1 / 60, profile);
      totalBounces += ev.bounces;
    }

    expect(totalBounces).toBeGreaterThan(0);
    expect(pool.getSettledCount()).toBeGreaterThan(0);
  });

  it('pushes settled crumbs on finger swipe and clears tray on sweepAll()', () => {
    const profile = getPresetById('fried_chicken').crumb;
    const pool = new CrumbPool(20, seededRng(3));
    pool.setTrayBounds(1.6, 2.0);

    pool.spawnBurst(0.5, 0.5, 6, profile, 0.4);
    for (let i = 0; i < 200; i++) {
      pool.step(1 / 60, profile);
    }

    // Locate an active settled crumb and swipe through it
    const target = pool.particles.find((p) => p.active && p.settled);
    expect(target).toBeDefined();

    const pushed = pool.sweep(target!.x, target!.y, 8, 0, 0.5);
    expect(pushed).toBeGreaterThan(0);
    expect(target!.settled).toBe(false);

    // sweepAll pushes all remaining active crumbs off the tray bounds
    const swept = pool.sweepAll();
    expect(swept).toBeGreaterThan(0);

    let clearedOffTray = 0;
    for (let i = 0; i < 120; i++) {
      clearedOffTray += pool.step(1 / 60, profile).sweptCount;
    }
    expect(clearedOffTray).toBeGreaterThan(0);
    expect(pool.getActiveCount()).toBe(0);
  });
});
