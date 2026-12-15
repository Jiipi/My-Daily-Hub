import fs from 'node:fs';
import path from 'node:path';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { Hono, type Context } from 'hono';
import { app, runScheduledJob } from './index';
import { ensureDatabaseReady } from './db/bootstrap';
import { createRuntimeEnv, loadLocalEnvFiles } from './runtime-env';

loadLocalEnvFiles();

const HOST = process.env.HOST?.trim() || '127.0.0.1';
const PORT = Number(process.env.PORT ?? '3100');
const CLIENT_DIR = path.resolve(process.env.CLIENT_DIST_DIR?.trim() || path.join(process.cwd(), 'dist', 'client'));

const { env, db, dbPath } = createRuntimeEnv();

await ensureDatabaseReady(db, env.APP_ENV === 'development');

const rootApp = new Hono();

rootApp.use('*', async (c, next) => {
  await next();
  if (!c.res.headers.has('X-Content-Type-Options')) {
    c.res.headers.set('X-Content-Type-Options', 'nosniff');
  }
  if (!c.res.headers.has('Referrer-Policy')) {
    c.res.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  }
});

// Dynamic runtime config for Lộ trình 90 ngày Supabase sync (no keys committed in repo)
rootApp.get('/config.js', (c) => {
  const payload = {
    supabaseUrl: env.SUPABASE_URL?.trim() || '',
    supabaseAnonKey: env.SUPABASE_ANON_KEY?.trim() || ''
  };
  return c.body(`window.TRACKER_CONFIG = ${JSON.stringify(payload)};\n`, 200, {
    'Content-Type': 'application/javascript; charset=utf-8',
    'Cache-Control': 'no-store'
  });
});

// Forward all /api/* requests to the core Hono app with SQLite Env bindings
rootApp.all('/api/*', (c) => app.fetch(c.req.raw, env));

// Serve built Vite MPA/SPA static assets if present
if (fs.existsSync(CLIENT_DIR)) {
  const relativeRoot = (path.relative(process.cwd(), CLIENT_DIR) || '.').replace(/\\/g, '/');
  const indexHtmlPath = path.join(CLIENT_DIR, 'index.html');
  const classicHtmlPath = path.join(CLIENT_DIR, 'classic.html');

  const serveHtmlFile = (filePath: string) => (c: Context) => {
    if (!fs.existsSync(filePath)) {
      return c.notFound();
    }
    const html = fs.readFileSync(filePath, 'utf8');
    return c.html(html, 200, { 'Cache-Control': 'no-store, no-cache, must-revalidate' });
  };

  rootApp.get('/', serveHtmlFile(indexHtmlPath));
  rootApp.get('/classic', serveHtmlFile(classicHtmlPath));
  rootApp.get('/classic/', serveHtmlFile(classicHtmlPath));
  rootApp.get('/hub', serveHtmlFile(indexHtmlPath));
  rootApp.get('/hub/', serveHtmlFile(indexHtmlPath));
  rootApp.get('/hub/*', serveHtmlFile(indexHtmlPath));

  rootApp.use(
    '/assets/*',
    async (c, next) => {
      await next();
      if (c.res.ok) {
        c.res.headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      }
    },
    serveStatic({ root: relativeRoot })
  );

  rootApp.use('*', serveStatic({ root: relativeRoot }));

  rootApp.get('*', serveHtmlFile(indexHtmlPath));
}

// Built-in UTC cron scheduler matching 05:50 VN (22:50 UTC) & 22:00 VN (15:00 UTC)
let cronTimer: ReturnType<typeof setInterval> | null = null;
if (process.env.DISABLE_CRON !== '1') {
  const lastRunByJob: Record<'morning' | 'nightly', string> = {
    morning: '',
    nightly: ''
  };

  const tickCron = () => {
    const now = new Date();
    const utcDay = now.toISOString().slice(0, 10);
    const utcHour = now.getUTCHours();
    const utcMinute = now.getUTCMinutes();

    if (utcHour === 22 && utcMinute === 50 && lastRunByJob.morning !== utcDay) {
      lastRunByJob.morning = utcDay;
      console.log(`[cron] Running morning briefing & game deals pipeline (${now.toISOString()})`);
      void runScheduledJob(env, 'morning').catch((err) => {
        console.error('[cron] Morning job failed:', err);
      });
    }

    if (utcHour === 15 && utcMinute === 0 && lastRunByJob.nightly !== utcDay) {
      lastRunByJob.nightly = utcDay;
      console.log(`[cron] Running nightly maintenance & YouTube RSS sync (${now.toISOString()})`);
      void runScheduledJob(env, 'nightly').catch((err) => {
        console.error('[cron] Nightly job failed:', err);
      });
    }
  };

  cronTimer = setInterval(tickCron, 30_000);
  cronTimer.unref?.();
}

const server = serve(
  {
    fetch: rootApp.fetch,
    hostname: HOST,
    port: PORT
  },
  (info) => {
    console.log(
      `[my-daily-hub] Listening on http://${info.address}:${info.port} (env=${env.APP_ENV}, db=${dbPath}, origin=${env.PUBLIC_ORIGIN})`
    );
  }
);

function shutdown(signal: string): void {
  console.log(`[my-daily-hub] Received ${signal}, shutting down gracefully...`);
  if (cronTimer) clearInterval(cronTimer);
  server.close(() => {
    try {
      db.close();
    } catch {
      // ignore close errors
    }
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
