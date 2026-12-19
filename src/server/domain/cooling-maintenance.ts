import type { HubDatabase } from '../db/sqlite-adapter';
import type {
  CoolingCategory,
  CoolingStatus,
  CoolingVaultItem,
  CoolingVaultSummary,
  MaintenanceAsset,
  MaintenanceCategory,
  ProfileDna
} from '../../shared/types';
import { addDaysVn } from '../../shared/date-vn';
import { sanitizeHttpUrl } from '../../shared/url-safety';

export function computeCoolingDays(
  priceVnd: number,
  isPlannedNeed: boolean,
  tiers: ProfileDna['boundaries']['coolingTiersVnd']
): number {
  if (isPlannedNeed) return 0;
  if (priceVnd <= tiers.hours48Max) return 2;
  if (priceVnd <= tiers.days7Max) return 7;
  if (priceVnd <= tiers.days30Max) return 30;
  return 60;
}

function formatRemainingTime(unlockAtIso: string, nowMs: number, isPlannedNeed: boolean): string {
  if (isPlannedNeed) return 'Nhu cầu đã lên kế hoạch · Được mua khi đúng giá';
  const diffMs = Date.parse(unlockAtIso) - nowMs;
  if (diffMs <= 0) return 'Đã hết thời gian làm nguội · Sẵn sàng quyết định';
  const hours = Math.ceil(diffMs / 3_600_000);
  if (hours < 24) return `Còn ${hours} giờ mới chốt được`;
  const days = Math.ceil(diffMs / 86_400_000);
  return `Còn ${days} ngày mới chốt được`;
}

function buildCrossCheckHint(category: CoolingCategory, activeWardrobeCount: number): string {
  switch (category) {
    case 'clothing':
      return `Kiểm tra chéo Tủ đồ: bạn đang có ${activeWardrobeCount} món đang dùng — món này có trùng màu/kiểu sẵn có không?`;
    case 'game':
      return 'Đối chiếu giá game Steam VND trước khi bấm mua để tránh mua lúc chưa giảm sâu.';
    case 'figure_hobby':
      return 'Kiểm tra FOMO Mô hình/Đồ chơi: còn chỗ trưng bày thoáng chống ẩm và vẫn háo hức như ngày đầu chứ?';
    case 'tech':
      return 'Kiểm tra Đồ công nghệ: thiết bị này gỡ điểm nghẽn công việc mỗi ngày hay chỉ nâng cấp theo cảm hứng?';
  }
}

export async function loadCoolingVaultSummary(
  db: HubDatabase,
  activeWardrobeCount: number
): Promise<CoolingVaultSummary> {
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Chốt bền vững trạng thái hết hạn làm nguội trong D1 để thứ tự sắp xếp luôn đồng nhất
  await db
    .prepare(
      `UPDATE cooling_vault_items
       SET status = 'ready_to_decide'
       WHERE status = 'cooling' AND unlock_at <= ?`
    )
    .bind(nowIso)
    .run();

  const { results } = await db
    .prepare(
      `SELECT id, title, category, price_vnd, source_url, is_planned_need, cooling_days,
              unlock_at, status, notes, resolved_at, credited_to_fund_at, created_at
       FROM cooling_vault_items
       ORDER BY
         CASE status
           WHEN 'ready_to_decide' THEN 0
           WHEN 'cooling' THEN 1
           WHEN 'dropped_saved' THEN 2
           ELSE 3
         END,
         unlock_at ASC`
    )
    .all<{
      id: string;
      title: string;
      category: CoolingCategory;
      price_vnd: number;
      source_url: string | null;
      is_planned_need: number;
      cooling_days: number;
      unlock_at: string;
      status: CoolingStatus;
      notes: string | null;
      resolved_at: string | null;
      credited_to_fund_at: string | null;
      created_at: string;
    }>();

  let totalSavedVnd = 0;
  let activeCoolingCount = 0;
  let expiredReadyCount = 0;

  const items: CoolingVaultItem[] = results.map((r) => {
    const isPlanned = r.is_planned_need === 1;
    if (r.status === 'dropped_saved') {
      totalSavedVnd += r.price_vnd;
    } else if (r.status === 'cooling') {
      activeCoolingCount++;
    } else if (r.status === 'ready_to_decide') {
      expiredReadyCount++;
    }

    return {
      id: r.id,
      title: r.title,
      category: r.category,
      priceVnd: r.price_vnd,
      sourceUrl: sanitizeHttpUrl(r.source_url),
      isPlannedNeed: isPlanned,
      coolingDays: r.cooling_days,
      unlockAt: r.unlock_at,
      isExpiredNow: r.status === 'ready_to_decide',
      remainingLabel: formatRemainingTime(r.unlock_at, nowMs, isPlanned),
      crossCheckHint: buildCrossCheckHint(r.category, activeWardrobeCount),
      status: r.status,
      notes: r.notes ?? '',
      resolvedAt: r.resolved_at,
      creditedToFundAt: r.credited_to_fund_at ?? null,
      createdAt: r.created_at
    };
  });

  return {
    items,
    totalSavedVnd,
    activeCoolingCount,
    expiredReadyCount
  };
}

