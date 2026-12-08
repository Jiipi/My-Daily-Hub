import { runScheduledJob } from './index';
import { createRuntimeEnv, loadLocalEnvFiles } from './runtime-env';

loadLocalEnvFiles();

const job = process.argv[2];
if (job !== 'morning' && job !== 'nightly') {
  console.error('Usage: node dist/server/cron.mjs <morning|nightly>');
  process.exit(1);
}

const { env, db } = createRuntimeEnv();
try {
  await runScheduledJob(env, job);
  console.log(`[cron] Job "${job}" completed.`);
} finally {
  db.close();
}
