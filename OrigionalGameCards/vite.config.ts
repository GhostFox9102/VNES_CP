import { defineConfig } from 'vite';


export default defineConfig({
  // 使用相对路径，确保构建产物可直接用于 Electron file://、Capacitor 与 GitHub Pages 子路径
  base: './',
  build: {
    outDir: 'dist',
    target: 'es2020',
  },
});