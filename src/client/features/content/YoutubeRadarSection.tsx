import React, { useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  Loader2,
  Plus,
  RefreshCw,
  Rss,
  Search,
  Trash2,
  Video
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { fetchYoutubeSearchSuggestionsVi } from '@/lib/youtube-suggest';
import type { YoutubeChannelItem, YoutubePainSignal } from '../../../shared/types';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import {
  useAddYoutubeChannel,
  useAnalyzeYoutubeVideo,
  useDeleteYoutubeChannel,
  useGenerateContentBridge,
  useSyncYoutubeRss
} from './queries';

interface YoutubeRadarSectionProps {
  channels: YoutubeChannelItem[];
  signals: YoutubePainSignal[];
  isLoading: boolean;
  cityName?: string;
  onPrefillBridge: (text: string) => void;
}

type ToolPanel = null | 'analyze' | 'rss' | 'keywords';

const SELECT_CLS =
  'h-9 w-full min-w-0 rounded-md border border-input bg-surface px-2.5 text-sm text-ink transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

export function YoutubeRadarSection({
  channels,
  signals,
  isLoading,
  cityName = 'Đà Nẵng',
  onPrefillBridge
}: YoutubeRadarSectionProps) {
  const addChannelMutation = useAddYoutubeChannel();
  const deleteChannelMutation = useDeleteYoutubeChannel();
  const syncRssMutation = useSyncYoutubeRss();
  const analyzeVideoMutation = useAnalyzeYoutubeVideo();
  const generateBridgeMutation = useGenerateContentBridge();

  const [openTool, setOpenTool] = useState<ToolPanel>(null);
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [showAllSignals, setShowAllSignals] = useState(false);
  const [convertingSignalId, setConvertingSignalId] = useState<string | null>(null);

  // Tool states
  const [keywordSeed, setKeywordSeed] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [searchingSuggest, setSearchingSuggest] = useState(false);

  const [videoUrl, setVideoUrl] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState(12);

  const [newChannelId, setNewChannelId] = useState('');
  const [newChannelTitle, setNewChannelTitle] = useState('');

  const toggleTool = (tool: Exclude<ToolPanel, null>) => {
    setOpenTool((cur) => (cur === tool ? null : tool));
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleSearchSuggest = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = keywordSeed.trim();
    if (!clean) return;
    setSearchingSuggest(true);
    try {
      const res = await fetchYoutubeSearchSuggestionsVi(clean);
      setSuggestions(res.items);
    } catch {
      toast.error('Không thể tìm gợi ý từ khóa.');
    } finally {
      setSearchingSuggest(false);
    }
  };

  const handleAnalyzeVideo = (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoUrl.trim()) return;
    analyzeVideoMutation.mutate(
      {
        videoUrl: videoUrl.trim(),
        videoTitle: videoTitle.trim(),
        estimatedMinutes
      },
      {
        onSuccess: () => {
          setVideoUrl('');
          setVideoTitle('');
          setOpenTool(null);
        }
      }
    );
  };

  const handleAddChannel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelId.trim() || !newChannelTitle.trim()) {
      toast.error('Nhập đủ Channel ID (UC...) và tên kênh.');
      return;
    }
    addChannelMutation.mutate(
      {
        channelId: newChannelId.trim(),
        channelTitle: newChannelTitle.trim()
      },
      {
        onSuccess: () => {
          setNewChannelId('');
          setNewChannelTitle('');
        }
      }
    );
  };

  const handleQuickTurnSignalToIdea = (sig: YoutubePainSignal) => {
    const summary = (
      sig.painQuestion
        ? `Trả lời câu hỏi từ "${sig.videoTitle}": ${sig.painQuestion}`
        : `Góc nhìn mới từ video "${sig.videoTitle}" (${sig.channelTitle})`
    ).slice(0, 390);

    setConvertingSignalId(sig.id);
    generateBridgeMutation.mutate(
      {
        sourceType: 'youtube_signal',
        sourceRefId: sig.id,
        sourceSummary: summary
      },
      {
        onSettled: () => {
          setConvertingSignalId((cur) => (cur === sig.id ? null : cur));
        }
      }
    );
  };

  const visibleSignals = showAllSignals ? signals : signals.slice(0, 8);

  return (
    <section aria-label="Theo dõi YouTube" className="min-w-0 space-y-4">
      <Card>
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Video className="size-4 text-accent shrink-0" aria-hidden="true" />
            <CardTitle>
              <h2 className="font-display text-xl font-semibold text-ink">Video YouTube</h2>
            </CardTitle>
            <span className="font-mono text-xs tabular-nums text-ink-muted">
              {signals.length}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={openTool === 'analyze' ? 'default' : 'outline'}
              onClick={() => toggleTool('analyze')}
              className="min-h-9"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>Phân tích link</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant={openTool === 'rss' ? 'default' : 'outline'}
              onClick={() => toggleTool('rss')}
              className="min-h-9"
            >
              <Rss className="size-3.5" aria-hidden="true" />
              <span>Kênh RSS ({channels.length})</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant={openTool === 'keywords' ? 'default' : 'outline'}
              onClick={() => toggleTool('keywords')}
              className="min-h-9"
            >
              <Search className="size-3.5" aria-hidden="true" />
              <span>Từ khóa</span>
            </Button>
            {channels.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={syncRssMutation.isPending}
                onClick={() => syncRssMutation.mutate()}
                className="min-h-9"
              >
                <RefreshCw
                  className={cn('size-3.5', syncRssMutation.isPending && 'animate-spin')}
                  aria-hidden="true"
                />
                <span>Quét RSS</span>
              </Button>
            )}
          </div>
        </CardHeader>

        <CardContent className="space-y-4">
          {openTool === 'analyze' && (
            <form
              onSubmit={handleAnalyzeVideo}
              className="rounded-[var(--radius-lg)] border border-border bg-surface-2/50 p-4 space-y-3"
            >
              <div className="space-y-1.5">
                <Label htmlFor="yt-video-url">Link video YouTube</Label>
                <Input
                  id="yt-video-url"
                  type="url"
                  value={videoUrl}
                  onChange={(e) => setVideoUrl(e.target.value)}
                  placeholder="https://www.youtube.com/watch?v=..."
                  className="bg-surface"
                  autoFocus
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-7 space-y-1.5 min-w-0">
                  <Label htmlFor="yt-video-title">Tiêu đề (tùy chọn)</Label>
                  <Input
                    id="yt-video-title"
                    value={videoTitle}
                    onChange={(e) => setVideoTitle(e.target.value)}
                    maxLength={200}
                    placeholder="Ghi tiêu đề ngắn…"
                    className="bg-surface"
                  />
                </div>
                <div className="sm:col-span-5 space-y-1.5 min-w-0">
                  <Label htmlFor="yt-video-minutes">Thời lượng</Label>
                  <select
                    id="yt-video-minutes"
                    value={estimatedMinutes}
                    onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                    className={SELECT_CLS}
                  >
                    <option value={3}>Ngắn (&lt;5p)</option>
                    <option value={12}>Dài (≥5p)</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={analyzeVideoMutation.isPending || !videoUrl.trim()}
                  className="min-h-9"
                >
                  {analyzeVideoMutation.isPending ? (
                    <>
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      <span>Đang phân tích…</span>
                    </>
                  ) : (
                    <span>Phân tích video</span>
                  )}
                </Button>
              </div>
            </form>
          )}

          {openTool === 'rss' && (
            <div className="rounded-[var(--radius-lg)] border border-border bg-surface-2/50 p-4 space-y-3">
              <form onSubmit={handleAddChannel} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="sm:col-span-5 space-y-1 min-w-0">
                  <Label htmlFor="yt-channel-id" className="text-xs">Channel ID (UC…)</Label>
                  <Input
                    id="yt-channel-id"
                    value={newChannelId}
                    onChange={(e) => setNewChannelId(e.target.value)}
                    placeholder="UCxxxxxxxxxxxxxxxxxxxxxx"
                    className="font-mono text-xs bg-surface"
                  />
                </div>
                <div className="sm:col-span-5 space-y-1 min-w-0">
                  <Label htmlFor="yt-channel-title" className="text-xs">Tên kênh</Label>
                  <Input
                    id="yt-channel-title"
                    value={newChannelTitle}
                    onChange={(e) => setNewChannelTitle(e.target.value)}
                    placeholder="Tên kênh…"
                    className="bg-surface"
                  />
                </div>
                <div className="sm:col-span-2 flex items-end">
                  <Button
                    type="submit"
                    disabled={
                      addChannelMutation.isPending ||
                      !newChannelId.trim() ||
                      !newChannelTitle.trim() ||
                      channels.length >= 20
                    }
                    aria-label="Thêm kênh RSS"
                    className="w-full h-9"
                  >
                    {addChannelMutation.isPending ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <span>Thêm</span>
                    )}
                  </Button>
                </div>
              </form>

              {channels.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {channels.map((ch) => (
                    <span
                      key={ch.id}
                      className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface pl-2.5 pr-1 py-1 text-xs text-ink max-w-full"
                    >
                      <span className="truncate">{ch.channelTitle}</span>
                      <button
                        type="button"
                        aria-label={`Xoá kênh ${ch.channelTitle}`}
                        disabled={deleteChannelMutation.isPending}
                        onClick={() => deleteChannelMutation.mutate(ch.id)}
                        className="min-h-11 min-w-11 sm:min-h-6 sm:min-w-6 rounded-full inline-flex items-center justify-center text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="size-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-ink-muted">Chưa có kênh RSS nào ({channels.length}/20).</p>
              )}
            </div>
          )}

          {openTool === 'keywords' && (
            <div className="rounded-[var(--radius-lg)] border border-border bg-surface-2/50 p-4 space-y-3">
              <form onSubmit={(e) => void handleSearchSuggest(e)} className="flex items-end gap-2">
                <div className="flex-1 min-w-0 space-y-1.5">
                  <Label htmlFor="yt-suggest-keyword">Chủ đề tìm kiếm YouTube VN</Label>
                  <Input
                    id="yt-suggest-keyword"
                    value={keywordSeed}
                    onChange={(e) => setKeywordSeed(e.target.value)}
                    placeholder={`VD: bàn phím cơ, máy hút ẩm ${cityName.toLowerCase()}…`}
                    className="bg-surface"
                    autoFocus
                  />
                </div>
                <Button
                  type="submit"
                  disabled={searchingSuggest || !keywordSeed.trim()}
                  className="h-9 shrink-0"
                >
                  {searchingSuggest ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    'Tìm'
                  )}
                </Button>
              </form>

              {suggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {suggestions.map((sug, idx) => (
                    <button
                      key={`${sug}-${idx}`}
                      type="button"
                      onClick={() => {
                        onPrefillBridge(`Trả lời câu hỏi tìm kiếm: "${sug}"`);
                        toast.success('Đã đưa vào ô tạo dàn ý.');
                      }}
                      className="inline-flex items-center gap-1 rounded-full border border-border bg-surface hover:border-accent hover:bg-accent-soft hover:text-accent-soft-fg px-2.5 py-1 text-xs text-ink transition-colors duration-120 cursor-pointer text-left max-w-full"
                    >
                      <Plus className="size-3 shrink-0" aria-hidden="true" />
                      <span className="truncate">{sug}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-16 w-full rounded-lg" />
              <Skeleton className="h-16 w-full rounded-lg" />
            </div>
          ) : signals.length === 0 ? (
            <p className="text-xs text-ink-muted rounded-[var(--radius-md)] border border-dashed border-border bg-surface-2/50 p-6 text-center">
              Chưa có video nào. Bấm &ldquo;Phân tích link&rdquo; hoặc thêm kênh RSS ở trên.
            </p>
          ) : (
            <div className="space-y-2.5">
              {visibleSignals.map((sig) => {
                const safeUrl = sanitizeHttpUrl(sig.videoUrl);
                const isConverting = convertingSignalId === sig.id && generateBridgeMutation.isPending;
                const isOpen = expandedIds.has(sig.id);
                const hasDetails = Boolean(sig.painQuestion || sig.hookAnalysis);

                return (
                  <article
                    key={sig.id}
                    className="rounded-[var(--radius-lg)] border border-border bg-bg overflow-hidden min-w-0"
                  >
                    <div className="p-3.5 flex items-start justify-between gap-2.5">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-start gap-1.5">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm font-semibold text-ink hover:text-accent hover:underline leading-snug inline-flex items-start gap-1 break-words"
                            >
                              <span>{sig.videoTitle}</span>
                              <ArrowUpRight className="size-3.5 shrink-0 mt-0.5 text-ink-muted" aria-hidden="true" />
                            </a>
                          ) : (
                            <p className="text-sm font-semibold text-ink leading-snug break-words">
                              {sig.videoTitle}
                            </p>
                          )}
                        </div>
                        <p className="text-xs text-ink-muted truncate">{sig.channelTitle}</p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          disabled={isConverting}
                          onClick={() => handleQuickTurnSignalToIdea(sig)}
                          className="min-h-9 sm:min-h-8 bg-surface"
                        >
                          {isConverting ? (
                            <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                          ) : (
                            <span>Tạo dàn ý</span>
                          )}
                        </Button>
                        {hasDetails && (
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="ghost"
                            onClick={() => toggleExpand(sig.id)}
                            aria-label={isOpen ? 'Thu gọn chi tiết' : 'Xem chi tiết'}
                            aria-expanded={isOpen}
                            className="min-h-9 min-w-9 sm:min-h-8 sm:min-w-8 text-ink-muted"
                          >
                            <ChevronDown
                              className={cn('size-4 transition-transform duration-180', isOpen && 'rotate-180')}
                              aria-hidden="true"
                            />
                          </Button>
                        )}
                      </div>
                    </div>

                    {isOpen && hasDetails && (
                      <div className="border-t border-border px-3.5 py-3 space-y-2.5 bg-surface/50 text-xs text-ink-secondary leading-relaxed">
                        {sig.painQuestion && (
                          <p className="break-words">
                            <strong className="text-ink">Câu hỏi người xem: </strong>
                            {sig.painQuestion}
                          </p>
                        )}

                        {sig.hookAnalysis && (
                          <div className="space-y-1.5">
                            <p className="break-words">
                              <strong className="text-ink">Mở bài 3s: </strong>
                              {sig.hookAnalysis.openingHook3s}
                            </p>
                            {sig.hookAnalysis.retentionStructure.length > 0 && (
                              <ul className="list-disc pl-4 space-y-0.5">
                                {sig.hookAnalysis.retentionStructure.map((step, i) => (
                                  <li key={i} className="break-words">
                                    {step}
                                  </li>
                                ))}
                              </ul>
                            )}
                            <p className="break-words">
                              <strong className="text-ink">Góc làm lại ({cityName}): </strong>
                              {sig.hookAnalysis.personalAdaptationAngle}
                            </p>
                          </div>
                        )}

                        <div className="pt-1">
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            onClick={() =>
                              onPrefillBridge(
                                `Trả lời câu hỏi từ "${sig.videoTitle}": ${sig.painQuestion ?? ''}`.slice(
                                  0,
                                  380
                                )
                              )
                            }
                          >
                            Đưa vào ô nháp →
                          </Button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}

              {signals.length > 8 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowAllSignals((v) => !v)}
                  className="w-full"
                >
                  {showAllSignals ? 'Thu gọn' : `Xem thêm ${signals.length - 8} video`}
                </Button>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
