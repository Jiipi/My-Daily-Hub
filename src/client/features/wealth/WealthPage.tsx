import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import NumberFlow from '@number-flow/react';
import {
  Gamepad2,
  PiggyBank,
  Plus,
  RefreshCw,
  ShieldAlert,
  Wrench
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { StatTile } from '@/components/ui/stat-tile';
import { ErrorState } from '@/components/ui/state-blocks';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/cn';
import { CoolingVaultSection } from './CoolingVaultSection';
import { GameRadarSection } from './GameRadarSection';
import { MaintenanceSection } from './MaintenanceSection';
import { useGamesWatchlist, useProtectionOverview } from './queries';

type WealthTab = 'cooling' | 'games' | 'maintenance';
const VALID_WEALTH_TABS: readonly WealthTab[] = ['cooling', 'games', 'maintenance'];

const CONTEXTUAL_CTA_LABEL: Record<WealthTab, string> = {
  cooling: 'Thêm món chờ mua',
  games: 'Theo dõi game',
  maintenance: 'Thêm thiết bị'
};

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

  // Controlled form state per tab for contextual header CTA
  const [coolingFormOpen, setCoolingFormOpen] = useState(false);
  const [gamesFormOpen, setGamesFormOpen] = useState(false);
  const [maintenanceFormOpen, setMaintenanceFormOpen] = useState(false);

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
    setMaintenanceFormOpen(true);
    changeTab('maintenance');
  };

  const { cooling, maintenance } = protectionQuery;
  const { games } = gamesQuery;

  const isError = protectionQuery.isError && gamesQuery.isError;
  const isRefreshing = protectionQuery.isFetching || gamesQuery.isFetching;

  const summaryStats = useMemo(() => {
    const dueMaintenanceCount = maintenance.filter((a) => a.isDueSoonOrOverdue).length;
    const dealHitCount = games.filter((g) => g.isHistoricalLow || g.meetsTargetAlert).length;
    const expiredReadyCount = cooling?.expiredReadyCount ?? 0;
    const waitingCount = (cooling?.activeCoolingCount ?? 0) + expiredReadyCount;
    return {
      totalSavedVnd: cooling?.totalSavedVnd ?? 0,
      waitingCount,
      expiredReadyCount,
      dueMaintenanceCount,
      dealHitCount
    };
  }, [cooling, maintenance, games]);

  const handleRefreshAll = () => {
    void protectionQuery.refetch();
    void gamesQuery.refetch();
  };

  const handleContextualAdd = () => {
    if (activeTab === 'cooling') {
      setCoolingFormOpen((v) => !v);
    } else if (activeTab === 'games') {
      setGamesFormOpen((v) => !v);
    } else {
      setMaintenanceFormOpen((v) => !v);
    }
  };

  useEffect(() => {
    const onMobileFab = (e: Event) => {
      e.preventDefault();
      if (activeTab === 'cooling') setCoolingFormOpen(true);
      else if (activeTab === 'games') setGamesFormOpen(true);
      else setMaintenanceFormOpen(true);
    };
    window.addEventListener('nhip:mobile-fab', onMobileFab);
    return () => window.removeEventListener('nhip:mobile-fab', onMobileFab);
  }, [activeTab]);

  const isAddDisabled =
    (activeTab === 'games' && games.length >= 40 && !gamesFormOpen) ||
    (activeTab === 'maintenance' && maintenance.length >= 25 && !maintenanceFormOpen);

  return (
    <div className="space-y-6">
      {/* Hero Bento Header */}
      <section className="bento-hero-surface rounded-[var(--radius-xl)] border border-accent/25 p-5 sm:p-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink leading-none">
            Ví &amp; Deal
          </h1>
          <p className="text-sm text-ink-secondary">
            Chờ mua giữ ví, săn đáy Steam và bảo dưỡng định kỳ.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Làm mới dữ liệu"
            title="Làm mới dữ liệu"
            onClick={handleRefreshAll}
            className="min-h-10 min-w-10 sm:min-h-9 sm:min-w-9 shrink-0"
          >
            <RefreshCw className={cn('size-4', isRefreshing && 'animate-spin')} aria-hidden="true" />
          </Button>
          <Button
            type="button"
            disabled={isAddDisabled}
            onClick={handleContextualAdd}
            className="min-h-10 sm:min-h-9"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>{CONTEXTUAL_CTA_LABEL[activeTab]}</span>
          </Button>
        </div>
      </section>

      {/* 4 Clickable Hero KPI StatTiles */}
      <section
        aria-label="Tổng quan ví và tài sản"
        className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-3"
      >
        <StatTile
          label="Tiền đã giữ ví"
          value={<NumberFlow value={summaryStats.totalSavedVnd} locales="vi-VN" suffix="₫" />}
          hint="Bỏ mua bốc đồng"
          icon={<PiggyBank className="size-3.5" />}
          tone="success"
          active={activeTab === 'cooling'}
          onClick={() => changeTab('cooling')}
        />
        <StatTile
          label="Đang làm nguội"
          value={summaryStats.waitingCount}
          hint={
            summaryStats.expiredReadyCount > 0
              ? `${summaryStats.expiredReadyCount} món hết hạn chờ`
              : `${cooling?.items.length ?? 0} tổng mục`
          }
          icon={<ShieldAlert className="size-3.5" />}
          tone={summaryStats.expiredReadyCount > 0 ? 'warning' : 'default'}
          active={activeTab === 'cooling'}
          onClick={() => changeTab('cooling')}
        />
        <StatTile
          label="Deal Steam chạm đáy"
          value={summaryStats.dealHitCount}
          hint={`${games.length}/40 game theo dõi`}
          icon={<Gamepad2 className="size-3.5" />}
          tone={summaryStats.dealHitCount > 0 ? 'accent' : 'default'}
          active={activeTab === 'games'}
          onClick={() => changeTab('games')}
        />
        <StatTile
          label="Bảo dưỡng sắp hạn"
          value={summaryStats.dueMaintenanceCount}
          hint={`${maintenance.length}/25 thiết bị`}
          icon={<Wrench className="size-3.5" />}
          tone={summaryStats.dueMaintenanceCount > 0 ? 'danger' : 'default'}
          active={activeTab === 'maintenance'}
          onClick={() => changeTab('maintenance')}
        />
      </section>

      {isError ? (
        <ErrorState
          title="Không tải được dữ liệu Ví & Deal"
          description={
            protectionQuery.error instanceof Error
              ? protectionQuery.error.message
              : 'Kết nối tạm gián đoạn.'
          }
          onRetry={handleRefreshAll}
        />
      ) : (
        <div className="space-y-5">
          {(protectionQuery.isError || gamesQuery.isError) && (
            <ErrorState
              compact
              title={
                protectionQuery.isError
                  ? 'Không tải được dữ liệu Chờ mua & Bảo dưỡng'
                  : 'Không tải được danh sách giá game Steam'
              }
              description=""
              onRetry={handleRefreshAll}
            />
          )}

          <Tabs
            value={activeTab}
            onValueChange={(val) => changeTab(val as WealthTab)}
            className="space-y-5"
          >
            <TabsList className="h-auto group-data-[orientation=horizontal]/tabs:h-auto grid grid-cols-3 w-full sm:w-fit gap-1 p-1 bg-surface-2">
              <TabsTrigger
                value="cooling"
                className="min-w-0 h-auto min-h-10 sm:min-h-9 px-2 sm:px-3.5 py-1.5 text-xs sm:text-sm gap-1 sm:gap-1.5"
              >
                <ShieldAlert className="hidden sm:inline-block size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Chờ mua</span>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted shrink-0">
                  ({cooling?.items.length ?? 0})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="games"
                className="min-w-0 h-auto min-h-10 sm:min-h-9 px-2 sm:px-3.5 py-1.5 text-xs sm:text-sm gap-1 sm:gap-1.5"
              >
                <Gamepad2 className="hidden sm:inline-block size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Giá Steam</span>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted shrink-0">
                  ({games.length})
                </span>
              </TabsTrigger>
              <TabsTrigger
                value="maintenance"
                className="min-w-0 h-auto min-h-10 sm:min-h-9 px-2 sm:px-3.5 py-1.5 text-xs sm:text-sm gap-1 sm:gap-1.5"
              >
                <Wrench className="hidden sm:inline-block size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">Bảo dưỡng</span>
                <span className="font-mono text-[11px] tabular-nums text-ink-muted shrink-0">
                  ({maintenance.length})
                </span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="cooling" className="mt-0">
              <CoolingVaultSection
                cooling={cooling}
                isLoading={protectionQuery.isLoading}
                formOpen={coolingFormOpen}
                onFormOpenChange={setCoolingFormOpen}
                onSwitchToMaintenance={handleSwitchToMaintenance}
              />
            </TabsContent>

            <TabsContent value="games" className="mt-0">
              <GameRadarSection
                games={games}
                isLoading={gamesQuery.isLoading}
                formOpen={gamesFormOpen}
                onFormOpenChange={setGamesFormOpen}
                onJumpToCooling={() => changeTab('cooling')}
              />
            </TabsContent>

            <TabsContent value="maintenance" className="mt-0">
              <MaintenanceSection
                maintenance={maintenance}
                isLoading={protectionQuery.isLoading}
                formOpen={maintenanceFormOpen}
                onFormOpenChange={setMaintenanceFormOpen}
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
