import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Check,
  Copy,
  Lightbulb,
  Loader2,
  Sparkles,
  ThumbsDown,
  ThumbsUp
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { formatIdeaForGeminiNotebook } from '@/lib/youtube-suggest';
import type { ContentBridgeIdea } from '../../../shared/types';
import {
  useContentFeedback,
  useGenerateContentBridge,
  useMarkIdeaCopiedToStudio
} from './queries';

interface ContentBridgeSectionProps {
  ideas: ContentBridgeIdea[];
  isLoading: boolean;
  aiLive?: boolean;
  bridgeInput: string;
  onBridgeInputChange: (val: string) => void;
  bridgeInputRef: React.RefObject<HTMLTextAreaElement | null>;
  canSeedDemo: boolean;
  seedingDemo: boolean;
  onSeedDemo: () => void;
  onStartRetro?: (idea: ContentBridgeIdea) => void;
}

const SELECT_CLS =
  'h-9 rounded-md border border-input bg-surface px-2.5 text-sm text-ink transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

export function ContentBridgeSection({
  ideas,
  isLoading,
  aiLive,
  bridgeInput,
  onBridgeInputChange,
  bridgeInputRef,
  canSeedDemo,
  seedingDemo,
  onSeedDemo,
  onStartRetro
}: ContentBridgeSectionProps) {
  const generateMutation = useGenerateContentBridge();
  const markCopiedMutation = useMarkIdeaCopiedToStudio();
  const feedbackMutation = useContentFeedback();
  const dnaQuery = useQuery({
    queryKey: ['profile-dna'],
    queryFn: () => api.getProfileDna(),
    staleTime: 5 * 60_000
  });
  const dnaPillars = dnaQuery.data?.contentDna.pillars;

  const [pillarOption, setPillarOption] = useState<'auto' | '0' | '1' | '2'>('auto');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const summary = bridgeInput.trim();
    if (summary.length < 2) {
      toast.error('Hãy nhập ít nhất 2 ký tự mô tả trải nghiệm hoặc ý tưởng.');
      return;
    }

    generateMutation.mutate(
      {
        sourceType: 'custom',
        sourceSummary: summary,
        ...(pillarOption !== 'auto' ? { pillarIndex: Number(pillarOption) as 0 | 1 | 2 } : {})
      },
      {
        onSuccess: () => {
          onBridgeInputChange('');
        }
      }
    );
  };

  const handleCopyIdea = async (idea: ContentBridgeIdea) => {
    const markdown = formatIdeaForGeminiNotebook(idea);
    try {
      await navigator.clipboard.writeText(markdown);
      setCopiedId(idea.id);
      toast.success('Đã sao chép dàn ý — dán thẳng vào Gemini Notebook hoặc Google Flow.');
      window.setTimeout(() => {
        setCopiedId((current) => (current === idea.id ? null : current));
      }, 2500);
      markCopiedMutation.mutate(idea.id);
    } catch {
      toast.error('Không thể truy cập bộ nhớ tạm của trình duyệt.');
    }
  };

  return (
    <section aria-labelledby="content-bridge-heading" className="min-w-0 space-y-4">
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="min-w-0 space-y-1">
              <CardTitle>
                <h2 id="content-bridge-heading" className="font-display text-xl font-semibold text-ink">
                  Cầu nối Đời sống → Nội dung
                </h2>
              </CardTitle>
              <CardDescription className="text-ink-secondary">
                Chuyển trải nghiệm thật hôm nay thành 3 câu mở bài 3 giây và dàn ý 3 ý chính để đẩy sang Gemini Notebook.
              </CardDescription>
            </div>
            {canSeedDemo && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={seedingDemo}
                onClick={onSeedDemo}
              >
                {seedingDemo ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
                )}
                <span>Nạp dữ liệu mẫu</span>
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-5">
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="content-bridge-summary">
                  Chất liệu từ đời sống hôm nay
                </Label>
                <span className="text-xs font-mono tabular-nums text-ink-muted">
                  {bridgeInput.length}/400
                </span>
              </div>
              <Textarea
                ref={bridgeInputRef}
                id="content-bridge-summary"
                rows={3}
                maxLength={400}
                value={bridgeInput}
                onChange={(e) => onBridgeInputChange(e.target.value)}
                placeholder="VD: Lý do mình bỏ 3 app ghi chú để chỉ giữ 3 việc trọng tâm mỗi sáng, hoặc bài học chống ẩm cho máy móc mùa mưa…"
                className="bg-surface-2/50"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1.5 min-w-0 sm:w-64">
                <Label htmlFor="content-bridge-pillar">Trụ cột nội dung</Label>
                <select
                  id="content-bridge-pillar"
                  value={pillarOption}
                  onChange={(e) => setPillarOption(e.target.value as 'auto' | '0' | '1' | '2')}
                  className={`w-full ${SELECT_CLS}`}
                >
                  <option value="auto">Tự động chọn theo DNA</option>
                  <option value="0">
                    {dnaPillars?.[0] ? `#1: ${dnaPillars[0]}` : 'Trụ cột #1'}
                  </option>
                  <option value="1">
                    {dnaPillars?.[1] ? `#2: ${dnaPillars[1]}` : 'Trụ cột #2'}
                  </option>
                  <option value="2">
                    {dnaPillars?.[2] ? `#3: ${dnaPillars[2]}` : 'Trụ cột #3'}
                  </option>
                </select>
              </div>

              <Button
                type="submit"
                size="lg"
                disabled={generateMutation.isPending || bridgeInput.trim().length < 2}
                className="min-h-10 shrink-0"
              >
                {generateMutation.isPending ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    <span>Đang rút câu mở bài &amp; dàn ý…</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="size-4" aria-hidden="true" />
                    <span>Sinh 3 câu mở bài &amp; Dàn ý</span>
                  </>
                )}
              </Button>
            </div>
          </form>

          {/* Ideas List */}
          {isLoading ? (
            <div className="space-y-3">
              {Array.from({ length: 2 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-[var(--radius-lg)] border border-border bg-surface-2/40 p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <Skeleton className="h-5 w-32 rounded-full" />
                    <Skeleton className="h-8 w-44 rounded-md" />
                  </div>
                  <Skeleton className="h-4 w-5/6" />
                  <Skeleton className="h-10 w-full rounded-md" />
                  <Skeleton className="h-10 w-full rounded-md" />
                </div>
              ))}
            </div>
          ) : ideas.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-dashed border-border bg-surface-2/50 p-6 text-center space-y-2.5">
              <div className="size-10 mx-auto rounded-[var(--radius-md)] bg-surface border border-border flex items-center justify-center text-ink-muted">
                <Lightbulb className="size-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium text-ink">Chưa có dàn ý nội dung nào</p>
              <p className="text-xs text-ink-secondary max-w-md mx-auto leading-relaxed">
                Nhập 1 trải nghiệm thật ở ô trên, bấm 1 chạm từ tín hiệu YouTube bên cạnh, hoặc nạp bộ dữ liệu mẫu để bắt đầu.
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {ideas.map((idea) => {
                const isCopied = copiedId === idea.id;
                return (
                  <article
                    key={idea.id}
                    className="rounded-[var(--radius-lg)] border border-border bg-bg p-4 space-y-3.5 min-w-0"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
                      <div className="min-w-0 space-y-1.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge className="bg-accent-soft text-accent-soft-fg border border-accent/20">
                            {idea.pillar}
                          </Badge>
                          {aiLive === false && (
                            <Badge
                              variant="outline"
                              className="text-[10px] text-status-warning-fg bg-status-warning-soft border-status-warning/30"
                            >
                              Mẫu · chưa có AI
                            </Badge>
                          )}
                          <span className="text-xs font-mono tabular-nums text-ink-muted">
                            {idea.dateVn}
                          </span>
                        </div>
                        <h3 className="text-sm font-semibold text-ink leading-snug break-words">
                          {idea.sourceSummary}
                        </h3>
                      </div>

                      <Button
                        type="button"
                        size="sm"
                        variant={isCopied ? 'secondary' : 'default'}
                        onClick={() => void handleCopyIdea(idea)}
                        className="shrink-0 min-h-9 self-start"
                      >
                        {isCopied ? (
                          <>
                            <Check className="size-3.5 text-status-success" aria-hidden="true" />
                            <span>Đã chép</span>
                          </>
                        ) : (
                          <>
                            <Copy className="size-3.5" aria-hidden="true" />
                            <span>Copy sang Gemini Notebook</span>
                          </>
                        )}
                      </Button>
                    </div>

                    {/* 3 Opening Lines (3s) */}
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-ink-secondary">
                        3 phương án mở bài 3 giây đầu
                      </p>
                      <ol className="space-y-1.5">
                        {idea.hooks3s.map((hook, idx) => (
                          <li
                            key={idx}
                            className="rounded-[var(--radius-md)] border border-border bg-surface px-3 py-2 text-sm text-ink leading-relaxed break-words flex items-start gap-2"
                          >
                            <span className="font-mono text-xs font-semibold text-accent shrink-0 pt-0.5 tabular-nums">
                              #{idx + 1}
                            </span>
                            <span className="min-w-0 flex-1">{hook}</span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    {/* 3-Point Outline */}
                    <div className="space-y-1.5">
                      <p className="text-xs font-medium text-ink-secondary">
                        Khung triển khai 3 ý chính
                      </p>
                      <ul className="space-y-1 pl-4 list-disc text-sm text-ink-secondary leading-relaxed">
                        {idea.outline3Points.map((point, idx) => (
                          <li key={idx} className="break-words">
                            {point}
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Status & Feedback footer */}
                    <div className="pt-2.5 border-t border-border flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs text-ink-muted">
                          {idea.status === 'copied_to_studio' ? (
                            <span className="inline-flex items-center gap-1 font-medium text-status-success-fg">
                              <Check className="size-3.5" aria-hidden="true" />
                              Đã sao chép sang Gemini Notebook
                            </span>
                          ) : (
                            'Bản nháp sẵn sàng sản xuất'
                          )}
                        </span>

                        {idea.status === 'copied_to_studio' && onStartRetro && (
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => onStartRetro(idea)}
                            className="bg-surface text-ink"
                          >
                            <BarChart3 className="size-3 text-accent" aria-hidden="true" />
                            <span>Ghi kết quả 48h</span>
                          </Button>
                        )}
                      </div>

                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Đánh giá câu mở bài phù hợp giọng điệu"
                          disabled={feedbackMutation.isPending}
                          onClick={() =>
                            feedbackMutation.mutate({
                              targetRefId: idea.id,
                              vote: 1,
                              reasonTag: 'used_now'
                            })
                          }
                          className="text-ink-muted hover:text-status-success-fg hover:bg-status-success-soft"
                        >
                          <ThumbsUp className="size-3.5" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Đánh giá câu mở bài chưa hợp giọng điệu"
                          disabled={feedbackMutation.isPending}
                          onClick={() =>
                            feedbackMutation.mutate({
                              targetRefId: idea.id,
                              vote: -1,
                              reasonTag: 'wrong_style'
                            })
                          }
                          className="text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft"
                        >
                          <ThumbsDown className="size-3.5" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
