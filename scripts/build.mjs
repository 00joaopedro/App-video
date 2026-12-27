import sharp from 'sharp';
import { copyFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const tsc = createRequire(import.meta.url).resolve('typescript/bin/tsc');
rmSync('dist', { recursive: true, force: true });
for (const project of ['.', 'apps/web']) {
  execFileSync(process.execPath, [tsc, '-p', project], { stdio: 'inherit' });
}
for (const file of ['index.html', 'studio.css', 'sample.svg', 'app.webmanifest']) {
  copyFileSync('apps/web/' + file, 'dist/client/apps/web/' + file);
}

// Reutilizar a marca geométrica do cabeçalho, sem gravar imagens do piloto.
const brand = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="512" height="512"><rect width="32" height="32" rx="10" fill="#173e34"/><circle cx="21" cy="10" r="4" fill="#ffae68"/><path d="M5 22 12 10l4 7 3-3 8 10H5Z" fill="#d4edb5"/></svg>');
for (const size of [192,512]) {
  await sharp(brand).resize(size,size).png().toFile('dist/client/apps/web/icon-'+size+'.png');
}
