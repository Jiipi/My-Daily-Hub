import { Hono } from 'hono';
import * as v from 'valibot';
import type { Env } from '../env';
import type { HubDatabase } from '../db/sqlite-adapter';
import { decryptSecret, encryptSecret } from '../auth/secret-vault';
import { addDaysVn, getVnDateParts } from '../../shared/date-vn';
import { SOCIAL_PLATFORMS } from '../../shared/social-platforms';
import {
  BatchSocialSnapshotsSchema,
  CreateSocialAccountSchema,
  CreateSocialCampaignSchema,
  CreateSocialPostSchema,
  NotifyDiscordPostSchema,
  UpdateSocialAccountSchema,
  UpdateSocialPostSchema
} from '../../shared/schemas';
import type {
  SocialAccountExtra,
  SocialAccountRole,
  SocialAccountStatus,
  SocialAccountView,
  SocialMetricSnapshot,
  SocialOverviewResponse,
  SocialPlatformId,
  SocialPostFormat,
  SocialPostItem,
  SocialPostStatus,
  SocialSyncMode
} from '../../shared/types';
import { sanitizeHttpUrl } from '../../shared/url-safety';
import {
  fetchSocialPostPreview,
  isValidDiscordWebhookUrl,
  maskCredentialHint,
  sendDiscordWebhookPost,
  syncSocialAccountLive
} from '../domain/social-sync';

export const socialRoutes = new Hono<{ Bindings: Env }>();

