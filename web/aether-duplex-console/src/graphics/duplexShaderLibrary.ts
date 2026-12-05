import * as THREE from 'three';

/**
 * Aether Voice Duplex bespoke GLSL library (Wave 11 Squadron 11H Section 1).
 * Every material is tagged via `userData.tvtCustomShader` so the stage telemetry
 * counts unique custom shader programs honestly.
 *
 * 1. AcousticDuplexWaveGLSL       - counter-propagating harmonic voice ribbons with the
 *                                   analytical 80 ms exp(-4.60517 t / T) -40 dB barge-in fade.
 * 2. BargeInCancellationPlaneGLSL - interruption cancellation membrane (VAD ripple + AEC ERLE glow).
 * 3. CardioidPickupFieldGLSL      - volumetric condenser cardioid pickup lobe / iris halo.
 * 4. JitterBufferCutawayGLSL      - section-cut NetEQ jitter-buffer glass housing.
 * 5. OpusPacketConduitGLSL        - RTP/Opus packet stream conduit (FEC amber, PLC violet gaps).
 * 6. MelBarGlassGLSL              - per-instance emissive Mel bar injection (onBeforeCompile).
 */

export const ACOUSTIC_DUPLEX_WAVE_VERTEX = /* glsl */ `
  uniform float uTime;
  uniform float uDir;
  uniform float uAmp;
  uniform float uX0;
  uniform float uX1;
  uniform float uIrisX;
  uniform float uBarge;
  uniform float uFadeMs;
  uniform float uMsPerUnit;
  uniform float uPulseX;
  uniform float uPulseAmp;
  uniform float uIsDownlink;
  uniform float uSpeed;
  varying float vAlong;
  varying float vAcross;
  varying float vGain;
  varying float vPulse;
  varying vec3 vNormalW;
  varying vec3 vViewDir;

  void main() {
    vec3 p = position;
    float s = p.x;
    float along = clamp((s - uX0) / (uX1 - uX0), 0.0, 1.0);
    float env = smoothstep(0.0, 0.12, along) * (1.0 - smoothstep(0.82, 1.0, along));

    float downstream = uIsDownlink > 0.5 ? max(0.0, uIrisX - s) : 0.0;
    float tau = downstream * uMsPerUnit;
    float fade = exp(-4.60517 * tau / max(uFadeMs, 1.0));
    float gain = mix(1.0, fade, uBarge);

    float pulse = uPulseAmp * exp(-pow((s - uPulseX) * 2.2, 2.0));
    float phase = s * 3.1 - uDir * uTime * uSpeed;
    float harmonic =
      0.55 * sin(phase) +
      0.27 * sin(phase * 2.03 + 1.1) +
      0.14 * sin(phase * 3.07 + 2.3) +
      0.07 * sin(phase * 5.11 + 0.4);
    float amp = uAmp * env * gain * (1.0 + pulse);
    float twist = 0.9 * sin(phase * 0.5 + uTime * 0.35) * env;
    float w = p.z;
    p.y += harmonic * amp + w * sin(twist) * 0.6;
    p.z = w * cos(twist);

    vAlong = along;
    vAcross = position.z;
    vGain = gain * env;
    vPulse = pulse;
    vec4 world = modelMatrix * vec4(p, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * vec3(0.0, cos(twist), -sin(twist)));
    vViewDir = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const ACOUSTIC_DUPLEX_WAVE_FRAGMENT = /* glsl */ `
  uniform vec3 uColor;
  uniform vec3 uColorHot;
  uniform vec3 uCancelColor;
  uniform float uTime;
  uniform float uBarge;
  uniform float uOpacity;
  uniform float uIsDownlink;
  varying float vAlong;
  varying float vAcross;
  varying float vGain;
  varying float vPulse;
  varying vec3 vNormalW;
  varying vec3 vViewDir;

  void main() {
    float edge = 1.0 - smoothstep(0.08, 0.22, abs(vAcross));
    float fres = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 2.0);
    float bands = 0.55 + 0.45 * sin(vAlong * 140.0 - uTime * 6.0);
    vec3 col = mix(uColor, uColorHot, clamp(edge * 0.6 + vPulse * 0.8, 0.0, 1.0));
    col *= 0.75 + 0.35 * bands + fres * 0.55;
    float cancelled = uIsDownlink * uBarge * (1.0 - clamp(vGain * 1.4, 0.0, 1.0));
    col = mix(col, uCancelColor, cancelled * 0.7);
    float alpha = uOpacity * clamp(vGain * 1.15 + edge * 0.25 + cancelled * 0.35, 0.0, 1.0);
    alpha *= smoothstep(0.0, 0.04, vAlong) * (1.0 - smoothstep(0.96, 1.0, vAlong));
    gl_FragColor = vec4(col, alpha);
  }
