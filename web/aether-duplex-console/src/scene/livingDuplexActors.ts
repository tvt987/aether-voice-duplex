import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { DisposableRegistry } from '../graphics/proceduralPbrFoundry';
import {
  clampDirectorDelta,
  sampleDuplexChoreography,
  type DeskMicRingMode,
  type DuplexActivityPhaseId,
  type DuplexChoreographyFrame,
} from '../engines/duplexActivityDirector';

export interface LivingDuplexSharedMaterials {
  readonly walnut: THREE.MeshStandardMaterial;
  readonly walnutDark: THREE.MeshStandardMaterial;
  readonly titanium: THREE.MeshStandardMaterial;
  readonly obsidian: THREE.MeshStandardMaterial;
  readonly gold: THREE.MeshStandardMaterial;
  readonly bronze: THREE.MeshStandardMaterial;
  readonly grille: THREE.MeshStandardMaterial;
}

export interface LivingDuplexActorsController {
  readonly group: THREE.Group;
  readonly callerPickables: THREE.Object3D[];
  readonly aiPickables: THREE.Object3D[];
  update(
    dt: number,
    elapsedSec: number,
    phase: DuplexActivityPhaseId,
    phaseElapsedSec: number,
    aecHealthy: boolean,
  ): DuplexChoreographyFrame;
}

interface ExpressiveAvatarRig {
  readonly root: THREE.Group;
  readonly torsoPivot: THREE.Group;
  readonly headPivot: THREE.Group;
  readonly mouthOpenMesh: THREE.Mesh;
  readonly teethMesh: THREE.Mesh;
  readonly eyeGroupL: THREE.Group;
  readonly eyeGroupR: THREE.Group;
  readonly browL: THREE.Mesh;
  readonly browR: THREE.Mesh;
  readonly armPivotL: THREE.Group;
  readonly armPivotR: THREE.Group;
  readonly forearmPivotL: THREE.Group;
  readonly forearmPivotR: THREE.Group;
  readonly headsetRingMat: THREE.MeshStandardMaterial;
  readonly blinkOffset: number;
}

interface DeskCondenserMicRig {
  readonly group: THREE.Group;
  readonly pickMesh: THREE.Mesh;
  readonly statusRingMat: THREE.MeshStandardMaterial;
  readonly collarRingMat: THREE.MeshStandardMaterial;
  readonly latencyPulseMesh: THREE.Mesh;
  readonly latencyPulseMat: THREE.MeshBasicMaterial;
}

interface AvatarAppearance {
  readonly skinColor: string;
  readonly skinEmissive: string;
  readonly hairColor: string;
  readonly irisColor: string;
  readonly irisEmissive: string;
  readonly jacketColor: string;
  readonly jacketRoughness: number;
  readonly jacketMetalness: number;
  readonly collarColor: string;
  readonly lapelAccentColor: string | null;
  readonly headsetAccentColor: string;
  readonly boomSide: 1 | -1;
  readonly blinkOffset: number;
}

const MIC_RING_PALETTE: Readonly<Record<DeskMicRingMode, { color: string; intensity: number }>> = {
  on_air_gold: { color: '#22d69c', intensity: 2.3 },
  on_air_cyan: { color: '#2fd6f4', intensity: 2.4 },
  listening: { color: '#4b6578', intensity: 0.65 },
  barge_takeover: { color: '#22d69c', intensity: 2.9 },
  barge_muted: { color: '#f59e0b', intensity: 2.6 },
  aec_clean: { color: '#34d399', intensity: 2.6 },
};

function createCurvedEyebrowGeometry(): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.036, -0.005, 0),
    new THREE.Vector3(0, 0.011, 0.008),
    new THREE.Vector3(0.036, -0.004, 0),
  ]);
  return new THREE.TubeGeometry(curve, 10, 0.0075, 6, false);
}