interface SocialAccountRow {
  id: string;
  platform: SocialPlatformId;
  display_name: string;
  handle: string;
  profile_url: string;
  studio_url: string | null;
  avatar_url: string | null;
  role: SocialAccountRole;
  status: SocialAccountStatus;
  bio_note: string;
  posting_cadence_days: number;
  monthly_goal_label: string | null;
  monthly_goal_target: number | null;
  metric_primary: number;
  metric_secondary: number;
  metric_tertiary: number;
  extra_json: string;
  sync_mode: SocialSyncMode;
  credential_cipher: string | null;
  credential_hint: string | null;
  last_synced_at: string | null;
  last_sync_error: string | null;
  last_post_at: string | null;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface SocialSnapshotRow {
  id: string;
  account_id: string;
  date_vn: string;
  metric_primary: number;
  metric_secondary: number;
  metric_tertiary: number;
  source: 'manual' | 'sync';
  note: string | null;
  created_at: string;
}

interface SocialPostRow {
  id: string;
  campaign_group_id: string | null;
  account_id: string | null;
  platform: SocialPlatformId;
  title: string;
  format: SocialPostFormat;
  status: SocialPostStatus;
  scheduled_date_vn: string | null;
  scheduled_time: string | null;
  published_at: string | null;
  post_url: string | null;
  thumbnail_url: string | null;
  caption_draft: string;
  tags_json: string;
  views: number;
  likes: number;
  comments: number;
  shares: number;
  source_idea_id: string | null;
  calendar_event_id: string | null;
  created_at: string;
  updated_at: string;
}

function safeParseJson<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function diffDaysIso(fromIso: string | null, todayVn: string): number | null {
  if (!fromIso) return null;
  const datePart = fromIso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(datePart)) return null;
  const a = Date.parse(`${datePart}T00:00:00Z`);
  const b = Date.parse(`${todayVn}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

function resolveSyncMode(platform: SocialPlatformId, hasCredential: boolean): SocialSyncMode {
  if (platform === 'discord' && hasCredential) return 'webhook';
  if ((platform === 'github' || platform === 'youtube') && hasCredential) return 'token_api';
  if (
    platform === 'github' ||
    platform === 'youtube' ||
    platform === 'reddit' ||
    platform === 'discord'
  ) {
    return 'public_api';
  }
  return 'manual';
}

function mapSnapshotRow(r: SocialSnapshotRow): SocialMetricSnapshot {
  return {
    id: r.id,
    accountId: r.account_id,
    dateVn: r.date_vn,
    metricPrimary: r.metric_primary,
    metricSecondary: r.metric_secondary,
    metricTertiary: r.metric_tertiary,
    source: r.source,
    note: r.note,
    createdAt: r.created_at
  };
}

function mapPostRow(r: SocialPostRow): SocialPostItem {
  return {
    id: r.id,
    campaignGroupId: r.campaign_group_id,
    accountId: r.account_id,
    platform: r.platform,
    title: r.title,
    format: r.format,
    status: r.status,
    scheduledDateVn: r.scheduled_date_vn,
    scheduledTime: r.scheduled_time,
    publishedAt: r.published_at,
    postUrl: sanitizeHttpUrl(r.post_url),
    thumbnailUrl: sanitizeHttpUrl(r.thumbnail_url),
    captionDraft: r.caption_draft,
    tags: safeParseJson<string[]>(r.tags_json, []),
    views: r.views,
    likes: r.likes,
    comments: r.comments,
    shares: r.shares,
    sourceIdeaId: r.source_idea_id,
    calendarEventId: r.calendar_event_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

function mapAccountRow(
  r: SocialAccountRow,
  snapshots: SocialMetricSnapshot[],
  todayVn: string
): SocialAccountView {
  // Tính biến động 7 ngày: so sánh giá trị hiện tại với snapshot cũ nhất trong cửa sổ 7–14 ngày
  const cutoff7d = addDaysVn(todayVn, -7);
  const sortedAsc = [...snapshots].sort((a, b) => a.dateVn.localeCompare(b.dateVn));
  let baseline: SocialMetricSnapshot | null = null;
  for (const s of sortedAsc) {
    if (s.dateVn <= cutoff7d) baseline = s;
  }
  if (!baseline && sortedAsc.length >= 2) {
    baseline = sortedAsc[0];
  }
  const deltaPrimary7d = baseline ? r.metric_primary - baseline.metricPrimary : null;

  const daysSinceLastPost = diffDaysIso(r.last_post_at, todayVn);
  const isStaleToPost =
    (r.status === 'active' || r.status === 'growing') &&
    daysSinceLastPost !== null &&
    daysSinceLastPost >= r.posting_cadence_days;

  return {
    id: r.id,
    platform: r.platform,
    displayName: r.display_name,
    handle: r.handle,
    profileUrl: r.profile_url,
    studioUrl: sanitizeHttpUrl(r.studio_url) ?? SOCIAL_PLATFORMS[r.platform].defaultStudioUrl,
    avatarUrl: sanitizeHttpUrl(r.avatar_url),
    role: r.role,
    status: r.status,
    bioNote: r.bio_note,
    postingCadenceDays: r.posting_cadence_days,
    monthlyGoalLabel: r.monthly_goal_label,
    monthlyGoalTarget: r.monthly_goal_target,
    metricPrimary: r.metric_primary,
    metricSecondary: r.metric_secondary,
    metricTertiary: r.metric_tertiary,
    deltaPrimary7d,
    extra: safeParseJson<SocialAccountExtra>(r.extra_json, {}),
    syncMode: r.sync_mode,
    hasCredential: Boolean(r.credential_cipher),
    credentialHint: r.credential_hint,
    lastSyncedAt: r.last_synced_at,
    lastSyncError: r.last_sync_error,
    lastPostAt: r.last_post_at,
    daysSinceLastPost,
    isStaleToPost,
    sortOrder: r.sort_order,
    createdAt: r.created_at,
    updatedAt: r.updated_at
  };
}

async function upsertDailySnapshot(
  db: HubDatabase,
  params: {
    accountId: string;
    dateVn: string;
    metricPrimary: number;
    metricSecondary: number;
    metricTertiary: number;
    source: 'manual' | 'sync';
    note?: string | null;
    nowIso: string;
  }
): Promise<void> {
  const existing = await db
    .prepare(`SELECT id FROM social_metric_snapshots WHERE account_id = ? AND date_vn = ?`)
    .bind(params.accountId, params.dateVn)
    .first<{ id: string }>();

  if (existing) {
    await db
      .prepare(
        `UPDATE social_metric_snapshots
         SET metric_primary = ?, metric_secondary = ?, metric_tertiary = ?, source = ?, note = COALESCE(?, note), created_at = ?
         WHERE id = ?`
      )
      .bind(
        params.metricPrimary,
        params.metricSecondary,
        params.metricTertiary,
        params.source,
        params.note ?? null,
        params.nowIso,
        existing.id
      )
      .run();
  } else {
    await db
      .prepare(
        `INSERT INTO social_metric_snapshots
         (id, account_id, date_vn, metric_primary, metric_secondary, metric_tertiary, source, note, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .bind(
        `snap-${crypto.randomUUID()}`,
        params.accountId,
        params.dateVn,
        params.metricPrimary,
        params.metricSecondary,
        params.metricTertiary,
        params.source,
        params.note ?? null,
        params.nowIso
      )
      .run();
  }
}

async function createCalendarBlockForPost(
  db: HubDatabase,
  params: {
    title: string;
    platformLabel: string;
    dateVn: string;
    timeHHmm: string;
    nowIso: string;
  }
): Promise<string> {
  const eventId = `ev-soc-${crypto.randomUUID().slice(0, 12)}`;
  const startHH = params.timeHHmm && /^\d{2}:\d{2}$/.test(params.timeHHmm) ? params.timeHHmm : '19:00';
  const [hh, mm] = startHH.split(':').map(Number);
  const endTotalMin = Math.min(23 * 60 + 55, hh * 60 + mm + 60);
  const endHH = `${String(Math.floor(endTotalMin / 60)).padStart(2, '0')}:${String(endTotalMin % 60).padStart(2, '0')}`;

  await db
    .prepare(
      `INSERT INTO planner_events
       (id, title, notes, start_at, end_at, all_day, color, category, location_mode, formality, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 0, 'amber', 'deep_work', 'indoor', 'casual', ?, ?)`
    )
    .bind(
      eventId,
      `[${params.platformLabel}] ${params.title}`.slice(0, 180),
      'Lịch đăng bài từ tab Mạng xã hội',
      `${params.dateVn}T${startHH}`,
      `${params.dateVn}T${endHH}`,
      params.nowIso,
      params.nowIso
    )
    .run();

  return eventId;
}

// ─── GET /api/socials/overview ───────────────────────────────────────────────
socialRoutes.get('/socials/overview', async (c) => {
  const { dateVn: todayVn } = getVnDateParts();
  const [accRes, snapRes, postRes] = await Promise.all([
    c.env.DB.prepare(
      `SELECT * FROM social_accounts ORDER BY sort_order ASC, created_at ASC`
    ).all<SocialAccountRow>(),
    c.env.DB.prepare(
      `SELECT * FROM social_metric_snapshots ORDER BY date_vn ASC`
    ).all<SocialSnapshotRow>(),
    c.env.DB.prepare(
      `SELECT * FROM social_posts ORDER BY
       CASE status WHEN 'scheduled' THEN 0 WHEN 'drafting' THEN 1 WHEN 'idea' THEN 2 WHEN 'published' THEN 3 ELSE 4 END,
       COALESCE(scheduled_date_vn, substr(created_at, 1, 10)) DESC,
       created_at DESC
       LIMIT 200`
    ).all<SocialPostRow>()
  ]);

  const snapshotsByAccount: Record<string, SocialMetricSnapshot[]> = {};
  for (const sr of snapRes.results) {
    const mapped = mapSnapshotRow(sr);
    (snapshotsByAccount[mapped.accountId] ??= []).push(mapped);
  }
  for (const id of Object.keys(snapshotsByAccount)) {
    if (snapshotsByAccount[id].length > 60) {
      snapshotsByAccount[id] = snapshotsByAccount[id].slice(-60);
    }
  }

  const accounts = accRes.results.map((row) =>
    mapAccountRow(row, snapshotsByAccount[row.id] ?? [], todayVn)
  );
  const posts = postRes.results.map(mapPostRow);

  const weekStartVn = addDaysVn(todayVn, -6);
  const coveredPlatforms = new Set(
    accounts.filter((a) => a.status !== 'archived').map((a) => a.platform)
  ).size;
  const totalPrimaryReach = accounts
    .filter((a) => a.status !== 'archived')
    .reduce((sum, a) => sum + a.metricPrimary, 0);
  const totalDelta7d = accounts
    .filter((a) => a.status !== 'archived' && a.deltaPrimary7d !== null)
    .reduce((sum, a) => sum + (a.deltaPrimary7d ?? 0), 0);
  const scheduledPostsCount = posts.filter((p) => p.status === 'scheduled').length;
  const publishedThisWeekCount = posts.filter(
    (p) => p.status === 'published' && (p.publishedAt?.slice(0, 10) ?? '') >= weekStartVn
  ).length;
  const staleAccountsCount = accounts.filter((a) => a.isStaleToPost).length;

  const payload: SocialOverviewResponse = {
    accounts,
    snapshotsByAccount,
    posts,
    summary: {
      totalAccounts: accounts.length,
      coveredPlatforms,
      totalPrimaryReach,
      totalDelta7d,
      scheduledPostsCount,
      publishedThisWeekCount,
      staleAccountsCount
    }
  };
  return c.json(payload);
});

// ─── POST /api/socials/accounts ──────────────────────────────────────────────
socialRoutes.post('/socials/accounts', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CreateSocialAccountSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_SOCIAL_ACCOUNT', issues: parsed.issues }, 400);
  }
  const d = parsed.output;
  const meta = SOCIAL_PLATFORMS[d.platform];
  const nowIso = new Date().toISOString();
  const { dateVn: todayVn } = getVnDateParts();

