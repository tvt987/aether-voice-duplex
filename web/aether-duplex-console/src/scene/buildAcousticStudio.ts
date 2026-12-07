import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  DisposableRegistry,
  createAcousticFoamPbr,
  createArchitecturalWoodPbr,
  createBrushedMetalPbr,
  createOpticalBreadboardPbr,
  type PbrTextureStack,
} from '../graphics/proceduralPbrFoundry';
import { AtelierSoftboxPMREM, ObsidianLabPMREM } from '../graphics/proceduralPmrem';
import {
  createAcousticDuplexWaveMaterial,
  createBargeInCancellationPlaneMaterial,
  createCardioidPickupFieldMaterial,
  createJitterBufferCutawayMaterial,
  createMelBarGlassMaterial,
  createOpusPacketConduitMaterial,
} from '../graphics/duplexShaderLibrary';
import { applyWorldBoxUVs, createContactShadowTexture } from '../graphics/geometryUtils';
import type { Vec3Tuple } from '../graphics/spatialToolsOverlay';
import type { DuplexActivityPhaseId } from '../engines/duplexActivityDirector';
import { buildLivingDuplexActors } from './livingDuplexActors';

export type StudioLighting = 'walnut' | 'obsidian';
export type StudioCameraPreset = 'HERO' | 'IRIS' | 'MEL' | 'TOP' | 'CUTAWAY';
export type StudioPacketStatus = 'DELIVERED' | 'FEC_RECOVERED' | 'PLC_CONCEALED' | 'LATE_UNDERRUN';
export type StudioPickId = 'iris' | 'mic' | 'speaker' | 'buffer' | null;

export interface StudioSceneState {
  readonly lighting: StudioLighting;
  readonly mode: 'native_s2s' | 'cascaded';
  readonly fecEnabled: boolean;
  readonly aecHealthy: boolean;
  readonly fadeMs: number;
  readonly lossPct: number;
  readonly targetBufferMs: number;
  readonly packetStatuses: readonly StudioPacketStatus[];
  readonly cutaway: boolean;
  readonly activityPhase?: DuplexActivityPhaseId;
}

export interface CameraPose {
  readonly position: Vec3Tuple;
  readonly target: Vec3Tuple;
}

export const CAMERA_POSES: Readonly<Record<StudioCameraPreset, CameraPose>> = {
  HERO: { position: [0.35, 2.38, 7.65], target: [0.0, 1.5, 0.12] },
  IRIS: { position: [2.15, 1.95, 2.55], target: [0, 1.6, 0] },
  MEL: { position: [0.35, 1.45, 3.1], target: [0, 0.72, -0.7] },
  TOP: { position: [0.02, 9.4, 1.6], target: [0, 0.6, 0.2] },
  CUTAWAY: { position: [1.05, 1.7, 3.75], target: [0.05, 1.06, 2.2] },
};

export const STUDIO_HERO_ANCHOR = new THREE.Vector3(0, 1.62, 0);
export const STUDIO_HERO_RADIUS = 1.1;

export interface StudioCalloutAnchor {
  readonly id: 'mic' | 'speaker' | 'iris' | 'buffer';
  readonly position: Vec3Tuple;
}

export const STUDIO_CALLOUT_ANCHORS: readonly StudioCalloutAnchor[] = [
  { id: 'mic', position: [-2.72, 2.55, 0.25] },
  { id: 'speaker', position: [2.72, 2.55, 0.25] },
  { id: 'iris', position: [0, 2.82, 0] },
  { id: 'buffer', position: [-1.15, 1.36, 2.25] },
];

const PACKET_COLORS: Readonly<Record<StudioPacketStatus, string>> = {
  DELIVERED: '#34d399',
  FEC_RECOVERED: '#fbbf24',
  PLC_CONCEALED: '#a78bfa',
  LATE_UNDERRUN: '#f43f5e',
};

const LIGHTING_PROFILES = {
  walnut: {
    background: '#1c1612',
    fog: '#1c1612',
    hemiSky: '#ffe9cf',
    hemiGround: '#3b2a1d',
    hemiIntensity: 0.55,
    key: '#ffe0b3',
    keyIntensity: 2.5,
    rim: '#8fe3ff',
    rimIntensity: 0.65,
    exposure: 1.06,
    envIntensity: 1.0,
    led: '#ffe3bd',
  },
  obsidian: {
    background: '#060c18',
    fog: '#060c18',
    hemiSky: '#a8e4ff',
    hemiGround: '#142038',
    hemiIntensity: 0.52,
    key: '#c4e8ff',
    keyIntensity: 1.55,
    rim: '#2fd6ff',
    rimIntensity: 2.1,
    exposure: 1.02,
    envIntensity: 1.0,
    led: '#56dcff',
  },
} as const;

export interface AnechoicStudioCutaway {
  readonly showBackWall: boolean;
  readonly showLeftWall: boolean;
  readonly showRightWall: boolean;
  readonly showCeiling: boolean;
}

/**
 * Wave 22 Directional 360° Anechoic Studio Cutaway:
 * Peels away near-side walnut QRD diffuser walls, anechoic foam-wedge flank walls,
 * and overhead ceiling clouds + LED softboxes whenever the camera orbits behind,
 * beside, or above the duplex studio while keeping far-side architecture visible.
 */
export function computeAnechoicStudioCutaway(
  camX: number,
  camY: number,
  camZ: number,
): AnechoicStudioCutaway {
  return {
    showBackWall: camZ > -2.55,
    showLeftWall: camX > -4.65,
    showRightWall: camX < 4.65,
    showCeiling: camY < 4.45 && camZ > -2.85 && Math.abs(camX) < 5.2,
  };
}

export interface AcousticStudioController {
  readonly pickables: THREE.Object3D[];
  applyState(state: StudioSceneState): void;
  setActivityState(phase: DuplexActivityPhaseId, phaseElapsedSec: number): void;
  applyCameraCutaway(camX: number, camY: number, camZ: number): AnechoicStudioCutaway;
  triggerBargeIn(): void;
  pick(raycaster: THREE.Raycaster): StudioPickId;
  update(dt: number, elapsed: number): void;
  dispose(): void;
}

function tagHero(obj: THREE.Object3D): void {
  obj.traverse((child) => {
    child.userData.tvtHeroTarget = true;
  });
}

function shadowed<T extends THREE.Mesh>(mesh: T, cast: boolean, receive: boolean): T {
  mesh.castShadow = cast;
  mesh.receiveShadow = receive;
  return mesh;
}

function standardFromStack(
  stack: PbrTextureStack,
  params: THREE.MeshStandardMaterialParameters = {},
): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    map: stack.map,
    normalMap: stack.normalMap,
    roughnessMap: stack.roughnessMap,
    metalnessMap: stack.metalnessMap,
    // Rule 2: normalScale <= 0.28 across all stone, timber, and metal PBR stacks
    normalScale: new THREE.Vector2(0.24, 0.24),
    ...params,
  });
}

/** Large-diaphragm condenser body profile (continuous lofted lathe, Rule 1). */
function createCondenserBodyGeometry(): THREE.LatheGeometry {
  const pts = [
    [0.001, -0.5],
    [0.07, -0.5],
    [0.105, -0.46],
    [0.125, -0.38],
    [0.15, -0.22],
    [0.162, -0.02],
    [0.165, 0.1],
    [0.172, 0.13],
    [0.172, 0.15],
    [0.001, 0.15],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, 48);
  geo.computeVertexNormals();
  applyWorldBoxUVs(geo, 1.4);
  return geo;
}

function createCondenserGrilleGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [new THREE.Vector2(0.176, 0.15)];
  for (let i = 0; i <= 16; i++) {
    const a = (i / 16) * Math.PI * 0.5;
    pts.push(new THREE.Vector2(Math.max(0.001, Math.cos(a) * 0.178), 0.27 + Math.sin(a) * 0.178));
  }
  const geo = new THREE.LatheGeometry(pts, 48);
  geo.computeVertexNormals();
  applyWorldBoxUVs(geo, 2.2);
  return geo;
}

function createWooferConeGeometry(): THREE.LatheGeometry {
  const pts = [
    [0.05, 0.0],
    [0.08, 0.012],
    [0.12, 0.03],
    [0.16, 0.052],
    [0.19, 0.068],
    [0.205, 0.075],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const geo = new THREE.LatheGeometry(pts, 40);
  geo.computeVertexNormals();
  return geo;
}

function createCardioidLobeGeometry(scale: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 32; i++) {
    const theta = (i / 32) * Math.PI;
    const r = 0.5 * (1 + Math.cos(theta)) * scale;
    pts.push(new THREE.Vector2(Math.max(0.001, Math.sin(theta) * r), Math.cos(theta) * r));
  }
  return new THREE.LatheGeometry(pts, 32);
}

function createBeveledBarGeometry(): THREE.BufferGeometry {
  const w = 0.072;
  const r = 0.014;
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2 + r, -w / 2);
  shape.lineTo(w / 2 - r, -w / 2);
  shape.quadraticCurveTo(w / 2, -w / 2, w / 2, -w / 2 + r);
  shape.lineTo(w / 2, w / 2 - r);
  shape.quadraticCurveTo(w / 2, w / 2, w / 2 - r, w / 2);
  shape.lineTo(-w / 2 + r, w / 2);
  shape.quadraticCurveTo(-w / 2, w / 2, -w / 2, w / 2 - r);
  shape.lineTo(-w / 2, -w / 2 + r);
  shape.quadraticCurveTo(-w / 2, -w / 2, -w / 2 + r, -w / 2);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 1,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 1,
    curveSegments: 2,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeBoundingBox();
  const minY = geo.boundingBox ? geo.boundingBox.min.y : 0;
  geo.translate(0, -minY, 0);
  geo.computeBoundingBox();
  const h = geo.boundingBox ? geo.boundingBox.max.y : 1;
  geo.scale(1, 1 / Math.max(h, 1e-3), 1);
  geo.computeVertexNormals();
  applyWorldBoxUVs(geo, 1.2);
  return geo;
}

function createIrisBladeGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.absarc(0, 0, 0.36, -0.15, 0.62, false);
  shape.absarc(0.06, 0.12, 0.2, 0.9, -0.1, true);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.004,
    bevelSegments: 1,
    curveSegments: 8,
  });
  geo.rotateY(Math.PI / 2);
  geo.computeVertexNormals();
  applyWorldBoxUVs(geo, 1.5);
  return geo;
}

