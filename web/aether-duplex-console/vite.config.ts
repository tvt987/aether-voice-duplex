import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export const LAZY_PRELOAD_EXCLUDES = [
  'ProjectDocsDrawer',
  'workbench-deep',
  'postprocessing',
  'three-postprocessing',
] as const;

export function resolveStudioPreloadDependencies(
  _filename: string,
  deps: string[],
): string[] {
  return deps.filter(
    (dep) => !LAZY_PRELOAD_EXCLUDES.some((excluded) => dep.includes(excluded)),
  );
}

export function resolveStudioManualChunk(id: string): string | undefined {
  // Normalize Windows backslashes so vendor chunks never collapse into index.js
  const n = id.split('\\').join('/');

  // Keep React runtime and vite/preload-helper inside lightweight vendor-react chunk
  // so preload-helper is NEVER hoisted into heavy 3D or vendor-three chunks.
  if (
    n.includes('node_modules/react/') ||
    n.includes('node_modules/react-dom/') ||
    n.includes('node_modules/scheduler/') ||
    n.includes('preload-helper')
  ) {
    return 'vendor-react';
  }

  // Isolate optional discrete-GPU postprocessing passes into a strictly lazy chunk
  if (
    n.includes('node_modules/three/examples/jsm/postprocessing/') ||
    n.includes('node_modules/three/examples/jsm/shaders/')
  ) {
    return 'three-postprocessing';
  }

  if (n.includes('node_modules/three/')) {
    return 'vendor-three';
  }

  // Strictly 3D-stage-only modules stay in studio-3d (never statically imported by index.js)
  if (
    n.includes('/src/graphics/') ||
    n.includes('/src/scene/') ||
    n.includes('/src/components/AcousticStudioStage') ||
    n.includes('/src/engines/duplexActivityDirector') ||
    n.includes('/src/engines/studioGuidedTour') ||
    n.includes('/src/engines/studioVoiceAudioFoley')
  ) {
    return 'studio-3d';
  }

  // Group ALL below-the-fold labs & legacy audio synth into ONE strictly deferred workbench-deep chunk
  if (
    n.includes('/src/components/DeepWorkbench') ||
    n.includes('/src/components/LatencyWaterfallSvg') ||
    n.includes('/src/components/FadeEnvelopeSvg') ||
    n.includes('/src/components/NetEqLabPanel') ||
    n.includes('/src/components/NetEqJitterSvg') ||
    n.includes('/src/components/SlaGatePanel') ||
    n.includes('/src/components/EdgeMediaRouterPanel') ||
    n.includes('/src/components/EdgeMediaRouterSvg') ||
    n.includes('/src/components/SemanticEndpointingPanel') ||
    n.includes('/src/components/EndpointingParetoSvg') ||
    n.includes('/src/engines/goldenParity') ||
    n.includes('/src/audio/duplexAudioSynth')
  ) {
    return 'workbench-deep';
  }

  return undefined;
}

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 700,
    modulePreload: {
      polyfill: true,
      resolveDependencies: resolveStudioPreloadDependencies,
    },
    rollupOptions: {
      output: {
        manualChunks: resolveStudioManualChunk,
      },
    },
  },
});