  let credentialCipher: string | null = null;
  let credentialHint: string | null = null;
  const rawCred = d.credential?.trim() ?? '';
  if (rawCred) {
    if (d.platform === 'discord' && !isValidDiscordWebhookUrl(rawCred)) {
      return c.json({ error: 'INVALID_DISCORD_WEBHOOK', message: 'Discord Webhook URL chưa đúng định dạng.' }, 400);
    }
    credentialCipher = await encryptSecret(c.env, rawCred);
    credentialHint = maskCredentialHint(rawCred);
  }

  const profileUrl =
    sanitizeHttpUrl(d.profileUrl) ?? meta.buildProfileUrl(d.handle || d.displayName);
  const studioUrl = sanitizeHttpUrl(d.studioUrl) ?? meta.defaultStudioUrl;
  const syncMode = resolveSyncMode(d.platform, Boolean(credentialCipher));
  const id = `soc-${crypto.randomUUID().slice(0, 12)}`;

  await c.env.DB.prepare(
    `INSERT INTO social_accounts
     (id, platform, display_name, handle, profile_url, studio_url, avatar_url, role, status, bio_note,
      posting_cadence_days, monthly_goal_label, monthly_goal_target, metric_primary, metric_secondary, metric_tertiary,
      extra_json, sync_mode, credential_cipher, credential_hint, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      d.platform,
      d.displayName,
      d.handle,
      profileUrl,
      studioUrl,
      sanitizeHttpUrl(d.avatarUrl),
      d.role,
      d.status,
      d.bioNote,
      d.postingCadenceDays,
      d.monthlyGoalLabel ?? null,
      d.monthlyGoalTarget ?? null,
      d.metricPrimary,
      d.metricSecondary,
      d.metricTertiary,
      syncMode,
      credentialCipher,
      credentialHint,
      nowIso,
      nowIso
    )
    .run();

  if (d.metricPrimary > 0 || d.metricSecondary > 0 || d.metricTertiary > 0) {
    await upsertDailySnapshot(c.env.DB, {
      accountId: id,
      dateVn: todayVn,
      metricPrimary: d.metricPrimary,
      metricSecondary: d.metricSecondary,
      metricTertiary: d.metricTertiary,
      source: 'manual',
      note: 'Khởi tạo tài khoản',
      nowIso
    });
  }

  const createdRow = await c.env.DB.prepare(`SELECT * FROM social_accounts WHERE id = ?`)
    .bind(id)
    .first<SocialAccountRow>();
  return c.json({ account: mapAccountRow(createdRow!, [], todayVn) }, 201);
});

// ─── PATCH /api/socials/accounts/:id ─────────────────────────────────────────
socialRoutes.patch('/socials/accounts/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT * FROM social_accounts WHERE id = ?`)
    .bind(id)
    .first<SocialAccountRow>();
  if (!existing) return c.json({ error: 'NOT_FOUND' }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateSocialAccountSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_SOCIAL_ACCOUNT_UPDATE', issues: parsed.issues }, 400);
  }
  const d = parsed.output;
  const nowIso = new Date().toISOString();
  const { dateVn: todayVn } = getVnDateParts();

