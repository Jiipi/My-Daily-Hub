import { Hono } from 'hono';
import * as v from 'valibot';
import type { Env } from '../env';
import type { HubDatabase } from '../db/sqlite-adapter';
import {
  CreateSavedLinkSchema,
  SavedLinkListNameSchema,
  UpdateSavedLinkSchema
} from '../../shared/schemas';
import {
  SAVED_LINK_PLATFORM_LABEL,
  parseSocialLink,
  savedLinkHostLabel,
  type ParsedSocialLink
} from '../../shared/link-parse';
import type {
  SavedLink,
  SavedLinkList,
  SavedLinkMetaStatus,
  SavedLinkPlatform,
  SavedLinkThumbnailSource
} from '../../shared/types';
import { fetchLinkMetadata, type LinkMetadataResult } from '../domain/link-metadata';
import { prepareVideoDownload } from '../domain/video-download';
import {
  MAX_LINK_THUMBNAIL_BYTES,
  deleteStoredMedia,
  storeLinkThumbnail
} from '../storage/media-store';

export const savedLinkRoutes = new Hono<{ Bindings: Env }>();

const PrepareVideoSchema = v.object({
  url: v.pipe(v.string(), v.trim(), v.minLength(4), v.maxLength(2048)),
  savedLinkId: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(80))),
  titleHint: v.optional(v.pipe(v.string(), v.trim(), v.maxLength(240)))
});

const SOFT_DELETE_RETENTION_DAYS = 30;
const MAX_LISTS = 30;

interface SavedLinkRow {
  id: string;
  platform: SavedLinkPlatform;
  url: string;
  canonical_key: string;
  external_id: string | null;
  title: string;
  title_custom: number;
  author_name: string | null;
  note: string | null;
  thumbnail_url: string | null;
  thumbnail_file_id: string | null;
  thumbnail_source: SavedLinkThumbnailSource;
  is_favorite: number;
  meta_status: SavedLinkMetaStatus;
  created_at: string;
  updated_at: string;
  last_opened_at: string | null;
  deleted_at: string | null;
  list_ids: string | null;
}

const LINK_SELECT = `SELECT l.*,
  (SELECT group_concat(list_id) FROM saved_link_list_items WHERE link_id = l.id) AS list_ids
  FROM saved_links l`;

function mapLink(row: SavedLinkRow): SavedLink {
  return {
    id: row.id,
    platform: row.platform,
    url: row.url,
    canonicalKey: row.canonical_key,
    externalId: row.external_id,
    title: row.title,
    authorName: row.author_name,
    note: row.note,
    thumbnailUrl: row.thumbnail_url,
    thumbnailSource: row.thumbnail_source,
    isFavorite: row.is_favorite === 1,
    metaStatus: row.meta_status,
    listIds: row.list_ids ? row.list_ids.split(',') : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    lastOpenedAt: row.last_opened_at
  };
}

async function loadLink(db: HubDatabase, id: string, includeDeleted = false): Promise<SavedLink | null> {
  const row = await db
    .prepare(`${LINK_SELECT} WHERE l.id = ?${includeDeleted ? '' : ' AND l.deleted_at IS NULL'}`)
    .bind(id)
    .first<SavedLinkRow>();
  return row ? mapLink(row) : null;
}

async function findByCanonicalKey(db: HubDatabase, key: string): Promise<SavedLinkRow | null> {
  return db.prepare(`${LINK_SELECT} WHERE l.canonical_key = ?`).bind(key).first<SavedLinkRow>();
}

async function loadLists(db: HubDatabase): Promise<SavedLinkList[]> {
  const res = await db
    .prepare(
      `SELECT s.id, s.name, s.sort_order, s.created_at,
        (SELECT COUNT(*) FROM saved_link_list_items i
          JOIN saved_links l ON l.id = i.link_id AND l.deleted_at IS NULL
          WHERE i.list_id = s.id) AS link_count
       FROM saved_link_lists s ORDER BY s.sort_order ASC, s.created_at ASC`
    )
    .all<{ id: string; name: string; sort_order: number; created_at: string; link_count: number }>();
  return res.results.map((r) => ({
    id: r.id,
    name: r.name,
    sortOrder: r.sort_order,
    linkCount: Number(r.link_count),
    createdAt: r.created_at
  }));
}

