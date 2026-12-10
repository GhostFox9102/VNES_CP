import path from 'node:path';
import { defineConfig } from 'vite';


export default defineConfig({
  base: './',
  publicDir: path.resolve(__dirname, '../OrigionalGameCards/assets'),
  server: {
    fs: {
      // 允许 Vite 读取同级 ../OrigionalGameCards 源码与字体资源
      allow: ['..'],
    },
  },
  build: {
    outDir: 'dist-renderer',
    emptyOutDir: true,
    target: 'es2020',
    rollupOptions: {
      input: path.resolve(__dirname, 'workbench.html'),
    },
  },
});