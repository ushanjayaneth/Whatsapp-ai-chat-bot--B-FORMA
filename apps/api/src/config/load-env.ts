import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Development convenience: read a `.env` file from the working directory or the repository root. Variables that are
 * already set (Docker, CI, the shell) always win. Production containers get their configuration from the environment.
 */
for (const dir of [process.cwd(), resolve(process.cwd(), '../..')]) {
  const file = resolve(dir, '.env');
  if (existsSync(file)) {
    process.loadEnvFile(file);
    break;
  }
}
