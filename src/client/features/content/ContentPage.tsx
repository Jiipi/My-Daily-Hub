import { useEffect, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { api } from '@/lib/api';
import { useTodayVn } from '@/lib/use-today-vn';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import type { ContentBridgeIdea } from '../../../shared/types';
import { ContentBridgeSection } from './ContentBridgeSection';
import { TrendsAndRetroSection, type RetroPrefill } from './TrendsAndRetroSection';
import { YoutubeRadarSection } from './YoutubeRadarSection';
import { useContentOverview, useSeedContentDemo } from './queries';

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

  const [bridgeInput, setBridgeInput] = useState('');
  const [retroPrefill, setRetroPrefill] = useState<RetroPrefill | null>(null);
  const bridgeInputRef = useRef<HTMLTextAreaElement | null>(null);
  const retroSectionRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (location.hash === '#retro') {
      window.setTimeout(() => {
        retroSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
    }
  }, [location.hash]);

  // Hỗ trợ deep-link từ cảnh báo retro_due (?retroIdeaId=...) để gắn đúng ideaId & tự xóa cảnh báo sau khi lưu
  useEffect(() => {
    const retroIdeaId = searchParams.get('retroIdeaId');
    if (!retroIdeaId || isLoading) return;
    const matched = ideas.find((i) => i.id === retroIdeaId);
    if (matched) {
      setRetroPrefill({ ideaId: matched.id, title: matched.sourceSummary.slice(0, 180) });
      window.setTimeout(() => {
        retroSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 80);
    }
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('retroIdeaId');
    setSearchParams(nextParams, { replace: true });
  }, [searchParams, setSearchParams, ideas, isLoading]);

  const isAllEmpty = !isLoading && ideas.length === 0 && signals.length === 0 && channels.length === 0;

  const handlePrefillBridge = (text: string) => {
    setBridgeInput(text);
    const el = bridgeInputRef.current;
    if (el) {
      el.focus();
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const handleStartRetro = (idea: ContentBridgeIdea) => {
    setRetroPrefill({ ideaId: idea.id, title: idea.sourceSummary.slice(0, 180) });
    window.setTimeout(() => {
      retroSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between border-b border-border pb-5">
        <div className="min-w-0 space-y-1.5">
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            Nội dung &amp; Mở bài
          </h1>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-ink-secondary">
            <span className="font-mono tabular-nums text-ink font-medium">
              {ideas.length} dàn ý
            </span>
            <span className="text-ink-muted">·</span>
            <span className="font-mono tabular-nums">
              {signals.length} tín hiệu nỗi đau
            </span>
            <span className="text-ink-muted">·</span>
            <span className="font-mono tabular-nums">
              {channels.length}/20 kênh RSS
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {isAllEmpty && (
            <Button
              type="button"
              size="lg"
              disabled={seedMutation.isPending}
              onClick={() => seedMutation.mutate()}
              className="min-h-10"
            >
              {seedMutation.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Sparkles className="size-4" aria-hidden="true" />
              )}
              <span>Nạp dữ liệu mẫu Sáng tạo</span>
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            size="lg"
            onClick={() => {
              void refetch();
              void queryClient.invalidateQueries({ queryKey: ['content', 'trends-vn'] });
              void queryClient.invalidateQueries({ queryKey: ['content', 'retro'] });
            }}
            className="min-h-10"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            <span>Làm mới</span>
          </Button>
        </div>
      </section>

      {isError ? (
        <Card className="border-status-danger/35">
          <CardContent className="py-10 flex flex-col items-center text-center gap-3">
            <div className="size-11 rounded-[var(--radius-lg)] bg-status-danger-soft text-status-danger-fg flex items-center justify-center">
              <AlertCircle className="size-5" aria-hidden="true" />
            </div>
            <div className="space-y-1 max-w-md">
              <h2 className="text-base font-semibold text-ink">
                Không tải được không gian Nội dung
              </h2>
              <p className="text-sm text-ink-muted">
                {error instanceof Error
                  ? error.message
                  : 'Kết nối tạm gián đoạn. Vui lòng thử lại.'}
              </p>
            </div>
            <Button type="button" variant="outline" onClick={() => void refetch()} className="min-h-10">
              <RefreshCw className="size-4" aria-hidden="true" />
              <span>Thử lại</span>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
            <div className="min-w-0 lg:col-span-7">
              <ContentBridgeSection
                ideas={ideas}
                isLoading={isLoading}
                aiLive={aiLive}
                bridgeInput={bridgeInput}
                onBridgeInputChange={setBridgeInput}
                bridgeInputRef={bridgeInputRef}
                canSeedDemo={ideas.length === 0 && signals.length === 0}
                seedingDemo={seedMutation.isPending}
                onSeedDemo={() => seedMutation.mutate()}
                onStartRetro={handleStartRetro}
              />
            </div>

            <div className="min-w-0 lg:col-span-5">
              <YoutubeRadarSection
                channels={channels}
                signals={signals}
                isLoading={isLoading}
                aiLive={aiLive}
                cityName={cityName}
                onPrefillBridge={handlePrefillBridge}
              />
            </div>
          </div>

          {/* Phase 3: Google Trends VN Niche Radar (<= 2) & 48h Post-Publish Retro Log */}
          <div ref={retroSectionRef} id="retro" className="scroll-mt-20">
            <TrendsAndRetroSection
              cityName={cityName}
              onPrefillBridge={handlePrefillBridge}
              retroPrefill={retroPrefill}
              onConsumeRetroPrefill={() => setRetroPrefill(null)}
            />
          </div>
        </>
      )}
    </div>
  );
}
