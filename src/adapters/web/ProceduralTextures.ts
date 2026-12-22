import type { PresetConfig, PresetId } from '../../core/types';

/** Deterministic seeded PRNG so procedural textures stay consistent & crisp */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

/**
 * Trace the exact silhouette path of a snack in pixel space around (cx, cy) with unit radius r.
 * Matches `preset.containsPoint` in src/core/presets/presets.ts.
 */
export function traceSnackPath(
  ctx: CanvasRenderingContext2D,
  presetId: PresetId,
  cx: number,
  cy: number,
  r: number,
): void {
  ctx.beginPath();
  switch (presetId) {
    case 'tanghulu': {
      // Plump strawberry heart-teardrop silhouette
      ctx.moveTo(cx, cy - 0.68 * r);
      ctx.bezierCurveTo(
        cx + 0.52 * r,
        cy - 0.88 * r,
        cx + 0.96 * r,
        cy - 0.36 * r,
        cx + 0.72 * r,
        cy + 0.22 * r,
      );
      ctx.bezierCurveTo(
        cx + 0.52 * r,
        cy + 0.68 * r,
        cx + 0.2 * r,
        cy + 0.88 * r,
        cx,
        cy + 0.88 * r,
      );
      ctx.bezierCurveTo(
        cx - 0.2 * r,
        cy + 0.88 * r,
        cx - 0.52 * r,
        cy + 0.68 * r,
        cx - 0.72 * r,
        cy + 0.22 * r,
      );
      ctx.bezierCurveTo(
        cx - 0.96 * r,
        cy - 0.36 * r,
        cx - 0.52 * r,
        cy - 0.88 * r,
        cx,
        cy - 0.68 * r,
      );
      ctx.closePath();
      break;
    }

    case 'pineapple_bun': {
      ctx.ellipse(cx, cy + 0.02 * r, 0.86 * r, 0.76 * r, 0, 0, Math.PI * 2);
      ctx.closePath();
      break;
    }

    case 'choco_bar': {
      roundedRectPath(
        ctx,
        cx - 0.62 * r,
        cy - 0.86 * r,
        1.24 * r,
        1.6 * r,
        0.28 * r,
      );
      break;
    }

    case 'fried_chicken': {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.48);
      ctx.moveTo(0, -0.82 * r);
      ctx.bezierCurveTo(
        0.64 * r,
        -0.84 * r,
        0.82 * r,
        -0.22 * r,
        0.54 * r,
        0.24 * r,
      );
      ctx.bezierCurveTo(
        0.42 * r,
        0.52 * r,
        0.34 * r,
        0.72 * r,
        0,
        0.74 * r,
      );
      ctx.bezierCurveTo(
        -0.34 * r,
        0.72 * r,
        -0.42 * r,
        0.52 * r,
        -0.54 * r,
        0.24 * r,
      );
      ctx.bezierCurveTo(
        -0.82 * r,
        -0.22 * r,
        -0.64 * r,
        -0.84 * r,
        0,
        -0.82 * r,
      );
      ctx.closePath();
      ctx.restore();
      break;
    }

    case 'creme_brulee': {
      ctx.arc(cx, cy, 0.78 * r, 0, Math.PI * 2);
      ctx.closePath();
      break;
    }
  }
}

/**
 * Draw non-deforming props behind the snack (sticks, bone, ramekin bowl, bakery paper).
 */
