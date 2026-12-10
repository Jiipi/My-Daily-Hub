import { Hono } from 'hono';
import * as v from 'valibot';
import type { Env } from '../env';
import { getVnDateParts } from '../../shared/date-vn';
import {
  CreateBacklogItemSchema,
  CreateContentRetroSchema,
  CreateLearnedRuleSchema,
  PickBacklogSchema,
  PurchaseCheckSchema,
  UpdateBacklogStatusSchema,
  UpdateLearnedRuleSchema
} from '../../shared/schemas';
import type { EntertainmentMediaType } from '../../shared/types';
import { loadProfileDna } from '../domain/briefing-service';
import {
  createManualLearnedRule,
  deleteLearnedRule,
  loadMemoryOverview,
  runWeeklyRuleDistillation,
  updateLearnedRule
} from '../domain/memory-engine';
import {
  addBacklogItem,
  deleteBacklogItem,
  loadEntertainmentBacklog,
  pickOneBacklogItem,
  searchExternalMediaMetadata,
  seedStarterBacklog,
  updateBacklogStatus
} from '../domain/entertainment-backlog';
import {
  computeClosetGapAnalysis,
  evaluatePurchaseAgainstCloset,
  loadOrRefreshWeeklyFashionDigest
} from '../domain/wardrobe-intelligence';
import {
  createContentRetroLog,
  deleteContentRetroLog,
  loadContentRetroSummary,
  loadOrRefreshGoogleTrendsVn
} from '../domain/trends-retro';

export const phase3Routes = new Hono<{ Bindings: Env }>();

