import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import NumberFlow from '@number-flow/react';
import {
  AlertCircle,
  Gamepad2,
  RefreshCw,
  ShieldAlert,
  Wrench
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CoolingVaultSection } from './CoolingVaultSection';
import { GameRadarSection } from './GameRadarSection';
import { MaintenanceSection } from './MaintenanceSection';
import { useGamesWatchlist, useProtectionOverview } from './queries';

type WealthTab = 'cooling' | 'games' | 'maintenance';
const VALID_WEALTH_TABS: readonly WealthTab[] = ['cooling', 'games', 'maintenance'];

export function WealthPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const protectionQuery = useProtectionOverview();
  const gamesQuery = useGamesWatchlist();

  const rawTab = searchParams.get('tab');

  // Chuyển hướng sạch từ tab Giải trí cũ sang Tủ Phim
  useEffect(() => {
    if (rawTab === 'entertainment') {
      navigate('/movies', { replace: true });
    }
  }, [rawTab, navigate]);

  const [activeTab, setActiveTab] = useState<WealthTab>(() => {
    const p = rawTab as WealthTab | null;
    if (p && VALID_WEALTH_TABS.includes(p)) return p;
    if (searchParams.get('addAsset')?.trim()) return 'maintenance';
    return 'cooling';
  });
  const [maintenancePrefill, setMaintenancePrefill] = useState<string | null>(() => {
    const a = searchParams.get('addAsset');
    return a ? a.trim() : null;
  });

  useEffect(() => {
    if (rawTab === 'entertainment') return;
    const p = rawTab as WealthTab | null;
    const a = searchParams.get('addAsset')?.trim();
    if (p && VALID_WEALTH_TABS.includes(p)) {
      setActiveTab(p);
    } else if (a) {
      setActiveTab('maintenance');
    } else {
      setActiveTab('cooling');
    }
    if (a) {
      setMaintenancePrefill(a.slice(0, 120));
    }
  }, [rawTab, searchParams]);

  const changeTab = (next: WealthTab) => {
    setActiveTab(next);
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'cooling') nextParams.delete('tab');
    else nextParams.set('tab', next);
    if (next !== 'maintenance') nextParams.delete('addAsset');
    setSearchParams(nextParams, { replace: true });
  };

  const handleConsumeMaintenancePrefill = () => {
    setMaintenancePrefill(null);
    if (searchParams.has('addAsset')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('addAsset');
      setSearchParams(nextParams, { replace: true });
    }
  };

  const handleSwitchToMaintenance = (assetName: string) => {
    setMaintenancePrefill(assetName.slice(0, 120));
    changeTab('maintenance');
  };

  const { cooling, maintenance } = protectionQuery;
  const { games } = gamesQuery;

  const isError = protectionQuery.isError && gamesQuery.isError;

  const summaryStats = useMemo(() => {
    const dueMaintenanceCount = maintenance.filter((a) => a.isDueSoonOrOverdue).length;
    const dealHitCount = games.filter((g) => g.isHistoricalLow || g.meetsTargetAlert).length;
    const waitingCount = (cooling?.activeCoolingCount ?? 0) + (cooling?.expiredReadyCount ?? 0);
    return {
      totalSavedVnd: cooling?.totalSavedVnd ?? 0,
      waitingCount,
      dueMaintenanceCount,
      dealHitCount
    };
  }, [cooling, maintenance, games]);

  const handleRefreshAll = () => {
    void protectionQuery.refetch();
    void gamesQuery.refetch();
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-5">
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            Ví &amp; Deal
          </h1>
          <div
            aria-label="Tổng quan ví và tài sản"
            className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm font-mono tabular-nums text-ink-secondary"
          >
            <span className="text-status-success-fg font-semibold">
              Giữ ví:{' '}
              <NumberFlow value={summaryStats.totalSavedVnd} locales="vi-VN" suffix="₫" />
            </span>
            <span className="text-ink-muted">·</span>
            <span>Đang chờ: {summaryStats.waitingCount}</span>
            <span className="text-ink-muted">·</span>
            <span>Deal Steam: {summaryStats.dealHitCount}</span>
            <span className="text-ink-muted">·</span>
            <span>Bảo dưỡng sắp hạn: {summaryStats.dueMaintenanceCount}</span>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleRefreshAll}
          className="min-h-10 sm:min-h-9 self-start sm:self-auto shrink-0"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          <span>Làm mới</span>
        </Button>
      </section>

      {isError ? (
        <Card className="border-status-danger/35">
          <CardContent className="py-10 flex flex-col items-center text-center gap-3">
            <div className="size-11 rounded-[var(--radius-lg)] bg-status-danger-soft text-status-danger-fg flex items-center justify-center">
              <AlertCircle className="size-5" aria-hidden="true" />
            </div>
            <div className="space-y-1 max-w-md">
              <h2 className="text-base font-semibold text-ink">Không tải được dữ liệu Ví &amp; Deal</h2>
              <p className="text-sm text-ink-muted">
                {protectionQuery.error instanceof Error
                  ? protectionQuery.error.message
                  : 'Kết nối tạm gián đoạn.'}
              </p>
            </div>
            <Button type="button" variant="outline" onClick={handleRefreshAll} className="min-h-10">
              <RefreshCw className="size-4" aria-hidden="true" />
              <span>Thử lại</span>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {(protectionQuery.isError || gamesQuery.isError) && (
            <Card className="border-status-danger/35 bg-status-danger-soft/30">
              <CardContent className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <AlertCircle className="size-4 text-status-danger-fg shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="text-xs sm:text-sm text-status-danger-fg">
                    {protectionQuery.isError
                      ? 'Không tải được dữ liệu Chờ mua & Bảo dưỡng.'
                      : 'Không tải được danh sách giá game Steam.'}
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleRefreshAll}
                  className="shrink-0 self-start sm:self-auto bg-surface"
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  <span>Thử lại</span>
                </Button>
              </CardContent>
            </Card>
          )}

          <Tabs
            value={activeTab}
            onValueChange={(val) => changeTab(val as WealthTab)}
            className="space-y-5"
          >
            <TabsList className="h-auto group-data-[orientation=horizontal]/tabs:h-auto w-full sm:w-fit flex-wrap justify-start gap-1 p-1 bg-surface-2">
              <TabsTrigger
                value="cooling"
                className="flex-none h-auto min-h-9 px-3 py-1.5 text-xs sm:text-sm gap-1.5"
              >
                <ShieldAlert className="size-3.5" aria-hidden="true" />
                <span>Chờ mua</span>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  ({cooling?.items.length ?? 0})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="games"
                className="flex-none h-auto min-h-9 px-3 py-1.5 text-xs sm:text-sm gap-1.5"
              >
                <Gamepad2 className="size-3.5" aria-hidden="true" />
                <span>Giá Steam</span>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  ({games.length})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="maintenance"
                className="flex-none h-auto min-h-9 px-3 py-1.5 text-xs sm:text-sm gap-1.5"
              >
                <Wrench className="size-3.5" aria-hidden="true" />
                <span>Bảo dưỡng</span>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  ({maintenance.length}/25)
                </span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="cooling" className="mt-0">
              <CoolingVaultSection
                cooling={cooling}
                isLoading={protectionQuery.isLoading}
                onSwitchToMaintenance={handleSwitchToMaintenance}
              />
            </TabsContent>

            <TabsContent value="games" className="mt-0">
              <GameRadarSection games={games} isLoading={gamesQuery.isLoading} />
            </TabsContent>

            <TabsContent value="maintenance" className="mt-0">
              <MaintenanceSection
                maintenance={maintenance}
                isLoading={protectionQuery.isLoading}
                prefillName={maintenancePrefill}
                onConsumePrefill={handleConsumeMaintenancePrefill}
              />
            </TabsContent>
          </Tabs>
        </div>
      )}
    </div>
  );
}
