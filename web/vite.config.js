import { defineConfig } from 'vite';

// Relative base so the build works on GitHub Pages under /ISS-Mimic-3D/.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 1500 } });
