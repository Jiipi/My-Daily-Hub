import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ChevronDown,
  Clock,
  Info,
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
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/state-blocks';
import { cn } from '@/lib/cn';
import { fetchYoutubeSearchSuggestionsVi } from '@/lib/youtube-suggest';
import { formatDdMmVn, getVnDateParts } from '../../../shared/date-vn';
import type { YoutubeChannelItem, YoutubePainSignal } from '../../../shared/types';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import {
  useAddYoutubeChannel,
  useAnalyzeYoutubeVideo,
  useDeleteYoutubeChannel,
  useDeleteYoutubeSignal,
  useGenerateContentBridge,
  useSyncYoutubeRss
} from './queries';

interface YoutubeRadarSectionProps {
  channels: YoutubeChannelItem[];
  signals: YoutubePainSignal[];
  isLoading: boolean;
  cityName?: string;
  initialAnalyzeUrl?: string | null;
  onConsumeAnalyzeUrl?: () => void;
  openAnalyzeNonce?: number;
  onPrefillBridge: (text: string) => void;
  onGoToIdeas?: () => void;
}

type ToolPanel = null | 'analyze' | 'rss' | 'keywords';

function formatPublishedLabel(iso: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const diffMs = Date.now() - dt.getTime();
  const diffHours = Math.floor(diffMs / 3_600_000);
  if (diffHours >= 0 && diffHours < 1) return 'Vừa đăng';
  if (diffHours >= 1 && diffHours < 24) return `${diffHours} giờ trước`;
  const diffDays = Math.floor(diffHours / 24);
  if (diffDays >= 1 && diffDays <= 7) return `${diffDays} ngày trước`;
  return formatDdMmVn(getVnDateParts(dt).dateVn);
}

