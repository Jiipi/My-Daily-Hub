import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Lightbulb, Plus, RefreshCw, Video } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { Button } from '@/components/ui/button';
import { StatTile } from '@/components/ui/stat-tile';
import { ErrorState } from '@/components/ui/state-blocks';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { ContentBridgeIdea } from '../../../shared/types';
import { ContentBridgeSection } from './ContentBridgeSection';
import { TrendsAndRetroSection, type RetroPrefill } from './TrendsAndRetroSection';
import { YoutubeRadarSection } from './YoutubeRadarSection';
import {
  CONTENT_KEYS,
  useContentOverview,
  useContentRetroSummary,
  useSeedContentDemo
} from './queries';

type ContentTab = 'ideas' | 'youtube' | 'retro';
const VALID_CONTENT_TABS: readonly ContentTab[] = ['ideas', 'youtube', 'retro'];

const CONTEXTUAL_CTA_LABEL: Record<ContentTab, string> = {
  ideas: 'Tạo dàn ý',
  youtube: 'Phân tích link',
  retro: 'Ghi kết quả 48h'
};

export function ContentPage() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const todayVn = useTodayVn();

  const briefingQuery = useQuery({
    queryKey: ['briefing', 'today', todayVn],
    queryFn: () => api.getTodayBriefing(),
    staleTime: 60_000
  });
  const aiLive = briefingQuery.data?.runtimeMode.aiLive;
  const cityName = briefingQuery.data?.cityName ?? 'Đà Nẵng';
  const { channels, signals, ideas, isLoading, isFetching, isError, error, refetch } =
    useContentOverview();
  const retroQuery = useContentRetroSummary();
  const seedMutation = useSeedContentDemo();

  const rawTab = searchParams.get('tab');

  const [activeTab, setActiveTab] = useState<ContentTab>(() => {
    const p = rawTab as ContentTab | null;
    if (p && VALID_CONTENT_TABS.includes(p)) return p;
    if (location.hash === '#retro' || searchParams.has('retroIdeaId')) return 'retro';
    if (searchParams.get('analyzeUrl')?.trim()) return 'youtube';
    return 'ideas';
  });

  const [bridgeInput, setBridgeInput] = useState('');
  const [retroPrefill, setRetroPrefill] = useState<RetroPrefill | null>(null);
  const [retroFormOpen, setRetroFormOpen] = useState(false);
  const [analyzeUrlPrefill, setAnalyzeUrlPrefill] = useState<string | null>(() => {
    const u = searchParams.get('analyzeUrl');
    return u ? u.trim() : null;
  });
  const [openAnalyzeNonce, setOpenAnalyzeNonce] = useState(0);
  const bridgeInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const p = rawTab as ContentTab | null;
    const analyzeUrl = searchParams.get('analyzeUrl')?.trim();
    if (p && VALID_CONTENT_TABS.includes(p)) {
      setActiveTab(p);
    } else if (location.hash === '#retro') {
      setActiveTab('retro');
    } else if (analyzeUrl) {
      setActiveTab('youtube');
    } else if (!searchParams.has('retroIdeaId')) {
      setActiveTab('ideas');
    }
    if (analyzeUrl) {
      setAnalyzeUrlPrefill(analyzeUrl);
    }
  }, [rawTab, location.hash, searchParams]);

  const changeTab = (next: ContentTab) => {
    setActiveTab(next);
    const nextParams = new URLSearchParams(searchParams);
    if (next === 'ideas') nextParams.delete('tab');
    else nextParams.set('tab', next);
    setSearchParams(nextParams, { replace: true });
  };

  useEffect(() => {
    const retroIdeaId = searchParams.get('retroIdeaId');
    if (!retroIdeaId || isLoading) return;
    const matched = ideas.find((i) => i.id === retroIdeaId);
    if (matched) {
      setRetroPrefill({ ideaId: matched.id, title: matched.sourceSummary.slice(0, 180) });
      setRetroFormOpen(true);
      setActiveTab('retro');
    }
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('retroIdeaId');
    if (matched) nextParams.set('tab', 'retro');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams, ideas, isLoading]);

  const handleConsumeAnalyzeUrl = () => {
    setAnalyzeUrlPrefill(null);
    if (searchParams.has('analyzeUrl')) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('analyzeUrl');
      setSearchParams(nextParams, { replace: true });
    }
  };

  const handlePrefillBridge = (text: string) => {
    setBridgeInput(text);
    changeTab('ideas');
    window.setTimeout(() => {
      bridgeInputRef.current?.focus();
    }, 60);
  };

  const handleStartRetro = (idea: ContentBridgeIdea) => {
    setRetroPrefill({ ideaId: idea.id, title: idea.sourceSummary.slice(0, 180) });
    setRetroFormOpen(true);
    changeTab('retro');
  };

  const handleRefreshAll = () => {
    void refetch();
    void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.retro() });
    void queryClient.invalidateQueries({ queryKey: CONTENT_KEYS.trendsVn() });
  };

  const handleContextualCta = () => {
    if (activeTab === 'ideas') {
      bridgeInputRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      window.setTimeout(() => bridgeInputRef.current?.focus(), 100);
    } else if (activeTab === 'youtube') {
      setOpenAnalyzeNonce((n) => n + 1);
    } else {
      setRetroFormOpen((o) => !o);
    }
  };

  const retroLogs = retroQuery.data?.logs ?? [];
  const retroIdeaIds = useMemo(() => {
    const set = new Set<string>();
    for (const log of retroLogs) {
      if (log.ideaId) set.add(log.ideaId);
    }
    return set;
  }, [retroLogs]);

  const copiedCount = useMemo(
    () => ideas.filter((i) => i.status === 'copied_to_studio').length,
    [ideas]
  );

  const isRefreshing = isFetching || retroQuery.isFetching;

  return (
    <div className="space-y-6">
      {/* Hero Bento Header */}
      <section className="bento-hero-surface rounded-[var(--radius-xl)] border border-accent/25 p-5 sm:p-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            Nội dung
          </h1>
          <p className="text-sm text-ink-secondary">
            Biến ghi chú &amp; tín hiệu YouTube thành dàn ý video và đo kết quả 48 giờ.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Làm mới dữ liệu Nội dung"
            title="Làm mới dữ liệu"
            onClick={handleRefreshAll}
            className="min-h-10 min-w-10 sm:min-h-9 sm:min-w-9 shrink-0 bg-surface"
          >
            <RefreshCw className={cn('size-4', isRefreshing && 'animate-spin')} aria-hidden="true" />
          </Button>
          <Button
            type="button"
            onClick={handleContextualCta}
            className="min-h-10 sm:min-h-9"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>{CONTEXTUAL_CTA_LABEL[activeTab]}</span>
          </Button>
        </div>
      </section>

      {/* 3 Clickable KPI StatTiles */}
      <section
        aria-label="Tổng quan nội dung"
        className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3"
      >
        <StatTile
          label="Dàn ý video"
          value={ideas.length}
          hint={`${copiedCount} đã chép · ${retroIdeaIds.size} đã ghi 48h`}
          icon={<Lightbulb className="size-3.5" />}
          tone={ideas.length > 0 ? 'accent' : 'default'}
          active={activeTab === 'ideas'}
          onClick={() => changeTab('ideas')}
        />
        <StatTile
          label="Video YouTube"
          value={signals.length}
          hint={`${channels.length}/20 kênh RSS`}
          icon={<Video className="size-3.5" />}
          active={activeTab === 'youtube'}
          onClick={() => changeTab('youtube')}
        />
        <StatTile
          label="Kết quả 48h"
          value={retroQuery.data?.totalLogs ?? 0}
          hint={
            retroLogs.length > 0
              ? `CTR ${retroQuery.data?.avgCtrPct ?? 0}% · 30s ${retroQuery.data?.avgRetention30sPct ?? 0}%`
              : 'Chưa có bản ghi 48h'
          }
          icon={<BarChart3 className="size-3.5" />}
          tone={
            retroLogs.length > 0 && (retroQuery.data?.avgRetention30sPct ?? 0) >= 60
              ? 'success'
              : 'default'
          }
          active={activeTab === 'retro'}
          onClick={() => changeTab('retro')}
        />
      </section>

      {aiLive === false && (
        <div className="rounded-lg border border-status-warning/35 bg-status-warning-soft/45 px-3.5 py-2 text-xs text-status-warning-fg">
          Chưa cấu hình AI — dàn ý và phân tích video đang dùng mẫu cục bộ.
        </div>
      )}

      {isError ? (
        <ErrorState
          title="Không tải được dữ liệu Nội dung"
          description={error instanceof Error ? error.message : 'Kết nối tạm gián đoạn.'}
          onRetry={() => void refetch()}
        />
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(v) => changeTab(v as ContentTab)}
          className="space-y-5"
        >
          <TabsList className="h-auto group-data-[orientation=horizontal]/tabs:h-auto grid grid-cols-3 w-full sm:w-fit gap-1 p-1 bg-surface-2">
            <TabsTrigger
              value="ideas"
              className="min-w-0 h-auto min-h-10 sm:min-h-9 px-2 sm:px-3.5 py-1.5 text-xs sm:text-sm gap-1 sm:gap-1.5"
            >
              <Lightbulb className="hidden sm:inline-block size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Dàn ý</span>
              <span className="font-mono text-[11px] tabular-nums text-ink-muted shrink-0">
                ({ideas.length})
              </span>
            </TabsTrigger>
            <TabsTrigger
              value="youtube"
              className="min-w-0 h-auto min-h-10 sm:min-h-9 px-2 sm:px-3.5 py-1.5 text-xs sm:text-sm gap-1 sm:gap-1.5"
            >
              <Video className="hidden sm:inline-block size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">YouTube</span>
              <span className="font-mono text-[11px] tabular-nums text-ink-muted shrink-0">
                ({signals.length})
              </span>
            </TabsTrigger>
            <TabsTrigger
              value="retro"
              className="min-w-0 h-auto min-h-10 sm:min-h-9 px-2 sm:px-3.5 py-1.5 text-xs sm:text-sm gap-1 sm:gap-1.5"
            >
              <BarChart3 className="hidden sm:inline-block size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">48h &amp; Trends</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="ideas" className="mt-0">
            <ContentBridgeSection
              ideas={ideas}
              retroIdeaIds={retroIdeaIds}
              isLoading={isLoading}
              bridgeInput={bridgeInput}
              onBridgeInputChange={setBridgeInput}
              bridgeInputRef={bridgeInputRef}
              canSeedDemo={ideas.length === 0 && signals.length === 0 && channels.length === 0}
              seedingDemo={seedMutation.isPending}
              onSeedDemo={() => seedMutation.mutate()}
              onStartRetro={handleStartRetro}
            />
          </TabsContent>

          <TabsContent value="youtube" className="mt-0">
            <YoutubeRadarSection
              channels={channels}
              signals={signals}
              isLoading={isLoading}
              cityName={cityName}
              initialAnalyzeUrl={analyzeUrlPrefill}
              onConsumeAnalyzeUrl={handleConsumeAnalyzeUrl}
              openAnalyzeNonce={openAnalyzeNonce}
              onPrefillBridge={handlePrefillBridge}
              onGoToIdeas={() => changeTab('ideas')}
            />
          </TabsContent>

          <TabsContent value="retro" className="mt-0" id="retro">
            <TrendsAndRetroSection
              cityName={cityName}
              formOpen={retroFormOpen}
              onFormOpenChange={setRetroFormOpen}
              retroPrefill={retroPrefill}
              onConsumeRetroPrefill={() => setRetroPrefill(null)}
              onGoToIdeas={() => changeTab('ideas')}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
