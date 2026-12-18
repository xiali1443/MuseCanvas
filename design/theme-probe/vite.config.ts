import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
const root = fileURLToPath(new URL('../../', import.meta.url))
const here = fileURLToPath(new URL('./', import.meta.url))
export default defineConfig({
  root,
  base: './',
  plugins: [vue()],
  build: {
    target: 'es2022',
    assetsInlineLimit: 0,
    outDir: here + 'dist',
    emptyOutDir: true,
    rolldownOptions: { input: here + 'index.html' },
  }
})