  let nextCipher = existing.credential_cipher;
  let nextHint = existing.credential_hint;
  if (d.clearCredential) {
    nextCipher = null;
    nextHint = null;
  } else if (d.credential !== undefined && d.credential !== null && d.credential.trim()) {
    const rawCred = d.credential.trim();
    if (existing.platform === 'discord' && !isValidDiscordWebhookUrl(rawCred)) {
      return c.json({ error: 'INVALID_DISCORD_WEBHOOK', message: 'Discord Webhook URL chưa đúng định dạng.' }, 400);
    }
    nextCipher = await encryptSecret(c.env, rawCred);
    nextHint = maskCredentialHint(rawCred);
  }

  const nextMetricPrimary = d.metricPrimary ?? existing.metric_primary;
  const nextMetricSecondary = d.metricSecondary ?? existing.metric_secondary;
  const nextMetricTertiary = d.metricTertiary ?? existing.metric_tertiary;
  const nextSyncMode = resolveSyncMode(existing.platform, Boolean(nextCipher));

  await c.env.DB.prepare(
    `UPDATE social_accounts
     SET display_name = ?, handle = ?, profile_url = ?, studio_url = ?, avatar_url = ?,
         role = ?, status = ?, bio_note = ?, posting_cadence_days = ?,
         monthly_goal_label = ?, monthly_goal_target = ?,
         metric_primary = ?, metric_secondary = ?, metric_tertiary = ?,
         sync_mode = ?, credential_cipher = ?, credential_hint = ?, last_post_at = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(
      d.displayName ?? existing.display_name,
      d.handle ?? existing.handle,
      d.profileUrl !== undefined ? (sanitizeHttpUrl(d.profileUrl) ?? existing.profile_url) : existing.profile_url,
      d.studioUrl !== undefined ? sanitizeHttpUrl(d.studioUrl) : existing.studio_url,
      d.avatarUrl !== undefined ? sanitizeHttpUrl(d.avatarUrl) : existing.avatar_url,
      d.role ?? existing.role,
      d.status ?? existing.status,
      d.bioNote ?? existing.bio_note,
      d.postingCadenceDays ?? existing.posting_cadence_days,
      d.monthlyGoalLabel !== undefined ? d.monthlyGoalLabel : existing.monthly_goal_label,
      d.monthlyGoalTarget !== undefined ? d.monthlyGoalTarget : existing.monthly_goal_target,
      nextMetricPrimary,
      nextMetricSecondary,
      nextMetricTertiary,
      nextSyncMode,
      nextCipher,
      nextHint,
      d.lastPostAt !== undefined ? d.lastPostAt : existing.last_post_at,
      nowIso,
      id
    )
    .run();

  if (
    d.metricPrimary !== undefined ||
    d.metricSecondary !== undefined ||
    d.metricTertiary !== undefined
  ) {
    await upsertDailySnapshot(c.env.DB, {
      accountId: id,
      dateVn: todayVn,
      metricPrimary: nextMetricPrimary,
      metricSecondary: nextMetricSecondary,
      metricTertiary: nextMetricTertiary,
      source: 'manual',
      nowIso
    });
  }

  const updated = await c.env.DB.prepare(`SELECT * FROM social_accounts WHERE id = ?`)
    .bind(id)
    .first<SocialAccountRow>();
  const snaps = await c.env.DB.prepare(
    `SELECT * FROM social_metric_snapshots WHERE account_id = ? ORDER BY date_vn ASC`
  )
    .bind(id)
    .all<SocialSnapshotRow>();

  return c.json({
    account: mapAccountRow(updated!, snaps.results.map(mapSnapshotRow), todayVn)
  });
});

// ─── DELETE /api/socials/accounts/:id ────────────────────────────────────────
socialRoutes.delete('/socials/accounts/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT id FROM social_accounts WHERE id = ?`)
    .bind(id)
    .first<{ id: string }>();
  if (!existing) return c.json({ error: 'NOT_FOUND' }, 404);