function buildExpressiveAvatar(
  appearance: AvatarAppearance,
  shared: LivingDuplexSharedMaterials,
  track: <T extends { dispose(): void }>(r: T) => T,
): ExpressiveAvatarRig {
  const root = new THREE.Group();

  const matSkin = track(
    new THREE.MeshStandardMaterial({
      color: appearance.skinColor,
      emissive: appearance.skinEmissive,
      emissiveIntensity: 0.14,
      roughness: 0.52,
      metalness: 0.02,
    }),
  );
  const matCheek = track(
    new THREE.MeshStandardMaterial({
      color: '#e59280',
      emissive: '#783428',
      emissiveIntensity: 0.08,
      roughness: 0.68,
      metalness: 0.0,
      transparent: true,
      opacity: 0.36,
    }),
  );
  const matHair = track(
    new THREE.MeshStandardMaterial({
      color: appearance.hairColor,
      roughness: 0.58,
      metalness: 0.08,
    }),
  );
  const matSclera = track(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#e6f2ff',
      emissiveIntensity: 0.22,
      roughness: 0.18,
      metalness: 0.0,
    }),
  );
  const matIris = track(
    new THREE.MeshStandardMaterial({
      color: appearance.irisColor,
      emissive: appearance.irisEmissive,
      emissiveIntensity: 0.45,
      roughness: 0.16,
      metalness: 0.1,
    }),
  );
  const matPupil = track(
    new THREE.MeshStandardMaterial({
      color: '#07090d',
      roughness: 0.12,
      metalness: 0.0,
    }),
  );
  const matCatchlight = track(new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
  const matLip = track(
    new THREE.MeshStandardMaterial({
      color: '#c96b5c',
      emissive: '#4d1b14',
      emissiveIntensity: 0.12,
      roughness: 0.42,
      metalness: 0.0,
    }),
  );
  const matMouthInterior = track(
    new THREE.MeshStandardMaterial({
      color: '#3a1414',
      roughness: 0.72,
      metalness: 0.0,
    }),
  );
  const matTeeth = track(
    new THREE.MeshStandardMaterial({
      color: '#f8fafc',
      emissive: '#dbeafe',
      emissiveIntensity: 0.16,
      roughness: 0.25,
      metalness: 0.0,
    }),
  );
  const matOutfit = track(
    new THREE.MeshStandardMaterial({
      color: appearance.jacketColor,
      roughness: appearance.jacketRoughness,
      metalness: appearance.jacketMetalness,
    }),
  );
  const matCollar = track(
    new THREE.MeshStandardMaterial({
      color: appearance.collarColor,
      roughness: 0.62,
      metalness: 0.04,
    }),
  );
  const matTrouser = track(
    new THREE.MeshStandardMaterial({
      color: '#222834',
      roughness: 0.76,
      metalness: 0.06,
    }),
  );
  const matHeadsetPad = track(
    new THREE.MeshStandardMaterial({
      color: '#1b1d24',
      roughness: 0.78,
      metalness: 0.08,
    }),
  );
  const headsetRingMat = track(
    new THREE.MeshStandardMaterial({
      color: appearance.headsetAccentColor,
      emissive: appearance.headsetAccentColor,
      emissiveIntensity: 1.5,
      roughness: 0.24,
      metalness: 0.25,
    }),
  );

  // Seated pelvis / base
  const pelvisGeo = track(new THREE.CylinderGeometry(0.22, 0.24, 0.26, 16));
  const pelvis = new THREE.Mesh(pelvisGeo, matTrouser);
  pelvis.position.set(0, 0.98, -0.02);
  root.add(pelvis);

  // Articulated upper torso pivot (breathes & leans smoothly toward mic)
  const torsoPivot = new THREE.Group();
  torsoPivot.position.set(0, 1.08, 0);
  root.add(torsoPivot);

  const chestGeo = track(new THREE.CylinderGeometry(0.245, 0.195, 0.56, 18));
  chestGeo.scale(1.16, 1, 0.76);
  const chest = new THREE.Mesh(chestGeo, matOutfit);
  chest.position.set(0, 0.29, 0);
  torsoPivot.add(chest);

  const shoulderBarGeo = track(new THREE.CapsuleGeometry(0.095, 0.44, 6, 12));
  shoulderBarGeo.rotateZ(Math.PI / 2);
  const shoulderBar = new THREE.Mesh(shoulderBarGeo, matOutfit);
  shoulderBar.position.set(0, 0.54, 0);
  torsoPivot.add(shoulderBar);

  // Collar / mock-neck
  const collarGeo = track(new THREE.CylinderGeometry(0.102, 0.118, 0.1, 16));
  const collar = new THREE.Mesh(collarGeo, matCollar);
  collar.position.set(0, 0.6, 0.01);
  torsoPivot.add(collar);

  if (appearance.lapelAccentColor) {
    // Sleek tailored cobalt-cyan broadcast blazer: crisp V-front inner shirt + subtle luminous lapel piping
    const shirtVShape = new THREE.Shape();
    shirtVShape.moveTo(-0.095, 0.15);
    shirtVShape.lineTo(0.095, 0.15);
    shirtVShape.lineTo(0, -0.11);
    shirtVShape.closePath();
    const shirtVGeo = track(new THREE.ShapeGeometry(shirtVShape));
    const shirtV = new THREE.Mesh(shirtVGeo, matCollar);
    shirtV.position.set(0, 0.43, 0.178);
    shirtV.rotation.x = -0.06;
    torsoPivot.add(shirtV);

    const matLapel = track(
      new THREE.MeshStandardMaterial({
        color: appearance.lapelAccentColor,
        emissive: appearance.lapelAccentColor,
        emissiveIntensity: 0.75,
        roughness: 0.28,
        metalness: 0.35,
      }),
    );
    const lapelCurveL = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.115, 0.57, 0.155),
      new THREE.Vector3(0.075, 0.44, 0.184),
      new THREE.Vector3(0.008, 0.3, 0.186),
    ]);
    const lapelCurveR = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.115, 0.57, 0.155),
      new THREE.Vector3(-0.075, 0.44, 0.184),
      new THREE.Vector3(-0.008, 0.3, 0.186),
    ]);
    const lapelPipeGeo = track(
      mergeGeometries([
        new THREE.TubeGeometry(lapelCurveL, 10, 0.012, 6, false),
        new THREE.TubeGeometry(lapelCurveR, 10, 0.012, 6, false),
      ]) as THREE.BufferGeometry,
    );
    torsoPivot.add(new THREE.Mesh(lapelPipeGeo, matLapel));

    // Subtle glowing broadcast lapel pin
    const badgeGeo = track(new THREE.BoxGeometry(0.065, 0.016, 0.014));
    const chestBadge = new THREE.Mesh(badgeGeo, matLapel);
    chestBadge.position.set(-0.15, 0.44, 0.168);
    torsoPivot.add(chestBadge);
  } else {
    // Ribbed terracotta sweater neckline & soft hem trim for Human Caller
    const knitCollarGeo = track(new THREE.TorusGeometry(0.114, 0.022, 8, 22));
    knitCollarGeo.rotateX(Math.PI / 2);
    const knitCollar = new THREE.Mesh(knitCollarGeo, matOutfit);
    knitCollar.position.set(0, 0.57, 0.01);
    torsoPivot.add(knitCollar);
  }

  // Neck
  const neckGeo = track(new THREE.CylinderGeometry(0.074, 0.084, 0.14, 14));
  const neck = new THREE.Mesh(neckGeo, matSkin);
  neck.position.set(0, 0.67, 0.01);
  torsoPivot.add(neck);

  // -------------------------------------------------------------------------
  // Expressive Head Pivot (y = 0.72 local -> world y ~ 1.80, center ~ 2.00)
  // -------------------------------------------------------------------------
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.72, 0.01);
  torsoPivot.add(headPivot);

  const craniumGeo = track(new THREE.SphereGeometry(0.215, 22, 16));
  craniumGeo.scale(0.94, 1.07, 0.96);
  const cranium = new THREE.Mesh(craniumGeo, matSkin);
  cranium.position.set(0, 0.21, 0);
  headPivot.add(cranium);

  // Subtle ears nested inside headset earcups
  const earGeo = track(new THREE.SphereGeometry(0.04, 10, 8));
  earGeo.scale(0.55, 1.15, 0.75);
  const earL = new THREE.Mesh(earGeo, matSkin);
  earL.position.set(0.198, 0.2, -0.015);
  headPivot.add(earL);
  const earR = new THREE.Mesh(earGeo, matSkin);
  earR.position.set(-0.198, 0.2, -0.015);
  headPivot.add(earR);

  // Warm subtle cheek blush pads
  const cheekGeo = track(new THREE.SphereGeometry(0.036, 10, 8));
  cheekGeo.scale(1.15, 0.75, 0.35);
  const cheekL = new THREE.Mesh(cheekGeo, matCheek);
  cheekL.position.set(0.105, 0.17, 0.165);
  headPivot.add(cheekL);
  const cheekR = new THREE.Mesh(cheekGeo, matCheek);
  cheekR.position.set(-0.105, 0.17, 0.165);
  headPivot.add(cheekR);

  // 3D Eyes: White Sclera + Colored Iris + Dark Pupil + Bright White Catchlight
  const scleraGeo = track(new THREE.SphereGeometry(0.036, 14, 10));
  scleraGeo.scale(1.06, 0.92, 0.52);
  const irisGeo = track(new THREE.SphereGeometry(0.022, 14, 10));
  irisGeo.scale(1.0, 1.0, 0.45);
  const pupilGeo = track(new THREE.SphereGeometry(0.011, 10, 8));
  pupilGeo.scale(1.0, 1.0, 0.4);
  const catchGeo = track(new THREE.SphereGeometry(0.0078, 8, 6));

  const buildEye = (sideX: number): THREE.Group => {
    const g = new THREE.Group();
    g.position.set(sideX, 0.234, 0.184);
    const sclera = new THREE.Mesh(scleraGeo, matSclera);
    g.add(sclera);
    const iris = new THREE.Mesh(irisGeo, matIris);
    iris.position.set(0, 0, 0.013);
    g.add(iris);
    const pupil = new THREE.Mesh(pupilGeo, matPupil);
    pupil.position.set(0, 0, 0.02);
    g.add(pupil);
    const catchlight = new THREE.Mesh(catchGeo, matCatchlight);
    catchlight.position.set(0.01, 0.01, 0.025);
    g.add(catchlight);
    return g;
  };
  const eyeGroupL = buildEye(0.072);
  const eyeGroupR = buildEye(-0.072);
  headPivot.add(eyeGroupL, eyeGroupR);

  // Arched 3D Eyebrows cleanly above eyes
  const browGeo = track(createCurvedEyebrowGeometry());
  const browL = new THREE.Mesh(browGeo, matHair);
  browL.position.set(0.074, 0.288, 0.185);
  browL.rotation.z = -0.1;
  headPivot.add(browL);

  const browR = new THREE.Mesh(browGeo, matHair);
  browR.position.set(-0.074, 0.288, 0.185);
  browR.rotation.z = 0.1;
  headPivot.add(browR);

  // Sculpted Nose
  const noseTipGeo = track(new THREE.SphereGeometry(0.021, 12, 10));
  noseTipGeo.scale(0.85, 1.05, 0.92);
  const noseTip = new THREE.Mesh(noseTipGeo, matSkin);
  noseTip.position.set(0, 0.186, 0.208);
  headPivot.add(noseTip);

  const noseBridgeGeo = track(new THREE.CylinderGeometry(0.01, 0.016, 0.052, 10));
  const noseBridge = new THREE.Mesh(noseBridgeGeo, matSkin);
  noseBridge.position.set(0, 0.208, 0.198);
  noseBridge.rotation.x = -0.22;
  headPivot.add(noseBridge);

  // Smiling Lip Arc + Animated Talking Mouth Cavity & Smile Highlight
  const smileArcGeo = track(new THREE.TorusGeometry(0.044, 0.0085, 8, 18, Math.PI));
  const smileArc = new THREE.Mesh(smileArcGeo, matLip);
  smileArc.position.set(0, 0.132, 0.188);
  smileArc.rotation.z = Math.PI;
  smileArc.rotation.x = 0.12;
  headPivot.add(smileArc);

  const mouthGeo = track(new THREE.SphereGeometry(0.034, 14, 10));
  const mouthOpenMesh = new THREE.Mesh(mouthGeo, matMouthInterior);
  mouthOpenMesh.position.set(0, 0.114, 0.184);
  mouthOpenMesh.scale.set(1.16, 0.22, 0.36);
  headPivot.add(mouthOpenMesh);

  const teethGeo = track(new THREE.BoxGeometry(0.042, 0.011, 0.012));
  const teethMesh = new THREE.Mesh(teethGeo, matTeeth);
  teethMesh.position.set(0, 0.122, 0.19);
  headPivot.add(teethMesh);

  // -------------------------------------------------------------------------
  // STRICTLY BACK-TILTED HAIR DOME (thetaLength <= PI * 0.48, rot.x = -0.60, z = -0.082)
  // Leaves 100% of forehead, eyebrows, eyes, nose, and smiling mouth bright & open!
  // -------------------------------------------------------------------------
  const hairCapGeo = track(
    new THREE.SphereGeometry(0.228, 22, 14, 0, Math.PI * 2, 0, Math.PI * 0.48),
  );
  const hairCap = new THREE.Mesh(hairCapGeo, matHair);
  hairCap.position.set(0, 0.225, -0.082);
  hairCap.rotation.x = -0.6;
  headPivot.add(hairCap);

  const hairBackGeo = track(new THREE.SphereGeometry(0.206, 18, 14));
  hairBackGeo.scale(0.98, 1.02, 0.9);
  const hairBack = new THREE.Mesh(hairBackGeo, matHair);
  hairBack.position.set(0, 0.185, -0.096);
  headPivot.add(hairBack);

  const hairCrownGeo = track(new THREE.SphereGeometry(0.11, 14, 10));
  hairCrownGeo.scale(1.48, 0.52, 0.9);
  const hairCrown = new THREE.Mesh(hairCrownGeo, matHair);
  hairCrown.position.set(0.015, 0.405, 0.005);
  hairCrown.rotation.z = -0.12;
  headPivot.add(hairCrown);

  const templeGeo = track(new THREE.SphereGeometry(0.068, 10, 8));
  templeGeo.scale(0.65, 1.25, 0.9);
  const templeL = new THREE.Mesh(templeGeo, matHair);
  templeL.position.set(0.188, 0.23, -0.06);
  headPivot.add(templeL);
  const templeR = new THREE.Mesh(templeGeo, matHair);
  templeR.position.set(-0.188, 0.23, -0.06);
  headPivot.add(templeR);

  // -------------------------------------------------------------------------
  // Studio Broadcast Headset (crown band + glowing earcups + side boom mic)
  // -------------------------------------------------------------------------
  const headbandGeo = track(new THREE.TorusGeometry(0.242, 0.015, 10, 28, Math.PI));
  const headband = new THREE.Mesh(headbandGeo, shared.titanium);
  headband.position.set(0, 0.22, -0.01);
  headPivot.add(headband);

  const cupPadGeo = track(new THREE.CylinderGeometry(0.066, 0.066, 0.036, 18));
  cupPadGeo.rotateZ(Math.PI / 2);
  const cupShellGeo = track(new THREE.CylinderGeometry(0.056, 0.062, 0.026, 18));
  cupShellGeo.rotateZ(Math.PI / 2);
  const cupLedGeo = track(new THREE.TorusGeometry(0.048, 0.007, 8, 22));
  cupLedGeo.rotateY(Math.PI / 2);

  for (const sx of [-1, 1] as const) {
    const pad = new THREE.Mesh(cupPadGeo, matHeadsetPad);
    pad.position.set(sx * 0.222, 0.2, -0.01);
    headPivot.add(pad);

    const shell = new THREE.Mesh(cupShellGeo, shared.obsidian);
    shell.position.set(sx * 0.242, 0.2, -0.01);
    headPivot.add(shell);

    const led = new THREE.Mesh(cupLedGeo, headsetRingMat);
    led.position.set(sx * 0.256, 0.2, -0.01);
    headPivot.add(led);
  }

  // Sleek curved headset boom mic strictly on side/below cheek (never blocking eyes or smile)
  const s = appearance.boomSide;
  const boomCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(s * 0.24, 0.175, 0.01),
    new THREE.Vector3(s * 0.225, 0.125, 0.12),
    new THREE.Vector3(s * 0.155, 0.102, 0.205),
    new THREE.Vector3(s * 0.088, 0.098, 0.232),
  ]);
  const boomTubeGeo = track(new THREE.TubeGeometry(boomCurve, 14, 0.006, 6, false));
  headPivot.add(new THREE.Mesh(boomTubeGeo, shared.titanium));
  const boomTipGeo = track(new THREE.CapsuleGeometry(0.013, 0.018, 6, 10));
  boomTipGeo.rotateZ(Math.PI / 2);
  const boomTip = new THREE.Mesh(boomTipGeo, matHeadsetPad);
  boomTip.position.set(s * 0.082, 0.098, 0.234);
  headPivot.add(boomTip);

  // -------------------------------------------------------------------------
  // Articulated Conversational Arms & Hands
  // -------------------------------------------------------------------------
  const upperArmGeo = track(new THREE.CapsuleGeometry(0.068, 0.26, 8, 12));
  const forearmGeo = track(new THREE.CapsuleGeometry(0.056, 0.24, 8, 12));
  const handGeo = track(new THREE.SphereGeometry(0.058, 12, 10));
  handGeo.scale(0.85, 0.62, 1.25);

  const buildArm = (sideX: 1 | -1): { armPivot: THREE.Group; forearmPivot: THREE.Group } => {
    const armPivot = new THREE.Group();
    armPivot.position.set(sideX * 0.305, 0.51, 0);
    torsoPivot.add(armPivot);

    const upper = new THREE.Mesh(upperArmGeo, matOutfit);
    upper.position.set(0, -0.15, 0.02);
    upper.rotation.x = -0.35;
    armPivot.add(upper);

    const forearmPivot = new THREE.Group();
    forearmPivot.position.set(0, -0.29, 0.11);
    armPivot.add(forearmPivot);

    const forearm = new THREE.Mesh(forearmGeo, matOutfit);
    forearm.position.set(-sideX * 0.04, -0.02, 0.15);
    forearm.rotation.x = Math.PI * 0.44;
    forearm.rotation.z = sideX * 0.22;
    forearmPivot.add(forearm);

    const hand = new THREE.Mesh(handGeo, matSkin);
    hand.position.set(-sideX * 0.08, -0.03, 0.32);
    forearmPivot.add(hand);

    return { armPivot, forearmPivot };
  };

  const leftArm = buildArm(1);
  const rightArm = buildArm(-1);

  return {
    root,
    torsoPivot,
    headPivot,
    mouthOpenMesh,
    teethMesh,
    eyeGroupL,
    eyeGroupR,
    browL,
    browR,
    armPivotL: leftArm.armPivot,
    armPivotR: rightArm.armPivot,
    forearmPivotL: leftArm.forearmPivot,
    forearmPivotR: rightArm.forearmPivot,
    headsetRingMat,
    blinkOffset: appearance.blinkOffset,
  };
}

