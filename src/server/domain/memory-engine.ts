import type { Env } from '../env';
import type { HubDatabase } from '../db/sqlite-adapter';
import type {
  LearnedRule,
  LearnedRuleDomain,
  MemoryDistillationResult,
  MemoryOverview
} from '../../shared/types';
import {
  buildSanitizedRuleDistillationPrompt,
  scrubSensitiveText
} from '../privacy/airlock';
import {
  distillLearnedRulesWithAi,
  type DistilledRuleCandidate
} from '../ai/client';

export const MAX_ACTIVE_LEARNED_RULES = 20;
export const MEMORY_DECAY_DAYS = 90;

interface LearnedRuleRow {
  id: string;
  domain: LearnedRuleDomain;
  rule_text: string;
  weight: number;
  pinned_by_user: number;
  active: number;
  last_confirmed_at: string;
  created_at: string;
  updated_at: string;
}

function calcDaysSince(isoStr: string, nowMs: number): number {
  const parsed = Date.parse(isoStr);
  if (!Number.isFinite(parsed)) return 0;
  return Math.max(0, Math.floor((nowMs - parsed) / 86_400_000));
}

function mapRuleRow(row: LearnedRuleRow, nowMs: number): LearnedRule {
  const daysSinceConfirmed = calcDaysSince(row.last_confirmed_at, nowMs);
  const pinnedByUser = row.pinned_by_user === 1;
  const active = row.active === 1;
  return {
    id: row.id,
    domain: row.domain,
    ruleText: row.rule_text,
    weight: Math.round(row.weight * 100) / 100,
    pinnedByUser,
    active,
    lastConfirmedAt: row.last_confirmed_at,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    daysSinceConfirmed,
    isDecayCandidate: active && !pinnedByUser && daysSinceConfirmed >= MEMORY_DECAY_DAYS
  };
}

export async function loadActiveLearnedRulesByDomain(
  db: HubDatabase,
  domains: ReadonlyArray<LearnedRuleDomain>,
  limit = 12
): Promise<LearnedRule[]> {
  const nowMs = Date.now();
  const { results } = await db
    .prepare(
      `SELECT id, domain, rule_text, weight, pinned_by_user, active, last_confirmed_at, created_at, updated_at
       FROM learned_rules
       WHERE active = 1
       ORDER BY pinned_by_user DESC, weight DESC, updated_at DESC`
    )
    .all<LearnedRuleRow>();

  const allowed = new Set(domains);
  return results
    .filter((r) => allowed.has(r.domain))
    .slice(0, limit)
    .map((r) => mapRuleRow(r, nowMs));
}

export async function loadMemoryOverview(
  db: HubDatabase,
  nowDate = new Date()
): Promise<MemoryOverview> {
  const nowMs = nowDate.getTime();
  const [ruleRows, fbCountRow, retroCountRow, jobRow] = await Promise.all([
    db
      .prepare(
        `SELECT id, domain, rule_text, weight, pinned_by_user, active, last_confirmed_at, created_at, updated_at
         FROM learned_rules
         ORDER BY active DESC, pinned_by_user DESC, weight DESC, updated_at DESC`
      )
      .all<LearnedRuleRow>(),
    db
      .prepare(`SELECT COUNT(*) AS cnt FROM ai_feedback_events WHERE distilled_at IS NULL`)
      .first<{ cnt: number }>(),
    db
      .prepare(`SELECT COUNT(*) AS cnt FROM content_retro_logs WHERE distilled_at IS NULL`)
      .first<{ cnt: number }>(),
    db
      .prepare(
        `SELECT last_ok_at FROM system_job_runs WHERE job_name = 'weekly_memory_distillation'`
      )
      .first<{ last_ok_at: string | null }>()
  ]);

  const rules = ruleRows.results.map((r) => mapRuleRow(r, nowMs));
  const activeCount = rules.filter((r) => r.active).length;
  const decayCandidatesCount = rules.filter((r) => r.isDecayCandidate).length;

  return {
    rules,
    activeCount,
    maxActiveRules: MAX_ACTIVE_LEARNED_RULES,
    undistilledFeedbackCount: (fbCountRow?.cnt ?? 0) + (retroCountRow?.cnt ?? 0),
    decayCandidatesCount,
    lastDistilledAt: jobRow?.last_ok_at ?? null
  };
}