  await c.env.DB.prepare(`DELETE FROM social_accounts WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});

// ─── Helper: Sync 1 account & persist ────────────────────────────────────────
async function runSyncForRow(env: Env, row: SocialAccountRow): Promise<{
  ok: boolean;
  message: string;
  account: SocialAccountView;
}> {
  const nowIso = new Date().toISOString();
  const { dateVn: todayVn } = getVnDateParts();
  const cred = row.credential_cipher ? await decryptSecret(env, row.credential_cipher) : null;

  const result = await syncSocialAccountLive(env, {
    platform: row.platform,
    handle: row.handle,
    profileUrl: row.profile_url,
    existingMetrics: {
      primary: row.metric_primary,
      secondary: row.metric_secondary,
      tertiary: row.metric_tertiary
    },
    credential: cred
  });

  if (result.ok) {
    const nextPrimary = result.metricPrimary ?? row.metric_primary;
    const nextSecondary = result.metricSecondary ?? row.metric_secondary;
    const nextTertiary = result.metricTertiary ?? row.metric_tertiary;
    const prevExtra = safeParseJson<SocialAccountExtra>(row.extra_json, {});
    const mergedExtra: SocialAccountExtra = {
      ...prevExtra,
      ...(result.extra ?? {})
    };
    const nextLastPost =
      result.lastPostAt && (!row.last_post_at || result.lastPostAt > row.last_post_at)
        ? result.lastPostAt
        : row.last_post_at;

    await env.DB.prepare(
      `UPDATE social_accounts
       SET avatar_url = COALESCE(?, avatar_url),
           metric_primary = ?, metric_secondary = ?, metric_tertiary = ?,
           extra_json = ?, last_synced_at = ?, last_sync_error = NULL, last_post_at = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(
        result.avatarUrl ?? null,
        nextPrimary,
        nextSecondary,
        nextTertiary,
        JSON.stringify(mergedExtra),
        nowIso,
        nextLastPost,
        nowIso,
        row.id
      )
      .run();

    await upsertDailySnapshot(env.DB, {
      accountId: row.id,
      dateVn: todayVn,
      metricPrimary: nextPrimary,
      metricSecondary: nextSecondary,
      metricTertiary: nextTertiary,
      source: 'sync',
      nowIso
    });
  } else {
    await env.DB.prepare(
      `UPDATE social_accounts SET last_sync_error = ?, updated_at = ? WHERE id = ?`
    )
      .bind(result.message.slice(0, 240), nowIso, row.id)
      .run();
  }

  const fresh = await env.DB.prepare(`SELECT * FROM social_accounts WHERE id = ?`)
    .bind(row.id)
    .first<SocialAccountRow>();
  const snaps = await env.DB.prepare(
    `SELECT * FROM social_metric_snapshots WHERE account_id = ? ORDER BY date_vn ASC`
  )
    .bind(row.id)
    .all<SocialSnapshotRow>();

  return {
    ok: result.ok,
    message: result.message,
    account: mapAccountRow(fresh!, snaps.results.map(mapSnapshotRow), todayVn)
  };
}

// ─── POST /api/socials/accounts/:id/sync ─────────────────────────────────────
socialRoutes.post('/socials/accounts/:id/sync', async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare(`SELECT * FROM social_accounts WHERE id = ?`)
    .bind(id)
    .first<SocialAccountRow>();
  if (!row) return c.json({ error: 'NOT_FOUND' }, 404);

  const outcome = await runSyncForRow(c.env, row);
  return c.json(outcome);
});

