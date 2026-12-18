import {defineConfig} from 'vitest/config'
export default defineConfig({test:{include:['tests/song-ai/**/*.test.ts'],environment:'node',maxWorkers:2,testTimeout:20000}})
