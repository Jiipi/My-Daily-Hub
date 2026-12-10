import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import NumberFlow from '@number-flow/react';
import {
  AlertCircle,
  Clock,
  Dices,
  Gamepad2,
  Loader2,
  PiggyBank,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  Wrench
} from 'lucide-react';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { CoolingVaultSection } from './CoolingVaultSection';
import { EntertainmentBacklogSection } from './EntertainmentBacklogSection';
import { GameRadarSection } from './GameRadarSection';
import { MaintenanceSection } from './MaintenanceSection';
import {
  useGamesWatchlist,
  useProtectionOverview,
  useSeedAllWealthDemo
} from './queries';

type WealthTab = 'all' | 'cooling' | 'maintenance' | 'games' | 'entertainment';
const VALID_WEALTH_TABS: readonly WealthTab[] = [
  'all',
  'cooling',
  'maintenance',
  'games',
  'entertainment'
];

export function WealthPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const protectionQuery = useProtectionOverview();
  const gamesQuery = useGamesWatchlist();
  const seedAllMutation = useSeedAllWealthDemo();
  const entertainmentQuery = useQuery({
    queryKey: ['entertainment', 'backlog'],
    queryFn: () => api.getEntertainmentBacklog(),
    staleTime: 60_000
  });

  const [activeTab, setActiveTab] = useState<WealthTab>(() => {
    const p = searchParams.get('tab') as WealthTab | null;
    return p && VALID_WEALTH_TABS.includes(p) ? p : 'all';
  });
  const [maintenancePrefill, setMaintenancePrefill] = useState<string | null>(() => {
    const a = searchParams.get('addAsset');
    return a ? a.trim() : null;
  });

  useEffect(() => {
    const p = searchParams.get('tab') as WealthTab | null;
    setActiveTab(p && VALID_WEALTH_TABS.includes(p) ? p : 'all');
    const a = searchParams.get('addAsset');
    if (a && a.trim()) {
      setMaintenancePrefill(a.trim().slice(0, 120));
    }
  }, [searchParams]);

  const changeTab = (next: WealthTab) => {
    setActiveTab(next);
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'all') nextParams.delete('tab');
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

  const backlogQueuedCount = entertainmentQuery.data?.queuedCount ?? 0;

  const { cooling, maintenance } = protectionQuery;
  const { games } = gamesQuery;

  const isLoading = protectionQuery.isLoading || gamesQuery.isLoading;
  const isError = protectionQuery.isError && gamesQuery.isError;

  const summaryStats = useMemo(() => {
    const dueMaintenanceCount = maintenance.filter((a) => a.isDueSoonOrOverdue).length;
    const dealHitCount = games.filter((g) => g.isHistoricalLow || g.meetsTargetAlert).length;
    return {
      totalSavedVnd: cooling?.totalSavedVnd ?? 0,
      activeCoolingCount: cooling?.activeCoolingCount ?? 0,
      expiredReadyCount: cooling?.expiredReadyCount ?? 0,
      dueMaintenanceCount,
      dealHitCount
    };
  }, [cooling, maintenance, games]);

  const isEmptyAll =
    !isLoading &&
    (cooling?.items.length ?? 0) === 0 &&
    maintenance.length === 0 &&
    games.length === 0;

  const handleRefreshAll = () => {
    void protectionQuery.refetch();
    void gamesQuery.refetch();
    void queryClient.invalidateQueries({ queryKey: ['entertainment'] });
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-5">
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            Ví &amp; Deal
          </h1>
          <p className="text-sm text-ink-secondary max-w-2xl">
            Khóa làm nguội chống mua sắm cảm tính, lịch bảo dưỡng thiết bị (≤ 25 món), theo dõi giá game Steam VN và bộ chọn giải trí buổi tối (≤ 20 tựa).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isEmptyAll && (
            <Button
              type="button"
              size="lg"
              disabled={seedAllMutation.isPending}
              onClick={() => seedAllMutation.mutate()}
              className="min-h-10"
            >
              {seedAllMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="size-4" aria-hidden="true" />
              )}
              <span>Nạp bộ dữ liệu mẫu</span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={handleRefreshAll}
            className="min-h-10"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            <span>Làm mới</span>
          </Button>
        </div>
      </section>

      <div className="flex flex-col gap-6">
        {/* KPI Summary Strip — trên mobile đẩy xuống sau khu vực thao tác để vào thẳng hành động */}
        <section
          aria-label="Tổng quan ví và tài sản"
          className="order-2 sm:order-1 grid grid-cols-1 sm:grid-cols-3 gap-3.5"
        >
          <Card className="min-w-0 sm:col-span-1 border-status-success/35 bg-status-success-soft/30">
            <CardContent className="pt-1 flex items-start gap-3.5">
              <div className="size-10 rounded-[var(--radius-md)] bg-status-success-soft text-status-success-fg border border-status-success/25 flex items-center justify-center shrink-0 mt-0.5">
                <PiggyBank className="size-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-medium text-ink-secondary">
                  Tổng tiền đã giữ ví
                </p>
                {protectionQuery.isLoading ? (
                  <Skeleton className="h-8 w-36" />
                ) : (
                  <div className="font-display text-2xl sm:text-3xl font-semibold tracking-tight tabular-nums text-status-success-fg truncate">
                    <NumberFlow
                      value={summaryStats.totalSavedVnd}
                      locales="vi-VN"
                      suffix="₫"
                    />
                  </div>
                )}
                <p className="text-[11px] text-ink-muted">
                  Từ các món đã bỏ mua sau khi làm nguội
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardContent className="pt-1 flex items-start gap-3.5">
              <div className="size-10 rounded-[var(--radius-md)] bg-status-warning-soft text-status-warning-fg border border-status-warning/25 flex items-center justify-center shrink-0 mt-0.5">
                <Clock className="size-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-medium text-ink-secondary">
                  Kho làm nguội
                </p>
                {protectionQuery.isLoading ? (
                  <Skeleton className="h-8 w-28" />
                ) : (
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-display text-2xl sm:text-3xl font-semibold tabular-nums text-ink">
                      {summaryStats.activeCoolingCount}
                    </span>
                    <span className="text-xs text-ink-secondary">đang làm nguội</span>
                  </div>
                )}
                <p className="text-[11px] font-mono tabular-nums text-status-warning-fg">
                  {summaryStats.expiredReadyCount} món sẵn sàng chốt
                </p>
              </div>
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardContent className="pt-1 flex items-start gap-3.5">
              <div className="size-10 rounded-[var(--radius-md)] bg-accent-soft text-accent-soft-fg border border-accent/25 flex items-center justify-center shrink-0 mt-0.5">
                <Gamepad2 className="size-5" aria-hidden="true" />
              </div>
              <div className="min-w-0 space-y-0.5">
                <p className="text-xs font-medium text-ink-secondary">
                  Bảo dưỡng &amp; Giá game
                </p>
                {isLoading ? (
                  <Skeleton className="h-8 w-28" />
                ) : (
                  <div className="flex flex-wrap items-baseline gap-2">
                    <span className="font-display text-2xl sm:text-3xl font-semibold tabular-nums text-ink">
                      {summaryStats.dealHitCount}
                    </span>
                    <span className="text-xs text-ink-secondary">game chạm đáy</span>
                  </div>
                )}
                <p className="text-[11px] font-mono tabular-nums text-ink-muted">
                  {summaryStats.dueMaintenanceCount} thiết bị đến/quá hạn · {maintenance.length}/25 tài sản
                </p>
              </div>
            </CardContent>
          </Card>
        </section>

        <div className="order-1 sm:order-2 space-y-5">
          {isError ? (
            <Card className="border-status-danger/35">
              <CardContent className="py-10 flex flex-col items-center text-center gap-3">
                <div className="size-11 rounded-[var(--radius-lg)] bg-status-danger-soft text-status-danger-fg flex items-center justify-center">
                  <AlertCircle className="size-5" aria-hidden="true" />
                </div>
                <div className="space-y-1 max-w-md">
                  <h2 className="text-base font-semibold text-ink">
                    Không tải được dữ liệu Ví &amp; Deal
                  </h2>
                  <p className="text-sm text-ink-muted">
                    {protectionQuery.error instanceof Error
                      ? protectionQuery.error.message
                      : 'Kết nối tạm gián đoạn. Vui lòng thử lại.'}
                  </p>
                </div>
                <Button type="button" variant="outline" onClick={handleRefreshAll} className="min-h-10">
                  <RefreshCw className="size-4" aria-hidden="true" />
                  <span>Thử lại</span>
                </Button>
              </CardContent>
            </Card>
          ) : (
            <>
              {(protectionQuery.isError || gamesQuery.isError) && (
                <Card className="border-status-danger/35 bg-status-danger-soft/30">
                  <CardContent className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <AlertCircle className="size-4 text-status-danger-fg shrink-0 mt-0.5" aria-hidden="true" />
                      <p className="text-xs sm:text-sm text-status-danger-fg">
                        {protectionQuery.isError
                          ? 'Không tải được dữ liệu Kho làm nguội & Bảo dưỡng.'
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
              <TabsTrigger value="all" className="flex-none h-auto min-h-8 px-3 py-1.5 text-xs sm:text-sm">
                Tất cả
              </TabsTrigger>
              <TabsTrigger
                value="cooling"
                className="flex-none h-auto min-h-8 px-3 py-1.5 text-xs sm:text-sm gap-1.5"
              >
                <ShieldAlert className="size-3.5" aria-hidden="true" />
                <span>Kho làm nguội</span>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  ({cooling?.items.length ?? 0})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="maintenance"
                className="flex-none h-auto min-h-8 px-3 py-1.5 text-xs sm:text-sm gap-1.5"
              >
                <Wrench className="size-3.5" aria-hidden="true" />
                <span>Bảo dưỡng</span>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  ({maintenance.length}/25)
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="games"
                className="flex-none h-auto min-h-8 px-3 py-1.5 text-xs sm:text-sm gap-1.5"
              >
                <Gamepad2 className="size-3.5" aria-hidden="true" />
                <span>Game Steam</span>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  ({games.length})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="entertainment"
                className="flex-none h-auto min-h-8 px-3 py-1.5 text-xs sm:text-sm gap-1.5"
              >
                <Dices className="size-3.5" aria-hidden="true" />
                <span>Giải trí</span>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                  ({backlogQueuedCount}/20)
                </span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="all" className="mt-0">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="min-w-0 lg:col-span-7 space-y-5">
                  <CoolingVaultSection
                    cooling={cooling}
                    isLoading={protectionQuery.isLoading}
                    backlogQueuedCount={backlogQueuedCount}
                    onSwitchToMaintenance={handleSwitchToMaintenance}
                  />
                  <MaintenanceSection
                    maintenance={maintenance}
                    isLoading={protectionQuery.isLoading}
                    prefillName={maintenancePrefill}
                    onConsumePrefill={handleConsumeMaintenancePrefill}
                  />
                </div>

                <div className="min-w-0 lg:col-span-5">
                  <GameRadarSection
                    games={games}
                    isLoading={gamesQuery.isLoading}
                    backlogQueuedCount={backlogQueuedCount}
                  />
                </div>
              </div>
            </TabsContent>

            <TabsContent value="cooling" className="mt-0">
              <CoolingVaultSection
                cooling={cooling}
                isLoading={protectionQuery.isLoading}
                backlogQueuedCount={backlogQueuedCount}
                onSwitchToMaintenance={handleSwitchToMaintenance}
              />
            </TabsContent>

            <TabsContent value="maintenance" className="mt-0">
              <MaintenanceSection
                maintenance={maintenance}
                isLoading={protectionQuery.isLoading}
                prefillName={maintenancePrefill}
                onConsumePrefill={handleConsumeMaintenancePrefill}
              />
            </TabsContent>

            <TabsContent value="games" className="mt-0">
              <GameRadarSection
                games={games}
                isLoading={gamesQuery.isLoading}
                backlogQueuedCount={backlogQueuedCount}
              />
            </TabsContent>

            <TabsContent value="entertainment" className="mt-0">
              <EntertainmentBacklogSection />
            </TabsContent>
          </Tabs>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
