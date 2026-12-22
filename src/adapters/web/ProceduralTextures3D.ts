import * as THREE from 'three';
import type { PresetId } from '../../core/types';

export interface MaterialTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap?: THREE.CanvasTexture;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

function toTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  repeat = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  if (repeat !== 1) {
    tex.repeat.set(repeat, repeat);
  }
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * Generates procedural PBR CanvasTextures (albedo + bump) for the 3D studio tray
 * and all 5 snack presets (both inner soft-body filling and outer crisp shell).
 */
export class ProceduralTextures3D {
  private readonly cache = new Map<string, MaterialTextureSet>();

  getLinenTrayTextures(): MaterialTextureSet {
    const key = 'tray_linen';
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 256;
    const [cColor, ctxC] = makeCanvas(size);
    const [cBump, ctxB] = makeCanvas(size);
    const rng = seeded(101);

    ctxC.fillStyle = '#e5d7c6';
    ctxC.fillRect(0, 0, size, size);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, size, size);

    // Subtle woven linen threads
    for (let y = 0; y < size; y += 3) {
      const shade = 235 + Math.floor(rng() * 14);
      ctxC.fillStyle = `rgba(${shade - 25}, ${shade - 38}, ${shade - 52}, 0.22)`;
      ctxC.fillRect(0, y, size, 1);
      ctxB.fillStyle = y % 6 === 0 ? 'rgba(205,205,205,0.45)' : 'rgba(100,100,100,0.35)';
      ctxB.fillRect(0, y, size, 1);
    }
    for (let x = 0; x < size; x += 3) {
      const shade = 235 + Math.floor(rng() * 14);
      ctxC.fillStyle = `rgba(${shade - 22}, ${shade - 36}, ${shade - 50}, 0.18)`;
      ctxC.fillRect(x, 0, 1, size);
      ctxB.fillStyle = x % 6 === 0 ? 'rgba(195,195,195,0.4)' : 'rgba(95,95,95,0.3)';
      ctxB.fillRect(x, 0, 1, size);
    }

