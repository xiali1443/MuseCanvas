import { defineConfig } from 'vitest/config'
export default defineConfig({
  test: {
    include: ['tests/contracts/**/*.test.ts','tests/audio/**/*.test.ts','tests/export/**/*.test.ts','tests/editor/**/*.test.ts','tests/renderer/**/*.test.ts','tests/project/**/*.test.ts','tests/storage/**/*.test.ts','tests/ai/**/*.test.ts','tests/extended-export/**/*.test.ts','tests/song-ai/**/*.test.ts','tests/song-ai-ui/**/*.test.ts','tests/lite/**/*.test.ts'],
    environment:'node',
    testTimeout:20_000,
    maxWorkers:2,
  }
})
