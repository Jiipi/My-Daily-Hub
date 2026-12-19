import type { Env } from '../env';
import type { HubDatabase, HubPreparedStatement } from '../db/sqlite-adapter';
import type { GameWatchItem } from '../../shared/types';
import { sanitizeHttpUrl } from '../../shared/url-safety';

const MAX_ITAD_LOOKUPS_PER_RUN = 6;
const MAX_STEAM_BATCH_SIZE = 25;

export function normalizeSteamPriceVnd(rawSteamCents: number): number {
  return Math.round(rawSteamCents / 100);
}

export async function loadGameWatchlist(db: HubDatabase): Promise<GameWatchItem[]> {
  const { results } = await db
    .prepare(
      `SELECT id, title, steam_appid, itad_uuid, target_discount_pct, current_price_vnd,
              regular_price_vnd, discount_pct, historical_low_vnd, is_historical_low,
              store_url, last_checked_at, status, created_at
       FROM game_watchlist
       WHERE status = 'watching'
       ORDER BY is_historical_low DESC, discount_pct DESC, created_at DESC
       LIMIT 40`
    )
    .all<{
      id: string;
      title: string;
      steam_appid: string | null;
      itad_uuid: string | null;
      target_discount_pct: number;
      current_price_vnd: number | null;
      regular_price_vnd: number | null;
      discount_pct: number;
      historical_low_vnd: number | null;
      is_historical_low: number;
      store_url: string | null;
      last_checked_at: string | null;
      status: 'watching' | 'purchased' | 'dropped';
      created_at: string;
    }>();

  return results.map((r) => {
    const isHistLow = r.is_historical_low === 1;
    const isFreeGiveaway = r.current_price_vnd === 0 && (r.regular_price_vnd ?? 0) > 0;
    const meetsTarget = isHistLow || isFreeGiveaway || r.discount_pct >= r.target_discount_pct;
    const safeStoreUrl =
      sanitizeHttpUrl(r.store_url) ||
      (r.steam_appid ? `https://store.steampowered.com/app/${r.steam_appid}` : null);

    return {
      id: r.id,
      title: r.title,
      steamAppId: r.steam_appid,
      itadUuid: r.itad_uuid,
      targetDiscountPct: r.target_discount_pct,
      currentPriceVnd: r.current_price_vnd,
      regularPriceVnd: r.regular_price_vnd,
      discountPct: r.discount_pct,
      historicalLowVnd: r.historical_low_vnd,
      isHistoricalLow: isHistLow,
      meetsTargetAlert: meetsTarget && (r.discount_pct > 0 || isHistLow || isFreeGiveaway),
      storeUrl: safeStoreUrl,
      lastCheckedAt: r.last_checked_at,
      status: r.status,
      createdAt: r.created_at
    };
  });
}

