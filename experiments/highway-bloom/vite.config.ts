import {defineConfig} from 'vite'
// Shared repository can be actively edited by other agents; the standalone
// browser probe must not reload mid-frame due to their unrelated changes.
export default defineConfig({server:{hmr:false,watch:null,strictPort:true}})
