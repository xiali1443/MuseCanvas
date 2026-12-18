import { defineConfig } from 'vitest/config'
export default defineConfig({test:{include:['tests/acceptance/audio_oracle.test.ts'],environment:'node'}})