async function markTodayBriefingStale(env: Env): Promise<void> {
  const { dateVn } = getVnDateParts();
  await env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`)
    .bind(dateVn)
    .run();
}

// =========================================================================
// 1. Tầng 3 Bộ Nhớ Cá Nhân Hóa AI (<= 20 Quy tắc + Chưng cất + Phân rã 90 ngày)
// =========================================================================

phase3Routes.get('/memory/rules', async (c) => {
  const overview = await loadMemoryOverview(c.env.DB);
  return c.json(overview);
});

phase3Routes.post('/memory/rules', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CreateLearnedRuleSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_RULE', message: 'Nội dung quy tắc cần từ 4 đến 240 ký tự.' },
      400
    );
  }
  try {
    const rule = await createManualLearnedRule(c.env.DB, parsed.output);
    await markTodayBriefingStale(c.env);
    return c.json({ ok: true, rule });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('LEARNED_RULES_LIMIT_EXCEEDED')) {
      return c.json(
        {
          error: 'LEARNED_RULES_LIMIT_EXCEEDED',
          message: 'Đã chạm trần 20 quy tắc đang bật — hãy tắt hoặc xóa bớt quy tắc cũ trước khi thêm.'
        },
        409
      );
    }
    throw err;
  }
});

phase3Routes.patch('/memory/rules/:id', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateLearnedRuleSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_RULE_PATCH', message: 'Dữ liệu cập nhật quy tắc chưa hợp lệ.' }, 400);
  }
  try {
    const updated = await updateLearnedRule(c.env.DB, c.req.param('id'), parsed.output);
    if (!updated) {
      return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy quy tắc.' }, 404);
    }
    await markTodayBriefingStale(c.env);
    return c.json({ ok: true, rule: updated });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('LEARNED_RULES_LIMIT_EXCEEDED')) {
      return c.json(
        {
          error: 'LEARNED_RULES_LIMIT_EXCEEDED',
          message: 'Đã đủ 20 quy tắc đang bật — cần tắt bớt 1 quy tắc trước khi bật lại.'
        },
        409
      );
    }
    throw err;
  }
});

phase3Routes.delete('/memory/rules/:id', async (c) => {
  await deleteLearnedRule(c.env.DB, c.req.param('id'));
  await markTodayBriefingStale(c.env);
  return c.json({ ok: true });
});

phase3Routes.post('/memory/distill', async (c) => {
  const dna = await loadProfileDna(c.env.DB);
  try {
    const result = await runWeeklyRuleDistillation(c.env, {
      fastModel: dna.aiModels.fastModel
    });
    if (result.addedRulesCount > 0 || result.decayedRulesCount > 0) {
      await markTodayBriefingStale(c.env);
    }
    return c.json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('LEARNED_RULES_LIMIT_EXCEEDED')) {
      return c.json(
        {
          error: 'LEARNED_RULES_LIMIT_EXCEEDED',
          message: 'Đã đủ trần 20 quy tắc đang bật — hãy bỏ ghim hoặc tắt bớt trước khi chưng cất thêm.'
        },
        409
      );
    }
    throw err;
  }
});

// =========================================================================
// 2. Bộ Chọn Giải Trí Buổi Tối (Backlog <= 20 + Picker 2 Nút + Cache AniList/TMDB)
// =========================================================================

phase3Routes.get('/entertainment/backlog', async (c) => {
  const overview = await loadEntertainmentBacklog(c.env.DB);
  return c.json(overview);
});

phase3Routes.post('/entertainment/backlog/seed-demo', async (c) => {
  const res = await seedStarterBacklog(c.env.DB);
  const overview = await loadEntertainmentBacklog(c.env.DB);
  return c.json({ ok: true, seeded: res.seeded, overview });
});

phase3Routes.post('/entertainment/backlog', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CreateBacklogItemSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_BACKLOG_ITEM', message: 'Thông tin phim/anime/game chưa hợp lệ.' },
      400
    );
  }
  try {
    const item = await addBacklogItem(c.env.DB, parsed.output);
    return c.json({ ok: true, item });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('BACKLOG_LIMIT_EXCEEDED')) {
      return c.json(
        {
          error: 'BACKLOG_LIMIT_EXCEEDED',
          message: 'Danh sách giải trí chỉ giữ tối đa 20 tựa đang chờ — hãy đánh dấu xem xong hoặc bỏ bớt trước.'
        },
        409
      );
    }
    throw err;
  }
});

phase3Routes.patch('/entertainment/backlog/:id/status', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(UpdateBacklogStatusSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_STATUS', message: 'Trạng thái không hợp lệ.' }, 400);
  }
  try {
    const item = await updateBacklogStatus(c.env.DB, c.req.param('id'), parsed.output.status);
    if (!item) {
      return c.json({ error: 'NOT_FOUND', message: 'Không tìm thấy mục giải trí.' }, 404);
    }
    return c.json({ ok: true, item });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('BACKLOG_LIMIT_EXCEEDED')) {
      return c.json(
        {
          error: 'BACKLOG_LIMIT_EXCEEDED',
          message: 'Đã chạm trần 20 tựa đang chờ — không thể đưa thêm tựa này vào hàng đợi.'
        },
        409
      );
    }
    throw err;
  }
});

phase3Routes.delete('/entertainment/backlog/:id', async (c) => {
  await deleteBacklogItem(c.env.DB, c.req.param('id'));
  return c.json({ ok: true });
});

phase3Routes.post('/entertainment/pick', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(PickBacklogSchema, body);
  if (!parsed.success) {
    return c.json({ error: 'INVALID_PICK_QUERY', message: 'Tham số chọn giải trí chưa hợp lệ.' }, 400);
  }
  const result = await pickOneBacklogItem(c.env.DB, parsed.output);
  return c.json(result);
});

phase3Routes.get('/entertainment/search', async (c) => {
  const query = (c.req.query('q') ?? '').trim();
  const rawType = c.req.query('type') ?? 'anime';
  const mediaType: EntertainmentMediaType =
    rawType === 'movie' || rawType === 'game' ? rawType : 'anime';

  if (query.length < 2 || query.length > 120) {
    return c.json({
      results: [],
      source: 'local_simulation',
      attribution: null
    });
  }

  const res = await searchExternalMediaMetadata(c.env, { query, mediaType });
  return c.json(res);
});

// =========================================================================
// 3. Phân Tích Lỗ Hổng Tủ Đồ, Chống Mua Trùng & Điểm Tin Thời Trang Cuối Tuần
// =========================================================================

phase3Routes.get('/wardrobe/gaps', async (c) => {
  const { dateVn } = getVnDateParts();
  const analysis = await computeClosetGapAnalysis(c.env.DB, dateVn);
  return c.json(analysis);
});

phase3Routes.post('/wardrobe/purchase-check', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(PurchaseCheckSchema, body);
  if (!parsed.success) {
    return c.json(
      { error: 'INVALID_PURCHASE_CHECK', message: 'Vui lòng nhập tên món đồ, danh mục và màu sắc.' },
      400
    );
  }
  const { dateVn } = getVnDateParts();
  const result = await evaluatePurchaseAgainstCloset(c.env.DB, dateVn, parsed.output);
  return c.json(result);
});

phase3Routes.get('/wardrobe/fashion-digest', async (c) => {
  const digest = await loadOrRefreshWeeklyFashionDigest(c.env, false);
  return c.json(digest);
});

phase3Routes.post('/wardrobe/fashion-digest/refresh', async (c) => {
  const digest = await loadOrRefreshWeeklyFashionDigest(c.env, true);
  return c.json(digest);
});

// =========================================================================
// 4. Radar Google Trends VN Theo Ngách (<= 2) & Nhật Ký Phản Hồi 48h Sau Đăng
// =========================================================================

phase3Routes.get('/content/trends-vn', async (c) => {
  const dna = await loadProfileDna(c.env.DB);
  const digest = await loadOrRefreshGoogleTrendsVn(c.env, dna, false);
  return c.json(digest);
});

phase3Routes.post('/content/trends-vn/refresh', async (c) => {
  const dna = await loadProfileDna(c.env.DB);
  const digest = await loadOrRefreshGoogleTrendsVn(c.env, dna, true);
  return c.json(digest);
});

phase3Routes.get('/content/retro', async (c) => {
  const summary = await loadContentRetroSummary(c.env.DB);
  return c.json(summary);
});

phase3Routes.post('/content/retro', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = v.safeParse(CreateContentRetroSchema, body);
  if (!parsed.success) {
    return c.json(
      {
        error: 'INVALID_RETRO_LOG',
        message: 'Kiểm tra lại tiêu đề, chỉ số CTR / Giữ chân 30s (0–100%) và bài học rút ra.'
      },
      400
    );
  }
  const log = await createContentRetroLog(c.env.DB, parsed.output);
  const { dateVn } = getVnDateParts();
  await c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`)
    .bind(dateVn)
    .run();
  return c.json({ ok: true, log });
});

phase3Routes.delete('/content/retro/:id', async (c) => {
  await deleteContentRetroLog(c.env.DB, c.req.param('id'));
  const { dateVn } = getVnDateParts();
  await c.env.DB.prepare(`UPDATE daily_briefings SET status = 'stale' WHERE date_vn = ?`)
    .bind(dateVn)
    .run();
  return c.json({ ok: true });
});
