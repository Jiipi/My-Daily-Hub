import { spawn } from 'node:child_process';

const isWindows = process.platform === 'win32';
const npxCmd = isWindows ? 'npx.cmd' : 'npx';

const apiProc = spawn(npxCmd, ['tsx', 'watch', 'src/server/node-server.ts'], {
  stdio: 'inherit',
  env: {
    ...process.env,
    APP_ENV: process.env.APP_ENV || 'development',
    HOST: process.env.HOST || '127.0.0.1',
    PORT: process.env.PORT || '3100'
  }
});

const viteProc = spawn(npxCmd, ['vite'], {
  stdio: 'inherit',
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