export function populateAcousticStudio(
  scene: THREE.Scene,
  renderer: THREE.WebGLRenderer,
  registry: DisposableRegistry,
): AcousticStudioController {
  const track = <T extends { dispose(): void }>(r: T): T => registry.track(r);

  // ---------------------------------------------------------------------------
  // IBL + PBR foundry (8 procedural stacks -> 29+ PBR textures)
  // ---------------------------------------------------------------------------
  const walnutPmrem = new AtelierSoftboxPMREM(renderer);
  const obsidianPmrem = new ObsidianLabPMREM(renderer);
  track(walnutPmrem);
  track(obsidianPmrem);

  const walnut = createArchitecturalWoodPbr({ preset: 'walnut-slat', planks: 2, repeatX: 0.5, repeatY: 3, seed: 612, registry });
  const oak = createArchitecturalWoodPbr({ preset: 'smoked-oak', planks: 8, repeatX: 3, repeatY: 2.4, seed: 618, registry });
  const gold = createBrushedMetalPbr({ preset: 'champagne-gold', seed: 331, registry });
  const titanium = createBrushedMetalPbr({ preset: 'brushed-titanium', seed: 337, registry });
  const obsidian = createBrushedMetalPbr({ preset: 'anodized-obsidian', seed: 341, repeatX: 2, repeatY: 1, registry });
  const bronze = createBrushedMetalPbr({ preset: 'fluted-bronze', seed: 347, flutedRibs: 24, registry });
  const breadboard = createOpticalBreadboardPbr({ holesPerTile: 10, repeatX: 6, repeatY: 1.2, registry });
  const foam = createAcousticFoamPbr({ repeatX: 1, repeatY: 1, registry });
  const contactTex = track(createContactShadowTexture(128));

  const matWalnut = track(standardFromStack(walnut, { roughness: 0.62, metalness: 0.02, color: '#c49a74' }));
  const matWalnutDark = track(standardFromStack(walnut, { roughness: 0.7, metalness: 0.0, color: '#6e5442' }));
  const matOak = track(standardFromStack(oak, { roughness: 0.58, metalness: 0.0, color: '#b48a68' }));
  const matGold = track(standardFromStack(gold, { roughness: 0.26, metalness: 0.95, color: '#f2d8a7' }));
  const matTitanium = track(standardFromStack(titanium, { roughness: 0.3, metalness: 0.9, color: '#d6dde6' }));
  const matObsidian = track(standardFromStack(obsidian, { roughness: 0.34, metalness: 0.82, color: '#9aa4b8' }));
  const matBronze = track(standardFromStack(bronze, { roughness: 0.3, metalness: 0.92, color: '#e2b98a' }));
  const matGrille = track(standardFromStack(breadboard, { roughness: 0.32, metalness: 0.88, color: '#e6ebf2' }));
  const matDeck = track(standardFromStack(breadboard, { roughness: 0.38, metalness: 0.8, color: '#c7d0dc' }));
  const matFoam = track(standardFromStack(foam, { roughness: 0.92, metalness: 0.0, color: '#8b7f76' }));
  const matElastic = track(new THREE.MeshStandardMaterial({ color: '#2b211b', roughness: 0.7, metalness: 0.05 }));
  const matLed = track(new THREE.MeshBasicMaterial({ color: LIGHTING_PROFILES.walnut.led, toneMapped: false }));
  const matContact = track(
    new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false, opacity: 0.95 }),
  );
  const matCore = track(
    new THREE.MeshStandardMaterial({ color: '#0f2a2a', emissive: '#3ee6c4', emissiveIntensity: 2.2, roughness: 0.2, metalness: 0.1 }),
  );
  const matPacket = track(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.28, metalness: 0.15, emissive: '#0b0b0b' }));

  const root = new THREE.Group();
  root.name = 'aether-acoustic-studio';
  scene.add(root);

  // ---------------------------------------------------------------------------
  // Lights (0 PointLights; Directional + Hemisphere + emissive accents)
  // ---------------------------------------------------------------------------
  const hemi = new THREE.HemisphereLight(LIGHTING_PROFILES.walnut.hemiSky, LIGHTING_PROFILES.walnut.hemiGround, 0.55);
  root.add(hemi);
  const key = new THREE.DirectionalLight(LIGHTING_PROFILES.walnut.key, 2.5);
  key.position.set(5.2, 8.6, 6.2);
  key.castShadow = true;
  const swTier = !renderer.shadowMap.autoUpdate;
  const shadowDim = swTier ? 512 : 1024;
  key.shadow.mapSize.set(shadowDim, shadowDim);
  key.shadow.camera.left = -6.5;
  key.shadow.camera.right = 6.5;
  key.shadow.camera.top = 6.5;
  key.shadow.camera.bottom = -6.5;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 26;
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.02;
  root.add(key);
  root.add(key.target);
  const rim = new THREE.DirectionalLight(LIGHTING_PROFILES.walnut.rim, 0.85);
  rim.position.set(-5.8, 5.4, 5.2);
  root.add(rim);

  scene.background = new THREE.Color(LIGHTING_PROFILES.walnut.background);
  scene.fog = new THREE.Fog(LIGHTING_PROFILES.walnut.fog, 15, 30);

  // ---------------------------------------------------------------------------
  // Architectural anechoic room split into 4 directional cutaway wings (Back / Left / Right / Ceiling)
  // ---------------------------------------------------------------------------
  const floorGeo = track(new THREE.PlaneGeometry(16, 13));
  floorGeo.rotateX(-Math.PI / 2);
  const floor = shadowed(new THREE.Mesh(floorGeo, matOak), false, true);
  floor.position.set(0, 0, 0.4);
  root.add(floor);

  const backWallGroup = new THREE.Group();
  backWallGroup.name = 'studio-back-qrd-wall-wing';
  const leftWallGroup = new THREE.Group();
  leftWallGroup.name = 'studio-left-foam-wall-wing';
  const rightWallGroup = new THREE.Group();
  rightWallGroup.name = 'studio-right-foam-wall-wing';
  const ceilingGroup = new THREE.Group();
  ceilingGroup.name = 'studio-ceiling-clouds-wing';
  root.add(backWallGroup, leftWallGroup, rightWallGroup, ceilingGroup);

  const backingGeo = track(new THREE.PlaneGeometry(16, 5.2));
  const backWall = shadowed(new THREE.Mesh(backingGeo, matWalnutDark), false, true);
  backWall.position.set(0, 2.6, -3.55);
  backWallGroup.add(backWall);

  // QRD (prime 7) quadratic-residue diffuser wells: 1 InstancedMesh inside backWallGroup
  const wellCount = 62;
  const wellGeo = track(new THREE.BoxGeometry(1, 1, 1));
  const wells = shadowed(new THREE.InstancedMesh(wellGeo, matWalnut, wellCount), false, true);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s3 = new THREE.Vector3();
  const p3 = new THREE.Vector3();
  for (let i = 0; i < wellCount; i++) {
    const depth = 0.06 + (((i * i) % 7) / 7) * 0.42;
    const x = -5.55 + i * 0.18;
    p3.set(x, 2.45, -3.55 + depth / 2);
    s3.set(0.165, 4.3, depth);
    m4.compose(p3, q.identity(), s3);
    wells.setMatrixAt(i, m4);
  }
  wells.instanceMatrix.needsUpdate = true;
  backWallGroup.add(wells);

  const frameGeo = track(
    mergeGeometries([
      new THREE.BoxGeometry(11.6, 0.22, 0.62).translate(0, 4.7, -3.25),
      new THREE.BoxGeometry(11.6, 0.3, 0.62).translate(0, 0.15, -3.25),
    ]) as THREE.BufferGeometry,
  );
  const frame = shadowed(new THREE.Mesh(frameGeo, matWalnutDark), false, true);
  backWallGroup.add(frame);

  // Side-wall anechoic foam wedges split cleanly into Left & Right directional cutaway wings
  const wedgeGeo = track(new THREE.ConeGeometry(0.2, 0.34, 4, 1));
  wedgeGeo.rotateY(Math.PI / 4);
  const wedgeRows = 11;
  const wedgeCols = 12;
  const wedgesPerSide = wedgeRows * wedgeCols;
  const leftWedges = shadowed(new THREE.InstancedMesh(wedgeGeo, matFoam, wedgesPerSide), false, true);
  const rightWedges = shadowed(new THREE.InstancedMesh(wedgeGeo, matFoam, wedgesPerSide), false, true);
  const zAxis = new THREE.Vector3(0, 0, 1);
  for (const side of [-1, 1] as const) {
    const targetInst = side < 0 ? leftWedges : rightWedges;
    let wi = 0;
    for (let r = 0; r < wedgeRows; r++) {
      for (let c = 0; c < wedgeCols; c++) {
        const z = -3.2 + c * 0.56;
        const y = 0.35 + r * 0.4;
        p3.set(side * 5.55, y, z);
        q.setFromAxisAngle(zAxis, side * Math.PI * 0.5);
        const tilt = (r + c) % 2 === 0 ? 1 : 0.86;
        s3.set(1.4, tilt, 1.4);
        m4.compose(p3, q, s3);
        targetInst.setMatrixAt(wi++, m4);
      }
    }
    targetInst.instanceMatrix.needsUpdate = true;
  }
  leftWallGroup.add(leftWedges);
  rightWallGroup.add(rightWedges);

  const leftSideBackGeo = track(new THREE.PlaneGeometry(7.2, 5.2).rotateY(Math.PI / 2).translate(-5.75, 2.6, -0.1));
  const rightSideBackGeo = track(new THREE.PlaneGeometry(7.2, 5.2).rotateY(-Math.PI / 2).translate(5.75, 2.6, -0.1));
  leftWallGroup.add(shadowed(new THREE.Mesh(leftSideBackGeo, matWalnutDark), false, true));
  rightWallGroup.add(shadowed(new THREE.Mesh(rightSideBackGeo, matWalnutDark), false, true));

  // Ceiling clouds + linear LED softbox strips in ceilingGroup; rear floor accent LED in backWallGroup
  const ceilingGeo = track(
    mergeGeometries([
      new THREE.BoxGeometry(3.4, 0.16, 2.2).translate(-3.6, 4.82, -0.6),
      new THREE.BoxGeometry(3.4, 0.16, 2.2).translate(0, 4.9, -0.6),
      new THREE.BoxGeometry(3.4, 0.16, 2.2).translate(3.6, 4.82, -0.6),
    ]) as THREE.BufferGeometry,
  );
  ceilingGroup.add(new THREE.Mesh(ceilingGeo, matWalnutDark));
  const ceilingLedGeo = track(
    mergeGeometries([
      new THREE.BoxGeometry(3.0, 0.03, 0.08).translate(-3.6, 4.72, 0.35),
      new THREE.BoxGeometry(3.0, 0.03, 0.08).translate(0, 4.8, 0.35),
      new THREE.BoxGeometry(3.0, 0.03, 0.08).translate(3.6, 4.72, 0.35),
    ]) as THREE.BufferGeometry,
  );
  ceilingGroup.add(new THREE.Mesh(ceilingLedGeo, matLed));

  const rearFloorLedGeo = track(new THREE.BoxGeometry(10.8, 0.04, 0.05).translate(0, 0.31, -3.0));
  backWallGroup.add(new THREE.Mesh(rearFloorLedGeo, matLed));

  // ---------------------------------------------------------------------------
  // Brushed-metal mixing console deck + NetEQ jitter-buffer cutaway capsule
  // ---------------------------------------------------------------------------
  const deckProfile = new THREE.Shape();
  deckProfile.moveTo(-0.5, 0);
  deckProfile.lineTo(0.42, 0);
  deckProfile.lineTo(0.42, 0.62);
  deckProfile.lineTo(-0.5, 0.82);
  deckProfile.lineTo(-0.5, 0);
  const deckBodyGeo = track(
    new THREE.ExtrudeGeometry(deckProfile, { depth: 4.5, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 1 }),
  );
  deckBodyGeo.rotateY(Math.PI / 2);
  deckBodyGeo.translate(-2.25, 0, 2.25);
  applyWorldBoxUVs(deckBodyGeo, 0.55);
  const deckBody = shadowed(new THREE.Mesh(deckBodyGeo, matWalnut), true, true);
  root.add(deckBody);

  const deckBolsterGeo = track(
    mergeGeometries([
      new THREE.BoxGeometry(4.56, 0.06, 0.09).translate(0, 0.63, 2.68),
      new THREE.BoxGeometry(4.56, 0.04, 0.05).translate(0, 0.24, 2.69),
    ]) as THREE.BufferGeometry,
  );
  root.add(shadowed(new THREE.Mesh(deckBolsterGeo, matBronze), false, true));

  const deckTopGeo = track(new THREE.BoxGeometry(4.5, 0.03, 0.92));
  const deckTop = shadowed(new THREE.Mesh(deckTopGeo, matDeck), false, true);
  deckTop.position.set(0, 0.745, 2.21);
  deckTop.rotation.x = Math.atan2(0.2, 0.92);
  root.add(deckTop);

  const faderGeo = track(new THREE.BoxGeometry(0.05, 0.035, 0.11));
  const faders = shadowed(new THREE.InstancedMesh(faderGeo, matGold, 28), false, false);
  for (let i = 0; i < 28; i++) {
    const x = -2.05 + i * 0.152;
    const zOff = 0.18 + Math.sin(i * 1.7) * 0.14;
    p3.set(x, 0.79 - zOff * 0.2, 2.4 + zOff * 0.35 - 0.18);
    q.setFromEuler(new THREE.Euler(Math.atan2(0.2, 0.92), 0, 0));
    m4.compose(p3, q, s3.set(1, 1, 1));
    faders.setMatrixAt(i, m4);
  }
  faders.instanceMatrix.needsUpdate = true;
  root.add(faders);

  const bufferLength = 3.5;
  const bufferCenter = new THREE.Vector3(0.05, 1.06, 2.2);
  const housingGeo = track(new THREE.CylinderGeometry(0.17, 0.17, bufferLength, 40, 1, true));
  housingGeo.rotateZ(Math.PI / 2);
  const housingMat = track(createJitterBufferCutawayMaterial());
  housingMat.uniforms.uCutZ.value = bufferCenter.z;
  const housing = new THREE.Mesh(housingGeo, housingMat);
  housing.position.copy(bufferCenter);
  housing.renderOrder = 4;
  root.add(housing);

  const cradleGeo = track(
    mergeGeometries([
      new THREE.TorusGeometry(0.18, 0.016, 10, 40).rotateY(Math.PI / 2).translate(-bufferLength / 2, 0, 0),
      new THREE.TorusGeometry(0.18, 0.016, 10, 40).rotateY(Math.PI / 2).translate(bufferLength / 2, 0, 0),
      new THREE.TorusGeometry(0.18, 0.012, 8, 40).rotateY(Math.PI / 2).translate(0, 0, 0),
      new THREE.CylinderGeometry(0.02, 0.03, 0.26, 12).translate(-bufferLength / 2 + 0.1, -0.24, 0),
      new THREE.CylinderGeometry(0.02, 0.03, 0.26, 12).translate(bufferLength / 2 - 0.1, -0.24, 0),
      new THREE.SphereGeometry(0.17, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(Math.PI / 2).translate(-bufferLength / 2, 0, 0),
      new THREE.SphereGeometry(0.17, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateZ(-Math.PI / 2).translate(bufferLength / 2, 0, 0),
    ]) as THREE.BufferGeometry,
  );
  const cradle = shadowed(new THREE.Mesh(cradleGeo, matBronze), true, false);
  cradle.position.copy(bufferCenter);
  root.add(cradle);

  const packetSlots = 40;
  const packetGeo = track(new THREE.BoxGeometry(0.062, 0.13, 0.13));
  const packets = new THREE.InstancedMesh(packetGeo, matPacket, packetSlots);
  packets.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(packetSlots * 3), 3);
  const packetBaseX: number[] = [];
  for (let i = 0; i < packetSlots; i++) {
    packetBaseX.push(bufferCenter.x - bufferLength / 2 + 0.16 + i * ((bufferLength - 0.32) / (packetSlots - 1)));
  }
  root.add(packets);

  const cursorGeo = track(new THREE.TorusGeometry(0.2, 0.012, 8, 36));
  cursorGeo.rotateY(Math.PI / 2);
  const cursor = new THREE.Mesh(cursorGeo, matLed);
  cursor.position.copy(bufferCenter);
  root.add(cursor);

  // ---------------------------------------------------------------------------
  // Suspended overhead condenser microphone on brass shock-mount (flanking left-rear)
  // ---------------------------------------------------------------------------
  const mic = new THREE.Group();
  mic.position.set(-4.45, 2.55, -1.4);
  mic.rotation.z = -0.08;
  root.add(mic);
  const micBody = shadowed(new THREE.Mesh(track(createCondenserBodyGeometry()), matTitanium), true, false);
  mic.add(micBody);
  const micGrille = shadowed(new THREE.Mesh(track(createCondenserGrilleGeometry()), matGrille), true, false);
  mic.add(micGrille);
  const badgeGeo = track(new THREE.TorusGeometry(0.174, 0.012, 10, 48));
  badgeGeo.rotateX(Math.PI / 2);
  const badge = new THREE.Mesh(badgeGeo, matGold);
  badge.position.y = 0.15;
  mic.add(badge);

  const mountParts: THREE.BufferGeometry[] = [];
  for (const yOff of [-0.3, 0.06]) {
    mountParts.push(new THREE.TorusGeometry(0.31, 0.017, 10, 56).rotateX(Math.PI / 2).translate(0, yOff, 0));
  }
  mountParts.push(new THREE.CylinderGeometry(0.014, 0.014, 0.36, 10).translate(0.31, -0.12, 0));
  mountParts.push(new THREE.CylinderGeometry(0.014, 0.014, 0.36, 10).translate(-0.31, -0.12, 0));
  const shockMount = shadowed(new THREE.Mesh(track(mergeGeometries(mountParts) as THREE.BufferGeometry), matBronze), true, false);
  mic.add(shockMount);

  const cordParts: THREE.BufferGeometry[] = [];
  const cordA = new THREE.Vector3();
  const cordB = new THREE.Vector3();
  for (const yOff of [-0.3, 0.06]) {
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI * 2 + Math.PI / 4;
      cordA.set(Math.cos(a) * 0.3, yOff, Math.sin(a) * 0.3);
      const a2 = a + Math.PI / 2.4;
      cordB.set(Math.cos(a2) * 0.158, yOff + (yOff < 0 ? 0.08 : -0.06), Math.sin(a2) * 0.158);
      const curve = new THREE.LineCurve3(cordA.clone(), cordB.clone());
      cordParts.push(new THREE.TubeGeometry(curve, 1, 0.006, 6, false));
    }
  }
  mic.add(new THREE.Mesh(track(mergeGeometries(cordParts) as THREE.BufferGeometry), matElastic));

  const boomCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.31, -0.12, 0),
    new THREE.Vector3(0.46, -0.1, 0),
    new THREE.Vector3(0.52, 0.32, 0),
    new THREE.Vector3(0.4, 0.92, -0.05),
    new THREE.Vector3(0.36, 2.72, -0.1),
  ]);
  const boomParts: THREE.BufferGeometry[] = [
    new THREE.TubeGeometry(boomCurve, 36, 0.022, 10, false),
    new THREE.CylinderGeometry(0.05, 0.05, 0.1, 16).translate(0.36, 2.72, -0.1),
    new THREE.CylinderGeometry(0.03, 0.03, 0.12, 12).rotateZ(Math.PI / 2).translate(0.42, -0.11, 0),
  ];
  const boom = shadowed(new THREE.Mesh(track(mergeGeometries(boomParts) as THREE.BufferGeometry), matObsidian), true, false);
  mic.add(boom);

  const lobeMat = track(createCardioidPickupFieldMaterial('#38e4ff'));
  const lobe = new THREE.Mesh(track(createCardioidLobeGeometry(0.58)), lobeMat);
  lobe.rotation.set(Math.PI / 2, 0, -0.55);
  lobe.position.set(0.05, 0.22, 0.02);
  lobe.renderOrder = 5;
  mic.add(lobe);

  // ---------------------------------------------------------------------------
  // Agent-TTS studio monitor (walnut cabinet, champagne woofer) flanking right-rear
  // ---------------------------------------------------------------------------
  const speaker = new THREE.Group();
  speaker.position.set(4.15, 0, -0.88);
  speaker.rotation.y = -0.85;
  root.add(speaker);
  const standGeo = track(
    mergeGeometries([
      new THREE.CylinderGeometry(0.05, 0.06, 1.12, 20).translate(0, 0.56 + 0.04, 0),
      new THREE.CylinderGeometry(0.3, 0.32, 0.04, 36).translate(0, 0.02, 0),
      new THREE.BoxGeometry(0.46, 0.03, 0.42).translate(0, 1.16, 0),
    ]) as THREE.BufferGeometry,
  );
  speaker.add(shadowed(new THREE.Mesh(standGeo, matObsidian), true, true));
  const cabShape = new THREE.Shape();
  const cw = 0.31;
  const ch = 0.48;
  const cr = 0.05;
  cabShape.moveTo(-cw + cr, -ch);
  cabShape.lineTo(cw - cr, -ch);
  cabShape.quadraticCurveTo(cw, -ch, cw, -ch + cr);
  cabShape.lineTo(cw, ch - cr);
  cabShape.quadraticCurveTo(cw, ch, cw - cr, ch);
  cabShape.lineTo(-cw + cr, ch);
  cabShape.quadraticCurveTo(-cw, ch, -cw, ch - cr);
  cabShape.lineTo(-cw, -ch + cr);
  cabShape.quadraticCurveTo(-cw, -ch, -cw + cr, -ch);
  const cabGeo = track(
    new THREE.ExtrudeGeometry(cabShape, { depth: 0.46, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 2, curveSegments: 5 }),
  );
  cabGeo.translate(0, 0, -0.23);
  applyWorldBoxUVs(cabGeo, 0.7);
  const cabinet = shadowed(new THREE.Mesh(cabGeo, matWalnut), true, true);
  cabinet.position.y = 1.66;
  speaker.add(cabinet);
  const baffle = new THREE.Mesh(track(new THREE.BoxGeometry(0.56, 0.9, 0.012)), matObsidian);
  baffle.position.set(0, 1.66, 0.256);
  speaker.add(baffle);
  const cone = new THREE.Mesh(track(createWooferConeGeometry()), matFoam);
  cone.rotation.x = Math.PI / 2;
  cone.position.set(0, 1.5, 0.27);
  speaker.add(cone);
  const surround = new THREE.Mesh(track(new THREE.TorusGeometry(0.21, 0.018, 10, 48)), matGold);
  surround.position.set(0, 1.5, 0.33);
  speaker.add(surround);
  const dustCap = new THREE.Mesh(track(new THREE.SphereGeometry(0.055, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2)), matGold);
  dustCap.rotation.x = Math.PI / 2;
  dustCap.position.set(0, 1.5, 0.27);
  speaker.add(dustCap);
  const tweeterGeo = track(
    mergeGeometries([
      new THREE.TorusGeometry(0.075, 0.014, 8, 36),
      new THREE.SphereGeometry(0.04, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2).rotateX(Math.PI / 2),
    ]) as THREE.BufferGeometry,
  );
  const tweeter = new THREE.Mesh(tweeterGeo, matGold);
  tweeter.position.set(0, 1.92, 0.27);
  speaker.add(tweeter);

  // ---------------------------------------------------------------------------
  // Gimbaled 50 ms Silero-VAD & AEC ERLE core iris + cancellation plane (HERO)
  // ---------------------------------------------------------------------------
  const iris = new THREE.Group();
  iris.position.copy(STUDIO_HERO_ANCHOR);
  root.add(iris);

  const plinthGeo = track(
    mergeGeometries([
      new THREE.CylinderGeometry(0.86, 0.92, 0.16, 48).translate(0, 0.08, 0),
      new THREE.CylinderGeometry(0.62, 0.7, 0.1, 48).translate(0, 0.21, 0),
    ]) as THREE.BufferGeometry,
  );
  const plinth = shadowed(new THREE.Mesh(plinthGeo, matWalnut), true, true);
  root.add(plinth);
  const trimGeo = track(new THREE.TorusGeometry(0.885, 0.018, 8, 72));
  trimGeo.rotateX(Math.PI / 2);
  const trim = new THREE.Mesh(trimGeo, matBronze);
  trim.position.y = 0.16;
  root.add(trim);

  const forkCurve = new THREE.CatmullRomCurve3(
    Array.from({ length: 17 }, (_, i) => {
      const a = Math.PI + (i / 16) * Math.PI;
      return new THREE.Vector3(0, Math.sin(a) * 1.16, Math.cos(a) * 1.16);
    }),
  );
  const forkGeo = track(
    mergeGeometries([
      new THREE.TubeGeometry(forkCurve, 48, 0.034, 10, false),
      new THREE.CylinderGeometry(0.055, 0.075, 0.36, 20).translate(0, -1.16 - 0.14, 0),
      new THREE.CylinderGeometry(0.05, 0.05, 0.1, 16).rotateX(Math.PI / 2).translate(0, 0, 1.12),
      new THREE.CylinderGeometry(0.05, 0.05, 0.1, 16).rotateX(Math.PI / 2).translate(0, 0, -1.12),
    ]) as THREE.BufferGeometry,
  );
  const fork = shadowed(new THREE.Mesh(forkGeo, matObsidian), true, false);
  iris.add(fork);

  const outerPivot = new THREE.Group();
  iris.add(outerPivot);
  const ringOuterGeo = track(new THREE.TorusGeometry(1.04, 0.05, 12, 72));
  ringOuterGeo.rotateY(Math.PI / 2);
  const ringOuter = shadowed(new THREE.Mesh(ringOuterGeo, matGold), true, false);
  outerPivot.add(ringOuter);
  const middlePivot = new THREE.Group();
  outerPivot.add(middlePivot);
  const ringMiddleGeo = track(new THREE.TorusGeometry(0.87, 0.04, 12, 72));
  ringMiddleGeo.rotateY(Math.PI / 2);
  const ringMiddle = shadowed(new THREE.Mesh(ringMiddleGeo, matTitanium), true, false);
  middlePivot.add(ringMiddle);
  const innerPivot = new THREE.Group();
  middlePivot.add(innerPivot);
  const ringInnerGeo = track(new THREE.TorusGeometry(0.71, 0.034, 12, 72));
  ringInnerGeo.rotateY(Math.PI / 2);
  const ringInner = shadowed(new THREE.Mesh(ringInnerGeo, matGold), true, false);
  innerPivot.add(ringInner);

  const bladeGeo = track(createIrisBladeGeometry());
  const bladeCount = 10;
  const blades = new THREE.InstancedMesh(bladeGeo, matObsidian, bladeCount);
  innerPivot.add(blades);

  const planeMat = track(createBargeInCancellationPlaneMaterial());
  const plane = new THREE.Mesh(track(new THREE.CircleGeometry(0.69, 64)), planeMat);
  plane.rotation.y = Math.PI / 2;
  plane.renderOrder = 3;
  innerPivot.add(plane);

  const core = new THREE.Mesh(track(new THREE.SphereGeometry(0.15, 28, 20)), matCore);
  iris.add(core);
  const haloMat = track(createCardioidPickupFieldMaterial('#7ff3dc'));
  const halo = new THREE.Mesh(track(new THREE.SphereGeometry(0.4, 24, 16)), haloMat);
  halo.renderOrder = 6;
  iris.add(halo);
  tagHero(iris);

  // ---------------------------------------------------------------------------
  // Dual counter-propagating AcousticDuplexWaveGLSL ribbons
  // Golden Caller Uplink (L->R) & Crisp Cyan AI-Response Downlink (R->L)
  // ---------------------------------------------------------------------------
  const uplinkX0 = -2.16;
  const uplinkX1 = 2.16;
  const downX0 = -2.16;
  const downX1 = 2.16;
  const ribbonGeoUp = track(new THREE.PlaneGeometry(uplinkX1 - uplinkX0, 0.3, 120, 4));
  ribbonGeoUp.rotateX(-Math.PI / 2);
  ribbonGeoUp.translate((uplinkX0 + uplinkX1) / 2, 0, 0);
  const uplinkMat = track(
    createAcousticDuplexWaveMaterial({ color: '#f6be4f', colorHot: '#fff3c4', dir: 1, x0: uplinkX0, x1: uplinkX1, isDownlink: false, amp: 0.2 }),
  );
  const uplink = new THREE.Mesh(ribbonGeoUp, uplinkMat);
  uplink.position.set(0, 1.72, 0.22);
  uplink.renderOrder = 7;
  root.add(uplink);

  const ribbonGeoDown = track(new THREE.PlaneGeometry(downX1 - downX0, 0.3, 120, 4));
  ribbonGeoDown.rotateX(-Math.PI / 2);
  ribbonGeoDown.translate((downX0 + downX1) / 2, 0, 0);
  const downlinkMat = track(
    createAcousticDuplexWaveMaterial({ color: '#28dcff', colorHot: '#d4fbff', dir: -1, x0: downX0, x1: downX1, isDownlink: true, amp: 0.22 }),
  );
  downlinkMat.uniforms.uX0.value = downX1;
  downlinkMat.uniforms.uX1.value = downX0;
  const downlink = new THREE.Mesh(ribbonGeoDown, downlinkMat);
  downlink.position.set(0, 1.54, -0.14);
  downlink.renderOrder = 7;
  root.add(downlink);

  // ---------------------------------------------------------------------------
  // Opus RTP packet conduits (caller booth mic -> jitter buffer -> AI booth)
  // ---------------------------------------------------------------------------
  const conduitIn = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-2.22, 1.18, 0.42),
    new THREE.Vector3(-2.28, 1.02, 1.25),
    new THREE.Vector3(-2.05, 1.06, 2.08),
    new THREE.Vector3(bufferCenter.x - bufferLength / 2 - 0.05, bufferCenter.y, bufferCenter.z),
  ]);
  const conduitOut = new THREE.CatmullRomCurve3([
    new THREE.Vector3(bufferCenter.x + bufferLength / 2 + 0.05, bufferCenter.y, bufferCenter.z),
    new THREE.Vector3(2.12, 1.06, 2.02),
    new THREE.Vector3(2.32, 1.02, 1.22),
    new THREE.Vector3(2.22, 1.18, 0.42),
  ]);
  const conduitMat = track(createOpusPacketConduitMaterial());
  const conduitGeo = track(
    mergeGeometries([
      new THREE.TubeGeometry(conduitIn, 48, 0.032, 6, false),
      new THREE.TubeGeometry(conduitOut, 48, 0.032, 6, false),
    ]) as THREE.BufferGeometry,
  );
  const conduit = new THREE.Mesh(conduitGeo, conduitMat);
  conduit.renderOrder = 2;
  root.add(conduit);

  // ---------------------------------------------------------------------------
  // Wave 18 Living World: Human Caller Booth, AI Voice Host Holographic Booth,
  // Dual Desk Condenser Mics, Traveling Wave Rings, Barge-In Shield & AEC Halos
  // ---------------------------------------------------------------------------
  const livingActors = buildLivingDuplexActors(
    root,
    {
      walnut: matWalnut,
      walnutDark: matWalnutDark,
      titanium: matTitanium,
      obsidian: matObsidian,
      gold: matGold,
      bronze: matBronze,
      grille: matGrille,
    },
    registry,
  );

  // ---------------------------------------------------------------------------
  // 1 InstancedMesh beveled glass-and-brass Mel-frequency spectrum bars
  // ---------------------------------------------------------------------------
  const melPerBank = 24;
  const melGeo = track(createBeveledBarGeometry());
  const melMat = track(createMelBarGlassMaterial(gold));
  const mel = new THREE.InstancedMesh(melGeo, melMat, melPerBank * 2);
  mel.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(melPerBank * 2 * 3), 3);
  const melPos: Array<{ x: number; z: number }> = [];
  for (let b = 0; b < 2; b++) {
    for (let i = 0; i < melPerBank; i++) {
      const tNorm = i / (melPerBank - 1);
      const x = b === 0 ? -2.28 + tNorm * 1.25 : 1.03 + tNorm * 1.25;
      const z = -1.18 + Math.sin(tNorm * Math.PI) * 0.14;
      melPos.push({ x, z });
    }
  }
  root.add(mel);
  const melBaseGeo = track(
    mergeGeometries([
      new THREE.BoxGeometry(1.48, 0.18, 0.42).translate(-1.655, 0.09, -1.12),
      new THREE.BoxGeometry(1.48, 0.18, 0.42).translate(1.655, 0.09, -1.12),
    ]) as THREE.BufferGeometry,
  );
  root.add(shadowed(new THREE.Mesh(melBaseGeo, matBronze), true, true));

  // Contact shadows (Rule 4 grounding, merged into 1 draw call)
  const contactsSpec: Array<[number, number, number, number, number]> = [
    [0, 0.004, 0, 2.6, 2.6],
    [-2.72, 0.004, 0.25, 2.25, 2.25],
    [2.72, 0.004, 0.25, 2.25, 2.25],
    [4.15, 0.004, -0.88, 1.0, 1.0],
    [0.05, 0.004, 2.35, 5.4, 1.95],
    [-1.72, 0.004, -0.88, 1.7, 1.7],
    [1.72, 0.004, -0.88, 1.7, 1.7],
  ];
  const contactMerged = track(
    mergeGeometries(
      contactsSpec.map(([x, y, z, sx, sz]) => {
        const g = new THREE.PlaneGeometry(sx, sz);
        g.rotateX(-Math.PI / 2);
        g.translate(x, y, z);
        return g;
      }),
    ) as THREE.BufferGeometry,
  );
  root.add(new THREE.Mesh(contactMerged, matContact));

  // ---------------------------------------------------------------------------
  // State, animation & picking
  // ---------------------------------------------------------------------------
  let lighting: StudioLighting = 'walnut';
  let mode: 'native_s2s' | 'cascaded' = 'native_s2s';
  let cutawayTarget = 0;
  let bargeAge = 99;
  let fadeMs = 80;
  let aecHealthy = true;
  let targetBufferMs = 60;
  let lossPct = 1;
  let fecEnabled = true;
  let cascadeReach = 1;
  let cascadeReachTarget = 1;
  let activityPhase: DuplexActivityPhaseId = 'human_speaks';
  let activityPhaseElapsedSec = 0;
  const tmpColor = new THREE.Color();

  const applyLighting = (next: StudioLighting): void => {
    lighting = next;
    const prof = LIGHTING_PROFILES[next];
    (next === 'walnut' ? walnutPmrem : obsidianPmrem).applyToScene(scene, prof.envIntensity);
    (scene.background as THREE.Color).set(prof.background);
    (scene.fog as THREE.Fog).color.set(prof.fog);
    hemi.color.set(prof.hemiSky);
    hemi.groundColor.set(prof.hemiGround);
    hemi.intensity = prof.hemiIntensity;
    key.color.set(prof.key);
    key.intensity = prof.keyIntensity;
    rim.color.set(prof.rim);
    rim.intensity = prof.rimIntensity;
    renderer.toneMappingExposure = prof.exposure;
    matLed.color.set(prof.led);
    matWalnutDark.color.set(next === 'walnut' ? '#6e5442' : '#3a4a63');
    matWalnutDark.emissive.set(next === 'walnut' ? '#000000' : '#121e33');
    matWalnutDark.emissiveIntensity = next === 'walnut' ? 0 : 0.28;
    matWalnut.color.set(next === 'walnut' ? '#c49a74' : '#657a99');
    matWalnut.emissive.set(next === 'walnut' ? '#000000' : '#16253e');
    matWalnut.emissiveIntensity = next === 'walnut' ? 0 : 0.24;
    matOak.color.set(next === 'walnut' ? '#b48a68' : '#43516a');
    matFoam.color.set(next === 'walnut' ? '#8b7f76' : '#53627a');
    renderer.shadowMap.needsUpdate = true;
  };
  applyLighting('walnut');

  const writePackets = (statuses: readonly StudioPacketStatus[]): void => {
    for (let i = 0; i < packetSlots; i++) {
      const st = statuses[i] ?? 'DELIVERED';
      tmpColor.set(PACKET_COLORS[st]);
      packets.setColorAt(i, tmpColor);
    }
    if (packets.instanceColor) packets.instanceColor.needsUpdate = true;
  };
  writePackets([]);

  const applyState = (state: StudioSceneState): void => {
    if (state.lighting !== lighting) applyLighting(state.lighting);
    mode = state.mode;
    fadeMs = state.fadeMs;
    aecHealthy = state.aecHealthy;
    targetBufferMs = state.targetBufferMs;
    lossPct = state.lossPct;
    fecEnabled = state.fecEnabled;
    cutawayTarget = state.cutaway ? 1 : 0;
    if (state.activityPhase) {
      activityPhase = state.activityPhase;
    }
    cascadeReachTarget = mode === 'cascaded' ? 0.42 : 1;
    downlinkMat.uniforms.uFadeMs.value = fadeMs;
    planeMat.uniforms.uHealthy.value = aecHealthy ? 1 : 0;
    conduitMat.uniforms.uLoss.value = Math.min(0.45, Math.max(0.02, lossPct / 12));
    conduitMat.uniforms.uFec.value = fecEnabled ? 1 : 0;
    housingMat.uniforms.uCut.value = state.cutaway ? 1 : 0;
    downlinkMat.uniforms.uColor.value.set(mode === 'cascaded' ? '#26a9e0' : '#28dcff');
    uplinkMat.uniforms.uSpeed.value = mode === 'cascaded' ? 1.4 : 2.5;
    downlinkMat.uniforms.uSpeed.value = mode === 'cascaded' ? 1.4 : 2.5;
    matCore.emissive.set(aecHealthy ? '#3ee6c4' : '#ff5a4e');
    writePackets(state.packetStatuses);
  };

  const setActivityState = (phase: DuplexActivityPhaseId, phaseElapsedSec: number): void => {
    activityPhase = phase;
    activityPhaseElapsedSec = phaseElapsedSec;
  };

  const applyCameraCutaway = (camX: number, camY: number, camZ: number): AnechoicStudioCutaway => {
    const cut = computeAnechoicStudioCutaway(camX, camY, camZ);
    backWallGroup.visible = cut.showBackWall;
    leftWallGroup.visible = cut.showLeftWall;
    rightWallGroup.visible = cut.showRightWall;
    ceilingGroup.visible = cut.showCeiling;
    return cut;
  };

  const triggerBargeIn = (): void => {
    bargeAge = 0;
  };

  const callerPickSet = new Set<THREE.Object3D>([micBody, micGrille, ...livingActors.callerPickables]);
  const aiPickSet = new Set<THREE.Object3D>([cabinet, ...livingActors.aiPickables]);
  const pickables: THREE.Object3D[] = [
    core,
    halo,
    ringInner,
    ringMiddle,
    ringOuter,
    plane,
    micBody,
    micGrille,
    cabinet,
    housing,
    packets,
    ...livingActors.callerPickables,
    ...livingActors.aiPickables,
  ];
  const pick = (raycaster: THREE.Raycaster): StudioPickId => {
    const hits = raycaster.intersectObjects(pickables, false);
    for (const h of hits) {
      const o = h.object;
      if (callerPickSet.has(o)) return 'mic';
      if (aiPickSet.has(o)) return 'speaker';
      if (o === housing || o === packets) return 'buffer';
      return 'iris';
    }
    return null;
  };

  const bladeEuler = new THREE.Euler();
  const update = (dt: number, elapsed: number): void => {
    bargeAge += dt;
    cascadeReach += (cascadeReachTarget - cascadeReach) * (1 - Math.exp(-4 * dt));

    const choreo = livingActors.update(dt, elapsed, activityPhase, activityPhaseElapsedSec, aecHealthy);

    const pulseT = bargeAge / 0.6;
    const bargePhaseActive = activityPhase === 'barge_in';
    const syntheticPulseT = bargePhaseActive ? (activityPhaseElapsedSec % 1.85) / 0.6 : 9;
    const activePulseT = Math.min(pulseT, syntheticPulseT);
    uplinkMat.uniforms.uPulseX.value = activePulseT <= 1.25 ? uplinkX0 + 0.25 + activePulseT * (0 - uplinkX0 - 0.25) : -99;
    uplinkMat.uniforms.uPulseAmp.value = activePulseT <= 1.25 ? 1.55 : 0;

    const sinceTrip = bargeAge - 0.6;
    const impulseBargeMix = sinceTrip < 0 ? 0 : sinceTrip < 3.4 ? Math.min(1, sinceTrip / 0.12) : Math.max(0, 1 - (sinceTrip - 3.4) / 1.4);
    const bargeMix = Math.max(impulseBargeMix, choreo.aiStreamCutMix);
    downlinkMat.uniforms.uBarge.value = bargeMix;

    const impulseFlash = sinceTrip < 0 ? 0 : Math.exp(-sinceTrip * 2.2);
    const flash = Math.max(impulseFlash, choreo.bargeShieldPulse * 0.85);
    planeMat.uniforms.uFlash.value = flash;
    planeMat.uniforms.uVadOpen.value = 0.45 + 0.55 * Math.max(flash, choreo.aecHaloPulse * 0.65);
    matCore.emissiveIntensity = 2.2 + flash * 3.8 + (activityPhase === 'echo_clean' ? 1.4 : 0);

    for (const m of [uplinkMat, downlinkMat]) m.uniforms.uTime.value = elapsed;
    uplinkMat.uniforms.uAmp.value = 0.08 + choreo.callerWaveGain * 0.16;
    uplinkMat.uniforms.uOpacity.value = Math.min(0.96, 0.25 + choreo.callerWaveGain * 0.68);
    downlinkMat.uniforms.uAmp.value = 0.08 + choreo.aiWaveGain * 0.17;
    downlinkMat.uniforms.uOpacity.value = Math.min(0.96, 0.25 + choreo.aiWaveGain * 0.68);
    downlinkMat.uniforms.uX1.value = downX1 + (downX0 - downX1) * cascadeReach;
    planeMat.uniforms.uTime.value = elapsed;
    lobeMat.uniforms.uTime.value = elapsed;
    lobeMat.uniforms.uIntensity.value = 0.45 + choreo.callerWaveGain * 0.55;
    haloMat.uniforms.uTime.value = elapsed;
    haloMat.uniforms.uIntensity.value = 0.65 + flash * 1.15 + choreo.aecHaloPulse * 0.6;
    conduitMat.uniforms.uTime.value = elapsed * (mode === 'cascaded' ? 0.6 : 1);

    // Gimbal articulation
    outerPivot.rotation.z = Math.sin(elapsed * 0.31) * 0.2;
    middlePivot.rotation.y = Math.sin(elapsed * 0.43 + 1.2) * 0.26;
    innerPivot.rotation.z = Math.sin(elapsed * 0.57 + 2.1) * 0.18;
    core.position.y = Math.sin(elapsed * 1.3) * 0.015;

    // Iris aperture blades in YZ plane
    const aperture = 0.3 - flash * 0.22;
    for (let i = 0; i < bladeCount; i++) {
      const a = (i / bladeCount) * Math.PI * 2;
      p3.set(0, Math.sin(a) * 0.56, Math.cos(a) * 0.56);
      bladeEuler.set(-a + Math.PI * 0.5 + aperture * 2.2, 0, 0, 'XYZ');
      q.setFromEuler(bladeEuler);
      s3.set(1, 1, 1);
      m4.compose(p3, q, s3);
      blades.setMatrixAt(i, m4);
    }
    blades.instanceMatrix.needsUpdate = true;

    // Mel spectrum: left bank golden (Human Caller), right bank cyan (AI Voice Host)
    for (let b = 0; b < 2; b++) {
      for (let i = 0; i < melPerBank; i++) {
        const idx = b * melPerBank + i;
        const f = i / melPerBank;
        const formant =
          0.5 * Math.exp(-Math.pow((f - 0.18) * 6, 2)) +
          0.35 * Math.exp(-Math.pow((f - 0.46) * 7, 2)) +
          0.2 * Math.exp(-Math.pow((f - 0.72) * 8, 2));
        const wobble = 0.5 + 0.5 * Math.sin(elapsed * (2.2 + f * 5) + i * 0.9 + b * 2.1);
        let h = 0.12 + formant * 0.75 * (0.55 + 0.45 * wobble);
        if (b === 0) {
          h *= 0.45 + choreo.callerWaveGain * 0.85;
        } else {
          h *= Math.max(0.1, (0.35 + choreo.aiWaveGain * 0.8) * (1 - bargeMix * 0.85)) * (mode === 'cascaded' ? cascadeReach : 1);
        }
        const pos = melPos[idx];
        p3.set(pos.x, 0.18, pos.z);
        s3.set(1, Math.max(0.08, h * 1.55), 1);
        m4.compose(p3, q.identity(), s3);
        mel.setMatrixAt(idx, m4);
        const bankHex =
          activityPhase === 'echo_clean'
            ? '#34d399'
            : b === 0
              ? '#f6be4f'
              : mode === 'cascaded'
                ? '#38bdf8'
                : '#28dcff';
        tmpColor.set(bankHex).multiplyScalar(0.55 + h * 0.6);
        mel.setColorAt(idx, tmpColor);
      }
    }
    mel.instanceMatrix.needsUpdate = true;
    if (mel.instanceColor) mel.instanceColor.needsUpdate = true;

    // Jitter-buffer packets bob + playout cursor sweeping to adaptive target depth
    const depthFrac = Math.min(1, targetBufferMs / 200);
    for (let i = 0; i < packetSlots; i++) {
      const bob = Math.sin(elapsed * 2 + i * 0.5) * 0.008;
      p3.set(packetBaseX[i], bufferCenter.y + bob, bufferCenter.z);
      m4.compose(p3, q.identity(), s3.set(1, 1, 1));
      packets.setMatrixAt(i, m4);
    }
    packets.instanceMatrix.needsUpdate = true;
    const sweep = (elapsed * 0.35) % 1;
    cursor.position.x = bufferCenter.x - bufferLength / 2 + 0.16 + (bufferLength - 0.32) * (0.15 + depthFrac * 0.7 * (0.9 + 0.1 * sweep));

    housing.visible = true;
    housingMat.uniforms.uCut.value = cutawayTarget;
  };

  return {
    pickables,
    applyState,
    setActivityState,
    applyCameraCutaway,
    triggerBargeIn,
    pick,
    update,
    dispose(): void {
      scene.remove(root);
    },
  };
}