`;

export interface AcousticDuplexWaveOptions {
  readonly color: THREE.ColorRepresentation;
  readonly colorHot: THREE.ColorRepresentation;
  readonly dir: 1 | -1;
  readonly x0: number;
  readonly x1: number;
  readonly isDownlink: boolean;
  readonly amp?: number;
}

export function createAcousticDuplexWaveMaterial(opts: AcousticDuplexWaveOptions): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: ACOUSTIC_DUPLEX_WAVE_VERTEX,
    fragmentShader: ACOUSTIC_DUPLEX_WAVE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uDir: { value: opts.dir },
      uAmp: { value: opts.amp ?? 0.24 },
      uX0: { value: opts.x0 },
      uX1: { value: opts.x1 },
      uIrisX: { value: 0 },
      uBarge: { value: 0 },
      uFadeMs: { value: 80 },
      uMsPerUnit: { value: 42 },
      uPulseX: { value: -99 },
      uPulseAmp: { value: 0 },
      uIsDownlink: { value: opts.isDownlink ? 1 : 0 },
      uSpeed: { value: 2.4 },
      uColor: { value: new THREE.Color(opts.color) },
      uColorHot: { value: new THREE.Color(opts.colorHot) },
      uCancelColor: { value: new THREE.Color('#ff3b5c') },
      uOpacity: { value: 0.92 },
    },
  });
  mat.userData.tvtCustomShader = 'AcousticDuplexWaveGLSL';
  return mat;
}

export const CANCELLATION_PLANE_VERTEX = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  void main() {
    vUv = uv;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const CANCELLATION_PLANE_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uFlash;
  uniform float uHealthy;
  uniform float uVadOpen;
  uniform vec3 uHealthyColor;
  uniform vec3 uFaultColor;
  uniform vec3 uFlashColor;
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  void main() {
    vec2 c = vUv - 0.5;
    float r = length(c) * 2.0;
    if (r > 1.0) discard;
    float ang = atan(c.y, c.x);
    float ripple = 0.5 + 0.5 * sin(r * 34.0 - uTime * 7.0);
    float blades = smoothstep(0.92, 1.0, 0.5 + 0.5 * cos(ang * 12.0 + r * 4.0));
    float rim = smoothstep(0.82, 0.98, r);
    vec3 base = mix(uFaultColor, uHealthyColor, uHealthy);
    vec3 col = base * (0.35 + 0.65 * ripple * (0.4 + uVadOpen * 0.6)) + rim * base * 0.9 + blades * 0.25;
    col = mix(col, uFlashColor, uFlash * (1.0 - r * 0.45));
    float fres = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 1.5);
    float alpha = 0.18 + 0.22 * ripple * (1.0 - r) + rim * 0.45 + uFlash * 0.45 + fres * 0.15;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.92));
  }
`;

export function createBargeInCancellationPlaneMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: CANCELLATION_PLANE_VERTEX,
    fragmentShader: CANCELLATION_PLANE_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uFlash: { value: 0 },
      uHealthy: { value: 1 },
      uVadOpen: { value: 0.5 },
      uHealthyColor: { value: new THREE.Color('#3ee6c4') },
      uFaultColor: { value: new THREE.Color('#ff5a4e') },
      uFlashColor: { value: new THREE.Color('#ff2f6d') },
    },
  });
  mat.userData.tvtCustomShader = 'BargeInCancellationPlaneGLSL';
  return mat;
}

export const CARDIOID_FIELD_VERTEX = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec3 vLocal;
  void main() {
    vLocal = position;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const CARDIOID_FIELD_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uIntensity;
  uniform vec3 uColor;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  varying vec3 vLocal;
  void main() {
    float fres = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 2.2);
    float shells = 0.5 + 0.5 * sin(length(vLocal) * 26.0 - uTime * 3.2);
    float alpha = (fres * 0.55 + shells * 0.08) * uIntensity;
    gl_FragColor = vec4(uColor * (0.8 + fres), clamp(alpha, 0.0, 0.75));
  }
`;

export function createCardioidPickupFieldMaterial(color: THREE.ColorRepresentation): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: CARDIOID_FIELD_VERTEX,
    fragmentShader: CARDIOID_FIELD_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uIntensity: { value: 0.8 },
      uColor: { value: new THREE.Color(color) },
    },
  });
  mat.userData.tvtCustomShader = 'CardioidPickupFieldGLSL';
  return mat;
}

export const JITTER_CUTAWAY_VERTEX = /* glsl */ `
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vViewDir = normalize(cameraPosition - world.xyz);
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

