import React, { startTransition, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import {
  BarChart3,
  Check,
  ChevronDown,
  Copy,
  Lightbulb,
  Loader2,
  Plus,
  Search,
  Share2,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { cn } from '@/lib/cn';
import { normalizeVietnameseSearch } from '@/lib/platform';
import { formatIdeaForGeminiNotebook } from '@/lib/youtube-suggest';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/state-blocks';
import { Textarea } from '@/components/ui/textarea';
import { formatDdMmVn } from '../../../shared/date-vn';
import type { ContentBridgeIdea } from '../../../shared/types';
import {
  useContentFeedback,
  useDeleteContentIdea,
  useGenerateContentBridge,
  useMarkIdeaCopiedToStudio
} from './queries';

interface ContentBridgeSectionProps {
  ideas: ContentBridgeIdea[];
  retroIdeaIds?: Set<string>;
  isLoading: boolean;
  bridgeInput: string;
  onBridgeInputChange: (val: string) => void;
  bridgeInputRef: React.RefObject<HTMLTextAreaElement | null>;
  canSeedDemo: boolean;
  seedingDemo: boolean;
  onSeedDemo: () => void;
  onStartRetro?: (idea: ContentBridgeIdea) => void;
}

function IdeaProgressPill({
  copied,
  hasRetro
}: {
  copied: boolean;
  hasRetro: boolean;
}) {
  const step = hasRetro ? 3 : copied ? 2 : 1;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-border bg-surface px-2 py-0.5 text-xs font-medium text-ink-muted"
      title="Tiến trình dàn ý: Nháp → Đã chép → Đã ghi 48h"
    >
      <span className={cn(step >= 1 && 'text-ink font-semibold')}>Nháp</span>
      <span aria-hidden="true">→</span>
      <span className={cn(step >= 2 && 'text-accent font-semibold')}>Đã chép</span>
      <span aria-hidden="true">→</span>
      <span className={cn(step >= 3 && 'text-status-success-fg font-semibold')}>Đã ghi 48h</span>
    </span>
  );
}

export function ContentBridgeSection({
  ideas,
  retroIdeaIds,
  isLoading,
  bridgeInput,
  onBridgeInputChange,
  bridgeInputRef,
  canSeedDemo,
  seedingDemo,
  onSeedDemo,
  onStartRetro
}: ContentBridgeSectionProps) {
  const navigate = useNavigate();
  const generateMutation = useGenerateContentBridge();
  const markCopiedMutation = useMarkIdeaCopiedToStudio();
  const deleteIdeaMutation = useDeleteContentIdea();
  const feedbackMutation = useContentFeedback();
  const dnaQuery = useQuery({
    queryKey: ['profile-dna'],
    queryFn: () => api.getProfileDna(),
    staleTime: 5 * 60_000
  });
  const topics = dnaQuery.data?.contentDna.pillars;

  const [pillarOption, setPillarOption] = useState<'auto' | '0' | '1' | '2'>('auto');
  const [pillarFilter, setPillarFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [votedMap, setVotedMap] = useState<Record<string, 1 | -1>>({});

  const uniquePillars = useMemo(() => {
    const set = new Set<string>();
    for (const idea of ideas) {
      if (idea.pillar.trim()) set.add(idea.pillar.trim());
    }
    return Array.from(set);
  }, [ideas]);

  const filteredIdeas = useMemo(() => {
    const q = normalizeVietnameseSearch(searchQuery);
    return ideas.filter((idea) => {
      if (pillarFilter !== 'all' && idea.pillar.trim() !== pillarFilter) return false;
      if (q) {
        const haystack = normalizeVietnameseSearch(
          `${idea.sourceSummary} ${idea.pillar} ${idea.hooks3s.join(' ')} ${idea.outline3Points.join(' ')}`
        );
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [ideas, pillarFilter, searchQuery]);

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
          setPillarFilter('all');
          setSearchQuery('');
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

  const handleVote = (ideaId: string, vote: 1 | -1) => {
    setVotedMap((prev) => ({ ...prev, [ideaId]: vote }));
    feedbackMutation.mutate(
      {
        targetRefId: ideaId,
        vote,
        reasonTag: vote === 1 ? 'used_now' : 'wrong_style'
      },
      {
        onError: () => {
          setVotedMap((prev) => {
            const copy = { ...prev };
            delete copy[ideaId];
            return copy;
          });
        }
      }
    );
  };

  return (
    <section aria-labelledby="content-bridge-heading" className="min-w-0 space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>
            <h2 id="content-bridge-heading" className="font-display text-xl font-normal text-ink">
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
                <Select
                  id="content-bridge-pillar"
                  value={pillarOption}
                  onChange={(e) => setPillarOption(e.target.value as 'auto' | '0' | '1' | '2')}
                >
                  <option value="auto">Tự động</option>
                  <option value="0">{topics?.[0] || 'Chủ đề #1'}</option>
                  <option value="1">{topics?.[1] || 'Chủ đề #2'}</option>
                  <option value="2">{topics?.[2] || 'Chủ đề #3'}</option>
                </Select>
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

          {/* Pillar filter chips + search input */}
          {!isLoading && ideas.length > 0 && (
            <div className="pt-3 border-t border-border flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
              <div
                className="flex flex-wrap items-center gap-1.5"
                role="group"
                aria-label="Lọc theo chủ đề"
              >
                <button
                  type="button"
                  aria-pressed={pillarFilter === 'all'}
                  onClick={() => setPillarFilter('all')}
                  className={cn(
                    'min-h-10 sm:min-h-8 px-2.5 rounded-md border text-xs font-medium cursor-pointer transition-colors',
                    pillarFilter === 'all'
                      ? 'border-accent bg-accent-soft text-accent-soft-fg'
                      : 'border-border bg-surface text-ink-secondary hover:text-ink'
                  )}
                >
                  Tất cả ({ideas.length})
                </button>
                {uniquePillars.map((pillar) => {
                  const active = pillarFilter === pillar;
                  return (
                    <button
                      key={pillar}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setPillarFilter(active ? 'all' : pillar)}
                      className={cn(
                        'min-h-10 sm:min-h-8 px-2.5 rounded-md border text-xs font-medium cursor-pointer transition-colors max-w-[200px] truncate',
                        active
                          ? 'border-accent bg-accent-soft text-accent-soft-fg'
                          : 'border-border bg-surface text-ink-secondary hover:text-ink'
                      )}
                    >
                      {pillar}
                    </button>
                  );
                })}
              </div>

              <div className="relative w-full lg:w-64">
                <Label htmlFor="content-ideas-search" className="sr-only">
                  Tìm trong dàn ý
                </Label>
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-ink-muted"
                  aria-hidden="true"
                />
                <Input
                  id="content-ideas-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Tìm dàn ý, hook 3s…"
                  className="min-h-10 sm:min-h-8 pl-8 pr-8 text-sm sm:text-xs bg-surface"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label="Xoá từ khoá tìm dàn ý"
                    onClick={() => setSearchQuery('')}
                    className="absolute right-0.5 top-1/2 -translate-y-1/2 flex min-h-10 min-w-10 sm:min-h-7 sm:min-w-7 items-center justify-center rounded text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
          )}

          {isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-20 w-full rounded-lg" />
              <Skeleton className="h-20 w-full rounded-lg" />
            </div>
          ) : ideas.length === 0 ? (
            <EmptyState
              compact
              icon={<Lightbulb className="size-5" />}
              title="Chưa có dàn ý nào"
              description="Nhập một ý tưởng ngắn ở trên hoặc lấy góc nhìn từ video YouTube."
              action={
                canSeedDemo ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={seedingDemo}
                    onClick={onSeedDemo}
                    className="min-h-10 sm:min-h-8"
                  >
                    {seedingDemo && <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />}
                    <span>Nạp dữ liệu mẫu</span>
                  </Button>
                ) : undefined
              }
            />
          ) : filteredIdeas.length === 0 ? (
            <EmptyState
              compact
              icon={<Lightbulb className="size-5" />}
              title="Không có dàn ý khớp bộ lọc"
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    setPillarFilter('all');
                    setSearchQuery('');
                  }}
                  className="min-h-10 sm:min-h-8"
                >
                  Xoá lọc
                </Button>
              }
            />
          ) : (
            <div className="divide-y divide-border/70 border-t border-border/70">
              {filteredIdeas.map((idea) => {
                const isCopied = copiedId === idea.id;
                const isOpen = expandedIds.has(idea.id);
                const hasRetro = Boolean(retroIdeaIds?.has(idea.id));
                const voted = votedMap[idea.id] ?? null;

                return (
                  <article
                    key={idea.id}
                    className="py-3.5 first:pt-3.5 last:pb-0 min-w-0"
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => toggleExpand(idea.id)}
                        aria-expanded={isOpen}
                        className="flex-1 min-w-0 text-left space-y-1.5 cursor-pointer"
                      >
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <Badge className="bg-accent-soft text-accent-soft-fg border border-accent/20 text-xs max-w-full overflow-hidden">
                            <span className="truncate">{idea.pillar}</span>
                          </Badge>
                          <span className="text-xs font-mono tabular-nums text-ink-muted">
                            {formatDdMmVn(idea.dateVn)}
                          </span>
                          <IdeaProgressPill
                            copied={idea.status === 'copied_to_studio'}
                            hasRetro={hasRetro}
                          />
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
                          disabled={deleteIdeaMutation.isPending}
                          onClick={() => deleteIdeaMutation.mutate(idea.id)}
                          aria-label={`Xoá dàn ý ${idea.sourceSummary}`}
                          title="Xoá dàn ý"
                          className="text-ink-muted hover:text-status-danger-fg"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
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
                            className={cn(
                              'size-4 transition-transform duration-180',
                              isOpen && 'rotate-180'
                            )}
                            aria-hidden="true"
                          />
                        </Button>
                      </div>
                    </div>

                    {isOpen && (
                      <div className="mt-3 pt-3 border-t border-border/65 space-y-3 surface-editorial rounded-lg p-3.5">
                        <div className="space-y-1.5">
                          <p className="text-xs font-medium text-ink-secondary">Mở bài (3s)</p>
                          <ol className="divide-y divide-border/65 rounded-md bg-surface/85 px-3">
                            {idea.hooks3s.map((hook, idx) => (
                              <li
                                key={idx}
                                className="py-2 text-sm text-ink leading-relaxed break-words flex items-start gap-2"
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

                        <div className="pt-2.5 border-t border-border/65 flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex flex-wrap items-center gap-2">
                            {onStartRetro && (
                              <Button
                                type="button"
                                size="xs"
                                variant="outline"
                                onClick={() => onStartRetro(idea)}
                                className="bg-surface text-ink min-h-10 sm:min-h-8"
                              >
                                <BarChart3 className="size-3 text-accent" aria-hidden="true" />
                                <span>{hasRetro ? 'Ghi thêm 48h' : 'Ghi 48h'}</span>
                              </Button>
                            )}
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={() => {
                                if (idea.status !== 'copied_to_studio') {
                                  markCopiedMutation.mutate(idea.id);
                                }
                                startTransition(() =>
                                  navigate('/socials?tab=posts', {
                                    state: {
                                      campaignPrefill: {
                                        title: idea.sourceSummary.slice(0, 180),
                                        hook: idea.hooks3s[0] ?? '',
                                        caption: formatIdeaForGeminiNotebook(idea),
                                        sourceIdeaId: idea.id
                                      }
                                    }
                                  })
                                );
                              }}
                              className="bg-surface text-ink min-h-10 sm:min-h-8"
                            >
                              <Share2 className="size-3 text-accent" aria-hidden="true" />
                              <span>Đẩy sang Chiến dịch MXH</span>
                            </Button>
                          </div>

                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Hợp giọng điệu"
                              aria-pressed={voted === 1}
                              disabled={feedbackMutation.isPending}
                              onClick={() => handleVote(idea.id, 1)}
                              className={cn(
                                'min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 border border-transparent',
                                voted === 1
                                  ? 'bg-status-success-soft text-status-success-fg border-status-success/35 hover:bg-status-success-soft'
                                  : 'text-ink-muted hover:text-status-success-fg hover:bg-status-success-soft'
                              )}
                            >
                              <ThumbsUp className="size-3.5" aria-hidden="true" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon-sm"
                              aria-label="Chưa hợp giọng điệu"
                              aria-pressed={voted === -1}
                              disabled={feedbackMutation.isPending}
                              onClick={() => handleVote(idea.id, -1)}
                              className={cn(
                                'min-h-11 min-w-11 sm:min-h-8 sm:min-w-8 border border-transparent',
                                voted === -1
                                  ? 'bg-status-danger-soft text-status-danger-fg border-status-danger/35 hover:bg-status-danger-soft'
                                  : 'text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft'
                              )}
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