async function addLinkLists(db: HubDatabase, linkId: string, listIds: string[]): Promise<void> {
  const unique = [...new Set(listIds)];
  for (const listId of unique) {
    await db
      .prepare(
        `INSERT OR IGNORE INTO saved_link_list_items (link_id, list_id)
         SELECT ?, id FROM saved_link_lists WHERE id = ?`
      )
      .bind(linkId, listId)
      .run();
  }
}

async function setLinkLists(db: HubDatabase, linkId: string, listIds: string[]): Promise<void> {
  await db.prepare(`DELETE FROM saved_link_list_items WHERE link_id = ?`).bind(linkId).run();
  await addLinkLists(db, linkId, listIds);
}

/** Dọn hẳn các mục đã xoá quá 30 ngày (kèm ảnh bìa đã lưu) */
async function purgeExpiredDeleted(env: Env): Promise<void> {
  const cutoff = new Date(Date.now() - SOFT_DELETE_RETENTION_DAYS * 86_400_000).toISOString();
  const expired = await env.DB.prepare(
    `SELECT id, thumbnail_file_id, thumbnail_url FROM saved_links WHERE deleted_at IS NOT NULL AND deleted_at < ?`
  )
    .bind(cutoff)
    .all<{ id: string; thumbnail_file_id: string | null; thumbnail_url: string | null }>();
  for (const row of expired.results) {
    if (row.thumbnail_file_id) {
      await deleteStoredMedia(env, row.thumbnail_file_id, row.thumbnail_url ?? undefined);
    }
    await env.DB.prepare(`DELETE FROM saved_links WHERE id = ?`).bind(row.id).run();
  }
}

/** Bỏ đuôi " - YouTube", " | TikTok", " • Instagram"... của tiêu đề tab trình duyệt */
function cleanTitleHint(hint: string | undefined): string | null {
  if (!hint) return null;
  const cleaned = hint
    .replace(/^\(\d+\)\s*/, '')
    .replace(/\s*[-|–•·]\s*(YouTube Music|YouTube|TikTok|Facebook|Instagram|Threads|X|Twitter|Reddit|Pinterest)\s*$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned || /^(youtube|tiktok|facebook|instagram|threads|x|twitter|reddit|pinterest)$/i.test(cleaned)) {
    return null;
  }
  return cleaned.slice(0, 200);
}

function fallbackTitle(parsed: ParsedSocialLink): string {
  if (parsed.platform === 'youtube') {
    return parsed.kind === 'playlist' ? 'Danh sách phát YouTube' : 'Video YouTube';
  }
  if (parsed.platform === 'tiktok') {
    return parsed.authorHint ? `Video TikTok của ${parsed.authorHint}` : 'Video TikTok';
  }
  if (parsed.platform === 'facebook') {
    return parsed.kind === 'reel' || parsed.kind === 'video' ? 'Video Facebook' : 'Bài viết Facebook';
  }
  if (parsed.platform === 'instagram') {
    return parsed.kind === 'reel' || parsed.kind === 'video' ? 'Reels Instagram' : 'Bài viết Instagram';
  }
  if (parsed.platform === 'threads') {
    return parsed.authorHint ? `Bài viết Threads của ${parsed.authorHint}` : 'Bài viết Threads';
  }
  if (parsed.platform === 'x') {
    return parsed.authorHint ? `Bài đăng X của ${parsed.authorHint}` : 'Bài đăng X';
  }
  if (parsed.platform === 'reddit') {
    return parsed.authorHint ? `Bài viết Reddit (${parsed.authorHint})` : 'Bài viết Reddit';
  }
  if (parsed.platform === 'pinterest') {
    return 'Ghim Pinterest';
  }
  return savedLinkHostLabel(parsed.cleanUrl) || SAVED_LINK_PLATFORM_LABEL.other;
}

interface ThumbnailFields {
  thumbnailUrl: string | null;
  thumbnailFileId: string | null;
  thumbnailSource: SavedLinkThumbnailSource;
}

async function persistAutoThumbnail(env: Env, meta: LinkMetadataResult): Promise<ThumbnailFields> {
  if (meta.thumbnailBytes) {
    try {
      const stored = await storeLinkThumbnail(env, meta.thumbnailBytes);
      return { thumbnailUrl: stored.imageUrl, thumbnailFileId: stored.fileId, thumbnailSource: 'auto' };
    } catch (err) {
      console.warn('[saved-links] Không lưu được ảnh bìa tự động:', err instanceof Error ? err.message : err);
    }
  }
  if (meta.remoteThumbnailUrl) {
    return { thumbnailUrl: meta.remoteThumbnailUrl, thumbnailFileId: null, thumbnailSource: 'auto' };
  }
  return { thumbnailUrl: null, thumbnailFileId: null, thumbnailSource: 'none' };
}

