import * as THREE from 'three';

export interface StudioPmremRig {
  readonly texture: THREE.Texture;
  applyToScene(scene: THREE.Scene, intensity?: number): void;
  dispose(): void;
}

interface EnvPanelSpec {
  readonly position: readonly [number, number, number];
  readonly lookAt: readonly [number, number, number];
  readonly size: readonly [number, number];
  readonly colorHex: string;
  readonly intensity: number;
}

function buildPmremFromStudioScene(
  pmrem: THREE.PMREMGenerator,
  zenithHex: string,
  horizonHex: string,
  groundHex: string,
  panels: readonly EnvPanelSpec[],
  sigma: number,
): THREE.WebGLRenderTarget {
  const envScene = new THREE.Scene();
  const disposables: Array<{ dispose(): void }> = [];

  const domeGeo = new THREE.SphereGeometry(48, 28, 18);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uZenith: { value: new THREE.Color(zenithHex) },
      uHorizon: { value: new THREE.Color(horizonHex) },
      uGround: { value: new THREE.Color(groundHex) },
    },
    vertexShader: `
      varying vec3 vWorldDir;
      void main() {
        vWorldDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uZenith;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      varying vec3 vWorldDir;
      void main() {
        float h = vWorldDir.y;
        vec3 col = h >= 0.0
          ? mix(uHorizon, uZenith, pow(clamp(h, 0.0, 1.0), 0.55))
          : mix(uHorizon * 0.78, uGround, pow(clamp(-h, 0.0, 1.0), 0.45));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  envScene.add(new THREE.Mesh(domeGeo, domeMat));
  disposables.push(domeGeo, domeMat);

  const planeGeo = new THREE.PlaneGeometry(1, 1);
  disposables.push(planeGeo);

  for (const spec of panels) {
    const col = new THREE.Color(spec.colorHex).multiplyScalar(spec.intensity);
    const panelMat = new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide, toneMapped: false });
    const mesh = new THREE.Mesh(planeGeo, panelMat);
    mesh.position.set(spec.position[0], spec.position[1], spec.position[2]);
    mesh.scale.set(spec.size[0], spec.size[1], 1);
    mesh.lookAt(spec.lookAt[0], spec.lookAt[1], spec.lookAt[2]);
    envScene.add(mesh);
    disposables.push(panelMat);
  }

  const target = pmrem.fromScene(envScene, sigma);
  for (const item of disposables) item.dispose();
  return target;
}

class SinglePresetPMREM implements StudioPmremRig {
  private readonly target: THREE.WebGLRenderTarget;
  private readonly defaultIntensity: number;
  private isDisposed = false;

  public constructor(target: THREE.WebGLRenderTarget, defaultIntensity: number) {
    this.target = target;
    this.defaultIntensity = defaultIntensity;
  }

  public get texture(): THREE.Texture {
    return this.target.texture;
  }

  /** Rule 10: dirty-check scene.environment so materials are never invalidated redundantly. */
  public applyToScene(scene: THREE.Scene, intensity = this.defaultIntensity): void {
    if (this.isDisposed) return;
    if (scene.environment !== this.target.texture) {
      scene.environment = this.target.texture;
    }
    scene.environmentIntensity = intensity;
  }

  public dispose(): void {
    if (this.isDisposed) return;
    this.isDisposed = true;
    this.target.dispose();
  }
}

/**
 * Abbey-Road Smoked-Walnut Mastering Room IBL: overhead silk diffuser softbox,
 * warm champagne-gold key strip, cool cyan monitor rim and low walnut bounce.
 */
export class AtelierSoftboxPMREM extends SinglePresetPMREM {
  public constructor(renderer: THREE.WebGLRenderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const target = buildPmremFromStudioScene(
      pmrem,
      '#2a2622',
      '#3a3129',
      '#16110d',
      [
        { position: [0, 22, 2], lookAt: [0, 0, 0], size: [26, 7.5], colorHex: '#fff3e2', intensity: 4.6 },
        { position: [18, 10, 12], lookAt: [0, 2, 0], size: [12, 16], colorHex: '#ffd9a8', intensity: 3.5 },
        { position: [-19, 9, -11], lookAt: [0, 2, 0], size: [10, 15], colorHex: '#9fe7ff', intensity: 2.6 },
        { position: [0, -14, 10], lookAt: [0, 0, 0], size: [24, 14], colorHex: '#6b4f38', intensity: 0.85 },
      ],
      0.025,
    );
    pmrem.dispose();
    super(target, 1.0);
  }
}

/**
 * Obsidian Night Control-Room IBL: precision LED bays, bioluminescent cyan perimeter
 * rim and a diagnostic champagne kicker over deep obsidian reflections.
 */
export class ObsidianLabPMREM extends SinglePresetPMREM {
  public constructor(renderer: THREE.WebGLRenderer) {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const target = buildPmremFromStudioScene(
      pmrem,
      '#04070f',
      '#0b1424',
      '#020409',
      [
        { position: [-7, 22, 0], lookAt: [-7, 0, 0], size: [3.2, 28], colorHex: '#d8f3ff', intensity: 3.8 },
        { position: [7, 22, 0], lookAt: [7, 0, 0], size: [3.2, 28], colorHex: '#b3e3ff', intensity: 3.4 },
        { position: [-20, 7, -12], lookAt: [0, 2, 0], size: [18, 4.5], colorHex: '#2fd6ff', intensity: 3.0 },
        { position: [20, 6, 12], lookAt: [0, 2, 0], size: [14, 4.0], colorHex: '#ffc46b', intensity: 2.2 },
      ],
      0.02,
    );
    pmrem.dispose();
    super(target, 0.9);
  }
}
