import type { PresetConfig, PresetId } from '../types';

function insideEllipse(
  nx: number,
  ny: number,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): boolean {
  const dx = (nx - cx) / rx;
  const dy = (ny - cy) / ry;
  return dx * dx + dy * dy <= 1;
}

function insideRoundedRect(
  nx: number,
  ny: number,
  cx: number,
  cy: number,
  hw: number,
  hh: number,
  r: number,
): boolean {
  const dx = Math.abs(nx - cx) - (hw - r);
  const dy = Math.abs(ny - cy) - (hh - r);
  if (dx <= 0 && dy <= 0) return true;
  if (dx <= 0) return Math.abs(ny - cy) <= hh;
  if (dy <= 0) return Math.abs(nx - cx) <= hw;
  return dx * dx + dy * dy <= r * r;
}

/**
 * Strawberry silhouette: plump top shoulders tapering to a rounded tip at bottom.
 */
function insideStrawberry(nx: number, ny: number): boolean {
  const y = ny - 0.04;
  if (y < -0.78 || y > 0.84) return false;
  // Width narrows gently toward the bottom tip
  const t = (y + 0.78) / 1.62; // 0 at top, 1 at bottom
  const halfWidth =
    t < 0.32
      ? 0.44 + 0.36 * Math.sin((t / 0.32) * (Math.PI / 2))
      : 0.8 * Math.pow(1 - (t - 0.32) / 0.68, 0.62);
  // Slight indentation at very top center
  const topDip = y < -0.66 ? Math.max(0, 0.08 - Math.abs(nx) * 0.25) : 0;
  if (y < -0.78 + topDip) return false;
  return Math.abs(nx) <= halfWidth;
}

/**
 * Crispy fried chicken drumstick silhouette: plump upper-left meaty bulb tapering
 * down-right toward the bone handle.
 */
function insideDrumstick(nx: number, ny: number): boolean {
  // Rotate point by +28 degrees so drumstick rests diagonally
  const cos = Math.cos(0.48);
  const sin = Math.sin(0.48);
  const rx = nx * cos - ny * sin;
  const ry = nx * sin + ny * cos;

  // Main meaty bulb + tapered lower thigh
  const bulb = insideEllipse(rx, ry, 0, -0.2, 0.68, 0.62);
  const lower = insideEllipse(rx, ry, 0, 0.24, 0.42, 0.48);
  const bridge = insideRoundedRect(rx, ry, 0, 0.05, 0.46, 0.38, 0.22);
  return bulb || lower || bridge;
}