export async function refreshGameDealsVnd(
  env: Env,
  options: { simulateFlashSale?: boolean } = {}
): Promise<{ checkedCount: number; dealHitCount: number }> {
  const games = await loadGameWatchlist(env.DB);
  if (games.length === 0) return { checkedCount: 0, dealHitCount: 0 };

  const nowIso = new Date().toISOString();
  const itadKey = env.ITAD_API_KEY?.trim();

  const itadPriceMap = new Map<
    string,
    { currentVnd: number; regularVnd: number; cutPct: number; histLowVnd: number | null; url: string | null }
  >();

  if (itadKey && !options.simulateFlashSale) {
    // Giới hạn tối đa 6 lệnh lookup mỗi chu kỳ để luôn nằm gọn dưới trần 50 subrequests của Cloudflare Free
    let lookupsUsed = 0;
    for (const g of games) {
      if (lookupsUsed >= MAX_ITAD_LOOKUPS_PER_RUN) break;
      if (!g.itadUuid && g.steamAppId) {
        lookupsUsed++;
        try {
          const controller = new AbortController();
          const timer = setTimeout(() => controller.abort(), 2500);
          const lookupRes = await fetch(
            `https://api.isthereanydeal.com/games/lookup/v1?key=${encodeURIComponent(itadKey)}&appid=${encodeURIComponent(g.steamAppId)}`,
            { signal: controller.signal }
          );
          clearTimeout(timer);

          if (lookupRes.ok) {
            const lj = (await lookupRes.json()) as { found?: boolean; game?: { id?: string } };
            const resolvedUuid = lj.found && lj.game?.id ? lj.game.id : 'none';
            g.itadUuid = resolvedUuid;
            await env.DB.prepare(`UPDATE game_watchlist SET itad_uuid = ? WHERE id = ?`)
              .bind(resolvedUuid, g.id)
              .run();
          }
        } catch {
          // Tiếp tục an toàn nếu mạng chậm
        }
      }
    }

    const uuids = games
      .map((g) => g.itadUuid)
      .filter((u): u is string => Boolean(u && u !== 'none'));

    if (uuids.length > 0) {
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 3500);
        const priceRes = await fetch(
          `https://api.isthereanydeal.com/games/prices/v3?key=${encodeURIComponent(itadKey)}&country=VN`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(uuids),
            signal: controller.signal
          }
        );
        clearTimeout(timer);

        if (priceRes.ok) {
          const items = (await priceRes.json()) as Array<{
            id: string;
            historyLow?: { all?: { amount?: number; currency?: string } };
            deals?: Array<{
              price?: { amount?: number; currency?: string };
              regular?: { amount?: number; currency?: string };
              cut?: number;
              url?: string;
            }>;
          }>;
          for (const entry of items) {
            // Chỉ nhận đúng đơn vị tiền VND để tránh nhầm giá USD ($9.99 -> 10₫) làm hỏng đáy lịch sử
            const vndDeals = (entry.deals ?? []).filter(
              (d) =>
                d.price?.currency?.toUpperCase() === 'VND' &&
                typeof d.price.amount === 'number' &&
                d.price.amount >= 0
            );
            const best = vndDeals[0];
            if (!best || typeof best.price?.amount !== 'number') continue;

            const currentVnd = Math.round(best.price.amount);
            const regularVnd =
              best.regular?.currency?.toUpperCase() === 'VND' &&
              typeof best.regular.amount === 'number'
                ? Math.round(best.regular.amount)
                : currentVnd;

            const histAll = entry.historyLow?.all;
            const histLowVnd =
              histAll?.currency?.toUpperCase() === 'VND' &&
              typeof histAll.amount === 'number' &&
              histAll.amount >= 0
                ? Math.round(histAll.amount)
                : null;

            itadPriceMap.set(entry.id, {
              currentVnd,
              regularVnd,
              cutPct: Math.round(best.cut ?? 0),
              histLowVnd,
              url: sanitizeHttpUrl(best.url)
            });
          }
        }
      } catch {
        // Lùi về dữ liệu đối chiếu phụ
      }
    }
  }

  const steamAppIds = games
    .map((g) => g.steamAppId)
    .filter((id): id is string => Boolean(id));

  const steamPriceMap = new Map<
    string,
    { currentVnd: number; regularVnd: number; discountPct: number }
  >();

  if (steamAppIds.length > 0 && !options.simulateFlashSale) {
    for (let offset = 0; offset < steamAppIds.length; offset += MAX_STEAM_BATCH_SIZE) {
      const chunk = steamAppIds.slice(offset, offset + MAX_STEAM_BATCH_SIZE);
      try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 2200);
        const steamRes = await fetch(
          `https://store.steampowered.com/api/appdetails?appids=${chunk.join(',')}&cc=vn&filters=price_overview`,
          { signal: controller.signal }
        );
        clearTimeout(timer);

        if (steamRes.ok) {
          const sj = (await steamRes.json()) as Record<
            string,
            {
              success?: boolean;
              data?: {
                price_overview?: {
                  currency?: string;
                  initial?: number;
                  final?: number;
                  discount_percent?: number;
                };
              };
            }
          >;
          for (const appId of chunk) {
            const po = sj[appId]?.data?.price_overview;
            if (
              po &&
              typeof po.final === 'number' &&
              (!po.currency || po.currency.toUpperCase() === 'VND')
            ) {
              steamPriceMap.set(appId, {
                currentVnd: normalizeSteamPriceVnd(po.final),
                regularVnd: normalizeSteamPriceVnd(po.initial ?? po.final),
                discountPct: Math.round(po.discount_percent ?? 0)
              });
            }
          }
        }
      } catch {
        // Bỏ qua an toàn khi ISP nội địa Việt Nam chặn store.steampowered.com
      }
    }
  }

  let dealHitCount = 0;
  const updateStmts: HubPreparedStatement[] = [];

  for (let i = 0; i < games.length; i++) {
    const g = games[i];
    let currentVnd = g.currentPriceVnd;
    let regularVnd = g.regularPriceVnd;
    let discountPct = g.discountPct;
    let histLowVnd = g.historicalLowVnd;
    let storeUrl = g.storeUrl;

    if (options.simulateFlashSale) {
      const baseReg = regularVnd ?? 490_000;
      regularVnd = baseReg;
      if (i === 0) {
        discountPct = 75;
        currentVnd = Math.round((baseReg * 0.25) / 1000) * 1000;
        // Chỉ ghi đè histLowVnd trên các dòng mẫu hoặc khi chưa có mốc đáy thật
        if (g.id.startsWith('game-hades2') || g.id.startsWith('game-cyberpunk') || g.id.startsWith('game-witcher3') || histLowVnd === null) {
          histLowVnd = currentVnd;
        }
      } else {
        discountPct = 20;
        currentVnd = Math.round((baseReg * 0.8) / 1000) * 1000;
        histLowVnd = histLowVnd ?? Math.round((baseReg * 0.4) / 1000) * 1000;
      }
    } else {
      const itad = g.itadUuid && g.itadUuid !== 'none' ? itadPriceMap.get(g.itadUuid) : undefined;
      const steam = g.steamAppId ? steamPriceMap.get(g.steamAppId) : undefined;

      // Chọn mức giá VND thấp hơn giữa Steam trực tiếp và ITAD để không bỏ lỡ deal thật
      if (steam && itad) {
        if (itad.currentVnd < steam.currentVnd) {
          currentVnd = itad.currentVnd;
          regularVnd = itad.regularVnd;
          discountPct = itad.cutPct;
          storeUrl = itad.url ?? storeUrl;
        } else {
          currentVnd = steam.currentVnd;
          regularVnd = steam.regularVnd;
          discountPct = steam.discountPct;
          if (g.steamAppId) {
            storeUrl = `https://store.steampowered.com/app/${g.steamAppId}`;
          }
        }
      } else if (steam) {
        currentVnd = steam.currentVnd;
        regularVnd = steam.regularVnd;
        discountPct = steam.discountPct;
        if (g.steamAppId) {
          storeUrl = `https://store.steampowered.com/app/${g.steamAppId}`;
        }
      } else if (itad) {
        currentVnd = itad.currentVnd;
        regularVnd = itad.regularVnd;
        discountPct = itad.cutPct;
        storeUrl = itad.url ?? storeUrl;
      }

      const candidateLows = [histLowVnd, itad?.histLowVnd ?? null, currentVnd].filter(
        (val): val is number => val !== null && val >= 0
      );
      if (candidateLows.length > 0) {
        histLowVnd = Math.min(...candidateLows);
      }
    }

    const isFreeGiveaway = currentVnd === 0 && (regularVnd ?? 0) > 0;
    const isHistLow =
      currentVnd !== null &&
      histLowVnd !== null &&
      (discountPct > 0 || isFreeGiveaway) &&
      currentVnd <= histLowVnd;

    if (isHistLow || isFreeGiveaway || discountPct >= g.targetDiscountPct) {
      dealHitCount++;
    }

    updateStmts.push(
      env.DB.prepare(
        `UPDATE game_watchlist
         SET current_price_vnd = ?,
             regular_price_vnd = ?,
             discount_pct = ?,
             historical_low_vnd = ?,
             is_historical_low = ?,
             store_url = ?,
             last_checked_at = ?
         WHERE id = ?`
      ).bind(
        currentVnd,
        regularVnd,
        discountPct,
        histLowVnd,
        isHistLow ? 1 : 0,
        sanitizeHttpUrl(storeUrl),
        nowIso,
        g.id
      )
    );
  }

  if (updateStmts.length > 0) {
    await env.DB.batch(updateStmts);
  }

  return { checkedCount: games.length, dealHitCount };
}