/**
 * Cơ chế phân rã trí nhớ 90 ngày (Memory Decay):
 * - Các quy tắc đã được người dùng ghim (pinned_by_user = 1) được bảo vệ tuyệt đối, KHÔNG bao giờ bị hạ trọng số.
 * - Các quy tắc không ghim và quá 90 ngày chưa được xác nhận lại sẽ hạ dần trọng số để đẩy lên danh sách gợi ý dọn dẹp.
 */
export async function applyMemoryDecay(
  db: HubDatabase,
  nowDate = new Date()
): Promise<{ decayedRuleIds: string[] }> {
  const nowMs = nowDate.getTime();
  const nowIso = nowDate.toISOString();
  const { results } = await db
    .prepare(
      `SELECT id, weight, last_confirmed_at
       FROM learned_rules
       WHERE active = 1 AND pinned_by_user = 0`
    )
    .all<{ id: string; weight: number; last_confirmed_at: string }>();

  const decayedRuleIds: string[] = [];
  const updates = [];

  for (const row of results) {
    const days = calcDaysSince(row.last_confirmed_at, nowMs);
    if (days >= MEMORY_DECAY_DAYS) {
      const targetWeight = days >= 150 ? 0.25 : 0.45;
      const nextWeight = Math.min(row.weight, targetWeight);
      if (nextWeight < row.weight) {
        updates.push(
          db
            .prepare(`UPDATE learned_rules SET weight = ?, updated_at = ? WHERE id = ?`)
            .bind(nextWeight, nowIso, row.id)
        );
        decayedRuleIds.push(row.id);
      }
    }
  }

  if (updates.length > 0) {
    await db.batch(updates);
  }

  return { decayedRuleIds };
}

