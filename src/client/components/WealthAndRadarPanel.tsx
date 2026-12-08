import React, { useCallback, useEffect, useState } from 'react';
import {
  ShieldAlert,
  Gamepad2,
  Wrench,
  Sparkles,
  PiggyBank,
  Trash2,
  CheckCircle2,
  Zap,
  ExternalLink
} from 'lucide-react';
import type {
  CoolingVaultSummary,
  GameWatchItem,
  MaintenanceAsset,
  MaintenanceCategory
} from '../../shared/types';
import { api } from '../lib/api';
import { sanitizeHttpUrl } from '../../shared/url-safety';

interface WealthAndRadarPanelProps {
  onToast: (msg: string) => void;
  onActionError: (err: unknown, fallback: string) => void;
  onRefreshBriefing: () => void;
  onOpenQuickCooling: () => void;
  onCreateContentFromItem: (
    sourceType: 'cooling_item' | 'game' | 'maintenance',
    summary: string
  ) => void;
}

function formatVnd(amount: number | null): string {
  if (amount === null) return 'Chưa quét giá';
  return `${amount.toLocaleString('vi-VN')}₫`;
}

export function WealthAndRadarPanel({
  onToast,
  onActionError,
  onRefreshBriefing,
  onOpenQuickCooling,
  onCreateContentFromItem
}: WealthAndRadarPanelProps) {
  const [cooling, setCooling] = useState<CoolingVaultSummary | null>(null);
  const [maintenance, setMaintenance] = useState<MaintenanceAsset[]>([]);
  const [games, setGames] = useState<GameWatchItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Add Game state
  const [gameTitle, setGameTitle] = useState('');
  const [steamAppId, setSteamAppId] = useState('');
  const [targetDiscountPct, setTargetDiscountPct] = useState(50);
  const [checkingDeals, setCheckingDeals] = useState(false);

  // Add Maintenance state
  const [assetName, setAssetName] = useState('');
  const [assetCat, setAssetCat] = useState<MaintenanceCategory>('hvac_air');
  const [intervalDays, setIntervalDays] = useState(90);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [protRes, gameRes] = await Promise.all([
        api.getProtectionOverview(),
        api.getGames()
      ]);
      setCooling(protRes.cooling);
      setMaintenance(protRes.maintenance);
      setGames(gameRes.games);
    } catch (err) {
      onActionError(err, 'Lỗi tải dữ liệu Ví tiền & Radar');
    } finally {
      setLoading(false);
    }
  }, [onActionError]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSeedAllDemo = async () => {
    try {
      await Promise.all([api.seedProtectionDemo(), api.seedGamesDemo()]);
      onToast('Đã nạp Kho Làm Nguội, 4 thiết bị cốt lõi Đà Nẵng & danh sách Game mẫu!');
      await loadAll();
      onRefreshBriefing();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi nạp dữ liệu mẫu');
    }
  };

  const handleResolveCooling = async (
    id: string,
    action: 'drop_save_money' | 'mark_purchased'
  ) => {
    try {
      await api.resolveCoolingItem(id, action);
      onToast(
        action === 'drop_save_money'
          ? 'Tuyệt vời! Đã cộng số tiền vào bộ đếm "Tiền đã giữ lại"!'
          : 'Đã ghi nhận mua món đồ sau khi cân nhắc kỹ.'
      );
      await loadAll();
      onRefreshBriefing();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái');
    }
  };

  const handleAddGame = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!gameTitle.trim()) return;
    try {
      await api.addGameWatch({
        title: gameTitle.trim(),
        steamAppId: steamAppId.trim() || null,
        targetDiscountPct
      });
      setGameTitle('');
      setSteamAppId('');
      onToast('Đã thêm tựa game vào Radar săn đáy giá VND!');
      await loadAll();
      onRefreshBriefing();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể thêm game');
    }
  };

  const handleScanGameDeals = async (simulateFlashSale: boolean) => {
    setCheckingDeals(true);
    try {
      const res = await api.checkGameDeals(simulateFlashSale);
      onToast(
        simulateFlashSale
          ? `Đã giả lập đợt Flash Sale chạm đáy lịch sử (${res.dealHitCount} deal bật lên Bản tin Sáng)!`
          : `Đã quét ${res.checkedCount} tựa game (${res.dealHitCount} deal đạt ngưỡng)!`
      );
      await loadAll();
      onRefreshBriefing();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể quét giá game');
    } finally {
      setCheckingDeals(false);
    }
  };

  const handleAddAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetName.trim()) return;
    try {
      await api.createMaintenanceAsset({
        name: assetName.trim(),
        category: assetCat,
        intervalDays
      });
      setAssetName('');
      onToast('Đã thêm thiết bị vào lịch nhắc bảo dưỡng!');
      await loadAll();
      onRefreshBriefing();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể thêm thiết bị');
    }
  };

  const isEmptyAll =
    (cooling?.items.length ?? 0) === 0 && maintenance.length === 0 && games.length === 0;

  return (
    <div className="space-y-4">
      {/* Thanh Tổng Quan Tài Chính Hành Vi & Nút Nạp Mẫu */}
      <div className="bg-slate-900 text-white rounded-3xl p-5 flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <PiggyBank className="w-6 h-6" />
          </div>
          <div>
            <p className="text-[11px] uppercase tracking-wider text-stone-400 font-bold">
              Tiền Đã Giữ Khỏi Mua Sắm Bốc Đồng
            </p>
            <p className="text-2xl font-bold text-emerald-400">
              {formatVnd(cooling?.totalSavedVnd ?? 0)}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {isEmptyAll && (
            <button
              type="button"
              onClick={handleSeedAllDemo}
              className="px-3.5 py-2.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-amber-300 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" /> Nạp bộ dữ liệu mẫu Chặng 2
            </button>
          )}
          <button
            type="button"
            onClick={onOpenQuickCooling}
            className="px-4 py-2.5 rounded-xl bg-white text-slate-900 text-xs font-bold hover:bg-stone-100 cursor-pointer"
          >
            + Dán Món Muốn Mua Vào Kho Làm Nguội
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* KHỐI TRÁI (7/12): Kho Làm Nguội Mua Sắm Phân Tầng + Bảo Dưỡng <= 25 Thiết Bị */}
        <section className="lg:col-span-7 space-y-4">
          {/* Kho Làm Nguội */}
          <div className="bg-white rounded-3xl border border-stone-200 p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-amber-600" /> Kho Làm Nguội Phân Tầng (48h / 7d / 30d / 60d)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Dùng chung cho Quần áo, Mô hình/Gunpla, Đồ công nghệ & Game · Chặn dopamine chốt đơn đêm khuya
                </p>
              </div>
            </div>

            {loading ? (
              <p className="text-xs text-slate-400 py-4 text-center">Đang tải Kho Làm Nguội...</p>
            ) : !cooling || cooling.items.length === 0 ? (
              <p className="text-xs text-slate-500 bg-stone-50 rounded-2xl p-4 border border-stone-200/70">
                Kho Làm Nguội đang trống. Thấy món thích trên Shopee/nShop/Steam, dán vào đây 5 giây thay vì bấm thanh toán ngay!
              </p>
            ) : (
              <div className="space-y-2.5">
                {cooling.items.map((item) => (
                  <div
                    key={item.id}
                    className={`rounded-2xl border p-3.5 space-y-2 ${
                      item.status === 'ready_to_decide'
                        ? 'bg-amber-50/60 border-amber-300'
                        : item.status === 'dropped_saved'
                          ? 'bg-emerald-50/40 border-emerald-200/80 opacity-85'
                          : 'bg-stone-50/60 border-stone-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-bold text-slate-900">{item.title}</span>
                          <span className="text-[11px] font-bold text-slate-700">
                            · {formatVnd(item.priceVnd)}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">{item.remainingLabel}</p>
                      </div>

                      <div className="flex items-center gap-1.5">
                        {sanitizeHttpUrl(item.sourceUrl) && (
                          <a
                            href={sanitizeHttpUrl(item.sourceUrl)!}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-800"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              await api.deleteCoolingItem(item.id);
                              await loadAll();
                              onRefreshBriefing();
                            } catch (err) {
                              onActionError(err, 'Không thể xóa mục làm nguội');
                            }
                          }}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    {(item.status === 'cooling' || item.status === 'ready_to_decide') && (
                      <>
                        <p className="text-[11px] text-slate-600 bg-white rounded-xl px-2.5 py-1.5 border border-stone-200/70">
                          {item.crossCheckHint}
                        </p>
                        <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleResolveCooling(item.id, 'drop_save_money')}
                              className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                            >
                              Thôi không mua (+{formatVnd(item.priceVnd)})
                            </button>
                            {item.isExpiredNow && (
                              <button
                                type="button"
                                onClick={() => handleResolveCooling(item.id, 'mark_purchased')}
                                className="px-3 py-1.5 rounded-xl border border-stone-300 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
                              >
                                Đã cân nhắc & Mua
                              </button>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onCreateContentFromItem(
                                'cooling_item',
                                `${item.title} (${formatVnd(item.priceVnd)})`
                              )
                            }
                            className="text-[11px] font-semibold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                          >
                            ✨ Rút bài học làm Video
                          </button>
                        </div>
                      </>
                    )}

                    {item.status === 'dropped_saved' && (
                      <p className="text-[11px] font-semibold text-emerald-700">
                        ✓ Đã hủy mua cảm tính — Giữ lại {formatVnd(item.priceVnd)} trong ví!
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Nhắc Bảo Dưỡng <= 25 Thiết Bị Cốt Lõi */}
          <div className="bg-white rounded-3xl border border-stone-200 p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Wrench className="w-4 h-4 text-slate-700" /> Chu Kỳ Bảo Dưỡng Thiết Bị Cốt Lõi ({maintenance.length}/25)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Bảo vệ điều hòa, máy hút ẩm, xe máy & đồ công nghệ trước khí hậu nắng ẩm Đà Nẵng
                </p>
              </div>
            </div>

            <form onSubmit={handleAddAsset} className="grid sm:grid-cols-4 gap-2 text-xs">
              <input
                type="text"
                value={assetName}
                onChange={(e) => setAssetName(e.target.value)}
                placeholder="Tên thiết bị / hạng mục..."
                className="sm:col-span-2 rounded-xl border border-stone-300 bg-stone-50 px-3 py-2"
              />
              <select
                value={assetCat}
                onChange={(e) => setAssetCat(e.target.value as MaintenanceCategory)}
                className="rounded-xl border border-stone-300 bg-stone-50 px-2.5 py-2"
              >
                <option value="hvac_air">Điều hòa / Hút ẩm</option>
                <option value="motorbike_car">Xe máy / Ô tô</option>
                <option value="tech">Laptop / Công nghệ</option>
                <option value="home">Gia dụng lõi</option>
              </select>
              <div className="flex gap-1.5">
                <input
                  type="number"
                  min={7}
                  max={1095}
                  value={intervalDays}
                  onChange={(e) => setIntervalDays(Number(e.target.value))}
                  title="Chu kỳ (ngày)"
                  className="w-16 rounded-xl border border-stone-300 bg-stone-50 px-2 py-2 text-center"
                />
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-slate-900 text-white font-semibold px-3 py-2 cursor-pointer"
                >
                  Thêm
                </button>
              </div>
            </form>

            <div className="space-y-2">
              {maintenance.map((asset) => (
                <div
                  key={asset.id}
                  className={`rounded-2xl border px-3.5 py-3 flex items-center justify-between gap-3 text-xs ${
                    asset.isDueSoonOrOverdue
                      ? 'bg-amber-50/70 border-amber-300'
                      : 'bg-stone-50 border-stone-200'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="font-bold text-slate-900 truncate">{asset.name}</p>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Chu kỳ {asset.intervalDays} ngày · Hạn kế tiếp:{' '}
                      <strong>{asset.nextDueDateVn}</strong> (
                      {asset.daysUntilDue <= 0
                        ? `Quá hạn ${Math.abs(asset.daysUntilDue)} ngày`
                        : `Còn ${asset.daysUntilDue} ngày`}
                      )
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await api.markMaintenanceServiced(asset.id);
                          onToast(`Đã ghi nhận bảo dưỡng "${asset.name}" hôm nay!`);
                          await loadAll();
                          onRefreshBriefing();
                        } catch (err) {
                          onActionError(err, 'Không thể cập nhật bảo dưỡng');
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-xl bg-slate-900 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" /> Xong hôm nay
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await api.deleteMaintenanceAsset(asset.id);
                          await loadAll();
                          onRefreshBriefing();
                        } catch (err) {
                          onActionError(err, 'Không thể xóa thiết bị');
                        }
                      }}
                      className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* KHỐI PHẢI (5/12): Radar Săn Đáy Giá Game VND */}
        <section className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-3xl border border-stone-200 p-5 space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Gamepad2 className="w-4 h-4 text-indigo-600" /> Radar Săn Đáy Giá Game (VND)
                </h2>
                <p className="text-[11px] text-slate-500 mt-0.5">
                  Đối chiếu giá trợ giá Việt Nam (ITAD v3 `country=VN` + Steam `cc=vn`) · Chỉ báo lên Bản tin Sáng khi chạm đáy
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={checkingDeals || games.length === 0}
                onClick={() => handleScanGameDeals(false)}
                className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-40"
              >
                {checkingDeals ? 'Đang quét...' : 'Quét giá Live ngay'}
              </button>
              <button
                type="button"
                disabled={checkingDeals || games.length === 0}
                onClick={() => handleScanGameDeals(true)}
                className="px-3 py-1.5 rounded-xl bg-amber-100 text-amber-950 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-40"
              >
                <Zap className="w-3.5 h-3.5" /> Giả lập Flash Sale chạm đáy (-75%)
              </button>
            </div>

            <form onSubmit={handleAddGame} className="space-y-2 text-xs pt-1 border-t border-stone-100">
              <div className="grid grid-cols-3 gap-2">
                <input
                  type="text"
                  value={gameTitle}
                  onChange={(e) => setGameTitle(e.target.value)}
                  placeholder="Tên tựa game..."
                  className="col-span-2 rounded-xl border border-stone-300 bg-stone-50 px-3 py-2"
                />
                <input
                  type="text"
                  value={steamAppId}
                  onChange={(e) => setSteamAppId(e.target.value)}
                  placeholder="Steam ID (tùy chọn)"
                  className="rounded-xl border border-stone-300 bg-stone-50 px-2.5 py-2"
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <label className="text-[11px] text-slate-600">
                  Báo khi giảm từ: <strong>-{targetDiscountPct}%</strong>
                </label>
                <input
                  type="range"
                  min={15}
                  max={85}
                  step={5}
                  value={targetDiscountPct}
                  onChange={(e) => setTargetDiscountPct(Number(e.target.value))}
                  className="w-28"
                />
                <button
                  type="submit"
                  disabled={!gameTitle.trim()}
                  className="px-3.5 py-1.5 rounded-xl border border-slate-900 text-slate-900 font-semibold cursor-pointer disabled:opacity-40"
                >
                  + Theo dõi
                </button>
              </div>
            </form>

            {games.length === 0 ? (
              <p className="text-xs text-slate-400 italic py-2">
                Chưa có game nào trong danh sách săn sale 20–40 tựa.
              </p>
            ) : (
              <div className="space-y-2.5">
                {games.map((g) => (
                  <div
                    key={g.id}
                    className={`rounded-2xl border p-3 space-y-1.5 text-xs ${
                      g.isHistoricalLow
                        ? 'bg-indigo-50/70 border-indigo-300'
                        : 'bg-stone-50 border-stone-200'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="font-bold text-slate-900">{g.title}</span>
                        {g.isHistoricalLow && (
                          <span className="ml-1.5 text-[10px] font-bold px-2 py-0.5 rounded-full bg-indigo-600 text-white">
                            ĐÁY LỊCH SỬ VND
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.deleteGameWatch(g.id);
                            await loadAll();
                            onRefreshBriefing();
                          } catch (err) {
                            onActionError(err, 'Không thể xóa game');
                          }
                        }}
                        className="text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="flex items-center justify-between text-[11px] text-slate-600">
                      <span>
                        Giá hiện tại: <strong>{formatVnd(g.currentPriceVnd)}</strong>
                        {g.discountPct > 0 ? ` (-${g.discountPct}%)` : ''}
                      </span>
                      <span>Đáy lịch sử: {formatVnd(g.historicalLowVnd)}</span>
                    </div>

                    <div className="flex items-center justify-between pt-1">
                      {sanitizeHttpUrl(g.storeUrl) ? (
                        <a
                          href={sanitizeHttpUrl(g.storeUrl)!}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[11px] font-semibold text-indigo-700 hover:underline inline-flex items-center gap-1"
                        >
                          Mở trang Store <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span />
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          onCreateContentFromItem(
                            'game',
                            `${g.title} giảm ${g.discountPct}% còn ${formatVnd(g.currentPriceVnd)}`
                          )
                        }
                        className="text-[11px] font-semibold text-slate-700 underline cursor-pointer"
                      >
                        ✨ Tạo góc Video
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
