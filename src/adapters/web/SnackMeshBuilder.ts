import * as THREE from 'three';
import { getPresetById } from '../../core/presets/presets';
import type { PresetId, ShellShard } from '../../core/types';
import type { ProceduralTextures3D } from './ProceduralTextures3D';

export interface SnackSurfaceSample {
  height: number;
  normal: THREE.Vector3;
}

export interface BuiltSnack3D {
  group: THREE.Group;
  softBodyMesh: THREE.Mesh;
  softBodyRestPositions: Float32Array;
  softBodyRestNormals: Float32Array;
  colliderMesh: THREE.Mesh;
  shellMaterial: THREE.MeshPhysicalMaterial;
  dispose: () => void;
}

/**
 * Computes the analytical 3D top surface height (Y above tray) for any normalized
 * local point (nx, ny) on a snack preset. Used by both the 3D soft-body filling
 * and the conforming 3D thick Voronoi shell shards.
 */
export function sampleSnackHeight(presetId: PresetId, nx: number, ny: number): number {
  if (presetId === 'tanghulu') {
    const y = ny - 0.04;
    if (y < -0.82 || y > 0.88) return 0.08;
    const t = Math.min(1, Math.max(0, (y + 0.78) / 1.62));
    const halfW =
      t < 0.32
        ? 0.44 + 0.36 * Math.sin((t / 0.32) * (Math.PI / 2))
        : 0.8 * Math.pow(Math.max(0, 1 - (t - 0.32) / 0.68), 0.62);
    const u = Math.min(1, Math.abs(nx) / Math.max(0.08, halfW));
    const v = Math.min(1, Math.abs(t - 0.42) / 0.58);
    const dome = Math.sqrt(Math.max(0.02, 1 - u * u * 0.88 - v * v * 0.38));
    return 0.14 + dome * 0.56;
  }

  if (presetId === 'pineapple_bun') {
    const dx = nx / 0.88;
    const dy = (ny - 0.02) / 0.78;
    const r2 = Math.min(0.98, dx * dx + dy * dy);
    return 0.12 + Math.pow(Math.max(0.02, 1 - r2), 0.58) * 0.62;
  }

  if (presetId === 'choco_bar') {
    const hw = 0.62;
    const hh = 0.8;
    const cx = nx;
    const cy = ny + 0.06;
    const edgeX = Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(cx) / hw), 4.2));
    const edgeY = Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(cy) / hh), 4.2));
    const pillow = Math.pow(edgeX * edgeY, 0.35);
    return 0.1 + pillow * 0.34;
  }

  if (presetId === 'fried_chicken') {
    const cos = Math.cos(0.48);
    const sin = Math.sin(0.48);
    const rx = nx * cos - ny * sin;
    const ry = nx * sin + ny * cos;
    const dBulb = Math.hypot(rx / 0.68, (ry + 0.2) / 0.62);
    const dLow = Math.hypot(rx / 0.44, (ry - 0.24) / 0.5);
    const hBulb = Math.sqrt(Math.max(0, 1 - Math.min(1, dBulb * dBulb))) * 0.58;
    const hLow = Math.sqrt(Math.max(0, 1 - Math.min(1, dLow * dLow))) * 0.36;
    // Organic lumpy fried surface modulation
    const lump =
      (Math.sin(nx * 11 + ny * 7) * 0.02 + Math.cos(nx * 15 - ny * 13) * 0.015);
    return 0.12 + Math.max(hBulb, hLow) + lump;
  }

  // creme_brulee: flat-topped slightly meniscus silky custard inside ceramic ramekin
  const r = Math.hypot(nx, ny) / 0.78;
  const meniscus = Math.max(0, 1 - r * r * 0.22);
  return 0.44 + meniscus * 0.07;
}

export function sampleSnackSurface(
  presetId: PresetId,
  nx: number,
  ny: number,
): SnackSurfaceSample {
  const eps = 0.02;
  const h = sampleSnackHeight(presetId, nx, ny);
  const hx = sampleSnackHeight(presetId, nx + eps, ny) - sampleSnackHeight(presetId, nx - eps, ny);
  const hz = sampleSnackHeight(presetId, nx, ny + eps) - sampleSnackHeight(presetId, nx, ny - eps);
  const normal = new THREE.Vector3(-hx / (2 * eps), 1, -hz / (2 * eps)).normalize();
  return { height: h, normal };
}