// ─── POST /api/socials/sync-all ──────────────────────────────────────────────
socialRoutes.post('/socials/sync-all', async (c) => {
  const rowsRes = await c.env.DB.prepare(
    `SELECT * FROM social_accounts
     WHERE status != 'archived' AND platform IN ('github', 'youtube', 'reddit', 'discord')
     ORDER BY sort_order ASC, created_at ASC
     LIMIT 20`
  ).all<SocialAccountRow>();

  const outcomes = await Promise.all(rowsRes.results.map((r) => runSyncForRow(c.env, r)));
  const syncedCount = outcomes.filter((o) => o.ok).length;
  const failedCount = outcomes.length - syncedCount;
  return c.json({
    ok: true,
    totalAttempted: outcomes.length,
    syncedCount,
    failedCount,
    results: outcomes.map((o) => ({
      accountId: o.account.id,
      displayName: o.account.displayName,
      platform: o.account.platform,
      ok: o.ok,
      message: o.message
    }))
  });
});

// ─── POST /api/socials/snapshots/batch (10-second Quick Check-in) ────────────
socialRoutes.post('/socials/snapshots/batch', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(BatchSocialSnapshotsSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_BATCH_SNAPSHOT', issues: parsed.issues }, 400);
  }
  const nowIso = new Date().toISOString();
  const dateVn = parsed.output.dateVn ?? getVnDateParts().dateVn;
  let updatedCount = 0;

  for (const entry of parsed.output.entries) {
    const existing = await c.env.DB.prepare(`SELECT * FROM social_accounts WHERE id = ?`)
      .bind(entry.accountId)
      .first<SocialAccountRow>();
    if (!existing) continue;

    const nextSecondary = entry.metricSecondary ?? existing.metric_secondary;
    const nextTertiary = entry.metricTertiary ?? existing.metric_tertiary;

    await c.env.DB.prepare(
      `UPDATE social_accounts
       SET metric_primary = ?, metric_secondary = ?, metric_tertiary = ?, updated_at = ?
       WHERE id = ?`
    )
      .bind(entry.metricPrimary, nextSecondary, nextTertiary, nowIso, existing.id)
      .run();

    await upsertDailySnapshot(c.env.DB, {
      accountId: existing.id,
      dateVn,
      metricPrimary: entry.metricPrimary,
      metricSecondary: nextSecondary,
      metricTertiary: nextTertiary,
      source: 'manual',
      note: entry.note ?? null,
      nowIso
    });
    updatedCount++;
  }

  return c.json({ ok: true, dateVn, updatedCount });
});

