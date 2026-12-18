import { defineConfig } from 'vitest/config';
export default defineConfig({test:{include:['experiments/ai-export/tests/*.test.ts'],environment:'node',maxWorkers:1}});