export function YoutubeRadarSection({
  channels,
  signals,
  isLoading,
  cityName = 'Đà Nẵng',
  initialAnalyzeUrl,
  onConsumeAnalyzeUrl,
  openAnalyzeNonce = 0,
  onPrefillBridge,
  onGoToIdeas
}: YoutubeRadarSectionProps) {
  const addChannelMutation = useAddYoutubeChannel();
  const deleteChannelMutation = useDeleteYoutubeChannel();
  const syncRssMutation = useSyncYoutubeRss();
  const analyzeVideoMutation = useAnalyzeYoutubeVideo();
  const deleteSignalMutation = useDeleteYoutubeSignal();
  const generateBridgeMutation = useGenerateContentBridge();

  const [openTool, setOpenTool] = useState<ToolPanel>(() =>
    initialAnalyzeUrl ? 'analyze' : null
  );
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
  const [brokenThumbs, setBrokenThumbs] = useState<Set<string>>(() => new Set());
  const [showAllSignals, setShowAllSignals] = useState(false);
  const [convertingSignalId, setConvertingSignalId] = useState<string | null>(null);
  const [confirmDeleteChannelId, setConfirmDeleteChannelId] = useState<string | null>(null);

  // Tool states
  const [keywordSeed, setKeywordSeed] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [searchingSuggest, setSearchingSuggest] = useState(false);

  const [videoUrl, setVideoUrl] = useState(initialAnalyzeUrl ?? '');
  const [videoTitle, setVideoTitle] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState(12);
  const analyzeUrlInputRef = useRef<HTMLInputElement | null>(null);

  const [newChannelId, setNewChannelId] = useState('');
  const [newChannelTitle, setNewChannelTitle] = useState('');

  useEffect(() => {
    if (!confirmDeleteChannelId) return;
    const timer = window.setTimeout(() => setConfirmDeleteChannelId(null), 4500);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteChannelId]);

  useEffect(() => {
    if (initialAnalyzeUrl) {
      setVideoUrl(initialAnalyzeUrl);
      setOpenTool('analyze');
      onConsumeAnalyzeUrl?.();
      window.setTimeout(() => analyzeUrlInputRef.current?.focus(), 80);
    }
  }, [initialAnalyzeUrl, onConsumeAnalyzeUrl]);

  useEffect(() => {
    if (openAnalyzeNonce > 0) {
      setOpenTool('analyze');
      window.setTimeout(() => analyzeUrlInputRef.current?.focus(), 80);
    }
  }, [openAnalyzeNonce]);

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

  const handleTwoStepDeleteChannel = (id: string) => {
    if (confirmDeleteChannelId === id) {
      setConfirmDeleteChannelId(null);
      deleteChannelMutation.mutate(id);
    } else {
      setConfirmDeleteChannelId(id);
    }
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
        sourceSummary: summary,
        suppressDefaultToast: true
      },
      {
        onSuccess: () => {
          toast.success('Đã tạo dàn ý từ video YouTube.', {
            duration: 7000,
            action: onGoToIdeas
              ? {
                  label: 'Xem dàn ý →',
                  onClick: onGoToIdeas
                }
              : undefined
          });
        },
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
              <h2 className="font-display text-xl font-normal text-ink">Video YouTube</h2>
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
              className="min-h-10 sm:min-h-8"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>Phân tích link</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant={openTool === 'rss' ? 'default' : 'outline'}
              onClick={() => toggleTool('rss')}
              className="min-h-10 sm:min-h-8"
            >
              <Rss className="size-3.5" aria-hidden="true" />
              <span>Kênh RSS ({channels.length})</span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant={openTool === 'keywords' ? 'default' : 'outline'}
              onClick={() => toggleTool('keywords')}
              className="min-h-10 sm:min-h-8"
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
                className="min-h-10 sm:min-h-8"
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
                  ref={analyzeUrlInputRef}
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
                  <Select
                    id="yt-video-minutes"
                    value={estimatedMinutes}
                    onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                  >
                    <option value={3}>Ngắn (&lt;5p)</option>
                    <option value={12}>Dài (≥5p)</option>
                  </Select>
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={analyzeVideoMutation.isPending || !videoUrl.trim()}
                  className="min-h-10 sm:min-h-9"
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
              <form onSubmit={handleAddChannel} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-5 space-y-1 min-w-0">
                  <Label htmlFor="yt-channel-id" className="text-xs">
                    Channel ID (UC…)
                  </Label>
                  <Input
                    id="yt-channel-id"
                    value={newChannelId}
                    onChange={(e) => setNewChannelId(e.target.value)}
                    placeholder="UCxxxxxxxxxxxxxxxxxxxxxx"
                    className="font-mono text-xs bg-surface"
                  />
                </div>
                <div className="sm:col-span-5 space-y-1 min-w-0">
                  <Label htmlFor="yt-channel-title" className="text-xs">
                    Tên kênh
                  </Label>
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
                    className="w-full min-h-10 sm:min-h-9"
                  >
                    {addChannelMutation.isPending ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <span>Thêm</span>
                    )}
                  </Button>
                </div>
              </form>

              <p className="flex items-start gap-1.5 text-xs text-ink-muted leading-relaxed">
                <Info className="size-3.5 text-accent shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Mẹo lấy Channel ID: mở trang kênh YouTube → bấm{' '}
                  <strong className="text-ink-secondary">Xem thêm</strong> →{' '}
                  <strong className="text-ink-secondary">Chia sẻ kênh</strong> →{' '}
                  <strong className="text-ink-secondary">Sao chép mã kênh</strong> (bắt đầu bằng{' '}
                  <code className="font-mono text-ink">UC…</code>).
                </span>
              </p>

              {channels.length > 0 ? (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {channels.map((ch) => {
                    const confirming = confirmDeleteChannelId === ch.id;
                    return (
                      <span
                        key={ch.id}
                        className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface pl-3 pr-1 py-1 text-xs text-ink max-w-full"
                      >
                        <span className="truncate">{ch.channelTitle}</span>
                        <button
                          type="button"
                          aria-label={
                            confirming
                              ? `Xác nhận xoá kênh ${ch.channelTitle}`
                              : `Xoá kênh ${ch.channelTitle}`
                          }
                          disabled={deleteChannelMutation.isPending}
                          onClick={() => handleTwoStepDeleteChannel(ch.id)}
                          className={cn(
                            'rounded-full inline-flex items-center justify-center gap-1 transition-colors cursor-pointer shrink-0',
                            confirming
                              ? 'min-h-9 sm:min-h-6 px-2 bg-status-danger-soft text-status-danger-fg border border-status-danger/35 text-xs font-medium'
                              : 'min-h-10 min-w-10 sm:min-h-6 sm:min-w-6 text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft'
                          )}
                        >
                          <Trash2 className="size-3" aria-hidden="true" />
                          {confirming && <span>Xoá thật?</span>}
                        </button>
                      </span>
                    );
                  })}
                </div>
              ) : (
                <p className="text-xs text-ink-muted">
                  Chưa có kênh RSS nào ({channels.length}/20).
                </p>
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
                  className="min-h-10 sm:min-h-9 shrink-0"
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
                      className="inline-flex min-h-10 sm:min-h-8 items-center gap-1 rounded-full border border-border bg-surface hover:border-accent hover:bg-accent-soft hover:text-accent-soft-fg px-3 py-1 text-xs text-ink transition-colors duration-120 cursor-pointer text-left max-w-full"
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
            <div className="space-y-3">
              <Skeleton className="h-28 w-full rounded-lg" />
              <Skeleton className="h-28 w-full rounded-lg" />
            </div>
          ) : signals.length === 0 ? (
            <EmptyState
              compact
              icon={<Video className="size-5" />}
              title="Chưa có video theo dõi nào"
              description="Bấm Phân tích link YouTube hoặc thêm kênh RSS để lấy câu hỏi và hook mở bài."
              action={
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setOpenTool('analyze')}
                  className="min-h-10 sm:min-h-8"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  <span>Phân tích link đầu tiên</span>
                </Button>
              }
            />
          ) : (
            <div className="space-y-3">
              {visibleSignals.map((sig) => {
                const safeUrl = sanitizeHttpUrl(sig.videoUrl);
                const isConverting =
                  convertingSignalId === sig.id && generateBridgeMutation.isPending;
                const isOpen = expandedIds.has(sig.id);
                const hasDetails = Boolean(sig.painQuestion || sig.hookAnalysis);
                const showThumb = Boolean(sig.videoId) && !brokenThumbs.has(sig.id);
                const publishedLabel = formatPublishedLabel(sig.publishedAt);

                return (
                  <article
                    key={sig.id}
                    className="rounded-xl border border-border bg-surface-2/45 overflow-hidden min-w-0"
                  >
                    <div className="p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-start gap-3">
                      {/* 16:9 YouTube Thumbnail */}
                      <div className="relative aspect-video w-full sm:w-40 shrink-0 rounded-[var(--radius-md)] border border-border bg-surface-2 overflow-hidden">
                        {showThumb ? (
                          <img
                            src={`https://i.ytimg.com/vi/${sig.videoId}/mqdefault.jpg`}
                            alt={`Ảnh bìa video ${sig.videoTitle}`}
                            loading="lazy"
                            referrerPolicy="no-referrer"
                            onError={() =>
                              setBrokenThumbs((prev) => new Set(prev).add(sig.id))
                            }
                            className="size-full object-cover"
                          />
                        ) : (
                          <div
                            aria-hidden="true"
                            className="size-full flex items-center justify-center text-ink-muted"
                          >
                            <Video className="size-6" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1 flex flex-col justify-between gap-2.5">
                        <div className="min-w-0 space-y-1">
                          {safeUrl ? (
                            <a
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-sm font-semibold text-ink hover:text-accent hover:underline leading-snug inline-flex items-start gap-1 break-words"
                            >
                              <span className="line-clamp-2">{sig.videoTitle}</span>
                              <ArrowUpRight
                                className="size-3.5 shrink-0 mt-0.5 text-ink-muted"
                                aria-hidden="true"
                              />
                            </a>
                          ) : (
                            <p className="text-sm font-semibold text-ink leading-snug line-clamp-2 break-words">
                              {sig.videoTitle}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-ink-muted">
                            <span className="truncate max-w-[200px]">{sig.channelTitle}</span>
                            {publishedLabel && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums">
                                  <Clock className="size-3" aria-hidden="true" />
                                  <span>{publishedLabel}</span>
                                </span>
                              </>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              disabled={isConverting}
                              onClick={() => handleQuickTurnSignalToIdea(sig)}
                              className="min-h-10 sm:min-h-8 bg-surface px-2.5"
                            >
                              {isConverting ? (
                                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                              ) : (
                                <Plus className="size-3" aria-hidden="true" />
                              )}
                              <span>Tạo dàn ý</span>
                            </Button>

                            {hasDetails && (
                              <Button
                                type="button"
                                size="xs"
                                variant="ghost"
                                onClick={() => toggleExpand(sig.id)}
                                aria-expanded={isOpen}
                                className="min-h-10 sm:min-h-8 text-ink-secondary"
                              >
                                <span>{isOpen ? 'Thu gọn' : 'Chi tiết hook'}</span>
                                <ChevronDown
                                  className={cn(
                                    'size-3.5 transition-transform duration-180',
                                    isOpen && 'rotate-180'
                                  )}
                                  aria-hidden="true"
                                />
                              </Button>
                            )}
                          </div>
                          <Button
                            type="button"
                            size="icon-xs"
                            variant="ghost"
                            disabled={deleteSignalMutation.isPending}
                            onClick={() => deleteSignalMutation.mutate(sig.id)}
                            aria-label={`Xoá video ${sig.videoTitle}`}
                            title="Xoá video"
                            className="text-ink-muted hover:text-status-danger-fg"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </Button>
                        </div>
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
                            className="min-h-9 sm:min-h-7"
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
                  className="w-full min-h-10 sm:min-h-8"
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
