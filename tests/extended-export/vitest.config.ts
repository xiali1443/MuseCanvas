import {defineConfig} from 'vitest/config'
export default defineConfig({test:{include:['tests/extended-export/**/*.test.ts'],environment:'node',maxWorkers:2,testTimeout:15000}})
