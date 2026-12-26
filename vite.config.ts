import {defineConfig} from 'vitest/config';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
export default defineConfig({
  plugins:[react(),tailwindcss()],
  server:{allowedHosts:['terminal.local']},
  test:{environment:'jsdom'},
  build:{outDir:'dist',sourcemap:false,rollupOptions:{output:{manualChunks:{map:['leaflet'],charts:['recharts']}}}}
});