/**
 * Creates a high-resolution 3D sculpted soft-body geometry for each snack preset
 * whose upper surface conforms closely to `sampleSnackHeight(presetId, nx, ny)`
 * and whose bottom tapers cleanly to sit on the 3D tray.
 */
function buildSoftBodyGeometry(presetId: PresetId): THREE.BufferGeometry {
  if (presetId === 'creme_brulee') {
    // Custard cylinder with slightly domed top inside ramekin
    const geo = new THREE.CylinderGeometry(0.76, 0.72, 0.46, 48, 8, false);
    geo.translate(0, 0.26, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      if (vy > 0.42) {
        pos.setY(i, sampleSnackHeight(presetId, vx, vz));
      }
    }
    geo.computeVertexNormals();
    return geo;
  }

  // Sculpted 3D closed dome/pillow mesh from a high-res sphere deformed into each snack's 3D silhouette
  const geo = new THREE.SphereGeometry(1, 56, 42);
  const pos = geo.attributes.position;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i);
    const uy = pos.getY(i); // -1 (bottom) to +1 (top)
    const uz = pos.getZ(i);

    let x = ux;
    let z = uz;
    let y = uy;

    if (presetId === 'tanghulu') {
      // Plump strawberry: wide upper shoulders (-Z), tapering to rounded tip (+Z)
      const t = (uz + 1) * 0.5; // 0 at top (-Z), 1 at bottom (+Z)
      const widthScale =
        t < 0.34
          ? 0.48 + 0.32 * Math.sin((t / 0.34) * (Math.PI / 2))
          : 0.8 * Math.pow(Math.max(0.05, 1 - (t - 0.34) / 0.66), 0.58);
      x = ux * widthScale;
      z = uz * 0.8 + 0.04;
      const topH = sampleSnackHeight(presetId, x, z);
      const baseH = 0.05 + (1 - Math.sqrt(Math.max(0, 1 - ux * ux * 0.6))) * 0.08;
      y = uy >= 0 ? baseH + (topH - baseH) * (0.25 + 0.75 * uy) : baseH * (1 + uy * 0.65);
    } else if (presetId === 'pineapple_bun') {
      x = ux * 0.86;
      z = uz * 0.76 + 0.02;
      const topH = sampleSnackHeight(presetId, x, z);
      y = uy >= 0 ? 0.04 + (topH - 0.04) * (0.2 + 0.8 * uy) : 0.04 + uy * 0.04;
    } else if (presetId === 'choco_bar') {
      // Superellipse rounded-rectangle popsicle bar
      const sx = Math.sign(ux) * Math.pow(Math.abs(ux), 0.58) * 0.62;
      const sz = Math.sign(uz) * Math.pow(Math.abs(uz), 0.58) * 0.8 - 0.06;
      x = sx;
      z = sz;
      const topH = sampleSnackHeight(presetId, x, z);
      y = uy >= 0 ? 0.06 + (topH - 0.06) * (0.28 + 0.72 * uy) : 0.06 + uy * 0.05;
    } else if (presetId === 'fried_chicken') {
      // Organic drumstick: plump bulb at -ry, tapered thigh toward +ry, rotated diagonally
      const t = (uz + 1) * 0.5;
      const rad = 0.34 + 0.34 * Math.pow(Math.max(0, 1 - t), 0.72);
      const rx = ux * rad;
      const ry = uz * 0.74 - 0.04;
      const cos = Math.cos(-0.48);
      const sin = Math.sin(-0.48);
      x = rx * cos - ry * sin;
      z = rx * sin + ry * cos;
      const topH = sampleSnackHeight(presetId, x, z);
      y = uy >= 0 ? 0.06 + (topH - 0.06) * (0.25 + 0.75 * uy) : 0.06 + uy * 0.05;
    }

    pos.setXYZ(i, x, Math.max(0.01, y), z);
  }

  geo.computeVertexNormals();
  return geo;
}

