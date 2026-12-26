import {defineConfig} from 'vite';
import tailwind from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
export default defineConfig({plugins:[react(),tailwind()],build:{assetsInlineLimit:Infinity,lib:{entry:'src/main.tsx',name:'Trailforge',formats:['iife'],fileName:()=>'editor.js',cssFileName:'editor'},rollupOptions:{output:{inlineDynamicImports:true}}},define:{'process.env.NODE_ENV':'"production"'}});
