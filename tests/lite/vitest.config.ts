import {defineConfig} from 'vitest/config'
export default defineConfig({test:{include:['tests/lite/**/*.test.ts'],environment:'node',maxWorkers:2,testTimeout:15000}})