function metaStatusOf(title: string | null, hasThumb: boolean): SavedLinkMetaStatus {
  if (title && hasThumb) return 'ok';
  if (title || hasThumb) return 'partial';
  return 'failed';
}

async function restoreDeleted(env: Env, row: SavedLinkRow): Promise<SavedLink | null> {
  await env.DB.prepare(`UPDATE saved_links SET deleted_at = NULL, updated_at = ?, created_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), new Date().toISOString(), row.id)
    .run();
  return loadLink(env.DB, row.id);
}

// ─── Đọc ────────────────────────────────────────────────────────────────────

savedLinkRoutes.get('/saved-links', async (c) => {
  const res = await c.env.DB.prepare(`${LINK_SELECT} WHERE l.deleted_at IS NULL ORDER BY l.created_at DESC`).all<SavedLinkRow>();
  const lists = await loadLists(c.env.DB);
  return c.json({ links: res.results.map(mapLink), lists });
});

// ─── Lưu mới ────────────────────────────────────────────────────────────────

savedLinkRoutes.post('/saved-links', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsedBody = v.safeParse(CreateSavedLinkSchema, body);
  if (!parsedBody.success) {
    return c.json({ error: 'INVALID_INPUT', message: 'Hãy dán một link hợp lệ.' }, 400);
  }
  const input = parsedBody.output;
  const parsed = parseSocialLink(input.url);
  if (!parsed) {
    return c.json(
      { error: 'INVALID_URL', message: 'Link không hợp lệ. Hãy dán link bắt đầu bằng https://' },
      400
    );
  }

  await purgeExpiredDeleted(c.env);

  // Helper cập nhật ghi chú mới khi lưu trùng hoặc khôi phục để không âm thầm mất note người dùng vừa gõ
  const mergeIncomingNote = async (rowId: string, existingNote: string | null, isRestore: boolean) => {
    const incoming = input.note?.trim();
    if (!incoming) return;
    let nextNote = incoming;
    if (!isRestore && existingNote?.trim()) {
      if (existingNote.trim().includes(incoming)) return;
      nextNote = `${existingNote.trim()}\n${incoming}`.slice(0, 280);
    }
    await c.env.DB.prepare(`UPDATE saved_links SET note = ?, updated_at = ? WHERE id = ?`)
      .bind(nextNote, new Date().toISOString(), rowId)
      .run();
  };

  // Trùng ngay từ link gốc (trước khi gọi mạng)
  const existingBefore = await findByCanonicalKey(c.env.DB, parsed.canonicalKey);
  if (existingBefore) {
    if (existingBefore.deleted_at) {
      await restoreDeleted(c.env, existingBefore);
      await mergeIncomingNote(existingBefore.id, existingBefore.note, true);
      if (input.listIds?.length) await addLinkLists(c.env.DB, existingBefore.id, input.listIds);
      return c.json({
        ok: true,
        duplicate: false,
        restored: true,
        link: await loadLink(c.env.DB, existingBefore.id)
      });
    }
    await mergeIncomingNote(existingBefore.id, existingBefore.note, false);
    if (input.listIds?.length) await addLinkLists(c.env.DB, existingBefore.id, input.listIds);
    return c.json({
      ok: true,
      duplicate: true,
      link: await loadLink(c.env.DB, existingBefore.id)
    });
  }

  const meta = await fetchLinkMetadata(parsed);
  const finalParsed = meta.parsed;

  // Link rút gọn có thể trỏ tới bài đã lưu
  if (finalParsed.canonicalKey !== parsed.canonicalKey) {
    const existingAfter = await findByCanonicalKey(c.env.DB, finalParsed.canonicalKey);
    if (existingAfter) {
      if (existingAfter.deleted_at) {
        await restoreDeleted(c.env, existingAfter);
        await mergeIncomingNote(existingAfter.id, existingAfter.note, true);
        if (input.listIds?.length) await addLinkLists(c.env.DB, existingAfter.id, input.listIds);
        return c.json({
          ok: true,
          duplicate: false,
          restored: true,
          link: await loadLink(c.env.DB, existingAfter.id)
        });
      }
      await mergeIncomingNote(existingAfter.id, existingAfter.note, false);
      if (input.listIds?.length) await addLinkLists(c.env.DB, existingAfter.id, input.listIds);
      return c.json({
        ok: true,
        duplicate: true,
        link: await loadLink(c.env.DB, existingAfter.id)
      });
    }
  }

  const thumb = await persistAutoThumbnail(c.env, meta);
  const hintTitle = cleanTitleHint(input.titleHint);
  const title = meta.title ?? hintTitle ?? fallbackTitle(finalParsed);
  const metaStatus = metaStatusOf(meta.title ?? hintTitle, Boolean(thumb.thumbnailUrl));
  const nowIso = new Date().toISOString();
  const id = `link-${crypto.randomUUID()}`;

  try {
    await c.env.DB.prepare(
      `INSERT INTO saved_links
        (id, platform, url, canonical_key, external_id, title, title_custom, author_name, note,
         thumbnail_url, thumbnail_file_id, thumbnail_source, is_favorite, meta_status,
         created_at, updated_at, last_opened_at, deleted_at)
       VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 0, ?, ?, ?, NULL, NULL)`
    )
      .bind(
        id,
        finalParsed.platform,
        finalParsed.cleanUrl,
        finalParsed.canonicalKey,
        finalParsed.externalId,
        title,
        meta.authorName,
        input.note?.trim() || null,
        thumb.thumbnailUrl,
        thumb.thumbnailFileId,
        thumb.thumbnailSource,
        metaStatus,
        nowIso,
        nowIso
      )
      .run();
  } catch (err) {
    // Hai lần lưu cùng lúc một bài: lần sau trả về bản đã có
    if (thumb.thumbnailFileId) await deleteStoredMedia(c.env, thumb.thumbnailFileId, thumb.thumbnailUrl ?? undefined);
    const raced = await findByCanonicalKey(c.env.DB, finalParsed.canonicalKey);
    if (raced) {
      if (input.listIds?.length) await addLinkLists(c.env.DB, raced.id, input.listIds);
      return c.json({ ok: true, duplicate: true, link: await loadLink(c.env.DB, raced.id) });
    }
    throw err;
  }

  if (input.listIds?.length) await setLinkLists(c.env.DB, id, input.listIds);
  return c.json({ ok: true, duplicate: false, link: await loadLink(c.env.DB, id) }, 201);
});

// ─── Sửa / yêu thích / danh sách ────────────────────────────────────────────

savedLinkRoutes.patch('/saved-links/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateSavedLinkSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_INPUT', message: 'Tên cần 1–200 ký tự, ghi chú tối đa 280 ký tự.' }, 400);
  }
  const existing = await loadLink(c.env.DB, id);
  if (!existing) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy mục đã lưu.' }, 404);

  const patch = parsed.output;
  const sets: string[] = [];
  const values: unknown[] = [];
  if (patch.title !== undefined) {
    sets.push('title = ?', 'title_custom = 1');
    values.push(patch.title);
  }
  if (patch.note !== undefined) {
    sets.push('note = ?');
    values.push(patch.note?.trim() || null);
  }
  if (patch.isFavorite !== undefined) {
    sets.push('is_favorite = ?');
    values.push(patch.isFavorite ? 1 : 0);
  }
  if (patch.markUnread === true) {
    sets.push('last_opened_at = NULL');
  }
  if (sets.length > 0) {
    sets.push('updated_at = ?');
    values.push(new Date().toISOString());
    await c.env.DB.prepare(`UPDATE saved_links SET ${sets.join(', ')} WHERE id = ?`)
      .bind(...values, id)
      .run();
  }
  if (patch.listIds) await setLinkLists(c.env.DB, id, patch.listIds);
  return c.json({ ok: true, link: await loadLink(c.env.DB, id) });
});

savedLinkRoutes.delete('/saved-links/:id', async (c) => {
  const id = c.req.param('id');
  const res = await c.env.DB.prepare(
    `UPDATE saved_links SET deleted_at = ?, updated_at = ? WHERE id = ? AND deleted_at IS NULL`
  )
    .bind(new Date().toISOString(), new Date().toISOString(), id)
    .run();
  if (!res.meta?.changes) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy mục đã lưu.' }, 404);
  return c.json({ ok: true });
});

savedLinkRoutes.post('/saved-links/:id/restore', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare(`UPDATE saved_links SET deleted_at = NULL, updated_at = ? WHERE id = ?`)
    .bind(new Date().toISOString(), id)
    .run();
  const link = await loadLink(c.env.DB, id);
  if (!link) return c.json({ error: 'NOT_FOUND', message: 'Mục này đã bị xoá hẳn.' }, 404);
  return c.json({ ok: true, link });
});

savedLinkRoutes.post('/saved-links/:id/opened', async (c) => {
  const id = c.req.param('id');
  await c.env.DB.prepare(`UPDATE saved_links SET last_opened_at = ? WHERE id = ? AND deleted_at IS NULL`)
    .bind(new Date().toISOString(), id)
    .run();
  return c.json({ ok: true });
});

// ─── Ảnh bìa ────────────────────────────────────────────────────────────────

async function replaceThumbnail(env: Env, row: SavedLink, fields: ThumbnailFields): Promise<void> {
  const old = await env.DB.prepare(`SELECT thumbnail_file_id, thumbnail_url FROM saved_links WHERE id = ?`)
    .bind(row.id)
    .first<{ thumbnail_file_id: string | null; thumbnail_url: string | null }>();
  await env.DB.prepare(
    `UPDATE saved_links SET thumbnail_url = ?, thumbnail_file_id = ?, thumbnail_source = ?, updated_at = ? WHERE id = ?`
  )
    .bind(fields.thumbnailUrl, fields.thumbnailFileId, fields.thumbnailSource, new Date().toISOString(), row.id)
    .run();
  if (old?.thumbnail_file_id && old.thumbnail_file_id !== fields.thumbnailFileId) {
    await deleteStoredMedia(env, old.thumbnail_file_id, old.thumbnail_url ?? undefined);
  }
}

savedLinkRoutes.post('/saved-links/:id/thumbnail', async (c) => {
  const id = c.req.param('id');
  const link = await loadLink(c.env.DB, id);
  if (!link) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy mục đã lưu.' }, 404);

  const form = await c.req.formData().catch(() => null);
  const image = form?.get('image');
  if (!image || typeof image === 'string') {
    return c.json({ error: 'INVALID_IMAGE', message: 'Chưa nhận được ảnh. Hãy chọn hoặc dán lại ảnh.' }, 400);
  }
  const bytes = new Uint8Array(await image.arrayBuffer());
  if (bytes.byteLength > MAX_LINK_THUMBNAIL_BYTES) {
    return c.json({ error: 'PAYLOAD_TOO_LARGE', message: 'Ảnh quá 400 KB sau khi nén. Hãy cắt bớt rồi thử lại.' }, 413);
  }
  let stored: { fileId: string; imageUrl: string };
  try {
    stored = await storeLinkThumbnail(c.env, bytes);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'INVALID_IMAGE_FORMAT') {
      return c.json({ error: 'INVALID_IMAGE', message: 'Chỉ nhận ảnh JPG, PNG hoặc WebP.' }, 400);
    }
    throw err;
  }
  await replaceThumbnail(c.env, link, {
    thumbnailUrl: stored.imageUrl,
    thumbnailFileId: stored.fileId,
    thumbnailSource: 'manual'
  });
  return c.json({ ok: true, link: await loadLink(c.env.DB, id) });
});

savedLinkRoutes.delete('/saved-links/:id/thumbnail', async (c) => {
  const id = c.req.param('id');
  const link = await loadLink(c.env.DB, id);
  if (!link) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy mục đã lưu.' }, 404);
  await replaceThumbnail(c.env, link, { thumbnailUrl: null, thumbnailFileId: null, thumbnailSource: 'none' });
  return c.json({ ok: true, link: await loadLink(c.env.DB, id) });
});

/** Thử lấy lại tên và ảnh bìa (giữ tên bạn tự đặt và ảnh bạn tự dán) */
savedLinkRoutes.post('/saved-links/:id/refresh', async (c) => {
  const id = c.req.param('id');
  const row = await c.env.DB.prepare(`${LINK_SELECT} WHERE l.id = ? AND l.deleted_at IS NULL`)
    .bind(id)
    .first<SavedLinkRow>();
  if (!row) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy mục đã lưu.' }, 404);
  const parsed = parseSocialLink(row.url);
  if (!parsed) return c.json({ ok: true, link: mapLink(row) });

  const meta = await fetchLinkMetadata(parsed);
  const link = mapLink(row);
  let hasThumb = Boolean(row.thumbnail_url);
  if (row.thumbnail_source !== 'manual') {
    const thumb = await persistAutoThumbnail(c.env, meta);
    if (thumb.thumbnailUrl) {
      await replaceThumbnail(c.env, link, thumb);
      hasThumb = true;
    }
  }
  const nextTitle = row.title_custom === 1 ? row.title : meta.title ?? row.title;
  const nextAuthor = meta.authorName ?? row.author_name;
  const status = metaStatusOf(meta.title ?? (row.title_custom === 1 ? row.title : null), hasThumb);
  await c.env.DB.prepare(
    `UPDATE saved_links SET title = ?, author_name = ?, meta_status = ?, updated_at = ? WHERE id = ?`
  )
    .bind(nextTitle, nextAuthor, status, new Date().toISOString(), id)
    .run();
  return c.json({ ok: true, link: await loadLink(c.env.DB, id) });
});

// ─── Danh sách ──────────────────────────────────────────────────────────────

savedLinkRoutes.post('/saved-link-lists', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(SavedLinkListNameSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_INPUT', message: 'Tên danh sách cần 1–40 ký tự.' }, 400);
  }
  const count = await c.env.DB.prepare(`SELECT COUNT(*) AS n FROM saved_link_lists`).first<{ n: number }>();
  if (Number(count?.n ?? 0) >= MAX_LISTS) {
    return c.json({ error: 'LIST_LIMIT', message: `Tối đa ${MAX_LISTS} danh sách. Hãy gộp bớt danh sách cũ.` }, 409);
  }
  const existing = await c.env.DB.prepare(`SELECT id FROM saved_link_lists WHERE name = ? COLLATE NOCASE`)
    .bind(parsed.output.name)
    .first<{ id: string }>();
  if (existing) {
    return c.json({ error: 'DUPLICATE_LIST', message: 'Đã có danh sách cùng tên.', listId: existing.id }, 409);
  }
  const id = `list-${crypto.randomUUID()}`;
  const maxOrder = await c.env.DB.prepare(`SELECT COALESCE(MAX(sort_order), -1) AS m FROM saved_link_lists`).first<{ m: number }>();
  await c.env.DB.prepare(
    `INSERT INTO saved_link_lists (id, name, sort_order, created_at) VALUES (?, ?, ?, ?)`
  )
    .bind(id, parsed.output.name, Number(maxOrder?.m ?? -1) + 1, new Date().toISOString())
    .run();
  const lists = await loadLists(c.env.DB);
  return c.json({ ok: true, list: lists.find((l) => l.id === id), lists }, 201);
});

savedLinkRoutes.patch('/saved-link-lists/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(SavedLinkListNameSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_INPUT', message: 'Tên danh sách cần 1–40 ký tự.' }, 400);
  }
  const clash = await c.env.DB.prepare(`SELECT id FROM saved_link_lists WHERE name = ? COLLATE NOCASE AND id != ?`)
    .bind(parsed.output.name, id)
    .first<{ id: string }>();
  if (clash) return c.json({ error: 'DUPLICATE_LIST', message: 'Đã có danh sách cùng tên.' }, 409);
  const res = await c.env.DB.prepare(`UPDATE saved_link_lists SET name = ? WHERE id = ?`)
    .bind(parsed.output.name, id)
    .run();
  if (!res.meta?.changes) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy danh sách.' }, 404);
  return c.json({ ok: true, lists: await loadLists(c.env.DB) });
});

/** Xoá danh sách: các link bên trong vẫn được giữ */
savedLinkRoutes.delete('/saved-link-lists/:id', async (c) => {
  const id = c.req.param('id');
  const res = await c.env.DB.prepare(`DELETE FROM saved_link_lists WHERE id = ?`).bind(id).run();
  if (!res.meta?.changes) return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy danh sách.' }, 404);
  return c.json({ ok: true, lists: await loadLists(c.env.DB) });
});

// ─── Tải video (.mp4) về máy qua ticket ngắn hạn ────────────────────────────

savedLinkRoutes.post('/video/prepare', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsedBody = v.safeParse(PrepareVideoSchema, body);
  if (!parsedBody.success) {
    return c.json(
      { error: 'INVALID_INPUT', message: 'Hãy cung cấp đường dẫn video hợp lệ.' },
      400
    );
  }

  let titleHint = parsedBody.output.titleHint;
  if (!titleHint && parsedBody.output.savedLinkId) {
    const saved = await loadLink(c.env.DB, parsedBody.output.savedLinkId);
    if (saved) titleHint = saved.title;
  }

  const prepared = await prepareVideoDownload({
    url: parsedBody.output.url,
    titleHint
  });
  if (!prepared.ok) {
    return c.json({ error: prepared.error, message: prepared.message }, prepared.status);
  }
  return c.json(prepared);
});
