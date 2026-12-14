import { useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, BarChart3, Lightbulb, RefreshCw, Video } from 'lucide-react';
import { api } from '@/lib/api';
import { useTodayVn } from '@/lib/use-today-vn';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { ContentBridgeIdea } from '../../../shared/types';
import { ContentBridgeSection } from './ContentBridgeSection';
import { TrendsAndRetroSection, type RetroPrefill } from './TrendsAndRetroSection';
import { YoutubeRadarSection } from './YoutubeRadarSection';
import { useContentOverview, useSeedContentDemo } from './queries';

type ContentTab = 'ideas' | 'youtube' | 'retro';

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
  const { channels, signals, ideas, isLoading, isError, error, refetch } = useContentOverview();
  const seedMutation = useSeedContentDemo();

  const [activeTab, setActiveTab] = useState<ContentTab>(() =>
    location.hash === '#retro' || searchParams.has('retroIdeaId') ? 'retro' : 'ideas'
  );
  const [bridgeInput, setBridgeInput] = useState('');
  const [retroPrefill, setRetroPrefill] = useState<RetroPrefill | null>(null);
  const bridgeInputRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (location.hash === '#retro') {
      setActiveTab('retro');
    }
  }, [location.hash]);

  useEffect(() => {
    const retroIdeaId = searchParams.get('retroIdeaId');
    if (!retroIdeaId || isLoading) return;
    const matched = ideas.find((i) => i.id === retroIdeaId);
    if (matched) {
      setRetroPrefill({ ideaId: matched.id, title: matched.sourceSummary.slice(0, 180) });
      setActiveTab('retro');
    }
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('retroIdeaId');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams, ideas, isLoading]);

  const handlePrefillBridge = (text: string) => {
    setBridgeInput(text);
    setActiveTab('ideas');
    window.setTimeout(() => {
      bridgeInputRef.current?.focus();
    }, 60);
  };

  const handleStartRetro = (idea: ContentBridgeIdea) => {
    setRetroPrefill({ ideaId: idea.id, title: idea.sourceSummary.slice(0, 180) });
    setActiveTab('retro');
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <section className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-5">
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            Nội dung
          </h1>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs sm:text-sm font-mono tabular-nums text-ink-secondary">
            <span className="text-ink font-medium">{ideas.length} dàn ý</span>
            <span className="text-ink-muted">·</span>
            <span>{signals.length} video theo dõi</span>
            <span className="text-ink-muted">·</span>
            <span>{channels.length}/20 kênh RSS</span>
          </div>
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            void refetch();
            void queryClient.invalidateQueries({ queryKey: ['content', 'retro'] });
          }}
          className="min-h-10 sm:min-h-9 self-start sm:self-auto shrink-0"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          <span>Làm mới</span>
        </Button>
      </section>

      {aiLive === false && (
        <div className="rounded-lg border border-status-warning/35 bg-status-warning-soft/45 px-3.5 py-2 text-xs text-status-warning-fg">
          Chưa cấu hình AI — dàn ý và phân tích video đang dùng mẫu cục bộ.
        </div>
      )}

      {isError ? (
        <Card className="border-status-danger/35">
          <CardContent className="py-10 flex flex-col items-center text-center gap-3">
            <div className="size-11 rounded-[var(--radius-lg)] bg-status-danger-soft text-status-danger-fg flex items-center justify-center">
              <AlertCircle className="size-5" aria-hidden="true" />
            </div>
            <div className="space-y-1 max-w-md">
              <h2 className="text-base font-semibold text-ink">Không tải được dữ liệu Nội dung</h2>
              <p className="text-sm text-ink-muted">
                {error instanceof Error ? error.message : 'Kết nối tạm gián đoạn.'}
              </p>
            </div>
            <Button type="button" variant="outline" onClick={() => void refetch()} className="min-h-10">
              <RefreshCw className="size-4" aria-hidden="true" />
              <span>Thử lại</span>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as ContentTab)}
          className="space-y-5"
        >
          <TabsList className="h-auto group-data-[orientation=horizontal]/tabs:h-auto w-full sm:w-fit flex-nowrap overflow-x-auto justify-start gap-1 p-1 bg-surface-2">
            <TabsTrigger value="ideas" className="flex-none shrink-0 whitespace-nowrap h-auto min-h-9 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm gap-1">
              <Lightbulb className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Dàn ý</span>
              <span className="font-mono text-[11px] tabular-nums text-ink-muted">({ideas.length})</span>
            </TabsTrigger>
            <TabsTrigger value="youtube" className="flex-none shrink-0 whitespace-nowrap h-auto min-h-9 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm gap-1">
              <Video className="size-3.5 shrink-0" aria-hidden="true" />
              <span>YouTube</span>
              <span className="font-mono text-[11px] tabular-nums text-ink-muted">({signals.length})</span>
            </TabsTrigger>
            <TabsTrigger value="retro" className="flex-none shrink-0 whitespace-nowrap h-auto min-h-9 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm gap-1">
              <BarChart3 className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Kết quả 48h</span>
            </TabsTrigger>
          </TabsList>

          <TabsContent value="ideas" className="mt-0">
            <ContentBridgeSection
              ideas={ideas}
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
              onPrefillBridge={handlePrefillBridge}
            />
          </TabsContent>

          <TabsContent value="retro" className="mt-0" id="retro">
            <TrendsAndRetroSection
              cityName={cityName}
              retroPrefill={retroPrefill}
              onConsumeRetroPrefill={() => setRetroPrefill(null)}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
