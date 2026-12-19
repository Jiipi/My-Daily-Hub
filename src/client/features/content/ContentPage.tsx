import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { BarChart3, Lightbulb, Plus, RefreshCw, Video } from 'lucide-react';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { Button } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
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
    const sourceText = searchParams.get('sourceText')?.trim();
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
    if (sourceText) {
      setBridgeInput(sourceText);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('sourceText');
      setSearchParams(nextParams, { replace: true });
      window.setTimeout(() => bridgeInputRef.current?.focus(), 80);
    }
  }, [rawTab, location.hash, searchParams, setSearchParams]);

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

  useEffect(() => {
    const onMobileFab = (e: Event) => {
      e.preventDefault();
      handleContextualCta();
    };
    window.addEventListener('nhip:mobile-fab', onMobileFab);
    return () => window.removeEventListener('nhip:mobile-fab', onMobileFab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const isRefreshing = isFetching || retroQuery.isFetching;

  return (
    <Tabs
      value={activeTab}
      onValueChange={(v) => changeTab(v as ContentTab)}
      className="space-y-4"
    >
      <PageHeader
        title="Nội dung"
        description="Biến ghi chú & tín hiệu YouTube thành dàn ý video và đo kết quả 48 giờ."
        actions={
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon-sm"
              aria-label="Làm mới dữ liệu Nội dung"
              title="Làm mới dữ liệu"
              onClick={handleRefreshAll}
            >
              <RefreshCw className={cn('size-4', isRefreshing && 'animate-spin')} aria-hidden="true" />
            </Button>
            <Button type="button" size="sm" onClick={handleContextualCta}>
              <Plus className="size-4" aria-hidden="true" />
              <span>{CONTEXTUAL_CTA_LABEL[activeTab]}</span>
            </Button>
          </div>
        }
      >
        <TabsList className="w-full sm:w-fit grid grid-cols-3 sm:inline-flex">
          <TabsTrigger value="ideas" className="gap-1.5 text-xs">
            <Lightbulb className="hidden sm:inline-block size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">Dàn ý</span>
            <span className="font-mono text-xs tabular-nums text-ink-muted shrink-0">
              ({ideas.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="youtube" className="gap-1.5 text-xs">
            <Video className="hidden sm:inline-block size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">YouTube</span>
            <span className="font-mono text-xs tabular-nums text-ink-muted shrink-0">
              ({signals.length})
            </span>
          </TabsTrigger>
          <TabsTrigger value="retro" className="gap-1.5 text-xs">
            <BarChart3 className="hidden sm:inline-block size-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate">48h &amp; Trends</span>
          </TabsTrigger>
        </TabsList>
      </PageHeader>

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
        <>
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
        </>
      )}
    </Tabs>
  );
}
