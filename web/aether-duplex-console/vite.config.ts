import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    chunkSizeWarningLimit: 700,
    rollupOptions: {
      output: {
        manualChunks(id) {
          // Rule 5: Normalize Windows backslashes so vendor chunks never collapse into index.js
          const n = id.split('\\').join('/');

          if (
            n.includes('node_modules/react/') ||
            n.includes('node_modules/react-dom/') ||
            n.includes('node_modules/scheduler/')
          ) {
            return 'vendor-react';
          }
          if (n.includes('node_modules/three/')) {
            return 'vendor-three';
          }
          if (
            n.includes('preload-helper') ||
            n.includes('/src/graphics/') ||
            n.includes('/src/scene/') ||
            n.includes('/src/components/AcousticStudioStage') ||
            n.includes('/src/engines/duplexEngine') ||
            n.includes('/src/engines/duplexActivityDirector') ||
            n.includes('/src/i18n/translations') ||
            n.includes('/src/utils/studioMotion')
          ) {
            return 'studio-3d';
          }
          // Rule 5: Group ALL below-the-fold labs & audio synth into ONE strictly deferred workbench-deep chunk!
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
        },
      },
    },
  },
});