function buildDeskCondenserMic(
  shared: LivingDuplexSharedMaterials,
  track: <T extends { dispose(): void }>(r: T) => T,
): DeskCondenserMicRig {
  const group = new THREE.Group();

  const statusRingMat = track(
    new THREE.MeshStandardMaterial({
      color: '#22d69c',
      emissive: '#22d69c',
      emissiveIntensity: 2.3,
      roughness: 0.22,
      metalness: 0.2,
    }),
  );
  const collarRingMat = track(
    new THREE.MeshStandardMaterial({
      color: '#22d69c',
      emissive: '#22d69c',
      emissiveIntensity: 2.4,
      roughness: 0.2,
      metalness: 0.2,
    }),
  );

  // Weighted brushed-steel pedestal + articulated riser arm
  const standParts: THREE.BufferGeometry[] = [
    new THREE.CylinderGeometry(0.115, 0.132, 0.032, 24).translate(0, 0.016, 0),
    new THREE.CylinderGeometry(0.022, 0.026, 0.26, 14).translate(0, 0.15, 0),
    new THREE.TorusGeometry(0.072, 0.008, 8, 22).rotateX(Math.PI / 2).translate(0, 0.32, 0),
  ];
  const standGeo = track(mergeGeometries(standParts) as THREE.BufferGeometry);
  const stand = new THREE.Mesh(standGeo, shared.titanium);
  group.add(stand);

  // Condenser capsule body + mesh grille
  const bodyGeo = track(new THREE.CylinderGeometry(0.048, 0.044, 0.14, 16));
  const pickMesh = new THREE.Mesh(bodyGeo, shared.titanium);
  pickMesh.position.set(0, 0.34, 0);
  group.add(pickMesh);

  const grilleGeo = track(new THREE.CapsuleGeometry(0.049, 0.065, 8, 16));
  const grille = new THREE.Mesh(grilleGeo, shared.grille);
  grille.position.set(0, 0.445, 0);
  group.add(grille);

  // Glowing Status Ring on desk base + Glowing Collar Ring around capsule
  const baseRingGeo = track(new THREE.TorusGeometry(0.136, 0.012, 8, 32));
  baseRingGeo.rotateX(Math.PI / 2);
  const baseRing = new THREE.Mesh(baseRingGeo, statusRingMat);
  baseRing.position.set(0, 0.018, 0);
  group.add(baseRing);

  const collarGeo = track(new THREE.TorusGeometry(0.052, 0.008, 8, 24));
  collarGeo.rotateX(Math.PI / 2);
  const collarRing = new THREE.Mesh(collarGeo, collarRingMat);
  collarRing.position.set(0, 0.405, 0);
  group.add(collarRing);

  // Latency Pulse Meter Ring radiating cleanly on desk surface
  const latencyPulseMat = track(
    new THREE.MeshBasicMaterial({
      color: '#22d69c',
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const latencyPulseGeo = track(new THREE.RingGeometry(0.155, 0.195, 32));
  latencyPulseGeo.rotateX(-Math.PI / 2);
  const latencyPulseMesh = new THREE.Mesh(latencyPulseGeo, latencyPulseMat);
  latencyPulseMesh.position.set(0, 0.012, 0);
  latencyPulseMesh.renderOrder = 6;
  group.add(latencyPulseMesh);

  return {
    group,
    pickMesh,
    statusRingMat,
    collarRingMat,
    latencyPulseMesh,
    latencyPulseMat,
  };
}

function buildStudioDeskBooth(
  variant: 'caller' | 'ai',
  shared: LivingDuplexSharedMaterials,
  track: <T extends { dispose(): void }>(r: T) => T,
): { group: THREE.Group; screenMat: THREE.MeshStandardMaterial; holoRingMesh: THREE.Mesh | null } {
  const group = new THREE.Group();
  const isAi = variant === 'ai';

  // Curved architectural desk top + pedestal columns + studio chair backrest
  const deskMat = isAi ? shared.obsidian : shared.walnut;
  const trimMat = isAi ? shared.titanium : shared.bronze;

  const deskParts: THREE.BufferGeometry[] = [
    new THREE.BoxGeometry(1.16, 0.06, 0.56).translate(0, 1.01, 0.34),
    new THREE.BoxGeometry(0.12, 0.98, 0.42).translate(-0.48, 0.49, 0.34),
    new THREE.BoxGeometry(0.12, 0.98, 0.42).translate(0.48, 0.49, 0.34),
    new THREE.BoxGeometry(1.04, 0.76, 0.06).translate(0, 0.56, 0.58),
    new THREE.CylinderGeometry(0.84, 0.88, 0.08, 36).translate(0, 0.04, 0.06),
  ];
  const deskGeo = track(mergeGeometries(deskParts) as THREE.BufferGeometry);
  const deskMesh = new THREE.Mesh(deskGeo, deskMat);
  deskMesh.castShadow = true;
  deskMesh.receiveShadow = true;
  group.add(deskMesh);

  const trimParts: THREE.BufferGeometry[] = [
    new THREE.BoxGeometry(1.18, 0.035, 0.04).translate(0, 1.02, 0.62),
    new THREE.TorusGeometry(0.86, 0.015, 8, 40).rotateX(Math.PI / 2).translate(0, 0.08, 0.06),
  ];
  const trimGeo = track(mergeGeometries(trimParts) as THREE.BufferGeometry);
  group.add(new THREE.Mesh(trimGeo, trimMat));

  // Studio chair behind avatar
  const chairParts: THREE.BufferGeometry[] = [
    new THREE.CylinderGeometry(0.055, 0.065, 0.88, 14).translate(0, 0.46, -0.28),
    new THREE.CylinderGeometry(0.24, 0.24, 0.07, 20).translate(0, 0.91, -0.26),
    new THREE.BoxGeometry(0.44, 0.56, 0.07).translate(0, 1.32, -0.44),
  ];
  const chairGeo = track(mergeGeometries(chairParts) as THREE.BufferGeometry);
  const chairMesh = new THREE.Mesh(chairGeo, shared.walnutDark);
  chairMesh.castShadow = true;
  group.add(chairMesh);

  // Angled illuminated desk console tablet
  const screenMat = track(
    new THREE.MeshStandardMaterial({
      color: isAi ? '#153b52' : '#4a3014',
      emissive: isAi ? '#2fd6f4' : '#f4b956',
      emissiveIntensity: 1.25,
      roughness: 0.22,
      metalness: 0.15,
    }),
  );
  const tabletBaseGeo = track(new THREE.BoxGeometry(0.32, 0.024, 0.2));
  const tabletBase = new THREE.Mesh(tabletBaseGeo, shared.obsidian);
  tabletBase.position.set(isAi ? 0.22 : -0.22, 1.07, 0.34);
  tabletBase.rotation.x = -0.32;
  group.add(tabletBase);

  const tabletScreenGeo = track(new THREE.PlaneGeometry(0.28, 0.16));
  tabletScreenGeo.rotateX(-Math.PI / 2);
  const tabletScreen = new THREE.Mesh(tabletScreenGeo, screenMat);
  tabletScreen.position.set(isAi ? 0.22 : -0.22, 1.084, 0.34);
  tabletScreen.rotation.x = -0.32;
  group.add(tabletScreen);

  // Front fascia luminous accent bar
  const fasciaMat = track(
    new THREE.MeshStandardMaterial({
      color: isAi ? '#2fd6f4' : '#e9b45c',
      emissive: isAi ? '#2fd6f4' : '#e9b45c',
      emissiveIntensity: 1.5,
      roughness: 0.25,
      metalness: 0.2,
    }),
  );
  const fasciaGeo = track(new THREE.BoxGeometry(0.92, 0.024, 0.018));
  const fascia = new THREE.Mesh(fasciaGeo, fasciaMat);
  fascia.position.set(0, 0.84, 0.618);
  group.add(fascia);

  let holoRingMesh: THREE.Mesh | null = null;
  if (isAi) {
    // Holographic Booth translucent cyan acoustic shell strictly BEHIND the AI Host
    const holoBackMat = track(
      new THREE.MeshBasicMaterial({
        color: '#2fd6f4',
        transparent: true,
        opacity: 0.13,
        depthWrite: false,
        side: THREE.DoubleSide,
      }),
    );
    const holoArcGeo = track(
      new THREE.CylinderGeometry(0.92, 0.92, 2.02, 24, 1, true, Math.PI * 0.66, Math.PI * 0.68),
    );
    const holoArc = new THREE.Mesh(holoArcGeo, holoBackMat);
    holoArc.position.set(0, 1.1, 0.04);
    holoArc.renderOrder = 4;
    group.add(holoArc);

    // Clean twin vertical cyan holographic frame posts bounding the curved acoustic shell
    const holoTrimMat = track(
      new THREE.MeshBasicMaterial({
        color: '#5ce8ff',
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
      }),
    );
    const leftEdgeA = Math.PI * 0.66;
    const rightEdgeA = Math.PI * 1.34;
    const postParts: THREE.BufferGeometry[] = [
      new THREE.CylinderGeometry(0.014, 0.014, 2.02, 8).translate(
        Math.sin(leftEdgeA) * 0.92,
        1.1,
        Math.cos(leftEdgeA) * 0.92 + 0.04,
      ),
      new THREE.CylinderGeometry(0.014, 0.014, 2.02, 8).translate(
        Math.sin(rightEdgeA) * 0.92,
        1.1,
        Math.cos(rightEdgeA) * 0.92 + 0.04,
      ),
    ];
    const holoPostsGeo = track(mergeGeometries(postParts) as THREE.BufferGeometry);
    group.add(new THREE.Mesh(holoPostsGeo, holoTrimMat));

    // Glowing cyan concentric floor hologram projection ring
    const floorHoloMat = track(
      new THREE.MeshBasicMaterial({
        color: '#34e4ff',
        transparent: true,
        opacity: 0.58,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    const floorHoloGeo = track(new THREE.RingGeometry(0.92, 1.03, 36));
    floorHoloGeo.rotateX(-Math.PI / 2);
    holoRingMesh = new THREE.Mesh(floorHoloGeo, floorHoloMat);
    holoRingMesh.position.set(0, 0.015, 0.06);
    holoRingMesh.renderOrder = 5;
    group.add(holoRingMesh);
  }

  return { group, screenMat, holoRingMesh };
}

export function buildLivingDuplexActors(
  parent: THREE.Object3D,
  shared: LivingDuplexSharedMaterials,
  registry: DisposableRegistry,
): LivingDuplexActorsController {
  const track = <T extends { dispose(): void }>(r: T): T => registry.track(r);

  const group = new THREE.Group();
  group.name = 'living-duplex-actors';
  parent.add(group);

  // ---------------------------------------------------------------------------
  // 1. Left Studio Booth: Human Caller Avatar (Warm Terracotta Sweater) + Desk Mic
  // ---------------------------------------------------------------------------
  const leftBoothRoot = new THREE.Group();
  leftBoothRoot.position.set(-2.72, 0, 0.25);
  leftBoothRoot.rotation.y = 0.82;
  group.add(leftBoothRoot);

  const leftBooth = buildStudioDeskBooth('caller', shared, track);
  leftBoothRoot.add(leftBooth.group);

  const callerAvatar = buildExpressiveAvatar(
    {
      skinColor: '#efc09b',
      skinEmissive: '#6e4326',
      hairColor: '#2d1e17',
      irisColor: '#2a1a10',
      irisEmissive: '#4a2a12',
      jacketColor: '#c95c38',
      jacketRoughness: 0.82,
      jacketMetalness: 0.03,
      collarColor: '#f4e8d8',
      lapelAccentColor: null,
      headsetAccentColor: '#f4c05c',
      boomSide: 1,
      blinkOffset: 0.7,
    },
    shared,
    track,
  );
  callerAvatar.root.position.set(0, 0, -0.22);
  leftBoothRoot.add(callerAvatar.root);

  const callerMic = buildDeskCondenserMic(shared, track);
  callerMic.group.position.set(0.28, 1.04, 0.36);
  leftBoothRoot.add(callerMic.group);

  // ---------------------------------------------------------------------------
  // 2. Right Holographic Booth: AI Voice Host Avatar (Cobalt-Cyan Jacket) + Desk Mic
  // ---------------------------------------------------------------------------
  const rightBoothRoot = new THREE.Group();
  rightBoothRoot.position.set(2.72, 0, 0.25);
  rightBoothRoot.rotation.y = -0.82;
  group.add(rightBoothRoot);

  const rightBooth = buildStudioDeskBooth('ai', shared, track);
  rightBoothRoot.add(rightBooth.group);

  const aiAvatar = buildExpressiveAvatar(
    {
      skinColor: '#f3cdb2',
      skinEmissive: '#4d3a36',
      hairColor: '#26344a',
      irisColor: '#0e4c6e',
      irisEmissive: '#2fd6f4',
      jacketColor: '#16527c',
      jacketRoughness: 0.4,
      jacketMetalness: 0.24,
      collarColor: '#e2f4ff',
      lapelAccentColor: '#36e2ff',
      headsetAccentColor: '#2fd6f4',
      boomSide: -1,
      blinkOffset: 2.3,
    },
    shared,
    track,
  );
  aiAvatar.root.position.set(0, 0, -0.22);
  rightBoothRoot.add(aiAvatar.root);

  const aiMic = buildDeskCondenserMic(shared, track);
  aiMic.group.position.set(-0.28, 1.04, 0.36);
  rightBoothRoot.add(aiMic.group);

  // ---------------------------------------------------------------------------
  // 3. Live Dual-Channel Traveling Acoustic Waveform Rings (Golden L->R, Cyan R->L)
  // ---------------------------------------------------------------------------
  const ringCount = 8;
  const waveRingGeo = track(new THREE.TorusGeometry(0.21, 0.014, 8, 28));
  waveRingGeo.rotateY(Math.PI / 2);

  const callerWaveRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; offset: number }> = [];
  const aiWaveRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; offset: number }> = [];

  for (let i = 0; i < ringCount; i++) {
    const offset = i / ringCount;

    const cMat = track(
      new THREE.MeshBasicMaterial({
        color: '#f8c354',
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const cMesh = new THREE.Mesh(waveRingGeo, cMat);
    cMesh.position.set(0, 1.72, 0.22);
    cMesh.renderOrder = 8;
    group.add(cMesh);
    callerWaveRings.push({ mesh: cMesh, mat: cMat, offset });

    const aMat = track(
      new THREE.MeshBasicMaterial({
        color: '#34e4ff',
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    const aMesh = new THREE.Mesh(waveRingGeo, aMat);
    aMesh.position.set(0, 1.54, -0.14);
    aMesh.renderOrder = 8;
    group.add(aMesh);
    aiWaveRings.push({ mesh: aMesh, mat: aMat, offset });
  }

  // ---------------------------------------------------------------------------
  // 4. Barge-In Interruption Shield (<300ms Amber-Emerald VAD Barrier at x = 0)
  //    Multi-axis 3D gyro rings + shockwave halo clearly readable from HERO view
  // ---------------------------------------------------------------------------
  const shieldGroup = new THREE.Group();
  shieldGroup.position.set(0, 1.62, 0.04);
  group.add(shieldGroup);

  const shieldAmberMat = track(
    new THREE.MeshBasicMaterial({
      color: '#f59e0b',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const shieldAmberRingGeo = track(new THREE.TorusGeometry(0.96, 0.028, 8, 40));
  shieldAmberRingGeo.rotateY(0.45);
  const shieldAmberRing = new THREE.Mesh(shieldAmberRingGeo, shieldAmberMat);
  shieldAmberRing.renderOrder = 9;
  shieldGroup.add(shieldAmberRing);

  const shieldGyroGeo = track(new THREE.TorusGeometry(1.12, 0.022, 8, 44));
  shieldGyroGeo.rotateX(Math.PI * 0.36);
  const shieldGyroRing = new THREE.Mesh(shieldGyroGeo, shieldAmberMat);
  shieldGyroRing.renderOrder = 9;
  shieldGroup.add(shieldGyroRing);

  const shieldEmeraldMat = track(
    new THREE.MeshBasicMaterial({
      color: '#22d69c',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const shieldEmeraldRingGeo = track(new THREE.TorusGeometry(0.76, 0.024, 8, 36));
  shieldEmeraldRingGeo.rotateY(-0.42);
  const shieldEmeraldRing = new THREE.Mesh(shieldEmeraldRingGeo, shieldEmeraldMat);
  shieldEmeraldRing.renderOrder = 9;
  shieldGroup.add(shieldEmeraldRing);

  const shieldDiscMat = track(
    new THREE.MeshBasicMaterial({
      color: '#34d399',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const shieldDiscGeo = track(new THREE.RingGeometry(0.28, 0.92, 32));
  shieldDiscGeo.rotateY(0.32);
  const shieldDisc = new THREE.Mesh(shieldDiscGeo, shieldDiscMat);
  shieldDisc.renderOrder = 8;
  shieldGroup.add(shieldDisc);

  // ---------------------------------------------------------------------------
  // 5. Echo Clean (AEC 100%) Emerald Verification Halos crowning both booths + center
  // ---------------------------------------------------------------------------
  const aecHaloMat = track(
    new THREE.MeshBasicMaterial({
      color: '#22d69c',
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  const boothHaloGeo = track(new THREE.TorusGeometry(0.76, 0.02, 8, 40));
  boothHaloGeo.rotateX(Math.PI / 2);
  const boothHaloOuterGeo = track(new THREE.RingGeometry(0.84, 0.93, 36));
  boothHaloOuterGeo.rotateX(-Math.PI / 2);

  const callerAecHalo = new THREE.Group();
  callerAecHalo.position.set(-2.72, 2.66, 0.25);
  callerAecHalo.add(new THREE.Mesh(boothHaloGeo, aecHaloMat));
  callerAecHalo.add(new THREE.Mesh(boothHaloOuterGeo, aecHaloMat));
  callerAecHalo.visible = false;
  group.add(callerAecHalo);

  const aiAecHalo = new THREE.Group();
  aiAecHalo.position.set(2.72, 2.66, 0.25);
  aiAecHalo.add(new THREE.Mesh(boothHaloGeo, aecHaloMat));
  aiAecHalo.add(new THREE.Mesh(boothHaloOuterGeo, aecHaloMat));
  aiAecHalo.visible = false;
  group.add(aiAecHalo);

  const centerAecRingGeo = track(new THREE.TorusGeometry(1.16, 0.018, 8, 44));
  centerAecRingGeo.rotateY(Math.PI / 2);
  const centerAecHalo = new THREE.Mesh(centerAecRingGeo, aecHaloMat);
  centerAecHalo.position.set(0, 1.62, 0);
  centerAecHalo.renderOrder = 8;
  centerAecHalo.visible = false;
  group.add(centerAecHalo);

  // Pre-allocated scratch colors & state (ZERO per-frame heap allocations)
  const scratchColorA = new THREE.Color();
  const scratchColorB = new THREE.Color();
  let smoothCallerLean = 0;
  let smoothAiLean = 0;
  let smoothShield = 0;
  let smoothAecHalo = 0;

  const animateAvatar = (
    rig: ExpressiveAvatarRig,
    elapsed: number,
    mouthOpen: number,
    leanTarget: number,
    headNod: number,
    gestureEnergy: number,
    browLift: number,
    speakingEmphasis: number,
    smoothLeanCurrent: number,
    dt: number,
  ): number => {
    const damp = dt > 0 ? 1 - Math.exp(-7.5 * dt) : 1;
    const nextLean = smoothLeanCurrent + (leanTarget - smoothLeanCurrent) * damp;

    // Breathing + posture lean
    const breath = Math.sin(elapsed * 2.1 + rig.blinkOffset) * 0.012;
    rig.torsoPivot.position.y = 1.08 + breath;
    rig.torsoPivot.rotation.x = nextLean;
    rig.torsoPivot.rotation.y = Math.sin(elapsed * 1.15 + rig.blinkOffset) * 0.04 * (0.4 + gestureEnergy);

    // Expressive head nod + conversational tilt
    rig.headPivot.rotation.x = headNod - nextLean * 0.45;
    rig.headPivot.rotation.y = Math.sin(elapsed * 1.6 + rig.blinkOffset) * 0.075;
    rig.headPivot.rotation.z = Math.sin(elapsed * 1.3 + rig.blinkOffset * 2) * 0.04 * (0.5 + gestureEnergy);

    // Talking mouth cavity & teeth reveal
    const clampedMouth = Math.max(0.03, Math.min(1, mouthOpen));
    rig.mouthOpenMesh.scale.set(1.14 + clampedMouth * 0.14, 0.16 + clampedMouth * 0.78, 0.36);
    rig.teethMesh.visible = clampedMouth > 0.24;

    // Natural periodic eye blink (~every 4.2s)
    const blinkCycle = (elapsed + rig.blinkOffset) % 4.2;
    const blinkSquash = blinkCycle > 4.04 ? Math.max(0.12, Math.abs(Math.cos(((blinkCycle - 4.04) / 0.16) * Math.PI))) : 1.0;
    rig.eyeGroupL.scale.y = blinkSquash;
    rig.eyeGroupR.scale.y = blinkSquash;

    // Eyebrow lift
    rig.browL.position.y = 0.288 + browLift;
    rig.browR.position.y = 0.288 + browLift;

    // Conversational arms & forearm gestures above desk
    const gL = Math.sin(elapsed * 3.1 + rig.blinkOffset) * gestureEnergy;
    const gR = Math.cos(elapsed * 2.7 + rig.blinkOffset * 1.4) * gestureEnergy;
    rig.armPivotL.rotation.x = -0.14 - Math.abs(gL) * 0.18;
    rig.armPivotL.rotation.z = 0.06 + gL * 0.08;
    rig.forearmPivotL.rotation.x = -0.16 + gL * 0.22;

    rig.armPivotR.rotation.x = -0.14 - Math.abs(gR) * 0.18;
    rig.armPivotR.rotation.z = -0.06 + gR * 0.08;
    rig.forearmPivotR.rotation.x = -0.16 + gR * 0.22;

    // Headset LED ring subtle pulse with active speech
    rig.headsetRingMat.emissiveIntensity = 1.15 + speakingEmphasis * 1.45;
    return nextLean;
  };

  const applyMicStatus = (
    mic: DeskCondenserMicRig,
    mode: DeskMicRingMode,
    elapsed: number,
    pulseRate: number,
    seed: number,
  ): void => {
    const spec = MIC_RING_PALETTE[mode];
    scratchColorA.set(spec.color);
    mic.statusRingMat.color.copy(scratchColorA);
    mic.statusRingMat.emissive.copy(scratchColorA);
    mic.collarRingMat.color.copy(scratchColorA);
    mic.collarRingMat.emissive.copy(scratchColorA);
    const pulseWave = 0.8 + 0.25 * Math.sin(elapsed * pulseRate * 2 + seed);
    mic.statusRingMat.emissiveIntensity = spec.intensity * pulseWave;
    mic.collarRingMat.emissiveIntensity = spec.intensity * pulseWave;

    // Latency pulse meter ring expands smoothly on desk surface
    const phaseT = (elapsed * (pulseRate * 0.35) + seed) % 1;
    const ringScale = 0.92 + phaseT * 0.72;
    mic.latencyPulseMesh.scale.set(ringScale, ringScale, 1);
    mic.latencyPulseMat.color.copy(scratchColorA);
    const activeFactor = mode === 'listening' ? 0.22 : 0.78;
    mic.latencyPulseMat.opacity = (1 - phaseT) * activeFactor;
  };

  const update = (
    rawDt: number,
    elapsedSec: number,
    phase: DuplexActivityPhaseId,
    phaseElapsedSec: number,
    aecHealthy: boolean,
  ): DuplexChoreographyFrame => {
    const dt = clampDirectorDelta(rawDt, 0.05);
    const frame = sampleDuplexChoreography(phase, phaseElapsedSec, elapsedSec);

    // 1. Animate Human Caller & AI Voice Host Avatars
    smoothCallerLean = animateAvatar(
      callerAvatar,
      elapsedSec,
      frame.callerMouthOpen,
      frame.callerLeanForward,
      frame.callerHeadNod,
      frame.callerGestureEnergy,
      frame.callerBrowLift,
      frame.callerWaveGain,
      smoothCallerLean,
      dt,
    );

    smoothAiLean = animateAvatar(
      aiAvatar,
      elapsedSec,
      frame.aiMouthOpen,
      frame.aiLeanForward,
      frame.aiHeadNod,
      frame.aiGestureEnergy,
      frame.aiBrowLift,
      frame.aiWaveGain,
      smoothAiLean,
      dt,
    );

    // 2. Desk Condenser Mic Status Rings & Latency Pulse Meters
    applyMicStatus(callerMic, frame.callerMicMode, elapsedSec, frame.latencyPulseRate, 0.15);
    applyMicStatus(aiMic, frame.aiMicMode, elapsedSec, frame.latencyPulseRate, 0.65);

    // Desk console screens & AI floor projection halo
    leftBooth.screenMat.emissiveIntensity = 0.85 + frame.callerWaveGain * 0.9;
    rightBooth.screenMat.emissiveIntensity =
      frame.aiMicMode === 'barge_muted' ? 0.45 : 0.85 + frame.aiWaveGain * 1.1;
    if (rightBooth.holoRingMesh) {
      rightBooth.holoRingMesh.rotation.z = elapsedSec * 0.38;
      const holoScale = 0.98 + 0.03 * Math.sin(elapsedSec * 2.4);
      rightBooth.holoRingMesh.scale.set(holoScale, holoScale, 1);
    }

    // 3. Dual-Channel Traveling Acoustic Waveform Rings across the central duplex bridge
    const bridgeHalf = 2.08;
    for (let i = 0; i < ringCount; i++) {
      // Caller Golden Voice-Wave Rings (Left -> Right)
      const cEntry = callerWaveRings[i];
      const cProg = (elapsedSec * 0.46 + cEntry.offset) % 1;
      const cX = -bridgeHalf + cProg * (bridgeHalf * 2);
      const cEnv = Math.sin(cProg * Math.PI);
      const cScale = 0.62 + cEnv * (0.55 + frame.callerWaveGain * 0.48);
      cEntry.mesh.position.set(cX, 1.72 + Math.sin(cProg * 6.28 + elapsedSec * 3.5) * 0.04, 0.22);
      cEntry.mesh.scale.set(1, cScale, cScale);
      cEntry.mat.opacity = Math.min(0.92, cEnv * 0.72 * frame.callerWaveGain);
      cEntry.mesh.visible = cEntry.mat.opacity > 0.03;

      // AI Cyan Voice-Wave Rings (Right -> Left), cleanly sliced at x = 0 during Barge-In!
      const aEntry = aiWaveRings[i];
      const aProg = (elapsedSec * 0.46 + aEntry.offset) % 1;
      const aX = bridgeHalf - aProg * (bridgeHalf * 2);
      const aEnv = Math.sin(aProg * Math.PI);
      // Cut attenuation left of center shield when Barge-In triggers
      const cutFactor =
        frame.aiStreamCutMix > 0.05 && aX < 0.12
          ? Math.max(0, 1 - frame.aiStreamCutMix * Math.min(1, (0.12 - aX) / 0.35))
          : 1;
      const aScale = (0.58 + aEnv * (0.52 + frame.aiWaveGain * 0.46)) * (0.45 + 0.55 * cutFactor);
      aEntry.mesh.position.set(aX, 1.54 + Math.cos(aProg * 6.28 + elapsedSec * 3.2) * 0.04, -0.14);
      aEntry.mesh.scale.set(1, aScale, aScale);
      aEntry.mat.opacity = Math.min(0.92, aEnv * 0.72 * frame.aiWaveGain * cutFactor);
      aEntry.mesh.visible = aEntry.mat.opacity > 0.03;
    }

    // 4. Barge-In Interruption Shield (<300ms Amber-Emerald VAD Burst)
    const damp = dt > 0 ? 1 - Math.exp(-9.0 * dt) : 1;
    smoothShield += (frame.bargeShieldPulse - smoothShield) * damp;
    const shieldScale = 0.88 + smoothShield * 0.28;
    shieldAmberRing.scale.set(shieldScale, shieldScale, shieldScale);
    shieldAmberRing.rotation.z = elapsedSec * 1.1;
    shieldAmberMat.opacity = Math.min(0.95, smoothShield * 0.92);
    shieldAmberRing.visible = smoothShield > 0.04;

    shieldGyroRing.scale.set(shieldScale, shieldScale, shieldScale);
    shieldGyroRing.rotation.y = elapsedSec * 1.35;
    shieldGyroRing.rotation.z = 0.22 + Math.sin(elapsedSec * 2.4) * 0.12;
    shieldGyroRing.visible = smoothShield > 0.04;

    const innerScale = 0.84 + smoothShield * 0.22;
    shieldEmeraldRing.scale.set(innerScale, innerScale, innerScale);
    shieldEmeraldRing.rotation.z = -elapsedSec * 1.45;
    shieldEmeraldMat.opacity = Math.min(0.92, smoothShield * 0.88);
    shieldEmeraldRing.visible = smoothShield > 0.04;

    shieldDisc.scale.set(shieldScale, shieldScale, shieldScale);
    shieldDiscMat.opacity = Math.min(0.36, smoothShield * 0.32);
    shieldDisc.visible = smoothShield > 0.04;

    // 5. Echo Clean (AEC 100%) Emerald Verification Halos crowning BOTH booths + center
    smoothAecHalo += (frame.aecHaloPulse - smoothAecHalo) * damp;
    scratchColorB.set(aecHealthy ? '#22d69c' : '#f44965');
    aecHaloMat.color.copy(scratchColorB);
    aecHaloMat.opacity = Math.min(0.88, smoothAecHalo * 0.78);
    const haloScale = 0.94 + smoothAecHalo * 0.1;
    callerAecHalo.scale.set(haloScale, 1, haloScale);
    callerAecHalo.rotation.y = elapsedSec * 0.55;
    aiAecHalo.scale.set(haloScale, 1, haloScale);
    aiAecHalo.rotation.y = -elapsedSec * 0.55;
    centerAecHalo.scale.set(1, haloScale, haloScale);
    centerAecHalo.rotation.x = elapsedSec * 0.4;
    const halosVisible = smoothAecHalo > 0.06;
    callerAecHalo.visible = halosVisible;
    aiAecHalo.visible = halosVisible;
    centerAecHalo.visible = halosVisible;

    return frame;
  };

  return {
    group,
    callerPickables: [callerMic.pickMesh],
    aiPickables: [aiMic.pickMesh],
    update,
  };
}
