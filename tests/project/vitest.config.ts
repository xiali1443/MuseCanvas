import {defineConfig} from 'vitest/config'
export default defineConfig({test:{include:['tests/project/*.test.ts'],environment:'node',maxWorkers:1}})
