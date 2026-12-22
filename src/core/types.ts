export interface Vec2 {
  x: number;
  y: number;
}

export type AudioMode = 'real' | 'extra_crisp' | 'mute';

export type PresetId =
  | 'tanghulu'
  | 'pineapple_bun'
  | 'choco_bar'
  | 'fried_chicken'
  | 'creme_brulee';

export type InteractionMode = 'idle' | 'squeeze' | 'sweep';

export interface PhysicsProfile {
  /** Spring stiffness (k) between adjacent mesh nodes */
  stiffness: number;
  /** Velocity damping factor (c) */
  damping: number;
  /** Home-position anchor stiffness keeping the silhouette intact */
  anchorStiffness: number;
  /** Maximum radial displacement in normalized local units */
  maxDisplacement: number;
  /** Influence radius of finger press in normalized local units */
  pressRadius: number;
  /** How strongly the inner filling pushes back when squished */
  squishStrength: number;
}

export interface ShellProfile {
  /** 0.2 (tough) to 1.0 (glass-like brittle) */
  brittleness: number;
  /** Stress threshold to show pre-crack lines */
  preCrackThreshold: number;
  /** Stress threshold to irreversibly break a shell cell */
  breakThreshold: number;
  /** Average radius of each fracture shard stamp (local units) */
  fractureRadius: number;
  /** How many crumbs spawn per fracture event */
  crumbsPerFracture: number;
  /** Visual thickness of crisp shell edge highlight (px at reference scale) */
  edgeThickness: number;
}

export interface CrumbProfile {
  colors: string[];
  highlightColor: string;
  minSize: number;
  maxSize: number;
  bounciness: number;
  friction: number;
  launchSpeed: number;
  angularness: number;
}

export interface AudioProfile {
  /** Base crack resonance frequency (Hz) */
  crackBaseFreq: number;
  /** High-frequency crispness multiplier (0.5 - 1.5) */
  crackCrispness: number;
  /** Crack duration in seconds (0.03 - 0.12) */
  crackDuration: number;
  /** Random pitch detune range in cents (+/-) */
  pitchDetuneCents: number;
  /** Crumb scatter base frequency (Hz) */
  crumbFreq: number;
  /** Filling squish filter cutoff range [minHz, maxHz] */
  squishCutoffRange: [number, number];
  /** Filling squish wet/rubbery character (0.1 - 1.0) */
  squishCharacter: number;
}

export interface VisualProfile {
  accentColor: string;
  trayTint: string;
  shellBaseColor: string;
  shellHighlightColor: string;
  shellShadowColor: string;
  shellEdgeColor: string;
  fillingBaseColor: string;
  fillingAccentColor: string;
  crackLineColor: string;
}

export interface PresetConfig {
  id: PresetId;
  name: string;
  englishName: string;
  subtitle: string;
  badge: string;
  physics: PhysicsProfile;
  shell: ShellProfile;
  crumb: CrumbProfile;
  audio: AudioProfile;
  visual: VisualProfile;
  /** Pure mathematical silhouette hit test in normalized local space [-1, 1] */
  containsPoint: (nx: number, ny: number) => boolean;
}

export interface MeshNode {
  restX: number;
  restY: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  inside: boolean;
}

export interface CrackLine {
  id: number;
  points: Vec2[];
  opacity: number;
  width: number;
}

export interface FractureStamp {
  id: number;
  x: number;
  y: number;
  radius: number;
  rotation: number;
  /** Irregular polygon offsets relative to (x, y) */
  vertices: Vec2[];
  intensity: number;
}

export type ShellCellState = 'outside' | 'intact' | 'precracked' | 'broken';

export type ShellShardState = 'intact' | 'precracked' | 'detached';

export interface IndentDeformer {
  x: number;
  y: number;
  depth: number;
  targetDepth: number;
  velocity: number;
  radius: number;
  bulgeStrength: number;
  active: boolean;
}

export interface ShellShard {
  id: number;
  /** Local rest center on the snack surface in [-1, 1] */
  cx: number;
  cy: number;
  /** Convex Voronoi polygon vertices relative to (cx, cy) */
  polygon: Vec2[];
  /** Effective outer radius of the polygon */
  radius: number;
  state: ShellShardState;
  stress: number;
  /** Pre-crack outward tilt angle in radians */
  tiltAngle: number;
  /** Normalized local tilt axis */
  tiltAxisX: number;
  tiltAxisY: number;
  /** Pre-crack outward lift along surface normal */
  liftHeight: number;
  /** 3D rigid-body position when detached (z = height above tray) */
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** 3D Euler rotation angles when detached */
  rx: number;
  ry: number;
  rz: number;
  vrx: number;
  vry: number;
  vrz: number;
  settled: boolean;
  active: boolean;
  colorIndex: number;
}

export interface CrumbParticle {
  id: number;
  active: boolean;
  settled: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  angle: number;
  vAngle: number;
  rx: number;
  ry: number;
  vrx: number;
  vry: number;
  size: number;
  color: string;
  highlightColor: string;
  /** Normalized polygon points around (0, 0) */
  shape: Vec2[];
  opacity: number;
}

export interface SweepTrailPoint {
  x: number;
  y: number;
  life: number;
}

export interface GameStats {
  presetId: PresetId;
  breakagePercent: number;
  crackCount: number;
  squeezeCount: number;
  crumbsSwept: number;
  audioMode: AudioMode;
}

export interface GameSnapshot {
  preset: PresetConfig;
  stats: GameStats;
  interactionMode: InteractionMode;
  pointerPos: Vec2 | null;
  pointerDown: boolean;
  shakeOffset: Vec2;
  recoatFlash: number;
  meshCols: number;
  meshRows: number;
  meshNodes: readonly MeshNode[];
  indentations: readonly IndentDeformer[];
  crackLines: readonly CrackLine[];
  fractureStamps: readonly FractureStamp[];
  shards: readonly ShellShard[];
  /** Increments when the shell is restored or preset changes (signals full rebuild) */
  shellRevision: number;
  shardRevision: number;
  /** Number of fracture stamps currently applied */
  fractureCount: number;
  crumbs: readonly CrumbParticle[];
  sweepTrail: readonly SweepTrailPoint[];
  hasInteracted: boolean;
}
