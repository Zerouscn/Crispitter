import { describe, expect, it } from 'vitest';
import { getPresetById } from '../../src/core/presets/presets';
import { CrispShellModel } from '../../src/core/shell/CrispShellModel';

function seededRng(seed = 12345): () => number {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

describe('CrispShellModel', () => {
  it('transitions intact -> precracked -> broken irreversibly until restored', () => {
    const preset = getPresetById('tanghulu');
    const shell = new CrispShellModel(
      preset.shell,
      preset.containsPoint,
      20,
      seededRng(7),
    );

    expect(shell.getBreakagePercent()).toBe(0);
    expect(shell.getCrackLines().length).toBe(0);

    // Light stress triggers pre-crack lines without breaking yet
    const preEvents = shell.applyStress(0, 0, 0.32, 0.25);
    expect(preEvents.length).toBe(0);
    expect(shell.getCrackLines().length).toBeGreaterThan(0);
    expect(shell.getCellStatesSummary().precracked).toBeGreaterThan(0);

    // Stronger stress irreversibly breaks the shell
    const breakEvents = shell.applyStress(0, 0, 0.9, 0.3);
    expect(breakEvents.length).toBeGreaterThan(0);
    const brokenPercent = shell.getBreakagePercent();
    expect(brokenPercent).toBeGreaterThan(0);
    expect(shell.getCrackCount()).toBeGreaterThan(0);
    expect(shell.getFractureStamps().length).toBeGreaterThan(0);

    // Re-applying zero stress never heals broken cells
    shell.applyStress(0, 0, 0, 0.3);
    expect(shell.getBreakagePercent()).toBe(brokenPercent);

    // Restoring/recoating resets breakage to 0% and bumps shellRevision
    const revBefore = shell.getRevision();
    shell.restore();
    expect(shell.getBreakagePercent()).toBe(0);
    expect(shell.getFractureStamps().length).toBe(0);
    expect(shell.getCrackLines().length).toBe(0);
    expect(shell.getRevision()).toBe(revBefore + 1);
  });

  it('ignores stress applied outside the snack silhouette', () => {
    const preset = getPresetById('creme_brulee');
    const shell = new CrispShellModel(
      preset.shell,
      preset.containsPoint,
      20,
      seededRng(99),
    );

    const events = shell.applyStress(1.5, 1.5, 2.0, 0.2);
    expect(events.length).toBe(0);
    expect(shell.getBreakagePercent()).toBe(0);
  });
});