export async function creditCoolingItemToFund(
  db: HubDatabase,
  id: string,
  todayVn: string
): Promise<
  | { ok: true; creditedAmountVnd: number; creditedToFundAt: string; nextMoneyVnd: number }
  | { ok: false; status: 404 | 409; code: string; message: string }
> {
  const row = await db
    .prepare(
      `SELECT id, price_vnd, status, credited_to_fund_at
       FROM cooling_vault_items WHERE id = ?`
    )
    .bind(id)
    .first<{
      id: string;
      price_vnd: number;
      status: CoolingStatus;
      credited_to_fund_at: string | null;
    }>();

  if (!row) {
    return { ok: false, status: 404, code: 'NOT_FOUND', message: 'Không tìm thấy món trong Kho làm nguội.' };
  }
  if (row.status !== 'dropped_saved') {
    return {
      ok: false,
      status: 409,
      code: 'NOT_SAVED_ITEM',
      message: 'Chỉ món đã bỏ ý định mua mới cộng được vào Quỹ tích luỹ.'
    };
  }
  if (row.credited_to_fund_at) {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_CREDITED',
      message: 'Khoản tiền giữ ví này đã được cộng vào Quỹ trước đó rồi.'
    };
  }

  const nowIso = new Date().toISOString();
  // Đánh dấu nguyên tử điều kiện credited_to_fund_at IS NULL để chống cộng trùng nếu bấm liên tiếp
  const claim = await db
    .prepare(
      `UPDATE cooling_vault_items
       SET credited_to_fund_at = ?
       WHERE id = ? AND status = 'dropped_saved' AND credited_to_fund_at IS NULL`
    )
    .bind(nowIso, id)
    .run();

  if (!claim.meta || claim.meta.changes === 0) {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_CREDITED',
      message: 'Khoản tiền giữ ví này đã được cộng vào Quỹ trước đó rồi.'
    };
  }

  const docId = `d-${todayVn}`;
  const existingDoc = await db
    .prepare(`SELECT data_json FROM tracker_docs WHERE id = ?`)
    .bind(docId)
    .first<{ data_json: string }>();

  let parsedDoc: Record<string, unknown> = {};
  if (existingDoc) {
    try {
      const obj = JSON.parse(existingDoc.data_json);
      if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
        parsedDoc = obj as Record<string, unknown>;
      }
    } catch {
      parsedDoc = {};
    }
  }

  const currentMoney = Number(parsedDoc.money) || 0;
  const currentFundCredit = Number(parsedDoc.fundCredit) || 0;
  const nextMoneyVnd = Math.min(
    10_000_000_000,
    Math.max(0, Math.round(currentMoney + row.price_vnd))
  );
  const nextFundCreditVnd = Math.min(
    10_000_000_000,
    Math.max(0, Math.round(currentFundCredit + row.price_vnd))
  );
  const mergedDoc = { ...parsedDoc, money: nextMoneyVnd, fundCredit: nextFundCreditVnd };

  await db
    .prepare(
      `INSERT INTO tracker_docs (id, data_json, updated_at)
       VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         data_json = excluded.data_json,
         updated_at = excluded.updated_at`
    )
    .bind(docId, JSON.stringify(mergedDoc), nowIso)
    .run();

  return {
    ok: true,
    creditedAmountVnd: row.price_vnd,
    creditedToFundAt: nowIso,
    nextMoneyVnd
  };
}

