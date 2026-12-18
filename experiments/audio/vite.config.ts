import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url));
export default defineConfig({root,base:'./',server:{host:'127.0.0.1',strictPort:true},build:{outDir:fileURLToPath(new URL('./dist/',import.meta.url)),emptyOutDir:true,rolldownOptions:{input:fileURLToPath(new URL('./index.html',import.meta.url))}}});