export const JITTER_CUTAWAY_FRAGMENT = /* glsl */ `
  uniform float uCut;
  uniform float uCutZ;
  uniform vec3 uGlassColor;
  uniform vec3 uCapColor;
  varying vec3 vWorld;
  varying vec3 vNormalW;
  varying vec3 vViewDir;
  void main() {
    float cutDist = vWorld.z - uCutZ;
    if (uCut > 0.5 && cutDist > 0.0) discard;
    float fres = pow(1.0 - abs(dot(normalize(vNormalW), normalize(vViewDir))), 2.0);
    float hatch = step(0.5, fract((vWorld.x + vWorld.y) * 18.0));
    float capBand = uCut * (1.0 - smoothstep(0.0, 0.02, abs(cutDist)));
    vec3 col = uGlassColor * (0.6 + fres * 0.9) + capBand * uCapColor * (0.7 + hatch * 0.6);
    float alpha = 0.16 + fres * 0.5 + capBand * 0.8;
    gl_FragColor = vec4(col, clamp(alpha, 0.0, 0.95));
  }
`;

export function createJitterBufferCutawayMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: JITTER_CUTAWAY_VERTEX,
    fragmentShader: JITTER_CUTAWAY_FRAGMENT,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: {
      uCut: { value: 0 },
      uCutZ: { value: 0 },
      uGlassColor: { value: new THREE.Color('#9fdcff') },
      uCapColor: { value: new THREE.Color('#f5c76b') },
    },
  });
  mat.userData.tvtCustomShader = 'JitterBufferCutawayGLSL';
  return mat;
}

export const PACKET_CONDUIT_VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const PACKET_CONDUIT_FRAGMENT = /* glsl */ `
  uniform float uTime;
  uniform float uLoss;
  uniform float uFec;
  uniform vec3 uFlowColor;
  uniform vec3 uFecColor;
  uniform vec3 uPlcColor;
  varying vec2 vUv;
  float hash(float n) { return fract(sin(n) * 43758.5453); }
  void main() {
    float cells = 46.0;
    float x = vUv.x * cells - uTime * 2.6;
    float id = floor(x);
    float f = fract(x);
    float packet = smoothstep(0.08, 0.18, f) * (1.0 - smoothstep(0.62, 0.72, f));
    float lost = step(1.0 - uLoss, hash(id * 12.9898));
    vec3 lostCol = mix(uPlcColor, uFecColor, uFec);
    vec3 col = mix(uFlowColor, lostCol, lost);
    float ring = 0.55 + 0.45 * sin(vUv.y * 6.2831);
    float alpha = packet * (0.55 + 0.4 * ring);
    gl_FragColor = vec4(col * (0.9 + ring * 0.4), alpha);
  }
`;

export function createOpusPacketConduitMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    vertexShader: PACKET_CONDUIT_VERTEX,
    fragmentShader: PACKET_CONDUIT_FRAGMENT,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: { value: 0 },
      uLoss: { value: 0.04 },
      uFec: { value: 1 },
      uFlowColor: { value: new THREE.Color('#56f0d2') },
      uFecColor: { value: new THREE.Color('#ffb547') },
      uPlcColor: { value: new THREE.Color('#b18cff') },
    },
  });
  mat.userData.tvtCustomShader = 'OpusPacketConduitGLSL';
  return mat;
}

/**
 * Beveled glass-and-brass Mel-spectrum bars: MeshStandardMaterial (PBR + PMREM) with a
 * GLSL injection that turns per-instance color into a height-graded emissive glow.
 */
export function createMelBarGlassMaterial(params: {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  roughnessMap: THREE.Texture;
  metalnessMap?: THREE.Texture;
}): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: '#f3e3c2',
    map: params.map,
    normalMap: params.normalMap,
    roughnessMap: params.roughnessMap,
    metalnessMap: params.metalnessMap,
    metalness: 0.55,
    roughness: 0.28,
    normalScale: new THREE.Vector2(0.24, 0.24),
  });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vBarY;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvBarY = position.y;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vBarY;')
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        #ifdef USE_INSTANCING_COLOR
          totalEmissiveRadiance += vColor * (0.35 + 0.9 * smoothstep(0.0, 1.0, vBarY));
        #endif`,
      );
  };
  mat.customProgramCacheKey = () => 'MelBarGlassGLSL';
  mat.userData.tvtCustomShader = 'MelBarGlassGLSL';
  return mat;
}
