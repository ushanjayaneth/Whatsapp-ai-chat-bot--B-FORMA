// Loads the repository-root .env for command-line scripts. Variables already set always win.
for (const path of ['../../.env', '.env']) {
  try {
    process.loadEnvFile(path);
  } catch {
    /* not present */
  }
}