/**
 * Builds distinct 3D accessory props per preset (calyx + bamboo skewer, wooden popsicle stick,
 * drumstick bone + pleated paper frill, fluted ceramic ramekin).
 */
function buildAccessoryProps(
  presetId: PresetId,
  textures: ProceduralTextures3D,
  disposables: { dispose: () => void }[],
): THREE.Group {
  const group = new THREE.Group();

  if (presetId === 'tanghulu') {
    // Bamboo skewer extending cleanly below the strawberry tip
    const wood = textures.getWoodStickTextures();
    const stickGeo = new THREE.CylinderGeometry(0.036, 0.032, 0.92, 16);
    const stickMat = new THREE.MeshStandardMaterial({
      map: wood.map,
      bumpMap: wood.bumpMap,
      bumpScale: 0.015,
      color: 0xe7c68c,
      roughness: 0.62,
    });
    const stick = new THREE.Mesh(stickGeo, stickMat);
    stick.rotation.x = Math.PI / 2;
    stick.position.set(0, 0.22, 1.04);
    stick.castShadow = true;
    stick.receiveShadow = true;
    group.add(stick);
    disposables.push(stickGeo, stickMat);

    // Sculpted 3D green calyx leaves crowning the top of the strawberry
    const leafMat = new THREE.MeshPhysicalMaterial({
      color: 0x3b8c3e,
      roughness: 0.42,
      clearcoat: 0.35,
      side: THREE.DoubleSide,
    });
    disposables.push(leafMat);

    const leafShape = new THREE.Shape();
    leafShape.moveTo(0, 0);
    leafShape.quadraticCurveTo(0.11, 0.14, 0, 0.34);
    leafShape.quadraticCurveTo(-0.11, 0.14, 0, 0);
    const leafGeo = new THREE.ExtrudeGeometry(leafShape, {
      depth: 0.018,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.008,
      bevelSegments: 2,
    });
    disposables.push(leafGeo);

    const leafCount = 7;
    for (let i = 0; i < leafCount; i++) {
      const a = (i / leafCount) * Math.PI * 2 + 0.25;
      const leaf = new THREE.Mesh(leafGeo, leafMat);
      leaf.position.set(0, 0.46, -0.72);
      leaf.rotation.order = 'YXZ';
      leaf.rotation.y = a;
      leaf.rotation.x = Math.PI * 0.42;
      leaf.scale.set(0.88, 0.92 + (i % 2) * 0.16, 1);
      leaf.castShadow = true;
      group.add(leaf);
    }

    // Small green stem nub
    const stemGeo = new THREE.CylinderGeometry(0.032, 0.045, 0.18, 12);
    const stem = new THREE.Mesh(stemGeo, leafMat);
    stem.rotation.x = -0.35;
    stem.position.set(0, 0.52, -0.78);
    stem.castShadow = true;
    group.add(stem);
    disposables.push(stemGeo);
  } else if (presetId === 'choco_bar') {
    // Rounded-tip wooden ice cream stick
    const wood = textures.getWoodStickTextures();
    const stickShape = new THREE.Shape();
    const sw = 0.11;
    const sh = 0.52;
    stickShape.moveTo(-sw, 0);
    stickShape.lineTo(sw, 0);
    stickShape.lineTo(sw, sh - sw);
    stickShape.absarc(0, sh - sw, sw, 0, Math.PI, false);
    stickShape.lineTo(-sw, 0);

    const stickGeo = new THREE.ExtrudeGeometry(stickShape, {
      depth: 0.045,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.012,
      bevelSegments: 3,
    });
    const stickMat = new THREE.MeshStandardMaterial({
      map: wood.map,
      bumpMap: wood.bumpMap,
      bumpScale: 0.018,
      color: 0xe3c08d,
      roughness: 0.68,
    });
    const stick = new THREE.Mesh(stickGeo, stickMat);
    stick.rotation.x = Math.PI / 2;
    stick.position.set(0, 0.16, 0.64);
    stick.castShadow = true;
    stick.receiveShadow = true;
    group.add(stick);
    disposables.push(stickGeo, stickMat);
  } else if (presetId === 'fried_chicken') {
    // Protruding ivory bone handle + twin knuckles + pleated white paper frill
    const boneGroup = new THREE.Group();
    boneGroup.rotation.y = 0.48;

    const boneMat = new THREE.MeshPhysicalMaterial({
      color: 0xf6eedf,
      roughness: 0.36,
      clearcoat: 0.2,
    });
    const shaftGeo = new THREE.CylinderGeometry(0.085, 0.105, 0.56, 16);
    const shaft = new THREE.Mesh(shaftGeo, boneMat);
    shaft.rotation.x = Math.PI / 2;
    shaft.position.set(0, 0.22, 0.72);
    shaft.castShadow = true;
    boneGroup.add(shaft);

    const knuckleGeo = new THREE.SphereGeometry(0.115, 16, 14);
    const kL = new THREE.Mesh(knuckleGeo, boneMat);
    kL.position.set(-0.075, 0.22, 0.98);
    kL.castShadow = true;
    const kR = new THREE.Mesh(knuckleGeo, boneMat);
    kR.position.set(0.075, 0.22, 0.98);
    kR.castShadow = true;
    boneGroup.add(kL, kR);

    // Pleated white paper frill cuff
    const frillMat = new THREE.MeshStandardMaterial({
      color: 0xfffdf8,
      roughness: 0.78,
      side: THREE.DoubleSide,
    });
    const frillGeo = new THREE.CylinderGeometry(0.19, 0.125, 0.24, 24, 1, true);
    const fPos = frillGeo.attributes.position;
    for (let i = 0; i < fPos.count; i++) {
      const fx = fPos.getX(i);
      const fy = fPos.getY(i);
      const fz = fPos.getZ(i);
      const angle = Math.atan2(fz, fx);
      const pleat = 1 + (fy > 0 ? Math.sin(angle * 12) * 0.14 : 0);
      fPos.setX(i, fx * pleat);
      fPos.setZ(i, fz * pleat);
    }
    frillGeo.computeVertexNormals();
    const frill = new THREE.Mesh(frillGeo, frillMat);
    frill.rotation.x = Math.PI / 2;
    frill.position.set(0, 0.22, 0.86);
    frill.castShadow = true;
    boneGroup.add(frill);

    group.add(boneGroup);
    disposables.push(boneMat, shaftGeo, knuckleGeo, frillMat, frillGeo);
  } else if (presetId === 'creme_brulee') {
    // Fluted white glazed porcelain 3D ceramic ramekin
    const ramekinMat = new THREE.MeshPhysicalMaterial({
      color: 0xfcf8f2,
      roughness: 0.16,
      metalness: 0.02,
      clearcoat: 0.92,
      clearcoatRoughness: 0.08,
    });

    // Outer fluted wall
    const wallGeo = new THREE.CylinderGeometry(0.9, 0.8, 0.56, 72, 6, true);
    const wPos = wallGeo.attributes.position;
    for (let i = 0; i < wPos.count; i++) {
      const wx = wPos.getX(i);
      const wy = wPos.getY(i);
      const wz = wPos.getZ(i);
      const angle = Math.atan2(wz, wx);
      // Smooth vertical porcelain fluting ribs
      const fluteMask = Math.abs(wy) < 0.23 ? 1 : 0.2;
      const flute = 1 + Math.sin(angle * 32) * 0.022 * fluteMask;
      wPos.setX(i, wx * flute);
      wPos.setZ(i, wz * flute);
    }
    wallGeo.computeVertexNormals();
    const wall = new THREE.Mesh(wallGeo, ramekinMat);
    wall.position.y = 0.28;
    wall.castShadow = true;
    wall.receiveShadow = true;
    group.add(wall);

    // Rolled porcelain top rim lip
    const rimGeo = new THREE.TorusGeometry(0.84, 0.072, 16, 64);
    const rim = new THREE.Mesh(rimGeo, ramekinMat);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.53;
    rim.castShadow = true;
    rim.receiveShadow = true;
    group.add(rim);

    // Ceramic base disk
    const baseGeo = new THREE.CylinderGeometry(0.8, 0.78, 0.08, 48);
    const base = new THREE.Mesh(baseGeo, ramekinMat);
    base.position.y = 0.04;
    base.castShadow = true;
    base.receiveShadow = true;
    group.add(base);

    disposables.push(ramekinMat, wallGeo, rimGeo, baseGeo);
  }

  return group;
}