// ─── POST /api/socials/posts ─────────────────────────────────────────────────
socialRoutes.post('/socials/posts', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CreateSocialPostSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_SOCIAL_POST', issues: parsed.issues }, 400);
  }
  const d = parsed.output;
  const nowIso = new Date().toISOString();
  const id = `spost-${crypto.randomUUID().slice(0, 12)}`;
  const format = d.format ?? SOCIAL_PLATFORMS[d.platform].defaultFormat;
  const cleanUrl = sanitizeHttpUrl(d.postUrl);
  const preview = cleanUrl ? await fetchSocialPostPreview(cleanUrl) : {};
  const publishedAt = d.status === 'published' ? nowIso : null;

  let calendarEventId: string | null = null;
  if (d.pushToCalendar && d.scheduledDateVn) {
    calendarEventId = await createCalendarBlockForPost(c.env.DB, {
      title: d.title,
      platformLabel: SOCIAL_PLATFORMS[d.platform].label,
      dateVn: d.scheduledDateVn,
      timeHHmm: d.scheduledTime || '19:00',
      nowIso
    });
  }

  await c.env.DB.prepare(
    `INSERT INTO social_posts
     (id, campaign_group_id, account_id, platform, title, format, status, scheduled_date_vn, scheduled_time,
      published_at, post_url, thumbnail_url, caption_draft, tags_json, source_idea_id, calendar_event_id, created_at, updated_at)
     VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  )
    .bind(
      id,
      d.accountId ?? null,
      d.platform,
      d.title,
      format,
      d.status,
      d.scheduledDateVn ?? null,
      d.scheduledTime?.trim() || null,
      publishedAt,
      cleanUrl,
      preview.thumbnailUrl ?? null,
      d.captionDraft,
      JSON.stringify(d.tags),
      d.sourceIdeaId ?? null,
      calendarEventId,
      nowIso,
      nowIso
    )
    .run();

  if (d.status === 'published' && d.accountId) {
    await c.env.DB.prepare(`UPDATE social_accounts SET last_post_at = ?, updated_at = ? WHERE id = ?`)
      .bind(nowIso, nowIso, d.accountId)
      .run();
  }

  const created = await c.env.DB.prepare(`SELECT * FROM social_posts WHERE id = ?`)
    .bind(id)
    .first<SocialPostRow>();
  return c.json({ post: mapPostRow(created!) }, 201);
});

// ─── POST /api/socials/campaigns (1 -> N Multi-Platform Repurpose Matrix) ────
socialRoutes.post('/socials/campaigns', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CreateSocialCampaignSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_SOCIAL_CAMPAIGN', issues: parsed.issues }, 400);
  }
  const d = parsed.output;
  const nowIso = new Date().toISOString();
  const campaignGroupId = `camp-${crypto.randomUUID().slice(0, 10)}`;
  const uniquePlatforms = Array.from(new Set(d.platforms));

  const accRes = await c.env.DB.prepare(
    `SELECT id, platform FROM social_accounts WHERE status != 'archived' ORDER BY
     CASE role WHEN 'primary' THEN 0 ELSE 1 END, sort_order ASC, created_at ASC`
  ).all<{ id: string; platform: SocialPlatformId }>();
  const primaryAccountByPlatform = new Map<SocialPlatformId, string>();
  for (const a of accRes.results) {
    if (!primaryAccountByPlatform.has(a.platform)) {
      primaryAccountByPlatform.set(a.platform, a.id);
    }
  }

  let sharedCalendarId: string | null = null;
  if (d.pushToCalendar && d.scheduledDateVn) {
    sharedCalendarId = await createCalendarBlockForPost(c.env.DB, {
      title: d.title,
      platformLabel: `${uniquePlatforms.length} nền tảng`,
      dateVn: d.scheduledDateVn,
      timeHHmm: d.scheduledTime || '19:00',
      nowIso
    });
  }

  const createdPosts: SocialPostItem[] = [];
  for (const plat of uniquePlatforms) {
    const id = `spost-${crypto.randomUUID().slice(0, 12)}`;
    const accountId = primaryAccountByPlatform.get(plat) ?? null;
    const format = SOCIAL_PLATFORMS[plat].defaultFormat;
    const publishedAt = d.status === 'published' ? nowIso : null;

    await c.env.DB.prepare(
      `INSERT INTO social_posts
       (id, campaign_group_id, account_id, platform, title, format, status, scheduled_date_vn, scheduled_time,
        published_at, post_url, thumbnail_url, caption_draft, tags_json, source_idea_id, calendar_event_id, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, ?, ?, ?, ?, ?, ?)`
    )
      .bind(
        id,
        campaignGroupId,
        accountId,
        plat,
        d.title,
        format,
        d.status,
        d.scheduledDateVn ?? null,
        d.scheduledTime?.trim() || null,
        publishedAt,
        d.captionDraft,
        JSON.stringify(d.tags),
        d.sourceIdeaId ?? null,
        sharedCalendarId,
        nowIso,
        nowIso
      )
      .run();

    const row = await c.env.DB.prepare(`SELECT * FROM social_posts WHERE id = ?`)
      .bind(id)
      .first<SocialPostRow>();
    if (row) createdPosts.push(mapPostRow(row));
  }

  return c.json({ campaignGroupId, posts: createdPosts }, 201);
});

// ─── PATCH /api/socials/posts/:id ────────────────────────────────────────────
socialRoutes.patch('/socials/posts/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT * FROM social_posts WHERE id = ?`)
    .bind(id)
    .first<SocialPostRow>();
  if (!existing) return c.json({ error: 'NOT_FOUND' }, 404);

  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateSocialPostSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_SOCIAL_POST_UPDATE', issues: parsed.issues }, 400);
  }
  const d = parsed.output;
  const nowIso = new Date().toISOString();

  const nextStatus = d.status ?? existing.status;
  const nextPublishedAt =
    nextStatus === 'published' ? (existing.published_at ?? nowIso) : existing.published_at;
  const nextPostUrl =
    d.postUrl !== undefined ? sanitizeHttpUrl(d.postUrl) : existing.post_url;
  let nextThumb = existing.thumbnail_url;
  if (nextPostUrl && nextPostUrl !== existing.post_url) {
    const preview = await fetchSocialPostPreview(nextPostUrl);
    if (preview.thumbnailUrl) nextThumb = preview.thumbnailUrl;
  }

  await c.env.DB.prepare(
    `UPDATE social_posts
     SET platform = ?, account_id = ?, title = ?, format = ?, status = ?, scheduled_date_vn = ?, scheduled_time = ?,
         published_at = ?, post_url = ?, thumbnail_url = ?, caption_draft = ?, tags_json = ?,
         views = ?, likes = ?, comments = ?, shares = ?, updated_at = ?
     WHERE id = ?`
  )
    .bind(
      d.platform ?? existing.platform,
      d.accountId !== undefined ? d.accountId : existing.account_id,
      d.title ?? existing.title,
      d.format ?? existing.format,
      nextStatus,
      d.scheduledDateVn !== undefined ? d.scheduledDateVn : existing.scheduled_date_vn,
      d.scheduledTime !== undefined ? (d.scheduledTime?.trim() || null) : existing.scheduled_time,
      nextPublishedAt,
      nextPostUrl,
      nextThumb,
      d.captionDraft ?? existing.caption_draft,
      d.tags ? JSON.stringify(d.tags) : existing.tags_json,
      d.views ?? existing.views,
      d.likes ?? existing.likes,
      d.comments ?? existing.comments,
      d.shares ?? existing.shares,
      nowIso,
      id
    )
    .run();

  const effectiveAccountId = d.accountId !== undefined ? d.accountId : existing.account_id;
  if (nextStatus === 'published' && existing.status !== 'published' && effectiveAccountId) {
    await c.env.DB.prepare(`UPDATE social_accounts SET last_post_at = ?, updated_at = ? WHERE id = ?`)
      .bind(nowIso, nowIso, effectiveAccountId)
      .run();
  }

  const updated = await c.env.DB.prepare(`SELECT * FROM social_posts WHERE id = ?`)
    .bind(id)
    .first<SocialPostRow>();
  return c.json({ post: mapPostRow(updated!) });
});

