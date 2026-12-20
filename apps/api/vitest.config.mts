import { resolve } from 'node:path';
import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Tests use the shared package's source, so they never run against a stale build.
  resolve: { alias: { '@forma/shared': resolve(import.meta.dirname, '../../packages/shared/src/index.ts') } },
  plugins: [
    // SWC keeps Nest's decorator metadata, which esbuild drops.
    swc.vite({
      jsc: {
        target: 'es2022',
        parser: { syntax: 'typescript', decorators: true },
        transform: { legacyDecorator: true, decoratorMetadata: true },
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    globalSetup: ['test/global-setup.ts'],
    testTimeout: 30_000,
    hookTimeout: 120_000,
    // One shared in-process database and one Redis: files run one after another.
    fileParallelism: false,
    pool: 'forks',
  },
});
