import * as THREE from 'three';
import type { IRenderer } from '../../core/platform/interfaces';
import type { GameSnapshot, PresetId, ShellShard } from '../../core/types';
import { ProceduralTextures3D } from './ProceduralTextures3D';
import {
  buildSnack3D,
  buildThickVoronoiShardGeometry,
  sampleSnackSurface,
  type BuiltSnack3D,
} from './SnackMeshBuilder';

interface ShardRenderEntry {
  mesh: THREE.Mesh;
  geometry: THREE.BufferGeometry;
  restCenterX: number;
  restCenterY: number;
  restCenterZ: number;
  restNormal: THREE.Vector3;
}

export interface StageRaycaster {
  screenToLocal(
    clientX: number,
    clientY: number,
    rect: DOMRect,
  ): { x: number; y: number };
}

/**
 * High-craft Three.js 3D renderer for Crispitter:
 * - Studio softbox PMREM environment reflections + ACES Filmic tone mapping
 * - Cozy 3D ceramic & linen tray with real PCF soft contact shadows
 * - Volume-preserving 3D viscoelastic soft-body vertex deformation
 * - 3D thick Voronoi crisp shell shards with pre-crack outward tilt/lift & 3D rigid-body tumble
 * - InstancedMesh 3D micro-crumbs + 3D raycasting for press vs. tray sweep
 */
export class ThreeRenderer implements IRenderer, StageRaycaster {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly textures = new ProceduralTextures3D();

  private readonly trayGroup = new THREE.Group();
  private trayCeramicMat!: THREE.MeshPhysicalMaterial;
  private trayLinenMat!: THREE.MeshStandardMaterial;

  private readonly snackRoot = new THREE.Group();
  private readonly shardsGroup = new THREE.Group();
  private builtSnack: BuiltSnack3D | null = null;
  private shardEntries: ShardRenderEntry[] = [];
  private activePresetId: PresetId | null = null;
  private lastShardRevision = -1;

  // Instanced 3D micro-crumbs
  private readonly maxCrumbs = 240;
  private readonly crumbMesh: THREE.InstancedMesh;
  private readonly crumbGeo: THREE.BufferGeometry;
  private readonly crumbMat: THREE.MeshStandardMaterial;

  // Sweep trail shimmer ribbon on tray
  private readonly sweepDots: THREE.Mesh[] = [];
  private readonly sweepDotGeo: THREE.BufferGeometry;
  private readonly sweepDotMat: THREE.MeshBasicMaterial;

  // Camera framing state
  private cameraBasePos = new THREE.Vector3(0, 6.2, 3.35);
  private readonly cameraTarget = new THREE.Vector3(0, 0.14, 0.08);
  private trayHalfW = 1.48;
  private trayHalfH = 2.05;

  // Reusable math scratch objects (zero per-frame GC churn)
  private readonly raycaster = new THREE.Raycaster();
  private readonly rayPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  private readonly ndc = new THREE.Vector2();
  private readonly hitVec = new THREE.Vector3();
  private readonly tmpMatrix = new THREE.Matrix4();
  private readonly tmpPos = new THREE.Vector3();
  private readonly tmpQuat = new THREE.Quaternion();
  private readonly tmpEuler = new THREE.Euler();
  private readonly tmpScale = new THREE.Vector3();
  private readonly tmpAxis = new THREE.Vector3();
  private readonly tmpColor = new THREE.Color();
  private envRT: THREE.WebGLRenderTarget | null = null;
  private needsNormalReset = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#f4ebe0');

    this.camera = new THREE.PerspectiveCamera(32, 390 / 844, 0.1, 40);
    this.camera.position.copy(this.cameraBasePos);
    this.camera.lookAt(this.cameraTarget);

    this.buildStudioEnvironment();
    this.buildStudioLights();
    this.buildCeramicLinenTray();

    this.scene.add(this.trayGroup);
    this.scene.add(this.snackRoot);
    this.scene.add(this.shardsGroup);

