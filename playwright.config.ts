import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const scratchDir = path.resolve(process.cwd(), '.scratch');
fs.mkdirSync(scratchDir, { recursive: true });

const e2eDbPath = path.join(scratchDir, 'e2e.sqlite');

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:3198',
    trace: 'retain-on-failure'
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        channel: process.env.PW_USE_BUNDLED ? undefined : 'chrome'
      }
    }
  ],
  webServer: {
    command:
      'node -e "const fs=require(\'node:fs\');for(const s of [\'\',\'-wal\',\'-shm\'])try{fs.unlinkSync(\'.scratch/e2e.sqlite\'+s)}catch{}" && node dist/server/node-server.mjs',
    url: 'http://127.0.0.1:3198/api/health',
    reuseExistingServer: false,
    timeout: 20_000,
    env: {
      ...process.env,
      APP_ENV: 'development',
      VAULT_MASTER_KEY: 'nhip-e2e-vault-master-2026',
      GAS_WEBHOOK_SECRET: 'nhip-e2e-webhook-secret-2026',
      HOST: '127.0.0.1',
      PORT: '3198',
      DB_PATH: e2eDbPath,
      DISABLE_CRON: '1'
    }
  }
});
