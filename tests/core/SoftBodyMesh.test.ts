import { describe, expect, it } from 'vitest';
import { SoftBodyMesh } from '../../src/core/physics/SoftBodyMesh';
import { getPresetById } from '../../src/core/presets/presets';

describe('SoftBodyMesh', () => {
  it('deforms on pointer squeeze and rebounds back toward rest position', () => {
    const preset = getPresetById('pineapple_bun');
    const mesh = new SoftBodyMesh(preset.physics, preset.containsPoint, 9, 9);

    const strain = mesh.applyPointerForce(0, 0, 4.5, -2.5, 1.0);
    expect(strain).toBeGreaterThan(0);

    // Step forward a few frames to observe displacement
    let peakEnergy = 0;
    for (let i = 0; i < 8; i++) {
      peakEnergy = Math.max(peakEnergy, mesh.step(1 / 60));
    }
    expect(peakEnergy).toBeGreaterThan(0.05);

    // Let spring-mass mesh settle with no further forces
    for (let i = 0; i < 180; i++) {
      mesh.step(1 / 60);
    }
    expect(mesh.getEnergy()).toBeLessThan(0.02);

    // Center node should return close to rest (0, 0)
    const center = mesh.nodes[4 * 9 + 4];
    expect(Math.hypot(center.x - center.restX, center.y - center.restY)).toBeLessThan(0.02);
  });

  it('respects preset stiffness and damping differences (creme_brulee wobbles more than choco_bar)', () => {
    const brulee = getPresetById('creme_brulee');
    const choco = getPresetById('choco_bar');

    const bruleeMesh = new SoftBodyMesh(brulee.physics, brulee.containsPoint);
    const chocoMesh = new SoftBodyMesh(choco.physics, choco.containsPoint);

    bruleeMesh.applyTapImpulse(0, 0, 1.0);
    chocoMesh.applyTapImpulse(0, 0, 1.0);

    for (let i = 0; i < 20; i++) {
      bruleeMesh.step(1 / 60);
      chocoMesh.step(1 / 60);
    }

    expect(bruleeMesh.getEnergy()).toBeGreaterThan(chocoMesh.getEnergy());
  });

  it('remains numerically stable under extreme drag and large dt', () => {
    const preset = getPresetById('tanghulu');
    const mesh = new SoftBodyMesh(preset.physics, preset.containsPoint);

    mesh.applyPointerForce(0.1, 0.1, 1000, -1000, 10);
    for (let i = 0; i < 30; i++) {
      mesh.step(0.5); // clamped internally
    }

    for (const n of mesh.nodes) {
      expect(Number.isFinite(n.x)).toBe(true);
      expect(Number.isFinite(n.y)).toBe(true);
      expect(Math.hypot(n.x - n.restX, n.y - n.restY)).toBeLessThanOrEqual(
        preset.physics.maxDisplacement + 1e-6,
      );
    }
  });
});