/**
 * Builds the 3D soft-body filling mesh, collider, accessories, and PBR shell material
 * for a given snack preset.
 */
export function buildSnack3D(
  presetId: PresetId,
  textures: ProceduralTextures3D,
): BuiltSnack3D {
  const disposables: { dispose: () => void }[] = [];
  const group = new THREE.Group();
  const preset = getPresetById(presetId);

  const fillTex = textures.getFillingTextures(presetId);
  const shellTex = textures.getShellTextures(presetId);

  // Soft-body inner filling material (MeshPhysicalMaterial with clearcoat & sheen)
  const fillingMat = new THREE.MeshPhysicalMaterial({
    map: fillTex.map,
    bumpMap: fillTex.bumpMap,
    bumpScale:
      presetId === 'tanghulu'
        ? 0.032
        : presetId === 'pineapple_bun'
          ? 0.022
          : 0.016,
    roughness:
      presetId === 'tanghulu'
        ? 0.22
        : presetId === 'creme_brulee'
          ? 0.16
          : presetId === 'choco_bar'
            ? 0.34
            : 0.58,
    metalness: 0.0,
    clearcoat:
      presetId === 'tanghulu'
        ? 0.85
        : presetId === 'creme_brulee'
          ? 0.75
          : presetId === 'choco_bar'
            ? 0.35
            : 0.12,
    clearcoatRoughness: presetId === 'tanghulu' ? 0.12 : 0.24,
    sheen: presetId === 'pineapple_bun' || presetId === 'fried_chicken' ? 0.45 : 0.2,
    sheenRoughness: 0.65,
    sheenColor: new THREE.Color(preset.visual.fillingAccentColor),
  });
  disposables.push(fillingMat);

  const softGeo = buildSoftBodyGeometry(presetId);
  disposables.push(softGeo);

  const posAttr = softGeo.attributes.position as THREE.BufferAttribute;
  const normAttr = softGeo.attributes.normal as THREE.BufferAttribute;
  const softBodyRestPositions = new Float32Array(posAttr.array);
  const softBodyRestNormals = new Float32Array(normAttr.array);

  const softBodyMesh = new THREE.Mesh(softGeo, fillingMat);
  softBodyMesh.castShadow = true;
  softBodyMesh.receiveShadow = true;
  group.add(softBodyMesh);

  // Invisible raycast collider matching the rest silhouette (never jitters during deformation)
  const colliderGeo = softGeo.clone();
  const colliderMat = new THREE.MeshBasicMaterial({ visible: false });
  const colliderMesh = new THREE.Mesh(colliderGeo, colliderMat);
  group.add(colliderMesh);
  disposables.push(colliderGeo, colliderMat);

  // Distinct 3D accessory props
  const accessories = buildAccessoryProps(presetId, textures, disposables);
  group.add(accessories);

  // Crisp 3D Voronoi shell material
  const isGlassy = presetId === 'tanghulu' || presetId === 'creme_brulee';
  const shellMaterial = new THREE.MeshPhysicalMaterial({
    map: shellTex.map,
    bumpMap: shellTex.bumpMap,
    bumpScale:
      presetId === 'fried_chicken'
        ? 0.068
        : presetId === 'pineapple_bun'
          ? 0.048
          : presetId === 'choco_bar'
            ? 0.036
            : 0.018,
    roughness:
      presetId === 'tanghulu'
        ? 0.04
        : presetId === 'creme_brulee'
          ? 0.1
          : presetId === 'choco_bar'
            ? 0.26
            : presetId === 'pineapple_bun'
              ? 0.54
              : 0.62,
    metalness: 0.02,
    clearcoat: isGlassy ? 1.0 : presetId === 'choco_bar' ? 0.62 : 0.2,
    clearcoatRoughness: isGlassy ? 0.03 : 0.2,
    transparent: presetId === 'tanghulu',
    opacity: presetId === 'tanghulu' ? 0.38 : 1.0,
    side: THREE.DoubleSide,
  });
  disposables.push(shellMaterial);

  return {
    group,
    softBodyMesh,
    softBodyRestPositions,
    softBodyRestNormals,
    colliderMesh,
    shellMaterial,
    dispose: () => {
      for (const d of disposables) d.dispose();
    },
  };
}

