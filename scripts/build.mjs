import { copyFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
rmSync('dist', { recursive: true, force: true });
for (const project of ['.', 'apps/web']) {
  execFileSync(process.execPath, [tsc, '-p', project], { stdio: 'inherit' });
}
for (const file of ['index.html', 'studio.css', 'sample.svg']) {
  copyFileSync('apps/web/' + file, 'dist/client/apps/web/' + file);
}
