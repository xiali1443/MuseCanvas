import {defineConfig} from 'vite'
export default defineConfig({cacheDir:'tests/extended-export/.vite-browser-cache',server:{host:'127.0.0.1',strictPort:true,fs:{strict:true}}})