export async function seedStarterGames(db: HubDatabase): Promise<void> {
  const nowIso = new Date().toISOString();
  await db.batch([
    db
      .prepare(
        `INSERT OR IGNORE INTO game_watchlist
         (id, title, steam_appid, target_discount_pct, current_price_vnd, regular_price_vnd, discount_pct, historical_low_vnd, is_historical_low, store_url, last_checked_at, status, created_at)
         VALUES ('game-hades2', 'Hades II', '1145350', 40, 385000, 385000, 0, 308000, 0, 'https://store.steampowered.com/app/1145350', ?, 'watching', ?)`
      )
      .bind(nowIso, nowIso),
    db
      .prepare(
        `INSERT OR IGNORE INTO game_watchlist
         (id, title, steam_appid, target_discount_pct, current_price_vnd, regular_price_vnd, discount_pct, historical_low_vnd, is_historical_low, store_url, last_checked_at, status, created_at)
         VALUES ('game-cyberpunk', 'Cyberpunk 2077', '1091500', 55, 495000, 990000, 50, 396000, 0, 'https://store.steampowered.com/app/1091500', ?, 'watching', ?)`
      )
      .bind(nowIso, nowIso),
    db
      .prepare(
        `INSERT OR IGNORE INTO game_watchlist
         (id, title, steam_appid, target_discount_pct, current_price_vnd, regular_price_vnd, discount_pct, historical_low_vnd, is_historical_low, store_url, last_checked_at, status, created_at)
         VALUES ('game-witcher3', 'The Witcher 3: Wild Hunt', '292030', 70, 97500, 390000, 75, 97500, 1, 'https://store.steampowered.com/app/292030', ?, 'watching', ?)`
      )
      .bind(nowIso, nowIso)
  ]);
}
