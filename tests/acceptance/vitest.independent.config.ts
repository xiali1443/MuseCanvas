import { defineConfig } from 'vitest/config'
export default defineConfig({test:{include:['tests/acceptance/contracts_probe.test.ts'],environment:'node'}})
