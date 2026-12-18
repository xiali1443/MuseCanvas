import {defineConfig} from 'vitest/config'
export default defineConfig({test:{include:['tests/ai/**/*.test.ts'],environment:'node',testTimeout:15000,maxWorkers:2}})
