import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

/** The offline specs open "Crate Compass.html" from disk, so it is built fresh before any test runs. */
export default function globalSetup(): void {
  execFileSync(process.execPath, [fileURLToPath(new URL('../scripts/build-offline.mjs', import.meta.url))], { stdio: 'inherit' });
}