export async function createCoolingItem(
  db: HubDatabase,
  dna: ProfileDna,
  input: {
    title: string;
    category: CoolingCategory;
    priceVnd: number;
    sourceUrl?: string | null;
    isPlannedNeed?: boolean;
    notes?: string;
  }
): Promise<{ id: string; coolingDays: number; unlockAt: string }> {
  const isPlanned = Boolean(input.isPlannedNeed);
  const coolingDays = computeCoolingDays(
    input.priceVnd,
    isPlanned,
    dna.boundaries.coolingTiersVnd
  );
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const unlockAt = new Date(now + coolingDays * 86_400_000).toISOString();
  const status: CoolingStatus = coolingDays === 0 ? 'ready_to_decide' : 'cooling';
  const id = `cool-${crypto.randomUUID().slice(0, 8)}`;
  const safeUrl = sanitizeHttpUrl(input.sourceUrl);

  await db
    .prepare(
      `INSERT INTO cooling_vault_items
       (id, title, category, price_vnd, source_url, is_planned_need, cooling_days, unlock_at, status, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .bind(
      id,
      input.title,
      input.category,
      Math.round(input.priceVnd),
      safeUrl,
      isPlanned ? 1 : 0,
      coolingDays,
      unlockAt,
      status,
      input.notes ?? '',
      nowIso
    )
    .run();

  return { id, coolingDays, unlockAt };
}

export async function updateCoolingItem(
  db: HubDatabase,
  dna: ProfileDna,
  id: string,
  patch: {
    title?: string;
    category?: CoolingCategory;
    priceVnd?: number;
    sourceUrl?: string | null;
    isPlannedNeed?: boolean;
    notes?: string;
  }
): Promise<
  | { ok: true; coolingDays: number; unlockAt: string }
  | { ok: false; status: 404 | 409; code: string; message: string }
> {
  const existing = await db
    .prepare(
      `SELECT id, title, category, price_vnd, source_url, is_planned_need, cooling_days, unlock_at, status, notes, credited_to_fund_at, created_at
       FROM cooling_vault_items WHERE id = ?`
    )
    .bind(id)
    .first<{
      id: string;
      title: string;
      category: CoolingCategory;
      price_vnd: number;
      source_url: string | null;
      is_planned_need: number;
      cooling_days: number;
      unlock_at: string;
      status: CoolingStatus;
      notes: string | null;
      credited_to_fund_at: string | null;
      created_at: string;
    }>();

  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: 'NOT_FOUND',
      message: 'Không tìm thấy món đồ trong Kho Làm Nguội.'
    };
  }

  if (existing.credited_to_fund_at && patch.priceVnd !== undefined && Math.round(patch.priceVnd) !== existing.price_vnd) {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_CREDITED',
      message: 'Khoản này đã cộng vào Quỹ nên không thể đổi mức giá.'
    };
  }

  const nextTitle = patch.title ?? existing.title;
  const nextCategory = patch.category ?? existing.category;
  const nextPrice = patch.priceVnd !== undefined ? Math.round(patch.priceVnd) : existing.price_vnd;
  const nextSourceUrl =
    patch.sourceUrl !== undefined ? sanitizeHttpUrl(patch.sourceUrl) : existing.source_url;
  const nextPlanned =
    patch.isPlannedNeed !== undefined ? patch.isPlannedNeed : existing.is_planned_need === 1;
  const nextNotes = patch.notes !== undefined ? patch.notes : (existing.notes ?? '');

  let nextCoolingDays = existing.cooling_days;
  let nextUnlockAt = existing.unlock_at;
  let nextStatus = existing.status;

  if (existing.status === 'cooling' || existing.status === 'ready_to_decide') {
    nextCoolingDays = computeCoolingDays(nextPrice, nextPlanned, dna.boundaries.coolingTiersVnd);
    const createdMs = Date.parse(existing.created_at);
    const baseMs = Number.isFinite(createdMs) ? createdMs : Date.now();
    nextUnlockAt = new Date(baseMs + nextCoolingDays * 86_400_000).toISOString();
    nextStatus =
      nextCoolingDays === 0 || Date.parse(nextUnlockAt) <= Date.now()
        ? 'ready_to_decide'
        : 'cooling';
  }

  await db
    .prepare(
      `UPDATE cooling_vault_items
       SET title = ?, category = ?, price_vnd = ?, source_url = ?, is_planned_need = ?,
           cooling_days = ?, unlock_at = ?, status = ?, notes = ?
       WHERE id = ?`
    )
    .bind(
      nextTitle,
      nextCategory,
      nextPrice,
      nextSourceUrl,
      nextPlanned ? 1 : 0,
      nextCoolingDays,
      nextUnlockAt,
      nextStatus,
      nextNotes,
      id
    )
    .run();

  return { ok: true, coolingDays: nextCoolingDays, unlockAt: nextUnlockAt };
}

export async function resolveCoolingItem(
  db: HubDatabase,
  id: string,
  action: 'drop_save_money' | 'mark_purchased'
): Promise<
  | { ok: true }
  | { ok: false; status: 404 | 409; code: string; message: string }
> {
  const existing = await db
    .prepare(
      `SELECT status, unlock_at, is_planned_need FROM cooling_vault_items WHERE id = ?`
    )
    .bind(id)
    .first<{ status: CoolingStatus; unlock_at: string; is_planned_need: number }>();

  if (!existing) {
    return {
      ok: false,
      status: 404,
      code: 'NOT_FOUND',
      message: 'Không tìm thấy món đồ trong Kho Làm Nguội.'
    };
  }

  if (existing.status === 'dropped_saved' || existing.status === 'purchased') {
    return {
      ok: false,
      status: 409,
      code: 'ALREADY_RESOLVED',
      message: 'Món đồ này đã được chốt quyết định trước đó.'
    };
  }

  const nowIso = new Date().toISOString();
  if (
    action === 'mark_purchased' &&
    existing.is_planned_need === 0 &&
    existing.unlock_at > nowIso
  ) {
    return {
      ok: false,
      status: 409,
      code: 'COOLING_LOCK_ACTIVE',
      message: 'Món đồ cảm tính vẫn đang trong thời gian khóa làm nguội — chưa thể đánh dấu mua.'
    };
  }

  const nextStatus: CoolingStatus =
    action === 'drop_save_money' ? 'dropped_saved' : 'purchased';
  await db
    .prepare(`UPDATE cooling_vault_items SET status = ?, resolved_at = ? WHERE id = ?`)
    .bind(nextStatus, nowIso, id)
    .run();

  return { ok: true };
}

export async function loadMaintenanceAssets(
  db: HubDatabase,
  todayVn: string
): Promise<MaintenanceAsset[]> {
  const { results } = await db
    .prepare(
      `SELECT id, name, category, interval_days, last_serviced_date_vn, next_due_date_vn,
              warranty_until_date_vn, notes, status, created_at
       FROM maintenance_assets
       WHERE status = 'active'
       ORDER BY next_due_date_vn ASC`
    )
    .all<{
      id: string;
      name: string;
      category: MaintenanceCategory;
      interval_days: number;
      last_serviced_date_vn: string;
      next_due_date_vn: string;
      warranty_until_date_vn: string | null;
      notes: string | null;
      status: 'active' | 'archived';
      created_at: string;
    }>();

  const todayMs = Date.parse(todayVn);
  return results.map((r) => {
    const dueMs = Date.parse(r.next_due_date_vn);
    const daysUntilDue = Number.isFinite(dueMs)
      ? Math.round((dueMs - todayMs) / 86_400_000)
      : 999;
    return {
      id: r.id,
      name: r.name,
      category: r.category,
      intervalDays: r.interval_days,
      lastServicedDateVn: r.last_serviced_date_vn,
      nextDueDateVn: r.next_due_date_vn,
      daysUntilDue,
      isDueSoonOrOverdue: daysUntilDue <= 7,
      warrantyUntilDateVn: r.warranty_until_date_vn,
      notes: r.notes ?? '',
      status: r.status,
      createdAt: r.created_at
    };
  });
}

export async function createMaintenanceAsset(
  db: HubDatabase,
  todayVn: string,
  input: {
    name: string;
    category: MaintenanceCategory;
    intervalDays: number;
    lastServicedDateVn?: string;
    warrantyUntilDateVn?: string | null;
    notes?: string;
  }
): Promise<{ id: string; nextDueDateVn: string }> {
  const lastDate = input.lastServicedDateVn || todayVn;
  const nextDue = addDaysVn(lastDate, input.intervalDays);
  const id = `maint-${crypto.randomUUID().slice(0, 8)}`;

  await db
    .prepare(
      `INSERT INTO maintenance_assets
       (id, name, category, interval_days, last_serviced_date_vn, next_due_date_vn, warranty_until_date_vn, notes, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
    )
    .bind(
      id,
      input.name,
      input.category,
      input.intervalDays,
      lastDate,
      nextDue,
      input.warrantyUntilDateVn || null,
      input.notes ?? '',
      new Date().toISOString()
    )
    .run();

  return { id, nextDueDateVn: nextDue };
}

export async function updateMaintenanceAsset(
  db: HubDatabase,
  id: string,
  patch: {
    name?: string;
    category?: MaintenanceCategory;
    intervalDays?: number;
    lastServicedDateVn?: string;
    warrantyUntilDateVn?: string | null;
    notes?: string;
  }
): Promise<{ nextDueDateVn: string } | null> {
  const existing = await db
    .prepare(
      `SELECT id, name, category, interval_days, last_serviced_date_vn, warranty_until_date_vn, notes
       FROM maintenance_assets WHERE id = ?`
    )
    .bind(id)
    .first<{
      id: string;
      name: string;
      category: MaintenanceCategory;
      interval_days: number;
      last_serviced_date_vn: string;
      warranty_until_date_vn: string | null;
      notes: string | null;
    }>();

  if (!existing) return null;

  const nextName = patch.name ?? existing.name;
  const nextCategory = patch.category ?? existing.category;
  const nextInterval = patch.intervalDays ?? existing.interval_days;
  const nextLastServiced = patch.lastServicedDateVn ?? existing.last_serviced_date_vn;
  const nextDue = addDaysVn(nextLastServiced, nextInterval);
  const nextWarranty =
    patch.warrantyUntilDateVn !== undefined
      ? patch.warrantyUntilDateVn || null
      : existing.warranty_until_date_vn;
  const nextNotes = patch.notes !== undefined ? patch.notes : (existing.notes ?? '');

  await db
    .prepare(
      `UPDATE maintenance_assets
       SET name = ?, category = ?, interval_days = ?, last_serviced_date_vn = ?,
           next_due_date_vn = ?, warranty_until_date_vn = ?, notes = ?
       WHERE id = ?`
    )
    .bind(
      nextName,
      nextCategory,
      nextInterval,
      nextLastServiced,
      nextDue,
      nextWarranty,
      nextNotes,
      id
    )
    .run();

  return { nextDueDateVn: nextDue };
}

export async function markAssetServicedToday(
  db: HubDatabase,
  id: string,
  todayVn: string
): Promise<{ nextDueDateVn: string } | null> {
  const row = await db
    .prepare(`SELECT interval_days FROM maintenance_assets WHERE id = ?`)
    .bind(id)
    .first<{ interval_days: number }>();

  if (!row) return null;
  const nextDue = addDaysVn(todayVn, row.interval_days);
  await db
    .prepare(
      `UPDATE maintenance_assets
       SET last_serviced_date_vn = ?, next_due_date_vn = ?
       WHERE id = ?`
    )
    .bind(todayVn, nextDue, id)
    .run();
  return { nextDueDateVn: nextDue };
}

export async function seedStarterProtectionPack(db: HubDatabase, todayVn: string): Promise<void> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const pastUnlockIso = new Date(now - 3600_000).toISOString();
  const future7dIso = new Date(now + 7 * 86_400_000).toISOString();

  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO cooling_vault_items
         (id, title, category, price_vnd, source_url, is_planned_need, cooling_days, unlock_at, status, notes, created_at)
         VALUES ('cool-demo-1', 'Bàn phím cơ Low-Profile nhôm CNC', 'tech', 2450000, 'https://shopee.vn', 0, 30, ?, 'ready_to_decide', 'Đã hết 30 ngày làm nguội — kiểm tra xem bàn phím hiện tại còn gõ tốt không', ?)`
      )
      .bind(pastUnlockIso, nowIso),
    db
      .prepare(
        `INSERT OR IGNORE INTO cooling_vault_items
         (id, title, category, price_vnd, source_url, is_planned_need, cooling_days, unlock_at, status, notes, created_at)
         VALUES ('cool-demo-2', 'Mô hình RG 1/144 Gundam (Flash Sale đêm)', 'figure_hobby', 950000, 'https://nshop.com.vn', 0, 7, ?, 'cooling', 'Đợi 7 ngày xem còn thực sự hào hứng lắp ráp không', ?)`
      )
      .bind(future7dIso, nowIso),
    db
      .prepare(
        `INSERT OR IGNORE INTO cooling_vault_items
         (id, title, category, price_vnd, source_url, is_planned_need, cooling_days, unlock_at, status, notes, resolved_at, created_at)
         VALUES ('cool-demo-3', 'Áo Hoodie nỉ dày (không hợp khí hậu Đà Nẵng)', 'clothing', 680000, NULL, 0, 7, ?, 'dropped_saved', 'Hết cơn bốc đồng, giữ lại tiền', ?, ?)`
      )
      .bind(pastUnlockIso, nowIso, nowIso),
    db
      .prepare(
        `INSERT OR IGNORE INTO maintenance_assets
         (id, name, category, interval_days, last_serviced_date_vn, next_due_date_vn, warranty_until_date_vn, notes, status, created_at)
         VALUES ('maint-dn-ac', 'Vệ sinh lưới lọc & dàn lạnh Điều hòa phòng ngủ', 'hvac_air', 120, ?, ?, NULL, 'Quan trọng trước đợt nắng nóng Đà Nẵng', 'active', ?)`
      )
      .bind(addDaysVn(todayVn, -116), addDaysVn(todayVn, 4), nowIso),
    db
      .prepare(
        `INSERT OR IGNORE INTO maintenance_assets
         (id, name, category, interval_days, last_serviced_date_vn, next_due_date_vn, warranty_until_date_vn, notes, status, created_at)
         VALUES ('maint-dn-dehum', 'Vệ sinh màng lọc HEPA & khay Máy hút ẩm', 'hvac_air', 45, ?, ?, NULL, 'Sau đợt mưa ẩm 85%+ tại Đà Nẵng', 'active', ?)`
      )
      .bind(addDaysVn(todayVn, -20), addDaysVn(todayVn, 25), nowIso),
    db
      .prepare(
        `INSERT OR IGNORE INTO maintenance_assets
         (id, name, category, interval_days, last_serviced_date_vn, next_due_date_vn, warranty_until_date_vn, notes, status, created_at)
         VALUES ('maint-dn-bike', 'Thay nhớt & kiểm tra phanh Xe máy đi phố', 'motorbike_car', 90, ?, ?, NULL, 'Kiểm tra kỹ mùa mưa ngập', 'active', ?)`
      )
      .bind(addDaysVn(todayVn, -60), addDaysVn(todayVn, 30), nowIso),
    db
      .prepare(
        `INSERT OR IGNORE INTO maintenance_assets
         (id, name, category, interval_days, last_serviced_date_vn, next_due_date_vn, warranty_until_date_vn, notes, status, created_at)
         VALUES ('maint-dn-laptop', 'Thổi bụi quạt tản nhiệt Laptop làm việc', 'tech', 180, ?, ?, ?, 'Giữ máy mát khi dựng clip', 'active', ?)`
      )
      .bind(addDaysVn(todayVn, -90), addDaysVn(todayVn, 90), addDaysVn(todayVn, 320), nowIso)
  ]);
}