    const set: MaterialTextureSet = {
      map: toTexture(cColor, true, 3),
      bumpMap: toTexture(cBump, false, 3),
    };
    this.cache.set(key, set);
    return set;
  }

  getWoodStickTextures(): MaterialTextureSet {
    const key = 'wood_stick';
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 256;
    const [cColor, ctxC] = makeCanvas(size);
    const [cBump, ctxB] = makeCanvas(size);
    const rng = seeded(202);

    ctxC.fillStyle = '#e0be8c';
    ctxC.fillRect(0, 0, size, size);
    ctxB.fillStyle = '#808080';
    ctxB.fillRect(0, 0, size, size);

    for (let i = 0; i < 90; i++) {
      const x = rng() * size;
      const w = 1 + rng() * 3.5;
      ctxC.fillStyle =
        rng() > 0.5 ? 'rgba(165, 118, 66, 0.24)' : 'rgba(246, 224, 188, 0.28)';
      ctxC.fillRect(x, 0, w, size);
      ctxB.fillStyle = rng() > 0.5 ? 'rgba(155,155,155,0.35)' : 'rgba(95,95,95,0.35)';
      ctxB.fillRect(x, 0, w, size);
    }

    const set: MaterialTextureSet = {
      map: toTexture(cColor, true, 1),
      bumpMap: toTexture(cBump, false, 1),
    };
    this.cache.set(key, set);
    return set;
  }

  getFillingTextures(presetId: PresetId): MaterialTextureSet {
    const key = `filling_${presetId}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 256;
    const [cColor, ctxC] = makeCanvas(size);
    const [cBump, ctxB] = makeCanvas(size);
    const rng = seeded(300 + presetId.length * 37);

    if (presetId === 'tanghulu') {
      // Rich juicy crimson strawberry with golden seed dimples
      const grad = ctxC.createLinearGradient(0, 0, 0, size);
      grad.addColorStop(0, '#c81d30');
      grad.addColorStop(0.55, '#e0283c');
      grad.addColorStop(1, '#ff5364');
      ctxC.fillStyle = grad;
      ctxC.fillRect(0, 0, size, size);

      ctxB.fillStyle = '#929292';
      ctxB.fillRect(0, 0, size, size);

      // Strawberry achene seed dimples
      const rows = 10;
      const cols = 12;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const sx = ((c + (r % 2) * 0.5) / cols) * size + (rng() - 0.5) * 4;
          const sy = ((r + 0.5) / rows) * size + (rng() - 0.5) * 4;
          ctxB.fillStyle = '#303030';
          ctxB.beginPath();
          ctxB.ellipse(sx, sy, 3.2, 4.4, 0, 0, Math.PI * 2);
          ctxB.fill();

          ctxC.fillStyle = 'rgba(120, 12, 22, 0.55)';
          ctxC.beginPath();
          ctxC.ellipse(sx, sy, 2.8, 3.8, 0, 0, Math.PI * 2);
          ctxC.fill();

          ctxC.fillStyle = '#f6d167';
          ctxC.beginPath();
          ctxC.ellipse(sx, sy, 1.4, 2.3, 0, 0, Math.PI * 2);
          ctxC.fill();
        }
      }
    } else if (presetId === 'pineapple_bun') {
      // Soft pillowy warm buttery brioche crumb
      ctxC.fillStyle = '#fae3b0';
      ctxC.fillRect(0, 0, size, size);
      ctxB.fillStyle = '#888888';
      ctxB.fillRect(0, 0, size, size);

      for (let i = 0; i < 420; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const r = 1.5 + rng() * 4.5;
        ctxC.fillStyle =
          rng() > 0.4 ? 'rgba(235, 198, 134, 0.28)' : 'rgba(255, 250, 238, 0.45)';
        ctxC.beginPath();
        ctxC.arc(x, y, r, 0, Math.PI * 2);
        ctxC.fill();

        ctxB.fillStyle = rng() > 0.5 ? 'rgba(65,65,65,0.35)' : 'rgba(165,165,165,0.28)';
        ctxB.beginPath();
        ctxB.arc(x, y, r * 0.8, 0, Math.PI * 2);
        ctxB.fill();
      }
    } else if (presetId === 'choco_bar') {
      // Silky French vanilla-bean ice cream interior
      ctxC.fillStyle = '#faeec8';
      ctxC.fillRect(0, 0, size, size);
      ctxB.fillStyle = '#858585';
      ctxB.fillRect(0, 0, size, size);

      for (let i = 0; i < 240; i++) {
        const x = rng() * size;
        const y = rng() * size;
        ctxC.fillStyle = 'rgba(238, 222, 188, 0.35)';
        ctxC.beginPath();
        ctxC.arc(x, y, 2 + rng() * 5, 0, Math.PI * 2);
        ctxC.fill();
      }
      // Subtle vanilla bean flecks
      for (let i = 0; i < 85; i++) {
        ctxC.fillStyle = 'rgba(84, 56, 36, 0.48)';
        ctxC.fillRect(rng() * size, rng() * size, 1.5, 1.5);
      }
    } else if (presetId === 'fried_chicken') {
      // Tender juicy cooked chicken meat fibers
      ctxC.fillStyle = '#e9c49c';
      ctxC.fillRect(0, 0, size, size);
      ctxB.fillStyle = '#808080';
      ctxB.fillRect(0, 0, size, size);

      for (let i = 0; i < 180; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const len = 14 + rng() * 28;
        ctxC.strokeStyle =
          rng() > 0.45 ? 'rgba(218, 178, 138, 0.36)' : 'rgba(255, 244, 230, 0.42)';
        ctxC.lineWidth = 1.5 + rng() * 2;
        ctxC.beginPath();
        ctxC.moveTo(x, y);
        ctxC.lineTo(x + len * 0.7, y + len * 0.5);
        ctxC.stroke();

        ctxB.strokeStyle = rng() > 0.5 ? 'rgba(165,165,165,0.35)' : 'rgba(90,90,90,0.35)';
        ctxB.lineWidth = 2;
        ctxB.beginPath();
        ctxB.moveTo(x, y);
        ctxB.lineTo(x + len * 0.7, y + len * 0.5);
        ctxB.stroke();
      }
    } else {
      // Crème brûlée silky golden vanilla-bean custard
      const grad = ctxC.createRadialGradient(
        size * 0.5,
        size * 0.5,
        12,
        size * 0.5,
        size * 0.5,
        size * 0.55,
      );
      grad.addColorStop(0, '#ffe89c');
      grad.addColorStop(1, '#e8bc58');
      ctxC.fillStyle = grad;
      ctxC.fillRect(0, 0, size, size);
      ctxB.fillStyle = '#808080';
      ctxB.fillRect(0, 0, size, size);

      for (let i = 0; i < 130; i++) {
        ctxC.fillStyle = 'rgba(72, 46, 22, 0.42)';
        ctxC.beginPath();
        ctxC.arc(rng() * size, rng() * size, 0.8 + rng() * 0.8, 0, Math.PI * 2);
        ctxC.fill();
      }
    }

    const set: MaterialTextureSet = {
      map: toTexture(cColor, true, 1),
      bumpMap: toTexture(cBump, false, 1),
    };
    this.cache.set(key, set);
    return set;
  }

  getShellTextures(presetId: PresetId): MaterialTextureSet {
    const key = `shell_${presetId}`;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const size = 256;
    const [cColor, ctxC] = makeCanvas(size);
    const [cBump, ctxB] = makeCanvas(size);
    const rng = seeded(700 + presetId.length * 53);

    if (presetId === 'tanghulu') {
      // Translucent glassy amber-sugar glaze with micro air bubbles
      ctxC.fillStyle = '#ffd584';
      ctxC.fillRect(0, 0, size, size);
      ctxB.fillStyle = '#808080';
      ctxB.fillRect(0, 0, size, size);

      for (let i = 0; i < 120; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const r = 1.2 + rng() * 3.8;
        ctxC.fillStyle = 'rgba(255, 250, 232, 0.45)';
        ctxC.beginPath();
        ctxC.arc(x, y, r, 0, Math.PI * 2);
        ctxC.fill();
        ctxB.fillStyle = 'rgba(165, 165, 165, 0.35)';
        ctxB.beginPath();
        ctxB.arc(x, y, r, 0, Math.PI * 2);
        ctxB.fill();
      }
    } else if (presetId === 'pineapple_bun') {
      // Golden baked cookie crust with iconic diamond scoring & sugar crumble
      ctxC.fillStyle = '#df9534';
      ctxC.fillRect(0, 0, size, size);
      ctxB.fillStyle = '#909090';
      ctxB.fillRect(0, 0, size, size);

      // Crumbly sugar grain
      for (let i = 0; i < 650; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const r = 1 + rng() * 2.8;
        ctxC.fillStyle =
          rng() > 0.45 ? 'rgba(250, 206, 120, 0.34)' : 'rgba(176, 98, 22, 0.28)';
        ctxC.beginPath();
        ctxC.arc(x, y, r, 0, Math.PI * 2);
        ctxC.fill();
        ctxB.fillStyle = rng() > 0.5 ? 'rgba(190,190,190,0.4)' : 'rgba(70,70,70,0.35)';
        ctxB.beginPath();
        ctxB.arc(x, y, r, 0, Math.PI * 2);
        ctxB.fill();
      }

      // Signature pineapple-bun diamond score lines
      ctxC.strokeStyle = 'rgba(132, 68, 16, 0.55)';
      ctxC.lineWidth = 4;
      ctxB.strokeStyle = '#303030';
      ctxB.lineWidth = 5;
      const step = 48;
      for (let offset = -size; offset < size * 2; offset += step) {
        ctxC.beginPath();
        ctxC.moveTo(offset, 0);
        ctxC.lineTo(offset + size, size);
        ctxC.stroke();
        ctxB.beginPath();
        ctxB.moveTo(offset, 0);
        ctxB.lineTo(offset + size, size);
        ctxB.stroke();

        ctxC.beginPath();
        ctxC.moveTo(offset, 0);
        ctxC.lineTo(offset - size, size);
        ctxC.stroke();
        ctxB.beginPath();
        ctxB.moveTo(offset, 0);
        ctxB.lineTo(offset - size, size);
        ctxB.stroke();
      }
    } else if (presetId === 'choco_bar') {
      // Rich dark chocolate shell with roasted hazelnut/almond nib bumps
      ctxC.fillStyle = '#472112';
      ctxC.fillRect(0, 0, size, size);
      ctxB.fillStyle = '#787878';
      ctxB.fillRect(0, 0, size, size);

      for (let i = 0; i < 75; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const rx = 3 + rng() * 5.5;
        const ry = 2.5 + rng() * 4.2;
        const rot = rng() * Math.PI;
        ctxC.fillStyle = 'rgba(104, 56, 32, 0.55)';
        ctxC.beginPath();
        ctxC.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
        ctxC.fill();

        ctxB.fillStyle = '#e8e8e8';
        ctxB.beginPath();
        ctxB.ellipse(x, y, rx, ry, rot, 0, Math.PI * 2);
        ctxB.fill();
      }
    } else if (presetId === 'fried_chicken') {
      // Craggy golden-amber crispy fried batter flakes & scales
      ctxC.fillStyle = '#cb721e';
      ctxC.fillRect(0, 0, size, size);
      ctxB.fillStyle = '#707070';
      ctxB.fillRect(0, 0, size, size);

      for (let i = 0; i < 420; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const r = 2.5 + rng() * 7.5;
        ctxC.fillStyle =
          rng() > 0.5
            ? 'rgba(242, 174, 78, 0.45)'
            : rng() > 0.3
              ? 'rgba(162, 82, 16, 0.45)'
              : 'rgba(108, 46, 10, 0.35)';
        ctxC.beginPath();
        ctxC.arc(x, y, r, 0, Math.PI * 2);
        ctxC.fill();

        ctxB.fillStyle = rng() > 0.45 ? 'rgba(235,235,235,0.55)' : 'rgba(35,35,35,0.45)';
        ctxB.beginPath();
        ctxB.arc(x, y, r * 0.9, 0, Math.PI * 2);
        ctxB.fill();
      }
    } else {
      // Torched amber-mahogany caramelized crème brûlée sugar glass
      const grad = ctxC.createRadialGradient(
        size * 0.48,
        size * 0.46,
        16,
        size * 0.5,
        size * 0.5,
        size * 0.58,
      );
      grad.addColorStop(0, '#e28424');
      grad.addColorStop(0.55, '#b64e12');
      grad.addColorStop(1, '#6c2408');
      ctxC.fillStyle = grad;
      ctxC.fillRect(0, 0, size, size);
      ctxB.fillStyle = '#808080';
      ctxB.fillRect(0, 0, size, size);

      // Torched caramelized bubbles
      for (let i = 0; i < 160; i++) {
        const x = rng() * size;
        const y = rng() * size;
        const r = 1.5 + rng() * 5.2;
        ctxC.fillStyle =
          rng() > 0.5 ? 'rgba(255, 206, 118, 0.32)' : 'rgba(66, 20, 4, 0.36)';
        ctxC.beginPath();
        ctxC.arc(x, y, r, 0, Math.PI * 2);
        ctxC.fill();
        ctxB.fillStyle = rng() > 0.5 ? 'rgba(180,180,180,0.42)' : 'rgba(70,70,70,0.35)';
        ctxB.beginPath();
        ctxB.arc(x, y, r, 0, Math.PI * 2);
        ctxB.fill();
      }
    }

    const set: MaterialTextureSet = {
      map: toTexture(cColor, true, 1),
      bumpMap: toTexture(cBump, false, 1),
    };
    this.cache.set(key, set);
    return set;
  }

  dispose(): void {
    for (const set of this.cache.values()) {
      set.map.dispose();
      set.bumpMap.dispose();
      set.roughnessMap?.dispose();
    }
    this.cache.clear();
  }
}
