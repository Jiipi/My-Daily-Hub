import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Check,
  ChevronDown,
  Copy,
  Lightbulb,
  Loader2,
  Plus,
  ThumbsDown,
  ThumbsUp
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/cn';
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
  const topics = dnaQuery.data?.contentDna.pillars;

  const [pillarOption, setPillarOption] = useState<'auto' | '0' | '1' | '2'>('auto');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const summary = bridgeInput.trim();
    if (summary.length < 2) {
      toast.error('Nhập ý tưởng hoặc chủ đề ngắn.');
      return;
    }

    generateMutation.mutate(
      {
        sourceType: 'custom',
        sourceSummary: summary,
        ...(pillarOption !== 'auto' ? { pillarIndex: Number(pillarOption) as 0 | 1 | 2 } : {})
      },
      {
        onSuccess: (res) => {
          onBridgeInputChange('');
          if (res?.idea?.id) {
            setExpandedIds((prev) => new Set(prev).add(res.idea.id));
          }
        }
      }
    );
  };

  const handleCopyIdea = async (idea: ContentBridgeIdea) => {
    const markdown = formatIdeaForGeminiNotebook(idea);
    try {
      await navigator.clipboard.writeText(markdown);
      setCopiedId(idea.id);
      toast.success('Đã chép dàn ý.');
      window.setTimeout(() => {
        setCopiedId((current) => (current === idea.id ? null : current));
      }, 2500);
      markCopiedMutation.mutate(idea.id);
    } catch {
      toast.error('Không thể truy cập clipboard.');
    }
  };

  return (
    <section aria-labelledby="content-bridge-heading" className="min-w-0 space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>
            <h2 id="content-bridge-heading" className="font-display text-xl font-semibold text-ink">
              Dàn ý video
            </h2>
          </CardTitle>
        </CardHeader>

        <CardContent className="space-y-5">
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="content-bridge-summary">Ý tưởng / chủ đề</Label>
                <span className="text-xs font-mono tabular-nums text-ink-muted">
                  {bridgeInput.length}/400
                </span>
              </div>
              <Textarea
                ref={bridgeInputRef}
                id="content-bridge-summary"
                rows={2}
                maxLength={400}
                value={bridgeInput}
                onChange={(e) => onBridgeInputChange(e.target.value)}
                placeholder="Gõ nhanh 1 ý tưởng hoặc trải nghiệm hôm nay…"
                className="bg-surface-2/50"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
              <div className="space-y-1.5 min-w-0 sm:w-64">
                <Label htmlFor="content-bridge-pillar">Chủ đề</Label>
                <select
                  id="content-bridge-pillar"
                  value={pillarOption}
                  onChange={(e) => setPillarOption(e.target.value as 'auto' | '0' | '1' | '2')}
                  className={`w-full ${SELECT_CLS}`}
                >
                  <option value="auto">Tự động</option>
                  <option value="0">{topics?.[0] || 'Chủ đề #1'}</option>
                  <option value="1">{topics?.[1] || 'Chủ đề #2'}</option>
                  <option value="2">{topics?.[2] || 'Chủ đề #3'}</option>
                </select>
              </div>

              <Button
                type="submit"
                disabled={generateMutation.isPending || bridgeInput.trim().length < 2}
                className="min-h-10 shrink-0"
              >
                {generateMutation.isPending ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    <span>Đang tạo…</span>
                  </>
                ) : (
                  <>
                    <Plus className="size-4" aria-hidden="true" />
                    <span>Tạo dàn ý</span>
                  </>
                )}
              </Button>
            </div>
          </form>

          {isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-16 w-full rounded-lg" />
              <Skeleton className="h-16 w-full rounded-lg" />
            </div>
          ) : ideas.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-dashed border-border bg-surface-2/50 p-6 text-center space-y-2.5">
              <div className="size-10 mx-auto rounded-[var(--radius-md)] bg-surface border border-border flex items-center justify-center text-ink-muted">
                <Lightbulb className="size-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium text-ink">Chưa có dàn ý nào.</p>
              {canSeedDemo && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={seedingDemo}
                  onClick={onSeedDemo}
                >
                  {seedingDemo && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                  <span>Nạp dữ liệu mẫu</span>
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {ideas.map((idea) => {
                const isCopied = copiedId === idea.id;
                const isOpen = expandedIds.has(idea.id);
                return (
                  <article
                    key={idea.id}
                    className="rounded-[var(--radius-lg)] border border-border bg-bg overflow-hidden min-w-0"
                  >
                    <div className="p-3.5 flex items-start justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleExpand(idea.id)}
                        aria-expanded={isOpen}
                        className="flex-1 min-w-0 text-left space-y-1 cursor-pointer"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <Badge className="bg-accent-soft text-accent-soft-fg border border-accent/20 text-[11px] max-w-full overflow-hidden">
                            <span className="truncate">{idea.pillar}</span>
                          </Badge>
                          <span className="text-xs font-mono tabular-nums text-ink-muted">
                            {idea.dateVn}
                          </span>
                          {idea.status === 'copied_to_studio' && (
                            <Badge variant="outline" className="text-[10px] text-status-success-fg">
                              Đã chép
                            </Badge>
                          )}
                        </div>
                        <h3 className="text-sm font-semibold text-ink leading-snug line-clamp-2 break-words">
                          {idea.sourceSummary}
                        </h3>
                        {!isOpen && idea.hooks3s[0] && (
                          <p className="text-xs text-ink-muted line-clamp-1">{idea.hooks3s[0]}</p>
                        )}
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          size="xs"
                          variant={isCopied ? 'secondary' : 'outline'}
                          aria-label={isCopied ? 'Đã chép dàn ý' : 'Chép dàn ý'}
                          onClick={() => void handleCopyIdea(idea)}
                          className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-0 bg-surface"
                        >
                          {isCopied ? (
                            <Check className="size-3.5 text-status-success" aria-hidden="true" />
                          ) : (
                            <Copy className="size-3.5" aria-hidden="true" />
                          )}
                          <span className="hidden sm:inline">{isCopied ? 'Đã chép' : 'Chép dàn ý'}</span>
                        </Button>
                        <Button
                          type="button"
                          size="icon-xs"
                          variant="ghost"
                          onClick={() => toggleExpand(idea.id)}
                          aria-label={isOpen ? 'Thu gọn dàn ý' : 'Mở rộng dàn ý'}
                          aria-expanded={isOpen}
                          className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 text-ink-muted"
                        >
                          <ChevronDown
                            className={cn('size-4 transition-transform duration-180', isOpen && 'rotate-180')}
                            aria-hidden="true"
                          />
                        </Button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="border-t border-border px-3.5 py-3.5 space-y-3 bg-surface/50">
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-ink-secondary">Mở bài (3s)</p>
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

                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-ink-secondary">Dàn ý</p>
                          <ul className="space-y-1 pl-4 list-disc text-sm text-ink-secondary leading-relaxed">
                            {idea.outline3Points.map((point, idx) => (
                              <li key={idx} className="break-words">
                                {point}
                              </li>
                            ))}
                          </ul>
                        </div>

                        <div className="pt-2 border-t border-border flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-ink-muted">
                              {idea.status === 'copied_to_studio' ? 'Đã chép' : 'Bản nháp'}
                            </span>
                            {onStartRetro && (
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                onClick={() => onStartRetro(idea)}
                                className="bg-surface text-ink min-h-8"
                              >
                                <BarChart3 className="size-3 text-accent" aria-hidden="true" />
                                <span>Ghi 48h</span>
                              </Button>
                            )}
                          </div>

                          <div className="flex items-center gap-1">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Hợp giọng điệu"
                              disabled={feedbackMutation.isPending}
                              onClick={() =>
                                feedbackMutation.mutate({
                                  targetRefId: idea.id,
                                  vote: 1,
                                  reasonTag: 'used_now'
                                })
                              }
                              className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-status-success-fg hover:bg-status-success-soft"
                            >
                              <ThumbsUp className="size-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Chưa hợp giọng điệu"
                              disabled={feedbackMutation.isPending}
                              onClick={() =>
                                feedbackMutation.mutate({
                                  targetRefId: idea.id,
                                  vote: -1,
                                  reasonTag: 'wrong_style'
                                })
                              }
                              className="min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft"
                            >
                              <ThumbsDown className="size-3.5" aria-hidden="true" />
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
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