/**
 * Builds a real 3D thick Voronoi shell shard geometry conforming to the snack's 3D
 * curvature, with top surface, offset inner bottom surface, and side-wall thickness.
 * Centered at the shard's 3D surface rest point so tilting & 3D tumbling rotate cleanly.
 */
export function buildThickVoronoiShardGeometry(
  presetId: PresetId,
  shard: ShellShard,
): { geometry: THREE.BufferGeometry; centerY: number } {
  const poly = shard.polygon;
  const n = poly.length;
  const thickness =
    presetId === 'tanghulu'
      ? 0.038
      : presetId === 'creme_brulee'
        ? 0.04
        : presetId === 'choco_bar'
          ? 0.052
          : presetId === 'pineapple_bun'
            ? 0.062
            : 0.068;

  const centerSurface = sampleSnackSurface(presetId, shard.cx, shard.cy);
  const centerY = centerSurface.height + thickness * 0.5;

  const topPts: THREE.Vector3[] = [];
  const botPts: THREE.Vector3[] = [];
  const uvs: [number, number][] = [];

  for (let i = 0; i < n; i++) {
    const vx = shard.cx + poly[i].x;
    const vz = shard.cy + poly[i].y;
    const s = sampleSnackSurface(presetId, vx, vz);
    const localX = vx - shard.cx;
    const localZ = vz - shard.cy;
    const baseH = s.height - centerY;

    topPts.push(
      new THREE.Vector3(
        localX + s.normal.x * thickness,
        baseH + s.normal.y * thickness + 0.008,
        localZ + s.normal.z * thickness,
      ),
    );
    botPts.push(
      new THREE.Vector3(localX, baseH + 0.006, localZ),
    );
    uvs.push([(vx + 1) * 0.5, (vz + 1) * 0.5]);
  }

  const positions: number[] = [];
  const uvArr: number[] = [];

  const pushTri = (
    a: THREE.Vector3,
    b: THREE.Vector3,
    c: THREE.Vector3,
    ua: [number, number],
    ub: [number, number],
    uc: [number, number],
  ) => {
    positions.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    uvArr.push(ua[0], ua[1], ub[0], ub[1], uc[0], uc[1]);
  };

  // Top & bottom fans from shard center
  const topCenter = new THREE.Vector3(
    centerSurface.normal.x * thickness,
    centerSurface.normal.y * thickness + 0.008 - thickness * 0.5,
    centerSurface.normal.z * thickness,
  );
  const botCenter = new THREE.Vector3(0, 0.006 - thickness * 0.5, 0);
  const centerUv: [number, number] = [(shard.cx + 1) * 0.5, (shard.cy + 1) * 0.5];

  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n;
    // Top face (counter-clockwise looking from +Y)
    pushTri(topCenter, topPts[next], topPts[i], centerUv, uvs[next], uvs[i]);
    // Bottom face (clockwise looking from +Y)
    pushTri(botCenter, botPts[i], botPts[next], centerUv, uvs[i], uvs[next]);
    // Side thickness wall (2 triangles)
    pushTri(topPts[i], topPts[next], botPts[next], uvs[i], uvs[next], uvs[next]);
    pushTri(topPts[i], botPts[next], botPts[i], uvs[i], uvs[next], uvs[i]);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvArr, 2));
  geometry.computeVertexNormals();

  return { geometry, centerY };
}