export function renderSnackPropsBack(
  ctx: CanvasRenderingContext2D,
  presetId: PresetId,
  cx: number,
  cy: number,
  r: number,
): void {
  ctx.save();
  switch (presetId) {
    case 'tanghulu': {
      // Bamboo skewer stick
      const stickW = r * 0.085;
      const stickH = r * 0.92;
      const grad = ctx.createLinearGradient(
        cx - stickW / 2,
        cy,
        cx + stickW / 2,
        cy,
      );
      grad.addColorStop(0, '#c89e64');
      grad.addColorStop(0.45, '#f0d5a4');
      grad.addColorStop(1, '#a97b42');
      ctx.fillStyle = grad;
      ctx.shadowColor = 'rgba(80, 42, 16, 0.25)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 5;
      roundedRectPath(
        ctx,
        cx - stickW / 2,
        cy + 0.58 * r,
        stickW,
        stickH,
        stickW * 0.45,
      );
      ctx.fill();
      break;
    }

    case 'pineapple_bun': {
      // Subtle pleated parchment bakery liner peeking around the bun
      ctx.translate(cx, cy + 0.04 * r);
      const pleats = 36;
      ctx.beginPath();
      for (let i = 0; i <= pleats; i++) {
        const a = (i / pleats) * Math.PI * 2;
        const radX = (i % 2 === 0 ? 0.96 : 0.91) * r;
        const radY = (i % 2 === 0 ? 0.85 : 0.81) * r;
        const px = Math.cos(a) * radX;
        const py = Math.sin(a) * radY;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = '#fffaf0';
      ctx.shadowColor = 'rgba(110, 74, 34, 0.18)';
      ctx.shadowBlur = 14;
      ctx.shadowOffsetY = 6;
      ctx.fill();
      ctx.strokeStyle = 'rgba(216, 186, 140, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      break;
    }

    case 'choco_bar': {
      // Classic wooden ice cream stick
      const stickW = r * 0.24;
      const stickH = r * 0.78;
      const grad = ctx.createLinearGradient(
        cx - stickW / 2,
        cy,
        cx + stickW / 2,
        cy,
      );
      grad.addColorStop(0, '#c69963');
      grad.addColorStop(0.4, '#ead0a8');
      grad.addColorStop(0.8, '#d4aa75');
      grad.addColorStop(1, '#b1814c');
      ctx.fillStyle = grad;
      ctx.shadowColor = 'rgba(42, 22, 10, 0.25)';
      ctx.shadowBlur = 12;
      ctx.shadowOffsetY = 6;
      roundedRectPath(
        ctx,
        cx - stickW / 2,
        cy + 0.56 * r,
        stickW,
        stickH,
        stickW * 0.48,
      );
      ctx.fill();

      // Subtle woodgrain lines
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(128, 82, 38, 0.22)';
      ctx.lineWidth = 1.2;
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(cx + i * stickW * 0.24, cy + 0.74 * r);
        ctx.lineTo(cx + i * stickW * 0.2, cy + 1.26 * r);
        ctx.stroke();
      }
      break;
    }

    case 'fried_chicken': {
      // Drumstick bone handle + cute white chef paper frill
      ctx.translate(cx, cy);
      ctx.rotate(-0.48);

      // Bone shaft & knuckle
      ctx.fillStyle = '#f5ebd8';
      ctx.strokeStyle = '#d6c3a4';
      ctx.lineWidth = 2;
      ctx.shadowColor = 'rgba(84, 46, 16, 0.22)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 5;

      roundedRectPath(ctx, -0.14 * r, 0.52 * r, 0.28 * r, 0.62 * r, 0.1 * r);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(-0.11 * r, 1.12 * r, 0.14 * r, 0, Math.PI * 2);
      ctx.arc(0.11 * r, 1.12 * r, 0.14 * r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // White pleated paper frill collar
      ctx.shadowColor = 'transparent';
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(-0.22 * r, 0.68 * r);
      ctx.lineTo(0.22 * r, 0.68 * r);
      ctx.lineTo(0.26 * r, 0.92 * r);
      ctx.lineTo(-0.26 * r, 0.92 * r);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#e6ddd0';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      break;
    }

    case 'creme_brulee': {
      // Ceramic fluted ramekin dish
      ctx.shadowColor = 'rgba(72, 52, 34, 0.22)';
      ctx.shadowBlur = 18;
      ctx.shadowOffsetY = 8;

      const rimGrad = ctx.createRadialGradient(
        cx - 0.18 * r,
        cy - 0.2 * r,
        0.7 * r,
        cx,
        cy,
        0.96 * r,
      );
      rimGrad.addColorStop(0, '#ffffff');
      rimGrad.addColorStop(0.75, '#f5efe6');
      rimGrad.addColorStop(1, '#dfd4c5');

      ctx.fillStyle = rimGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, 0.94 * r, 0, Math.PI * 2);
      ctx.fill();

      // Subtle ceramic fluted ridges around outer rim
      ctx.shadowColor = 'transparent';
      ctx.strokeStyle = 'rgba(182, 166, 146, 0.35)';
      ctx.lineWidth = 1.5;
      const flutes = 28;
      for (let i = 0; i < flutes; i++) {
        const a = (i / flutes) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * 0.84 * r, cy + Math.sin(a) * 0.84 * r);
        ctx.lineTo(cx + Math.cos(a) * 0.93 * r, cy + Math.sin(a) * 0.93 * r);
        ctx.stroke();
      }

      // Inner ceramic lip ring
      ctx.strokeStyle = 'rgba(154, 134, 110, 0.35)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(cx, cy, 0.8 * r, 0, Math.PI * 2);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

/**
 * Draw foreground details that sit neatly above the snack (e.g. strawberry calyx leaves).
 */
export function renderSnackPropsFront(
  ctx: CanvasRenderingContext2D,
  presetId: PresetId,
  cx: number,
  cy: number,
  r: number,
): void {
  if (presetId !== 'tanghulu') return;

  ctx.save();
  ctx.translate(cx, cy - 0.68 * r);
  ctx.shadowColor = 'rgba(30, 68, 22, 0.25)';
  ctx.shadowBlur = 6;
  ctx.shadowOffsetY = 3;

  // 5 fresh green calyx leaves
  const leaves = [-1.1, -0.55, 0, 0.55, 1.1];
  for (const ang of leaves) {
    ctx.save();
    ctx.rotate(ang);
    const leafGrad = ctx.createLinearGradient(0, -0.1 * r, 0, 0.24 * r);
    leafGrad.addColorStop(0, '#5db947');
    leafGrad.addColorStop(1, '#2b7a2c');
    ctx.fillStyle = leafGrad;
    ctx.beginPath();
    ctx.moveTo(0, -0.04 * r);
    ctx.quadraticCurveTo(0.11 * r, 0.08 * r, 0, 0.25 * r);
    ctx.quadraticCurveTo(-0.11 * r, 0.08 * r, 0, -0.04 * r);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Little green stem
  ctx.strokeStyle = '#3c8f32';
  ctx.lineWidth = Math.max(3, r * 0.045);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0, -0.02 * r);
  ctx.quadraticCurveTo(0.05 * r, -0.16 * r, 0.1 * r, -0.22 * r);
  ctx.stroke();
  ctx.restore();
}

/**
 * Generate the procedural INNER FILLING texture on a square offscreen canvas.
 */
export function renderFillingTexture(
  ctx: CanvasRenderingContext2D,
  preset: PresetConfig,
  size: number,
): void {
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.45;
  const rand = mulberry32(preset.id.length * 9137 + 42);

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  traceSnackPath(ctx, preset.id, cx, cy, r);
  ctx.clip();

  // Base radial filling gradient
  const baseGrad = ctx.createRadialGradient(
    cx - r * 0.22,
    cy - r * 0.24,
    r * 0.08,
    cx,
    cy,
    r * 1.05,
  );
  baseGrad.addColorStop(0, preset.visual.fillingAccentColor);
  baseGrad.addColorStop(0.65, preset.visual.fillingBaseColor);
  baseGrad.addColorStop(1, shadeColor(preset.visual.fillingBaseColor, -22));
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, 0, size, size);

  switch (preset.id) {
    case 'tanghulu': {
      // Fresh juicy strawberry flesh with recessed golden seeds
      for (let i = 0; i < 68; i++) {
        const a = rand() * Math.PI * 2;
        const d = Math.sqrt(rand()) * 0.78 * r;
        const sx = cx + Math.cos(a) * d * 0.85;
        const sy = cy + Math.sin(a) * d * 0.92;
        // Tiny dimple shadow
        ctx.fillStyle = 'rgba(110, 12, 22, 0.35)';
        ctx.beginPath();
        ctx.ellipse(sx, sy + 1.5, 4.2, 6, 0, 0, Math.PI * 2);
        ctx.fill();
        // Golden achene seed
        ctx.fillStyle = '#f8d675';
        ctx.beginPath();
        ctx.ellipse(sx, sy, 2.8, 4.6, (rand() - 0.5) * 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      // Wet juicy sheen
      const sheen = ctx.createRadialGradient(
        cx - 0.24 * r,
        cy - 0.22 * r,
        4,
        cx - 0.24 * r,
        cy - 0.22 * r,
        0.55 * r,
      );
      sheen.addColorStop(0, 'rgba(255, 220, 225, 0.42)');
      sheen.addColorStop(1, 'rgba(255, 220, 225, 0)');
      ctx.fillStyle = sheen;
      ctx.fillRect(0, 0, size, size);
      break;
    }

    case 'pineapple_bun': {
      // Fluffy airy brioche bread crumb texture
      for (let i = 0; i < 180; i++) {
        const px = cx + (rand() * 2 - 1) * r * 0.86;
        const py = cy + (rand() * 2 - 1) * r * 0.76;
        const rad = 2 + rand() * 7;
        ctx.fillStyle =
          rand() > 0.5
            ? 'rgba(232, 198, 134, 0.26)'
            : 'rgba(255, 252, 240, 0.34)';
        ctx.beginPath();
        ctx.ellipse(px, py, rad, rad * (0.65 + rand() * 0.5), rand() * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'choco_bar': {
      // Creamy vanilla-bean milk ice cream with tiny dark vanilla specks
      const swirl = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
      swirl.addColorStop(0, 'rgba(255, 255, 255, 0.45)');
      swirl.addColorStop(0.5, 'rgba(255, 246, 222, 0.1)');
      swirl.addColorStop(1, 'rgba(234, 212, 174, 0.35)');
      ctx.fillStyle = swirl;
      ctx.fillRect(0, 0, size, size);

      for (let i = 0; i < 95; i++) {
        const px = cx + (rand() * 2 - 1) * r * 0.62;
        const py = cy + (rand() * 2 - 1) * r * 0.82;
        ctx.fillStyle = 'rgba(72, 48, 28, 0.42)';
        ctx.beginPath();
        ctx.arc(px, py, 1 + rand() * 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'fried_chicken': {
      // Tender juicy chicken meat grain fibers
      ctx.strokeStyle = 'rgba(208, 166, 126, 0.36)';
      ctx.lineCap = 'round';
      for (let i = 0; i < 75; i++) {
        const px = cx + (rand() * 2 - 1) * r * 0.75;
        const py = cy + (rand() * 2 - 1) * r * 0.75;
        const len = 18 + rand() * 36;
        const ang = -0.45 + (rand() - 0.5) * 0.35;
        ctx.lineWidth = 2 + rand() * 3.5;
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.quadraticCurveTo(
          px + Math.cos(ang) * len * 0.5,
          py + Math.sin(ang) * len * 0.5 + 4,
          px + Math.cos(ang) * len,
          py + Math.sin(ang) * len,
        );
        ctx.stroke();
      }
      // Subtle savory glistening highlights
      for (let i = 0; i < 24; i++) {
        const px = cx + (rand() * 2 - 1) * r * 0.6;
        const py = cy + (rand() * 2 - 1) * r * 0.6;
        ctx.fillStyle = 'rgba(255, 250, 238, 0.32)';
        ctx.beginPath();
        ctx.ellipse(px, py, 4 + rand() * 8, 2 + rand() * 3, -0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'creme_brulee': {
      // Silky vanilla custard with fine vanilla bean seeds
      for (let i = 0; i < 80; i++) {
        const a = rand() * Math.PI * 2;
        const d = Math.sqrt(rand()) * 0.74 * r;
        ctx.fillStyle = 'rgba(66, 42, 18, 0.45)';
        ctx.beginPath();
        ctx.arc(cx + Math.cos(a) * d, cy + Math.sin(a) * d, 1 + rand() * 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
      // Soft glossy custard dome highlight
      const dome = ctx.createRadialGradient(
        cx - 0.2 * r,
        cy - 0.22 * r,
        6,
        cx - 0.1 * r,
        cy - 0.1 * r,
        0.65 * r,
      );
      dome.addColorStop(0, 'rgba(255, 255, 245, 0.52)');
      dome.addColorStop(1, 'rgba(255, 255, 245, 0)');
      ctx.fillStyle = dome;
      ctx.fillRect(0, 0, size, size);
      break;
    }
  }

  // Subtle rim ambient occlusion for 3D volume
  ctx.strokeStyle = 'rgba(60, 28, 12, 0.22)';
  ctx.lineWidth = 14;
  traceSnackPath(ctx, preset.id, cx, cy, r);
  ctx.stroke();

  ctx.restore();
}

/**
 * Generate the procedural CRISP SHELL texture on a square offscreen canvas.
 * This layer is later erased incrementally via `destination-out` on fractures.
 */
export function renderShellTexture(
  ctx: CanvasRenderingContext2D,
  preset: PresetConfig,
  size: number,
): void {
  const cx = size / 2;
  const cy = size / 2;
  const r = size * 0.45;
  const rand = mulberry32(preset.id.length * 4219 + 1337);

  ctx.clearRect(0, 0, size, size);
  ctx.save();
  traceSnackPath(ctx, preset.id, cx, cy, r);
  ctx.clip();

  switch (preset.id) {
    case 'tanghulu': {
      // Translucent amber-ruby glass-like candied sugar glaze!
      const glaze = ctx.createRadialGradient(
        cx - 0.25 * r,
        cy - 0.28 * r,
        r * 0.05,
        cx,
        cy,
        r * 1.05,
      );
      glaze.addColorStop(0, 'rgba(255, 232, 168, 0.72)');
      glaze.addColorStop(0.55, 'rgba(244, 164, 62, 0.64)');
      glaze.addColorStop(1, 'rgba(196, 86, 22, 0.74)');
      ctx.fillStyle = glaze;
      ctx.fillRect(0, 0, size, size);

      // Tiny trapped sugar bubbles
      for (let i = 0; i < 48; i++) {
        const px = cx + (rand() * 2 - 1) * r * 0.72;
        const py = cy + (rand() * 2 - 1) * r * 0.78;
        const br = 2 + rand() * 5.5;
        ctx.strokeStyle = 'rgba(255, 252, 236, 0.62)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.arc(px, py, br, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Bold glossy candy specular crescent
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.beginPath();
      ctx.ellipse(
        cx - 0.3 * r,
        cy - 0.24 * r,
        0.13 * r,
        0.34 * r,
        0.35,
        0,
        Math.PI * 2,
      );
      ctx.fill();

      ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
      ctx.beginPath();
      ctx.ellipse(
        cx - 0.14 * r,
        cy + 0.34 * r,
        0.05 * r,
        0.11 * r,
        -0.3,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      break;
    }

    case 'pineapple_bun': {
      // Golden cookie crust with classic diamond lattice scoring (菠萝格)
      const crustGrad = ctx.createRadialGradient(
        cx - 0.2 * r,
        cy - 0.24 * r,
        r * 0.1,
        cx,
        cy,
        r * 0.95,
      );
      crustGrad.addColorStop(0, '#f4c368');
      crustGrad.addColorStop(0.62, '#dc9333');
      crustGrad.addColorStop(1, '#a95e15');
      ctx.fillStyle = crustGrad;
      ctx.fillRect(0, 0, size, size);

      // Diamond grid grooves
      const step = r * 0.3;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.PI / 4);
      for (let x = -r * 1.4; x <= r * 1.4; x += step) {
        // Dark groove
        ctx.strokeStyle = 'rgba(130, 64, 12, 0.58)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(x, -r * 1.4);
        ctx.lineTo(x, r * 1.4);
        ctx.stroke();
        // Highlighted crispy ridge next to groove
        ctx.strokeStyle = 'rgba(255, 232, 174, 0.45)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x + 3.5, -r * 1.4);
        ctx.lineTo(x + 3.5, r * 1.4);
        ctx.stroke();
      }
      for (let y = -r * 1.4; y <= r * 1.4; y += step) {
        ctx.strokeStyle = 'rgba(130, 64, 12, 0.58)';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(-r * 1.4, y);
        ctx.lineTo(r * 1.4, y);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 232, 174, 0.45)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(-r * 1.4, y + 3.5);
        ctx.lineTo(r * 1.4, y + 3.5);
        ctx.stroke();
      }
      ctx.restore();

      // Crumbly sugar cookie surface speckles
      for (let i = 0; i < 260; i++) {
        const px = cx + (rand() * 2 - 1) * r * 0.9;
        const py = cy + (rand() * 2 - 1) * r * 0.8;
        ctx.fillStyle =
          rand() > 0.45
            ? 'rgba(255, 240, 198, 0.42)'
            : 'rgba(136, 66, 12, 0.3)';
        ctx.beginPath();
        ctx.arc(px, py, 1.2 + rand() * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }

    case 'choco_bar': {
      // Rich tempered dark chocolate shell with roasted almond nut bits
      const chocoGrad = ctx.createLinearGradient(
        cx - 0.6 * r,
        cy - 0.8 * r,
        cx + 0.65 * r,
        cy + 0.8 * r,
      );
      chocoGrad.addColorStop(0, '#6a3820');
      chocoGrad.addColorStop(0.45, '#472213');
      chocoGrad.addColorStop(1, '#2b1208');
      ctx.fillStyle = chocoGrad;
      ctx.fillRect(0, 0, size, size);

      // Roasted almond/hazelnut bumps embedded under chocolate
      for (let i = 0; i < 42; i++) {
        const px = cx + (rand() * 2 - 1) * r * 0.56;
        const py = cy + (rand() * 2 - 1) * r * 0.74;
        const w = 5 + rand() * 8;
        const h = 4 + rand() * 6;
        const ang = rand() * Math.PI;

        // Chocolate bump shadow
        ctx.fillStyle = 'rgba(20, 8, 3, 0.5)';
        ctx.beginPath();
        ctx.ellipse(px + 2, py + 3, w, h, ang, 0, Math.PI * 2);
        ctx.fill();

        // Nut bit peeking slightly through glaze
        ctx.fillStyle = rand() > 0.35 ? '#c69356' : '#854d2b';
        ctx.beginPath();
        ctx.ellipse(px, py, w * 0.82, h * 0.82, ang, 0, Math.PI * 2);
        ctx.fill();

        // Specular dot on chocolate bump
        ctx.fillStyle = 'rgba(255, 232, 206, 0.35)';
        ctx.beginPath();
        ctx.arc(px - w * 0.25, py - h * 0.25, 2, 0, Math.PI * 2);
        ctx.fill();
      }

      // Glossy diagonal chocolate reflection
      ctx.fillStyle = 'rgba(255, 236, 218, 0.16)';
      ctx.beginPath();
      ctx.ellipse(
        cx - 0.28 * r,
        cy - 0.22 * r,
        0.12 * r,
        0.55 * r,
        0.08,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      break;
    }

    case 'fried_chicken': {
      // Golden-brown crunchy flaky fried batter scales
      const base = ctx.createRadialGradient(
        cx - 0.15 * r,
        cy - 0.25 * r,
        r * 0.1,
        cx,
        cy,
        r * 0.95,
      );
      base.addColorStop(0, '#e59a3a');
      base.addColorStop(0.6, '#c2691b');
      base.addColorStop(1, '#843e0c');
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, size, size);

      // Layered crispy batter flakes (scales)
      for (let i = 0; i < 165; i++) {
        const px = cx + (rand() * 2 - 1) * r * 0.8;
        const py = cy + (rand() * 2 - 1) * r * 0.8;
        const fw = 8 + rand() * 16;
        const fh = 5 + rand() * 10;
        const ang = rand() * Math.PI * 2;

        // Flake underside shadow
        ctx.fillStyle = 'rgba(78, 32, 6, 0.42)';
        ctx.beginPath();
        ctx.ellipse(px + 2, py + 2.5, fw, fh, ang, 0, Math.PI * 2);
        ctx.fill();

        // Golden crispy flake
        const palette = ['#e8a445', '#d47f24', '#f2bd68', '#b85c14'];
        ctx.fillStyle = palette[Math.floor(rand() * palette.length)];
        ctx.beginPath();
        ctx.ellipse(px, py, fw * 0.9, fh * 0.85, ang, 0, Math.PI * 2);
        ctx.fill();

        // Crisp highlight rim
        ctx.strokeStyle = 'rgba(255, 232, 172, 0.35)';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      }
      break;
    }

    case 'creme_brulee': {
      // Torched caramelized amber sugar crust with dark-toasted spots
      const caramel = ctx.createRadialGradient(
        cx - 0.16 * r,
        cy - 0.18 * r,
        r * 0.08,
        cx,
        cy,
        r * 0.85,
      );
      caramel.addColorStop(0, '#e89834');
      caramel.addColorStop(0.55, '#c15d14');
      caramel.addColorStop(0.88, '#8a3408');
      caramel.addColorStop(1, '#5c1e04');
      ctx.fillStyle = caramel;
      ctx.fillRect(0, 0, size, size);

      // Torched dark caramel blister patches
      for (let i = 0; i < 26; i++) {
        const a = rand() * Math.PI * 2;
        const d = Math.sqrt(rand()) * 0.65 * r;
        const px = cx + Math.cos(a) * d;
        const py = cy + Math.sin(a) * d;
        const rad = 10 + rand() * 24;
        const spot = ctx.createRadialGradient(px, py, 2, px, py, rad);
        spot.addColorStop(0, 'rgba(64, 18, 2, 0.52)');
        spot.addColorStop(1, 'rgba(64, 18, 2, 0)');
        ctx.fillStyle = spot;
        ctx.beginPath();
        ctx.arc(px, py, rad, 0, Math.PI * 2);
        ctx.fill();
      }

      // Fine caramelized sugar bubbles & glassy sheen
      for (let i = 0; i < 70; i++) {
        const a = rand() * Math.PI * 2;
        const d = Math.sqrt(rand()) * 0.72 * r;
        ctx.fillStyle = 'rgba(255, 232, 174, 0.38)';
        ctx.beginPath();
        ctx.arc(
          cx + Math.cos(a) * d,
          cy + Math.sin(a) * d,
          1.2 + rand() * 2.5,
          0,
          Math.PI * 2,
        );
        ctx.fill();
      }

      // Glossy sugar glass highlight
      ctx.fillStyle = 'rgba(255, 248, 224, 0.42)';
      ctx.beginPath();
      ctx.ellipse(
        cx - 0.24 * r,
        cy - 0.26 * r,
        0.24 * r,
        0.11 * r,
        -0.55,
        0,
        Math.PI * 2,
      );
      ctx.fill();
      break;
    }
  }

  // Subtle top-left rim light & bottom-right shading for 3D shell roundness
  const volumeGrad = ctx.createRadialGradient(
    cx - 0.25 * r,
    cy - 0.28 * r,
    r * 0.1,
    cx + 0.15 * r,
    cy + 0.2 * r,
    r * 1.1,
  );
  volumeGrad.addColorStop(0, 'rgba(255, 255, 255, 0.14)');
  volumeGrad.addColorStop(0.7, 'rgba(0, 0, 0, 0)');
  volumeGrad.addColorStop(1, 'rgba(40, 14, 4, 0.24)');
  ctx.fillStyle = volumeGrad;
  ctx.fillRect(0, 0, size, size);

  ctx.restore();
}

function shadeColor(hex: string, amount: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const num = parseInt(clean, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + amount));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, (num & 0xff) + amount));
  return `rgb(${r}, ${g}, ${b})`;
}
