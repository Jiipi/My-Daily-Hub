import { spawn } from 'node:child_process';
import path from 'node:path';

const viteCli = path.resolve('node_modules', 'vite', 'bin', 'vite.js');

const apiProc = spawn(
  process.execPath,
  ['--import', 'tsx', '--watch', 'src/server/node-server.ts'],
  {
    stdio: ['pipe', 'inherit', 'inherit'],
    env: {
      ...process.env,
      APP_ENV: process.env.APP_ENV || 'development',
      HOST: process.env.HOST || '127.0.0.1',
      PORT: process.env.PORT || '3100'
    }
  }
);

const viteProc = spawn(process.execPath, [viteCli], {
  stdio: ['pipe', 'inherit', 'inherit'],
  env: process.env
});

function shutdown(code = 0) {
  apiProc.kill('SIGTERM');
  viteProc.kill('SIGTERM');
  process.exit(code);
}

apiProc.on('exit', (code) => {
  if (code && code !== 0) shutdown(code);
});

viteProc.on('exit', (code) => {
  shutdown(code ?? 0);
});

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