    // Instanced 3D micro-crumbs
    this.crumbGeo = new THREE.DodecahedronGeometry(0.55, 0);
    this.crumbMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 0.45,
      metalness: 0.02,
    });
    this.crumbMesh = new THREE.InstancedMesh(
      this.crumbGeo,
      this.crumbMat,
      this.maxCrumbs,
    );
    this.crumbMesh.castShadow = true;
    this.crumbMesh.receiveShadow = true;
    this.crumbMesh.count = 0;
    this.scene.add(this.crumbMesh);

    // Subtle sweep trail dots on tray surface
    this.sweepDotGeo = new THREE.CircleGeometry(0.08, 16);
    this.sweepDotMat = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    for (let i = 0; i < 16; i++) {
      const dot = new THREE.Mesh(this.sweepDotGeo, this.sweepDotMat);
      dot.rotation.x = -Math.PI / 2;
      dot.position.y = 0.012;
      dot.visible = false;
      this.scene.add(dot);
      this.sweepDots.push(dot);
    }
  }

  private buildStudioEnvironment(): void {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#efe4d6');

    // Warm studio overhead softbox
    const topBox = new THREE.Mesh(
      new THREE.PlaneGeometry(8, 8),
      new THREE.MeshBasicMaterial({ color: 0xfffaf2, side: THREE.DoubleSide }),
    );
    topBox.position.set(0, 5.5, 0);
    topBox.rotation.x = Math.PI / 2;
    envScene.add(topBox);

    // Warm key softbox (left-front)
    const keyBox = new THREE.Mesh(
      new THREE.PlaneGeometry(5, 4),
      new THREE.MeshBasicMaterial({ color: 0xfff1dc, side: THREE.DoubleSide }),
    );
    keyBox.position.set(-4.5, 3.2, 2.5);
    keyBox.lookAt(0, 0, 0);
    envScene.add(keyBox);

    // Cool rim bounce (right-back)
    const rimBox = new THREE.Mesh(
      new THREE.PlaneGeometry(5, 4),
      new THREE.MeshBasicMaterial({ color: 0xeaf2ff, side: THREE.DoubleSide }),
    );
    rimBox.position.set(4.8, 2.8, -3.2);
    rimBox.lookAt(0, 0, 0);
    envScene.add(rimBox);

    this.envRT = pmrem.fromScene(envScene, 0.04);
    this.scene.environment = this.envRT.texture;
    pmrem.dispose();
  }

  private buildStudioLights(): void {
    // Soft warm studio hemisphere fill
    const hemi = new THREE.HemisphereLight(0xfff6e8, 0xcab296, 0.56);
    this.scene.add(hemi);

    // Main studio key light with real soft contact shadows
    const key = new THREE.DirectionalLight(0xfff4e4, 1.5);
    key.position.set(-2.9, 4.4, 2.3);
    key.castShadow = true;
    key.shadow.mapSize.width = 1024;
    key.shadow.mapSize.height = 1024;
    key.shadow.camera.near = 1.0;
    key.shadow.camera.far = 14.0;
    key.shadow.camera.left = -2.6;
    key.shadow.camera.right = 2.6;
    key.shadow.camera.top = 2.8;
    key.shadow.camera.bottom = -2.8;
    key.shadow.bias = -0.0005;
    key.shadow.radius = 3.5;
    this.scene.add(key);

    // Warm rim highlight from upper-right to carve glossy sugar/chocolate edges
    const rim = new THREE.DirectionalLight(0xffe6c7, 0.62);
    rim.position.set(3.2, 3.2, -2.8);
    this.scene.add(rim);
  }

  private buildCeramicLinenTray(): void {
    const linen = this.textures.getLinenTrayTextures();

    // Soft warm tabletop background beneath the tray
    const tableGeo = new THREE.PlaneGeometry(18, 18);
    const tableMat = new THREE.MeshStandardMaterial({
      map: linen.map,
      bumpMap: linen.bumpMap,
      bumpScale: 0.008,
      color: 0xd9c9b6,
      roughness: 0.92,
    });
    const table = new THREE.Mesh(tableGeo, tableMat);
    table.rotation.x = -Math.PI / 2;
    table.position.y = -0.085;
    table.receiveShadow = true;
    this.trayGroup.add(table);

    // Sculpted rounded-rectangle 3D ceramic platter
    const tw = 1.32;
    const th = 1.62;
    const tr = 0.34;
    const platterShape = new THREE.Shape();
    platterShape.moveTo(-tw + tr, -th);
    platterShape.lineTo(tw - tr, -th);
    platterShape.quadraticCurveTo(tw, -th, tw, -th + tr);
    platterShape.lineTo(tw, th - tr);
    platterShape.quadraticCurveTo(tw, th, tw - tr, th);
    platterShape.lineTo(-tw + tr, th);
    platterShape.quadraticCurveTo(-tw, th, -tw, th - tr);
    platterShape.lineTo(-tw, -th + tr);
    platterShape.quadraticCurveTo(-tw, -th, -tw + tr, -th);

    const platterGeo = new THREE.ExtrudeGeometry(platterShape, {
      depth: 0.06,
      bevelEnabled: true,
      bevelThickness: 0.032,
      bevelSize: 0.04,
      bevelSegments: 4,
    });
    platterGeo.rotateX(Math.PI / 2);

    this.trayCeramicMat = new THREE.MeshPhysicalMaterial({
      color: 0xfdf5ec,
      roughness: 0.24,
      metalness: 0.02,
      clearcoat: 0.72,
      clearcoatRoughness: 0.16,
    });
    const platter = new THREE.Mesh(platterGeo, this.trayCeramicMat);
    platter.position.y = -0.022;
    platter.receiveShadow = true;
    platter.castShadow = true;
    this.trayGroup.add(platter);

    // Recessed woven linen coaster inlay sitting flush on tray center (y = 0)
    const iw = tw - 0.14;
    const ih = th - 0.14;
    const ir = 0.24;
    const inlayShape = new THREE.Shape();
    inlayShape.moveTo(-iw + ir, -ih);
    inlayShape.lineTo(iw - ir, -ih);
    inlayShape.quadraticCurveTo(iw, -ih, iw, -ih + ir);
    inlayShape.lineTo(iw, ih - ir);
    inlayShape.quadraticCurveTo(iw, ih, iw - ir, ih);
    inlayShape.lineTo(-iw + ir, ih);
    inlayShape.quadraticCurveTo(-iw, ih, -iw, ih - ir);
    inlayShape.lineTo(-iw, -ih + ir);
    inlayShape.quadraticCurveTo(-iw, -ih, -iw + ir, -ih);

    const inlayGeo = new THREE.ShapeGeometry(inlayShape);
    inlayGeo.rotateX(-Math.PI / 2);
    this.trayLinenMat = new THREE.MeshStandardMaterial({
      map: linen.map,
      bumpMap: linen.bumpMap,
      bumpScale: 0.014,
      color: 0xefe3d4,
      roughness: 0.88,
    });
    const inlay = new THREE.Mesh(inlayGeo, this.trayLinenMat);
    inlay.position.y = 0.002;
    inlay.receiveShadow = true;
    this.trayGroup.add(inlay);
  }

  resize(width: number, height: number, dpr: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    const clampedDpr = Math.min(2, Math.max(1, dpr));

    this.renderer.setPixelRatio(clampedDpr);
    this.renderer.setSize(safeW, safeH, false);

    const aspect = safeW / safeH;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();

    // Adapt camera distance so the snack & ceramic tray are framed cleanly on both
    // mobile portrait (390x844) and desktop viewports
    const tanHalfFov = Math.tan(THREE.MathUtils.degToRad(this.camera.fov * 0.5));
    const desiredHalfW = 1.54;
    const desiredHalfH = 2.05;
    const distForH = desiredHalfH / tanHalfFov;
    const distForW = desiredHalfW / (tanHalfFov * Math.max(0.36, aspect));
    const dist = Math.max(distForH, distForW);

    // Studio elevated food-photography angle (~62 deg above tray)
    const elevRad = THREE.MathUtils.degToRad(62);
    this.cameraBasePos.set(
      0,
      this.cameraTarget.y + Math.sin(elevRad) * dist,
      this.cameraTarget.z + Math.cos(elevRad) * dist,
    );
    this.camera.position.copy(this.cameraBasePos);
    this.camera.lookAt(this.cameraTarget);

    this.trayHalfW = Math.max(1.38, desiredHalfW);
    this.trayHalfH = Math.max(1.75, desiredHalfH);
  }

  getTrayHalfBounds(): { halfWidth: number; halfHeight: number } {
    return {
      halfWidth: this.trayHalfW,
      halfHeight: this.trayHalfH,
    };
  }

  /**
   * 3D raycasting from screen coordinates:
   * - First hits the 3D snack collider mesh for accurate squeeze/press positioning.
   * - Falls back to the horizontal 3D tray plane (y = 0) for accurate tray sweeping.
   */
  screenToLocal(
    clientX: number,
    clientY: number,
    rect: DOMRect,
  ): { x: number; y: number } {
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.ndc.set(
      ((clientX - rect.left) / w) * 2 - 1,
      -((clientY - rect.top) / h) * 2 + 1,
    );

    this.raycaster.setFromCamera(this.ndc, this.camera);

    if (this.builtSnack) {
      const hits = this.raycaster.intersectObject(this.builtSnack.colliderMesh, false);
      if (hits.length > 0) {
        const pt = hits[0].point;
        return { x: pt.x, y: pt.z };
      }
    }

    if (this.raycaster.ray.intersectPlane(this.rayPlane, this.hitVec)) {
      return { x: this.hitVec.x, y: this.hitVec.z };
    }
    return { x: 0, y: 0 };
  }

  render(snapshot: GameSnapshot): void {
    const presetId = snapshot.preset.id;

    // Rebuild 3D snack when preset changes
    if (this.activePresetId !== presetId) {
      this.rebuildSnack(presetId);
      this.trayCeramicMat.color
        .set(snapshot.preset.visual.trayTint)
        .lerp(new THREE.Color('#e6d6c3'), 0.32);
      this.scene.background = new THREE.Color(snapshot.preset.visual.trayTint).lerp(
        new THREE.Color('#d8c7b3'),
        0.55,
      );
    }

    // Rebuild 3D Voronoi shard meshes when preset changes or shell is restored
    if (this.lastShardRevision !== snapshot.shardRevision) {
      this.rebuildShardMeshes(presetId, snapshot.shards);
      this.lastShardRevision = snapshot.shardRevision;
    }

    // 1. Volume-preserving 3D soft-body vertex deformation
    this.updateSoftBodyDeformation(snapshot);

    // 2. Update 3D Voronoi shell shards (surface ride + pre-crack tilt/lift + detached 3D tumble)
    this.updateShards(snapshot);

    // 3. Update InstancedMesh 3D micro-crumbs
    this.updateCrumbs(snapshot);

    // 4. Update subtle sweep trail feedback on tray
    this.updateSweepTrail(snapshot);

    // 5. Subtle studio camera micro-shake on crisp crack impulses
    const sx = snapshot.shakeOffset.x * 0.045;
    const sz = snapshot.shakeOffset.y * 0.045;
    this.camera.position.set(
      this.cameraBasePos.x + sx,
      this.cameraBasePos.y,
      this.cameraBasePos.z + sz,
    );
    this.camera.lookAt(this.cameraTarget.x + sx * 0.4, this.cameraTarget.y, this.cameraTarget.z + sz * 0.4);

    // Subtle recoat highlight pulse
    if (this.builtSnack) {
      const flash = snapshot.recoatFlash;
      this.builtSnack.shellMaterial.emissive.setRGB(
        flash * 0.22,
        flash * 0.18,
        flash * 0.1,
      );
    }

    this.renderer.render(this.scene, this.camera);
  }

  private rebuildSnack(presetId: PresetId): void {
    if (this.builtSnack) {
      this.snackRoot.remove(this.builtSnack.group);
      this.builtSnack.dispose();
      this.builtSnack = null;
    }
    this.activePresetId = presetId;
    this.builtSnack = buildSnack3D(presetId, this.textures);
    this.snackRoot.add(this.builtSnack.group);
    this.lastShardRevision = -1;
  }

  private rebuildShardMeshes(
    presetId: PresetId,
    shards: readonly ShellShard[],
  ): void {
    for (const entry of this.shardEntries) {
      this.shardsGroup.remove(entry.mesh);
      entry.geometry.dispose();
    }
    this.shardEntries = [];

    if (!this.builtSnack) return;
    const mat = this.builtSnack.shellMaterial;

    for (const sh of shards) {
      const { geometry, centerY } = buildThickVoronoiShardGeometry(presetId, sh);
      const surface = sampleSnackSurface(presetId, sh.cx, sh.cy);
      const mesh = new THREE.Mesh(geometry, mat);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.position.set(sh.cx, centerY, sh.cy);
      this.shardsGroup.add(mesh);

      this.shardEntries.push({
        mesh,
        geometry,
        restCenterX: sh.cx,
        restCenterY: centerY,
        restCenterZ: sh.cy,
        restNormal: surface.normal.clone(),
      });
    }
  }

  /**
   * Volume-preserving 3D viscoelastic soft-body vertex deformation:
   * - Hemispherical smooth inward dimple directly under each active finger indentation
   * - Lateral outward bulge ring around the indentation preserving apparent 3D volume
   * - High-damping viscoelastic rebound (silicone squishy feel, zero jitter)
   */
  private updateSoftBodyDeformation(snapshot: GameSnapshot): void {
    if (!this.builtSnack) return;
    const { softBodyMesh, softBodyRestPositions, softBodyRestNormals } = this.builtSnack;
    const posAttr = softBodyMesh.geometry.attributes.position as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    const deformers = snapshot.indentations;

    let anyActive = false;
    for (let d = 0; d < deformers.length; d++) {
      if (deformers[d].active && deformers[d].depth > 0.001) {
        anyActive = true;
        break;
      }
    }

    if (!anyActive) {
      if (this.needsNormalReset) {
        arr.set(softBodyRestPositions);
        posAttr.needsUpdate = true;
        const normAttr = softBodyMesh.geometry.attributes.normal as THREE.BufferAttribute;
        (normAttr.array as Float32Array).set(softBodyRestNormals);
        normAttr.needsUpdate = true;
        this.needsNormalReset = false;
      }
      return;
    }

    this.needsNormalReset = true;
    const isBrulee = snapshot.preset.id === 'creme_brulee';
    const vertCount = posAttr.count;

    for (let i = 0; i < vertCount; i++) {
      const i3 = i * 3;
      const rx = softBodyRestPositions[i3];
      const ry = softBodyRestPositions[i3 + 1];
      const rz = softBodyRestPositions[i3 + 2];

      let dxSum = 0;
      let dySum = 0;
      let dzSum = 0;

      // Only deform vertices above the tray base (keep bottom contact flush with tray)
      const heightWeight = Math.min(1, Math.max(0, (ry - 0.05) / 0.25));

      if (heightWeight > 0.001) {
        for (let d = 0; d < deformers.length; d++) {
          const def = deformers[d];
          if (!def.active || def.depth <= 0.001) continue;

          const vx = rx - def.x;
          const vz = rz - def.y;
          const dist = Math.hypot(vx, vz);
          const R = def.radius;

          if (dist < R * 1.75) {
            // Smooth hemispherical dimple under finger (dist < R)
            if (dist < R) {
              const u = dist / R;
              const dimple = Math.cos(u * Math.PI * 0.5);
              const dimpleSq = dimple * dimple;
              dySum -= def.depth * dimpleSq * heightWeight;
            }

            // Volume-preserving lateral outward bulge ring (peaks near u = 0.85)
            const uRing = dist / R;
            const ringGauss = Math.exp(-Math.pow((uRing - 0.88) / 0.45, 2));
            if (dist > 0.002 && !isBrulee) {
              const dirX = vx / dist;
              const dirZ = vz / dist;
              const lateralBulge = def.depth * def.bulgeStrength * ringGauss * heightWeight * 0.65;
              dxSum += dirX * lateralBulge;
              dzSum += dirZ * lateralBulge;
              dySum += def.depth * ringGauss * heightWeight * 0.14;
            } else if (isBrulee) {
              // Inside ceramic ramekin walls: custard gently rises around the finger dimple
              dySum += def.depth * ringGauss * heightWeight * 0.26;
            }
          }
        }
      }

      arr[i3] = rx + dxSum;
      arr[i3 + 1] = Math.max(0.02, ry + dySum);
      arr[i3 + 2] = rz + dzSum;
    }

    posAttr.needsUpdate = true;
    softBodyMesh.geometry.computeVertexNormals();
  }

  private updateShards(snapshot: GameSnapshot): void {
    const shards = snapshot.shards;
    const deformers = snapshot.indentations;
    const count = Math.min(shards.length, this.shardEntries.length);

    for (let i = 0; i < count; i++) {
      const sh = shards[i];
      const entry = this.shardEntries[i];
      const mesh = entry.mesh;

      if (!sh.active) {
        mesh.visible = false;
        continue;
      }
      mesh.visible = true;

      if (sh.state === 'detached') {
        // 3D rigid body tumbling, bouncing, and resting flat on the ceramic tray
        mesh.position.set(sh.x, sh.z + 0.022, sh.y);
        mesh.rotation.set(sh.rx, sh.rz, sh.ry);
      } else {
        // Riding on deformed 3D surface; pre-cracked shards lift & tilt outward along seams
        let dy = 0;
        for (let d = 0; d < deformers.length; d++) {
          const def = deformers[d];
          if (!def.active || def.depth <= 0.001) continue;
          const dist = Math.hypot(entry.restCenterX - def.x, entry.restCenterZ - def.y);
          if (dist < def.radius) {
            const c = Math.cos((dist / def.radius) * Math.PI * 0.5);
            dy -= def.depth * c * c * 0.72;
          }
        }

        const lift = sh.liftHeight;
        mesh.position.set(
          entry.restCenterX + entry.restNormal.x * lift,
          Math.max(0.03, entry.restCenterY + dy + entry.restNormal.y * lift),
          entry.restCenterZ + entry.restNormal.z * lift,
        );

        if (sh.tiltAngle > 0.001) {
          this.tmpAxis.set(sh.tiltAxisX, 0, sh.tiltAxisY).normalize();
          mesh.quaternion.setFromAxisAngle(this.tmpAxis, sh.tiltAngle);
        } else {
          mesh.quaternion.identity();
        }
      }
    }
  }

  private updateCrumbs(snapshot: GameSnapshot): void {
    let visibleIdx = 0;
    const crumbs = snapshot.crumbs;

    for (let i = 0; i < crumbs.length && visibleIdx < this.maxCrumbs; i++) {
      const p = crumbs[i];
      if (!p.active) continue;

      this.tmpPos.set(p.x, p.z + p.size * 0.35, p.y);
      this.tmpEuler.set(p.rx, p.angle, p.ry);
      this.tmpQuat.setFromEuler(this.tmpEuler);
      const s = p.size * 1.15;
      this.tmpScale.set(s, s * 0.55, s * 0.9);
      this.tmpMatrix.compose(this.tmpPos, this.tmpQuat, this.tmpScale);
      this.crumbMesh.setMatrixAt(visibleIdx, this.tmpMatrix);

      this.tmpColor.set(p.color);
      this.crumbMesh.setColorAt(visibleIdx, this.tmpColor);
      visibleIdx++;
    }

    this.crumbMesh.count = visibleIdx;
    this.crumbMesh.instanceMatrix.needsUpdate = true;
    if (this.crumbMesh.instanceColor) {
      this.crumbMesh.instanceColor.needsUpdate = true;
    }
  }

  private updateSweepTrail(snapshot: GameSnapshot): void {
    const trail = snapshot.sweepTrail;
    for (let i = 0; i < this.sweepDots.length; i++) {
      const dot = this.sweepDots[i];
      const pt = trail[trail.length - 1 - i];
      if (!pt || pt.life <= 0.05) {
        dot.visible = false;
        continue;
      }
      dot.visible = true;
      dot.position.set(pt.x, 0.012, pt.y);
      const scale = 0.55 + pt.life * 0.85;
      dot.scale.set(scale, scale, 1);
    }
  }

  dispose(): void {
    if (this.builtSnack) {
      this.snackRoot.remove(this.builtSnack.group);
      this.builtSnack.dispose();
      this.builtSnack = null;
    }
    for (const entry of this.shardEntries) {
      this.shardsGroup.remove(entry.mesh);
      entry.geometry.dispose();
    }
    this.shardEntries = [];
    this.crumbGeo.dispose();
    this.crumbMat.dispose();
    this.sweepDotGeo.dispose();
    this.sweepDotMat.dispose();
    this.textures.dispose();
    this.envRT?.dispose();
    this.renderer.dispose();
  }
}
