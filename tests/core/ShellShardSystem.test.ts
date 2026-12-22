import { describe, expect, it } from 'vitest';
import { getPresetById } from '../../src/core/presets/presets';
import { ShellShardSystem } from '../../src/core/shell/ShellShardSystem';
import { ViscoelasticIndent } from '../../src/core/physics/ViscoelasticIndent';

function seededRng(seed = 42): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('ShellShardSystem (3D Voronoi Shards)', () => {
  it('generates convex Voronoi shards, tilts/lifts on pre-crack, detaches into 3D rigid bodies, settles, sweeps, and restores', () => {
    const preset = getPresetById('tanghulu');
    const system = new ShellShardSystem(
      preset.shell,
      preset.containsPoint,
      seededRng(11),
    );
    system.setTrayBounds(2.0, 2.5);

    expect(system.shards.length).toBeGreaterThan(20);
    expect(system.getBreakagePercent()).toBe(0);

    // Every shard has a valid polygon (>= 3 vertices)
    for (const sh of system.shards) {
      expect(sh.polygon.length).toBeGreaterThanOrEqual(3);
      expect(sh.state).toBe('intact');
    }

    // Moderate stress triggers pre-crack outward tilt & lift without detaching yet
    const preEvents = system.applyStress(0, 0, 0.28, 0.35);
    expect(preEvents.length).toBe(0);
    const precracked = system.shards.filter((s) => s.state === 'precracked');
    expect(precracked.length).toBeGreaterThan(0);
    expect(precracked[0].tiltAngle).toBeGreaterThan(0);
    expect(precracked[0].liftHeight).toBeGreaterThan(0);

    // Stronger stress detaches shards irreversibly into 3D rigid bodies
    const detachedEvents = system.applyStress(0, 0, 0.95, 0.4);
    expect(detachedEvents.length).toBeGreaterThan(0);
    expect(system.getBreakagePercent()).toBeGreaterThan(0);

    // Simulate 3D gravity, bounce, and flat settling on tray
    let totalBounces = 0;
    for (let i = 0; i < 240; i++) {
      const ev = system.step(1 / 60, preset.crumb);
      totalBounces += ev.bounces;
    }
    expect(totalBounces).toBeGreaterThan(0);
    const settled = system.shards.filter((s) => s.state === 'detached' && s.settled);
    expect(settled.length).toBeGreaterThan(0);

    // Swiping pushes settled shards across the tray
    const target = settled[0];
    const pushed = system.sweep(target.x, target.y, 7.5, 0, 0.5);
    expect(pushed).toBeGreaterThan(0);
    expect(target.settled).toBe(false);

    // sweepAll pushes all detached shards off the tray
    expect(system.sweepAll()).toBeGreaterThan(0);
    for (let i = 0; i < 120; i++) {
      system.step(1 / 60, preset.crumb);
    }
    expect(
      system.shards.filter((s) => s.state === 'detached' && s.active).length,
    ).toBe(0);

    // Restore recoats all shards back to intact
    const revBefore = system.getRevision();
    system.restore();
    expect(system.getBreakagePercent()).toBe(0);
    expect(system.getRevision()).toBe(revBefore + 1);
    expect(system.shards.every((s) => s.state === 'intact' && s.active)).toBe(true);
  });
});

describe('ViscoelasticIndent (Over-Damped Silicone Soft Body)', () => {
  it('indents smoothly under finger press and rebounds monotonically without jelly jitter', () => {
    const preset = getPresetById('pineapple_bun');
    const indent = new ViscoelasticIndent(preset.physics);

    indent.beginPress(0, 0);
    for (let i = 0; i < 20; i++) {
      indent.step(1 / 60);
    }
    const peakDepth = indent.deformers[0].depth;
    expect(peakDepth).toBeGreaterThan(0.15);

    // Release and verify monotonic over-damped decay (no negative/oscillatory bounce)
    indent.endPress();
    let prevDepth = peakDepth;
    for (let i = 0; i < 180; i++) {
      indent.step(1 / 60);
      const curDepth = indent.deformers[0].depth;
      expect(curDepth).toBeGreaterThanOrEqual(0);
      expect(curDepth).toBeLessThanOrEqual(prevDepth + 1e-4);
      prevDepth = curDepth;
    }

    expect(indent.deformers[0].depth).toBeLessThan(0.01);
  });
});