// ─── DELETE /api/socials/posts/:id ───────────────────────────────────────────
socialRoutes.delete('/socials/posts/:id', async (c) => {
  const id = c.req.param('id');
  const existing = await c.env.DB.prepare(`SELECT id FROM social_posts WHERE id = ?`)
    .bind(id)
    .first<{ id: string }>();
  if (!existing) return c.json({ error: 'NOT_FOUND' }, 404);
  await c.env.DB.prepare(`DELETE FROM social_posts WHERE id = ?`).bind(id).run();
  return c.json({ ok: true });
});

// ─── POST /api/socials/posts/:id/push-calendar ───────────────────────────────
socialRoutes.post('/socials/posts/:id/push-calendar', async (c) => {
  const id = c.req.param('id');
  const post = await c.env.DB.prepare(`SELECT * FROM social_posts WHERE id = ?`)
    .bind(id)
    .first<SocialPostRow>();
  if (!post) return c.json({ error: 'NOT_FOUND' }, 404);

  const nowIso = new Date().toISOString();
  const dateVn = post.scheduled_date_vn ?? getVnDateParts().dateVn;
  const eventId = await createCalendarBlockForPost(c.env.DB, {
    title: post.title,
    platformLabel: SOCIAL_PLATFORMS[post.platform].label,
    dateVn,
    timeHHmm: post.scheduled_time || '19:00',
    nowIso
  });

  await c.env.DB.prepare(
    `UPDATE social_posts SET calendar_event_id = ?, scheduled_date_vn = ?, updated_at = ? WHERE id = ?`
  )
    .bind(eventId, dateVn, nowIso, id)
    .run();

  return c.json({ ok: true, calendarEventId: eventId, dateVn });
});

// ─── POST /api/socials/posts/:id/notify-discord ──────────────────────────────
socialRoutes.post('/socials/posts/:id/notify-discord', async (c) => {
  const id = c.req.param('id');
  const post = await c.env.DB.prepare(`SELECT * FROM social_posts WHERE id = ?`)
    .bind(id)
    .first<SocialPostRow>();
  if (!post) return c.json({ error: 'NOT_FOUND' }, 404);

  const body = await c.req.json().catch(() => ({}));
  const parsed = v.safeParse(NotifyDiscordPostSchema, body);
  if (!parsed.success) return c.json({ error: 'INVALID_DISCORD_NOTIFY' }, 400);

  const discordAcc = parsed.output.discordAccountId
    ? await c.env.DB.prepare(
        `SELECT * FROM social_accounts WHERE id = ? AND platform = 'discord'`
      )
        .bind(parsed.output.discordAccountId)
        .first<SocialAccountRow>()
    : await c.env.DB.prepare(
        `SELECT * FROM social_accounts WHERE platform = 'discord' AND credential_cipher IS NOT NULL ORDER BY created_at ASC LIMIT 1`
      ).first<SocialAccountRow>();

  if (!discordAcc?.credential_cipher) {
    return c.json(
      {
        error: 'NO_DISCORD_WEBHOOK',
        message: 'Chưa có tài khoản Discord nào cấu hình Webhook URL.'
      },
      400
    );
  }

  const webhookUrl = await decryptSecret(c.env, discordAcc.credential_cipher);
  if (!webhookUrl) {
    return c.json({ error: 'WEBHOOK_DECRYPT_FAILED' }, 500);
  }

  const sent = await sendDiscordWebhookPost({
    webhookUrl,
    title: post.title,
    platform: post.platform,
    postUrl: post.post_url,
    captionDraft: post.caption_draft,
    thumbnailUrl: post.thumbnail_url,
    customMessage: parsed.output.customMessage
  });
  return c.json(sent, sent.ok ? 200 : 502);
});
