import {defineConfig} from 'vitest/config'
export default defineConfig({test:{include:['tests/song-ai-ui/**/*.test.ts'],environment:'node',maxWorkers:2}})
