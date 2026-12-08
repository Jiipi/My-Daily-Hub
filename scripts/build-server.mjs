import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const outDir = path.resolve(process.cwd(), 'dist', 'server');
fs.mkdirSync(outDir, { recursive: true });

await build({
  entryPoints: {
    'node-server': 'src/server/node-server.ts',
    cron: 'src/server/cron.ts'
  },
  outdir: outDir,
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'esm',
  packages: 'external',
  sourcemap: true,
  outExtension: { '.js': '.mjs' }
});

console.log('Built Node.js server bundles to dist/server/*.mjs');
