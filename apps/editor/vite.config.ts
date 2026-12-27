import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Host 0.0.0.0 so the dev server is reachable from the Arena live preview
// and from the Tauri webview (http://localhost:5173) alike.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    // Accept the Arena live-preview proxy host as well as localhost (Tauri).
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 4173,
  },
  envPrefix: ['VITE_', 'TAURI_'],
  build: {
    target: process.env.TAURI_ENV_PLATFORM === 'windows' ? 'chrome105' : 'es2022',
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
  },
});