function buildDeterministicRuleCandidates(input: {
  feedbackGroups: Array<{
    domain: string;
    vote: number;
    reasonTag: string | null;
    count: number;
    sampleNote?: string;
  }>;
  retroLessons: Array<{
    platform: string;
    ctrPct: number;
    retention30sPct: number;
    lessonLearned: string;
  }>;
}): DistilledRuleCandidate[] {
  const candidates: DistilledRuleCandidate[] = [];

  const mapDomain = (d: string): LearnedRuleDomain => {
    if (d === 'outfit' || d === 'content' || d === 'entertainment') return d;
    return 'general';
  };

  for (const group of input.feedbackGroups) {
    const domain = mapDomain(group.domain);
    const reason = group.reasonTag ?? '';

    if (domain === 'outfit') {
      if (group.vote === -1 && reason === 'too_hot') {
        candidates.push({
          domain: 'outfit',
          ruleText:
            'Ưu tiên chất liệu linen/cotton siêu thoáng (độ ấm <= 2) vào ngày nóng ẩm; tránh gợi ý lớp vải dày.'
        });
      } else if (group.vote === -1 && reason === 'wrong_style') {
        candidates.push({
          domain: 'outfit',
          ruleText:
            'Giữ phom tối giản màu trung tính (Đen, Navy, Trắng Kem, Xám Tro); hạn chế phối quá nhiều mảng tương phản.'
        });
      } else if (group.vote === 1 && reason === 'used_now') {
        candidates.push({
          domain: 'outfit',
          ruleText:
            'Ưu tiên các set gọn nhẹ đi xe máy được mặc ngay gần đây, kết hợp xoay vòng các món sạch ít mặc.'
        });
      }
    } else if (domain === 'content') {
      if (group.vote === 1) {
        candidates.push({
          domain: 'content',
          ruleText:
            'Ưu tiên câu mở bài 3 giây đi thẳng vào trải nghiệm thật & con số thực tế đời sống hằng ngày.'
        });
      } else if (group.vote === -1) {
        candidates.push({
          domain: 'content',
          ruleText:
            'Loại bỏ mở bài kiểu lý thuyết chung chung hoặc giọng AI sáo rỗng; cắt thẳng vào vấn đề ngay 3 giây đầu.'
        });
      }
    } else if (domain === 'entertainment') {
      if (group.vote === -1 && (reason === 'too_slow' || reason === 'bored')) {
        candidates.push({
          domain: 'entertainment',
          ruleText:
            'Buổi tối sau giờ làm ưu tiên tựa phim/anime/game có nhịp cuốn nhanh, gọn tập 30–60 phút, tránh mở đầu lê thê.'
        });
      } else if (group.vote === 1) {
        candidates.push({
          domain: 'entertainment',
          ruleText:
            'Các lựa chọn giải trí gọn đúng quỹ thời gian và đúng tâm trạng buổi tối được đánh giá cao — ưu tiên nhóm tương tự.'
        });
      }
    } else if (group.vote === 1) {
      candidates.push({
        domain: 'general',
        ruleText:
          'Giữ Bản tin sáng ngắn gọn đúng 1–2 câu hành động thực dụng gắn với thời tiết và 1–3 MITs hôm nay.'
      });
    }
  }

  for (const retro of input.retroLessons.slice(0, 2)) {
    const cleanLesson = scrubSensitiveText(retro.lessonLearned).slice(0, 155);
    if (cleanLesson.length >= 8) {
      candidates.push({
        domain: 'content',
        ruleText: `Bài học 48h (${retro.platform.toUpperCase()} · giữ chân ${Math.round(retro.retention30sPct)}%): ${cleanLesson}`
      });
    }
  }

  // Deduplicate by normalized lowercase text
  const seen = new Set<string>();
  return candidates.filter((c) => {
    const key = `${c.domain}:${c.ruleText.toLowerCase()}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function normalizeRuleKey(domain: string, text: string): string {
  return `${domain}:${text.toLowerCase().replace(/\s+/g, ' ').trim()}`;
}

export async function runWeeklyRuleDistillation(
  env: Env,
  options: { nowDate?: Date; fastModel?: string } = {}
): Promise<MemoryDistillationResult> {
  const db = env.DB;
  const start = Date.now();
  const nowDate = options.nowDate ?? new Date();
  const nowIso = nowDate.toISOString();

  // 1. Luôn chạy cơ chế phân rã 90 ngày trước
  const { decayedRuleIds } = await applyMemoryDecay(db, nowDate);

  // 2. Gom phản hồi chưa chưng cất và bài học 48h gần nhất
  const [feedbackRows, retroRows, existingActiveRows] = await Promise.all([
    db
      .prepare(
        `SELECT id, domain, vote, reason_tag, context_json
         FROM ai_feedback_events
         WHERE distilled_at IS NULL
         ORDER BY created_at DESC
         LIMIT 60`
      )
      .all<{
        id: string;
        domain: string;
        vote: number;
        reason_tag: string | null;
        context_json: string;
      }>(),
    db
      .prepare(
        `SELECT id, platform, ctr_pct, retention_30s_pct, lesson_learned
         FROM content_retro_logs
         WHERE distilled_at IS NULL
         ORDER BY created_at DESC
         LIMIT 6`
      )
      .all<{
        id: string;
        platform: string;
        ctr_pct: number;
        retention_30s_pct: number;
        lesson_learned: string;
      }>(),
    db
      .prepare(
        `SELECT id, domain, rule_text, weight, pinned_by_user
         FROM learned_rules
         WHERE active = 1
         ORDER BY pinned_by_user ASC, weight ASC, updated_at ASC`
      )
      .all<{
        id: string;
        domain: LearnedRuleDomain;
        rule_text: string;
        weight: number;
        pinned_by_user: number;
      }>()
  ]);

  // Gom nhóm phản hồi ẩn danh để rút ngắn token gửi AI
  const groupMap = new Map<
    string,
    { domain: string; vote: number; reasonTag: string | null; count: number; sampleNote?: string }
  >();
  for (const row of feedbackRows.results) {
    const key = `${row.domain}:${row.vote}:${row.reason_tag ?? 'none'}`;
    const existing = groupMap.get(key);
    let sampleNote: string | undefined;
    try {
      const ctx = JSON.parse(row.context_json) as { climateMode?: string; note?: string };
      if (ctx.note) sampleNote = String(ctx.note);
      else if (ctx.climateMode) sampleNote = `climate:${ctx.climateMode}`;
    } catch {
      sampleNote = undefined;
    }
    if (existing) {
      existing.count += 1;
    } else {
      groupMap.set(key, {
        domain: row.domain,
        vote: row.vote,
        reasonTag: row.reason_tag,
        count: 1,
        sampleNote
      });
    }
  }

  const feedbackGroups = Array.from(groupMap.values()).sort((a, b) => b.count - a.count);
  const retroLessons = retroRows.results.map((r) => ({
    platform: r.platform,
    ctrPct: r.ctr_pct,
    retention30sPct: r.retention_30s_pct,
    lessonLearned: r.lesson_learned
  }));

  let addedRulesCount = 0;
  let usedLiveAi = false;

  if (feedbackGroups.length > 0 || retroLessons.length > 0) {
    const fallbackCandidates = buildDeterministicRuleCandidates({
      feedbackGroups,
      retroLessons
    });

    const prompt = buildSanitizedRuleDistillationPrompt({
      feedbackSummary: feedbackGroups,
      retroLessons,
      existingActiveRules: existingActiveRows.results.map((r) => ({
        domain: r.domain,
        ruleText: r.rule_text
      }))
    });

    const distilled = await distillLearnedRulesWithAi(
      env,
      prompt,
      fallbackCandidates,
      options.fastModel || 'gemini-3.5-flash-lite'
    );
    usedLiveAi = distilled.usedLiveAi;

    const existingKeys = new Set(
      existingActiveRows.results.map((r) => normalizeRuleKey(r.domain, r.rule_text))
    );
    let activeCount = existingActiveRows.results.length;
    const replaceablePool = existingActiveRows.results.filter((r) => r.pinned_by_user === 0);
    const evictedIds = new Set<string>();
    const atomicStmts = [];

    for (const candidate of distilled.rules) {
      const cleanText = scrubSensitiveText(candidate.ruleText).slice(0, 220);
      if (cleanText.length < 6) continue;
      const key = normalizeRuleKey(candidate.domain, cleanText);
      if (existingKeys.has(key)) {
        // Củng cố quy tắc đã tồn tại (chỉ nếu chưa bị loại trong cùng chu kỳ)
        const matchRow = existingActiveRows.results.find(
          (r) => !evictedIds.has(r.id) && normalizeRuleKey(r.domain, r.rule_text) === key
        );
        if (matchRow) {
          atomicStmts.push(
            db
              .prepare(
                `UPDATE learned_rules
                 SET weight = 1.0, last_confirmed_at = ?, updated_at = ?
                 WHERE id = ?`
              )
              .bind(nowIso, nowIso, matchRow.id)
          );
        }
        continue;
      }

      if (activeCount >= MAX_ACTIVE_LEARNED_RULES) {
        const victim = replaceablePool.shift();
        if (!victim) {
          // Tất cả 20 quy tắc đang bật đều được người dùng ghim — tôn trọng quyền ghim, không ghi đè
          break;
        }
        evictedIds.add(victim.id);
        atomicStmts.push(
          db
            .prepare(`UPDATE learned_rules SET active = 0, updated_at = ? WHERE id = ?`)
            .bind(nowIso, victim.id)
        );
        activeCount -= 1;
      }

      const id = `rule-${crypto.randomUUID().slice(0, 8)}`;
      atomicStmts.push(
        db
          .prepare(
            `INSERT INTO learned_rules
             (id, domain, rule_text, weight, pinned_by_user, active, last_confirmed_at, created_at, updated_at)
             VALUES (?, ?, ?, 1.0, 0, 1, ?, ?, ?)`
          )
          .bind(id, candidate.domain, cleanText, nowIso, nowIso, nowIso)
      );

      existingKeys.add(key);
      activeCount += 1;
      addedRulesCount += 1;
    }

    // Nếu cả 20 slot đều bị ghim và không sinh thêm được quy tắc nào thì giữ nguyên dữ liệu chưa chưng cất để không làm mất dữ liệu học
    const allSlotsBlockedByPins =
      addedRulesCount === 0 && activeCount >= MAX_ACTIVE_LEARNED_RULES && replaceablePool.length === 0;

    if (!allSlotsBlockedByPins) {
      for (const fb of feedbackRows.results) {
        atomicStmts.push(
          db
            .prepare(`UPDATE ai_feedback_events SET distilled_at = ? WHERE id = ?`)
            .bind(nowIso, fb.id)
        );
      }

      for (const retro of retroRows.results) {
        atomicStmts.push(
          db
            .prepare(`UPDATE content_retro_logs SET distilled_at = ? WHERE id = ?`)
            .bind(nowIso, retro.id)
        );
      }
    }

    if (atomicStmts.length > 0) {
      await db.batch(atomicStmts);
    }
  }

  await db
    .prepare(
      `INSERT OR REPLACE INTO system_job_runs
       (job_name, last_run_at, last_ok_at, last_status, duration_ms, error_msg)
       VALUES ('weekly_memory_distillation', ?, ?, 'ok', ?, NULL)`
    )
    .bind(nowIso, nowIso, Date.now() - start)
    .run();

  const overview = await loadMemoryOverview(db, nowDate);
  return {
    ok: true,
    distilledFeedbackCount: feedbackRows.results.length,
    addedRulesCount,
    decayedRulesCount: decayedRuleIds.length,
    usedLiveAi,
    overview
  };
}

export async function createManualLearnedRule(
  db: HubDatabase,
  input: { domain: LearnedRuleDomain; ruleText: string; pinnedByUser: boolean }
): Promise<LearnedRule> {
  const nowIso = new Date().toISOString();
  const id = `rule-${crypto.randomUUID().slice(0, 8)}`;
  const cleanText = scrubSensitiveText(input.ruleText).slice(0, 240);

  await db
    .prepare(
      `INSERT INTO learned_rules
       (id, domain, rule_text, weight, pinned_by_user, active, last_confirmed_at, created_at, updated_at)
       VALUES (?, ?, ?, 1.0, ?, 1, ?, ?, ?)`
    )
    .bind(id, input.domain, cleanText, input.pinnedByUser ? 1 : 0, nowIso, nowIso, nowIso)
    .run();

  const row = await db
    .prepare(
      `SELECT id, domain, rule_text, weight, pinned_by_user, active, last_confirmed_at, created_at, updated_at
       FROM learned_rules WHERE id = ?`
    )
    .bind(id)
    .first<LearnedRuleRow>();

  return mapRuleRow(row!, Date.now());
}

export async function updateLearnedRule(
  db: HubDatabase,
  id: string,
  patch: {
    ruleText?: string;
    domain?: LearnedRuleDomain;
    pinnedByUser?: boolean;
    active?: boolean;
    confirmNow?: boolean;
  }
): Promise<LearnedRule | null> {
  const existing = await db
    .prepare(
      `SELECT id, domain, rule_text, weight, pinned_by_user, active, last_confirmed_at, created_at, updated_at
       FROM learned_rules WHERE id = ?`
    )
    .bind(id)
    .first<LearnedRuleRow>();

  if (!existing) return null;

  const nowIso = new Date().toISOString();
  const nextRuleText =
    patch.ruleText !== undefined
      ? scrubSensitiveText(patch.ruleText).slice(0, 240)
      : existing.rule_text;
  const nextDomain = patch.domain ?? existing.domain;
  const nextPinned =
    patch.pinnedByUser !== undefined ? (patch.pinnedByUser ? 1 : 0) : existing.pinned_by_user;
  const nextActive = patch.active !== undefined ? (patch.active ? 1 : 0) : existing.active;
  const nextWeight = patch.confirmNow || patch.pinnedByUser === true ? 1.0 : existing.weight;
  const nextConfirmedAt =
    patch.confirmNow || patch.ruleText !== undefined || patch.pinnedByUser === true
      ? nowIso
      : existing.last_confirmed_at;

  await db
    .prepare(
      `UPDATE learned_rules
       SET domain = ?, rule_text = ?, weight = ?, pinned_by_user = ?, active = ?, last_confirmed_at = ?, updated_at = ?
       WHERE id = ?`
    )
    .bind(
      nextDomain,
      nextRuleText,
      nextWeight,
      nextPinned,
      nextActive,
      nextConfirmedAt,
      nowIso,
      id
    )
    .run();

  const updated = await db
    .prepare(
      `SELECT id, domain, rule_text, weight, pinned_by_user, active, last_confirmed_at, created_at, updated_at
       FROM learned_rules WHERE id = ?`
    )
    .bind(id)
    .first<LearnedRuleRow>();

  return updated ? mapRuleRow(updated, Date.now()) : null;
}

export async function deleteLearnedRule(db: HubDatabase, id: string): Promise<void> {
  await db.prepare(`DELETE FROM learned_rules WHERE id = ?`).bind(id).run();
}
