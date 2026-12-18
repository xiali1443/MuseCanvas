import { defineConfig } from 'vitest/config'
export default defineConfig({test:{include:['tests/acceptance/v03_contract_oracle.test.ts'],environment:'node'}})
