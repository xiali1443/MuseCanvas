import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
export default defineConfig({
  base: './',
  plugins: [vue()],
  server: {host:'127.0.0.1'},
  preview: {host:'127.0.0.1'},
  build: {target:'es2022', assetsInlineLimit:0},
  worker: {format:'es'}
})