export const PRESETS: readonly PresetConfig[] = [
  {
    id: 'tanghulu',
    name: '冰糖草莓',
    englishName: 'Candied Strawberry',
    subtitle: '琉璃脆糖壳 · 爆汁鲜草莓',
    badge: '🍓',
    physics: {
      stiffness: 195,
      damping: 11.5,
      anchorStiffness: 110,
      maxDisplacement: 0.26,
      pressRadius: 0.46,
      squishStrength: 1.0,
    },
    shell: {
      brittleness: 0.92,
      preCrackThreshold: 0.24,
      breakThreshold: 0.56,
      fractureRadius: 0.21,
      crumbsPerFracture: 7,
      edgeThickness: 3.5,
    },
    crumb: {
      colors: ['#ffe8b8', '#ffd27d', '#fff6dc', '#f5b855'],
      highlightColor: '#ffffff',
      minSize: 0.025,
      maxSize: 0.068,
      bounciness: 0.52,
      friction: 0.9,
      launchSpeed: 1.55,
      angularness: 0.85,
    },
    audio: {
      crackBaseFreq: 3100,
      crackCrispness: 1.4,
      crackDuration: 0.048,
      pitchDetuneCents: 260,
      crumbFreq: 4200,
      squishCutoffRange: [380, 1450],
      squishCharacter: 0.85,
    },
    visual: {
      accentColor: '#e63946',
      trayTint: '#fdf2eb',
      shellBaseColor: 'rgba(255, 198, 102, 0.62)',
      shellHighlightColor: 'rgba(255, 255, 255, 0.88)',
      shellShadowColor: 'rgba(130, 32, 18, 0.36)',
      shellEdgeColor: '#fff5d6',
      fillingBaseColor: '#d92638',
      fillingAccentColor: '#ff6b78',
      crackLineColor: 'rgba(255, 252, 240, 0.92)',
    },
    containsPoint: insideStrawberry,
  },
  {
    id: 'pineapple_bun',
    name: '酥皮菠萝包',
    englishName: 'Crispy Pineapple Bun',
    subtitle: '金黄格子酥皮 · 蓬松奶香面包',
    badge: '🥐',
    physics: {
      stiffness: 145,
      damping: 9.5,
      anchorStiffness: 88,
      maxDisplacement: 0.32,
      pressRadius: 0.54,
      squishStrength: 1.15,
    },
    shell: {
      brittleness: 0.72,
      preCrackThreshold: 0.28,
      breakThreshold: 0.64,
      fractureRadius: 0.23,
      crumbsPerFracture: 10,
      edgeThickness: 4.5,
    },
    crumb: {
      colors: ['#e5a64b', '#d1872e', '#f4c77b', '#c27422'],
      highlightColor: '#ffe3a8',
      minSize: 0.024,
      maxSize: 0.062,
      bounciness: 0.34,
      friction: 0.86,
      launchSpeed: 1.25,
      angularness: 0.55,
    },
    audio: {
      crackBaseFreq: 1850,
      crackCrispness: 1.05,
      crackDuration: 0.072,
      pitchDetuneCents: 210,
      crumbFreq: 2600,
      squishCutoffRange: [240, 880],
      squishCharacter: 0.52,
    },
    visual: {
      accentColor: '#d98a2b',
      trayTint: '#faf3e6',
      shellBaseColor: '#dc9637',
      shellHighlightColor: '#f8cf80',
      shellShadowColor: 'rgba(110, 58, 12, 0.42)',
      shellEdgeColor: '#fae0a8',
      fillingBaseColor: '#fff5dc',
      fillingAccentColor: '#f3d99f',
      crackLineColor: 'rgba(112, 58, 14, 0.72)',
    },
    containsPoint: (nx, ny) => insideEllipse(nx, ny, 0, 0.02, 0.86, 0.76),
  },
  {
    id: 'choco_bar',
    name: '脆皮巧克雪糕',
    englishName: 'Choco Ice Cream Bar',
    subtitle: '厚脆坚果黑巧 · 丝滑香草牛乳',
    badge: '🍫',
    physics: {
      stiffness: 220,
      damping: 13.5,
      anchorStiffness: 128,
      maxDisplacement: 0.22,
      pressRadius: 0.45,
      squishStrength: 0.9,
    },
    shell: {
      brittleness: 0.84,
      preCrackThreshold: 0.26,
      breakThreshold: 0.6,
      fractureRadius: 0.22,
      crumbsPerFracture: 8,
      edgeThickness: 4.2,
    },
    crumb: {
      colors: ['#4a2515', '#36190d', '#63341d', '#d7a96f'],
      highlightColor: '#8d5336',
      minSize: 0.028,
      maxSize: 0.072,
      bounciness: 0.44,
      friction: 0.88,
      launchSpeed: 1.42,
      angularness: 0.78,
    },
    audio: {
      crackBaseFreq: 1650,
      crackCrispness: 1.25,
      crackDuration: 0.056,
      pitchDetuneCents: 190,
      crumbFreq: 2400,
      squishCutoffRange: [260, 960],
      squishCharacter: 0.68,
    },
    visual: {
      accentColor: '#5c2e18',
      trayTint: '#f4eee9',
      shellBaseColor: '#482314',
      shellHighlightColor: '#7b462d',
      shellShadowColor: 'rgba(26, 10, 4, 0.48)',
      shellEdgeColor: '#8e5a3e',
      fillingBaseColor: '#fff9eb',
      fillingAccentColor: '#f1e2be',
      crackLineColor: 'rgba(255, 240, 218, 0.82)',
    },
    containsPoint: (nx, ny) => insideRoundedRect(nx, ny, 0, -0.06, 0.62, 0.8, 0.28),
  },
  {
    id: 'fried_chicken',
    name: '脆皮炸鸡腿',
    englishName: 'Crispy Fried Drumstick',
    subtitle: '咔滋鳞片炸衣 · 鲜嫩弹牙鸡肉',
    badge: '🍗',
    physics: {
      stiffness: 175,
      damping: 10.5,
      anchorStiffness: 102,
      maxDisplacement: 0.28,
      pressRadius: 0.5,
      squishStrength: 1.08,
    },
    shell: {
      brittleness: 0.76,
      preCrackThreshold: 0.27,
      breakThreshold: 0.62,
      fractureRadius: 0.24,
      crumbsPerFracture: 11,
      edgeThickness: 5.0,
    },
    crumb: {
      colors: ['#cf7b24', '#b46016', '#e69f44', '#8f440e'],
      highlightColor: '#f8cb7e',
      minSize: 0.026,
      maxSize: 0.068,
      bounciness: 0.38,
      friction: 0.85,
      launchSpeed: 1.38,
      angularness: 0.68,
    },
    audio: {
      crackBaseFreq: 2150,
      crackCrispness: 1.3,
      crackDuration: 0.082,
      pitchDetuneCents: 240,
      crumbFreq: 3100,
      squishCutoffRange: [300, 1180],
      squishCharacter: 0.74,
    },
    visual: {
      accentColor: '#c46818',
      trayTint: '#fbf1e4',
      shellBaseColor: '#c8711e',
      shellHighlightColor: '#efb058',
      shellShadowColor: 'rgba(92, 40, 8, 0.46)',
      shellEdgeColor: '#f5c778',
      fillingBaseColor: '#f7e4cd',
      fillingAccentColor: '#e2be98',
      crackLineColor: 'rgba(84, 34, 8, 0.78)',
    },
    containsPoint: insideDrumstick,
  },
  {
    id: 'creme_brulee',
    name: '焦糖烤布丁',
    englishName: 'Crème Brûlée',
    subtitle: '炙烤焦糖薄脆 · 抖弹香草布丁',
    badge: '🍮',
    physics: {
      stiffness: 115,
      damping: 6.8,
      anchorStiffness: 72,
      maxDisplacement: 0.34,
      pressRadius: 0.52,
      squishStrength: 1.25,
    },
    shell: {
      brittleness: 0.95,
      preCrackThreshold: 0.2,
      breakThreshold: 0.5,
      fractureRadius: 0.22,
      crumbsPerFracture: 8,
      edgeThickness: 3.2,
    },
    crumb: {
      colors: ['#b85814', '#d97a22', '#7e3009', '#f0a642'],
      highlightColor: '#ffe09c',
      minSize: 0.028,
      maxSize: 0.075,
      bounciness: 0.54,
      friction: 0.91,
      launchSpeed: 1.5,
      angularness: 0.9,
    },
    audio: {
      crackBaseFreq: 3400,
      crackCrispness: 1.48,
      crackDuration: 0.044,
      pitchDetuneCents: 280,
      crumbFreq: 4500,
      squishCutoffRange: [210, 920],
      squishCharacter: 0.92,
    },
    visual: {
      accentColor: '#b55614',
      trayTint: '#f8f2ea',
      shellBaseColor: '#c46418',
      shellHighlightColor: '#f4b354',
      shellShadowColor: 'rgba(86, 32, 6, 0.45)',
      shellEdgeColor: '#ffd98e',
      fillingBaseColor: '#fff2c2',
      fillingAccentColor: '#f2d885',
      crackLineColor: 'rgba(255, 244, 212, 0.9)',
    },
    containsPoint: (nx, ny) => insideEllipse(nx, ny, 0, 0, 0.78, 0.78),
  },
];

export const PRESET_MAP: Readonly<Record<PresetId, PresetConfig>> = PRESETS.reduce(
  (acc, preset) => {
    acc[preset.id] = preset;
    return acc;
  },
  {} as Record<PresetId, PresetConfig>,
);

export function getPresetById(id: PresetId): PresetConfig {
  return PRESET_MAP[id];
}

export function getNextPresetId(currentId: PresetId): PresetId {
  const index = PRESETS.findIndex((p) => p.id === currentId);
  return PRESETS[(index + 1) % PRESETS.length].id;
}
