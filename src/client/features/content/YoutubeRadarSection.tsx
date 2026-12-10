import React, { useState } from 'react';
import {
  ArrowUpRight,
  Loader2,
  Plus,
  RefreshCw,
  Rss,
  Search,
  Sparkles,
  Trash2,
  Video
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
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
  aiLive?: boolean;
  cityName?: string;
  onPrefillBridge: (text: string) => void;
}

const SELECT_CLS =
  'h-9 w-full min-w-0 rounded-md border border-input bg-surface px-2.5 text-sm text-ink transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

export function YoutubeRadarSection({
  channels,
  signals,
  isLoading,
  aiLive,
  cityName = 'Đà Nẵng',
  onPrefillBridge
}: YoutubeRadarSectionProps) {
  const addChannelMutation = useAddYoutubeChannel();
  const deleteChannelMutation = useDeleteYoutubeChannel();
  const syncRssMutation = useSyncYoutubeRss();
  const analyzeVideoMutation = useAnalyzeYoutubeVideo();
  const generateBridgeMutation = useGenerateContentBridge();

  // YouTube Suggest (client-side VN autocomplete)
  const [keywordSeed, setKeywordSeed] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [suggestIsFallback, setSuggestIsFallback] = useState(false);
  const [searchingSuggest, setSearchingSuggest] = useState(false);

  // Public Video URL Analyzer
  const [videoUrl, setVideoUrl] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState(12);

  // RSS Channel Form
  const [newChannelId, setNewChannelId] = useState('');
  const [newChannelTitle, setNewChannelTitle] = useState('');
  const [showAllSignals, setShowAllSignals] = useState(false);
  const [convertingSignalId, setConvertingSignalId] = useState<string | null>(null);

  const handleSearchSuggest = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = keywordSeed.trim();
    if (!clean) return;
    setSearchingSuggest(true);
    try {
      const res = await fetchYoutubeSearchSuggestionsVi(clean);
      setSuggestions(res.items);
      setSuggestIsFallback(res.isFallback);
    } catch {
      toast.error('Không thể quét gợi ý từ khóa YouTube.');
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
        }
      }
    );
  };

  const handleAddChannel = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelId.trim() || !newChannelTitle.trim()) {
      toast.error('Vui lòng nhập đủ Channel ID (UC...) và tên kênh.');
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
        ? `Trả lời nỗi đau khán giả từ "${sig.videoTitle}": ${sig.painQuestion}`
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

  const visibleSignals = showAllSignals ? signals : signals.slice(0, 6);

  return (
    <section aria-label="Khai thác tín hiệu YouTube" className="min-w-0 space-y-4">
      {/* 1. YouTube Search Autocomplete (VN) */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 flex-wrap">
            <Search className="size-4 text-accent shrink-0" aria-hidden="true" />
            <h2 className="text-base font-semibold text-ink">
              Gợi ý từ khoá YouTube Việt Nam
            </h2>
            {suggestions.length > 0 && (
              <Badge
                variant="outline"
                className={
                  suggestIsFallback
                    ? 'text-[10px] text-status-warning-fg bg-status-warning-soft border-status-warning/30'
                    : 'text-[10px] text-status-success-fg bg-status-success-soft border-status-success/30'
                }
              >
                {suggestIsFallback ? 'Gợi ý ước đoán' : 'Tìm kiếm thực tế'}
              </Badge>
            )}
          </CardTitle>
          <CardDescription>
            Quét gợi ý tìm kiếm tiếng Việt từ trình duyệt để tìm chủ đề khán giả quan tâm.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <form onSubmit={(e) => void handleSearchSuggest(e)} className="flex items-end gap-2">
            <div className="flex-1 min-w-0 space-y-1.5">
              <Label htmlFor="yt-suggest-keyword">Chủ đề muốn quét</Label>
              <Input
                id="yt-suggest-keyword"
                value={keywordSeed}
                onChange={(e) => setKeywordSeed(e.target.value)}
                placeholder={`VD: máy hút ẩm ${cityName.toLowerCase()}, bàn phím cơ…`}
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
                'Quét'
              )}
            </Button>
          </form>

          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {suggestions.map((sug, idx) => (
                <button
                  key={`${sug}-${idx}`}
                  type="button"
                  onClick={() => {
                    onPrefillBridge(`Giải đáp câu hỏi tìm kiếm thật: "${sug}"`);
                    toast.success('Đã đưa từ khóa sang ô Cầu nối.');
                  }}
                  className="inline-flex items-center gap-1 rounded-full border border-border bg-surface-2 hover:border-accent hover:bg-accent-soft hover:text-accent-soft-fg px-2.5 py-1 text-xs text-ink transition-colors duration-120 cursor-pointer text-left max-w-full"
                >
                  <Plus className="size-3 shrink-0" aria-hidden="true" />
                  <span className="truncate">{sug}</span>
                </button>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* 2. YouTube Video Analyzer + RSS */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Video className="size-4 text-accent shrink-0" aria-hidden="true" />
            <h2 className="text-base font-semibold text-ink">
              Theo dõi kênh YouTube &amp; Phân tích mở bài
            </h2>
          </CardTitle>
          <CardDescription>
            Theo dõi video mới từ các kênh mẫu và phân tích cấu trúc mở bài 3 giây đầu.
          </CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          {/* Analyze public video URL */}
          <form onSubmit={handleAnalyzeVideo} className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="yt-video-url">Đường dẫn video YouTube công khai</Label>
              <Input
                id="yt-video-url"
                type="url"
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
                placeholder="https://www.youtube.com/watch?v=..."
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
              <div className="sm:col-span-7 space-y-1.5 min-w-0">
                <Label htmlFor="yt-video-title">Tiêu đề gợi nhớ (tùy chọn)</Label>
                <Input
                  id="yt-video-title"
                  value={videoTitle}
                  onChange={(e) => setVideoTitle(e.target.value)}
                  maxLength={200}
                  placeholder="Nhập tiêu đề nếu muốn ghi rõ…"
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
                  <option value={12}>Dài (≥5p · phân tích sâu)</option>
                </select>
              </div>
            </div>

            <Button
              type="submit"
              disabled={analyzeVideoMutation.isPending || !videoUrl.trim()}
              className="w-full h-9"
            >
              {analyzeVideoMutation.isPending ? (
                <>
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  <span>Đang phân tích cấu trúc mở bài…</span>
                </>
              ) : (
                <span>Phân tích cấu trúc mở bài &amp; nỗi đau</span>
              )}
            </Button>
          </form>

          <Separator />

          {/* RSS Channels Radar */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 min-w-0">
                <Rss className="size-4 text-ink-muted shrink-0" aria-hidden="true" />
                <h3 className="text-sm font-semibold text-ink">
                  Kênh mẫu RSS
                </h3>
                <Badge variant="outline" className="font-mono tabular-nums text-[11px]">
                  {channels.length}/20 · 0 Quota
                </Badge>
              </div>

              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={syncRssMutation.isPending || channels.length === 0}
                onClick={() => syncRssMutation.mutate()}
              >
                <RefreshCw
                  className={`size-3.5 ${syncRssMutation.isPending ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>Quét RSS</span>
              </Button>
            </div>

            <form onSubmit={handleAddChannel} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
              <div className="sm:col-span-5 space-y-1 min-w-0">
                <Label htmlFor="yt-channel-id" className="text-xs text-ink-secondary">
                  Channel ID (UC…)
                </Label>
                <Input
                  id="yt-channel-id"
                  value={newChannelId}
                  onChange={(e) => setNewChannelId(e.target.value)}
                  placeholder="UCxxxxxxxxxxxxxxxxxxxxxx"
                  className="font-mono text-xs"
                />
              </div>
              <div className="sm:col-span-5 space-y-1 min-w-0">
                <Label htmlFor="yt-channel-title" className="text-xs text-ink-secondary">
                  Tên kênh
                </Label>
                <Input
                  id="yt-channel-title"
                  value={newChannelTitle}
                  onChange={(e) => setNewChannelTitle(e.target.value)}
                  placeholder="Tên kênh theo dõi…"
                />
              </div>
              <div className="sm:col-span-2 flex items-end">
                <Button
                  type="submit"
                  variant="secondary"
                  disabled={
                    addChannelMutation.isPending ||
                    !newChannelId.trim() ||
                    !newChannelTitle.trim() ||
                    channels.length >= 20
                  }
                  aria-label="Thêm kênh YouTube vào radar RSS"
                  className="w-full h-9"
                >
                  {addChannelMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <>
                      <Plus className="size-4" aria-hidden="true" />
                      <span className="sm:sr-only">Thêm kênh</span>
                    </>
                  )}
                </Button>
              </div>
            </form>

            {channels.length > 0 ? (
              <div className="flex flex-wrap gap-1.5">
                {channels.map((ch) => (
                  <span
                    key={ch.id}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface-2 pl-2.5 pr-1 py-1 text-xs text-ink max-w-full"
                  >
                    <span className="truncate">{ch.channelTitle}</span>
                    <button
                      type="button"
                      aria-label={`Xoá kênh ${ch.channelTitle}`}
                      disabled={deleteChannelMutation.isPending}
                      onClick={() => deleteChannelMutation.mutate(ch.id)}
                      className="size-5 rounded-full inline-flex items-center justify-center text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft transition-colors cursor-pointer shrink-0"
                    >
                      <Trash2 className="size-3" aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-xs text-ink-muted">
                Chưa có kênh RSS nào. Thêm Channel ID (bắt đầu bằng UC…) hoặc nạp dữ liệu mẫu.
              </p>
            )}
          </div>

          <Separator />

          {/* Signals & Opening Breakdown */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-ink">
                Tín hiệu nỗi đau &amp; phân tích mở bài
              </h3>
              <span className="text-xs font-mono tabular-nums text-ink-muted">
                {signals.length} tín hiệu
              </span>
            </div>

            {isLoading ? (
              <div className="space-y-2.5">
                <Skeleton className="h-24 w-full rounded-lg" />
                <Skeleton className="h-24 w-full rounded-lg" />
              </div>
            ) : signals.length === 0 ? (
              <p className="text-xs text-ink-muted rounded-[var(--radius-md)] border border-dashed border-border bg-surface-2/50 p-4 text-center">
                Chưa có tín hiệu video nào. Dán link video công khai ở trên hoặc bấm Quét RSS để khai thác.
              </p>
            ) : (
              <div className="space-y-3">
                {visibleSignals.map((sig) => {
                  const safeUrl = sanitizeHttpUrl(sig.videoUrl);
                  const isConverting = convertingSignalId === sig.id && generateBridgeMutation.isPending;

                  return (
                    <article
                      key={sig.id}
                      className="rounded-[var(--radius-lg)] border border-border bg-bg p-3.5 space-y-2.5 min-w-0"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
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
                          <p className="text-xs text-ink-muted truncate">
                            {sig.channelTitle}
                          </p>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          {sig.hookAnalysis && (sig.hookAnalysis.isSample || aiLive === false) && (
                            <Badge
                              variant="outline"
                              className="text-[10px] text-status-warning-fg bg-status-warning-soft border-status-warning/30"
                            >
                              Mẫu · chưa có AI
                            </Badge>
                          )}
                          {sig.hookAnalysis?.usedAgenticMode && !sig.hookAnalysis.isSample && aiLive === true && (
                            <Badge variant="outline" className="text-[10px] font-mono shrink-0">
                              Phân tích sâu
                            </Badge>
                          )}
                        </div>
                      </div>

                      {sig.painQuestion && (
                        <div className="rounded-[var(--radius-md)] border border-status-warning/30 bg-status-warning-soft px-3 py-2 text-xs text-status-warning-fg leading-relaxed break-words">
                          <span className="font-semibold">Nỗi đau khán giả: </span>
                          {sig.painQuestion}
                        </div>
                      )}

                      {sig.hookAnalysis && (
                        <div className="rounded-[var(--radius-md)] border border-border bg-surface p-3 space-y-2 text-xs text-ink-secondary leading-relaxed">
                          <p className="break-words">
                            <strong className="text-ink">Mở bài 3s: </strong>
                            {sig.hookAnalysis.openingHook3s}
                          </p>
                          {sig.hookAnalysis.retentionStructure.length > 0 && (
                            <div className="space-y-1">
                              <p className="font-semibold text-ink">Nhịp giữ chân:</p>
                              <ul className="list-disc pl-4 space-y-0.5">
                                {sig.hookAnalysis.retentionStructure.map((step, i) => (
                                  <li key={i} className="break-words">
                                    {step}
                                  </li>
                                ))}
                              </ul>
                            </div>
                          )}
                          <p className="break-words">
                            <strong className="text-ink">Góc làm lại tại {cityName}: </strong>
                            {sig.hookAnalysis.personalAdaptationAngle}
                          </p>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <Button
                          type="button"
                          size="xs"
                          disabled={isConverting}
                          onClick={() => handleQuickTurnSignalToIdea(sig)}
                        >
                          {isConverting ? (
                            <>
                              <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                              <span>Đang sinh dàn ý…</span>
                            </>
                          ) : (
                            <>
                              <Sparkles className="size-3" aria-hidden="true" />
                              <span>1-chạm tạo dàn ý Cầu nối</span>
                            </>
                          )}
                        </Button>

                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            onPrefillBridge(
                              `Trả lời nỗi đau khán giả từ "${sig.videoTitle}": ${sig.painQuestion ?? ''}`.slice(
                                0,
                                380
                              )
                            );
                          }}
                        >
                          Chỉnh sửa ở ô nháp
                        </Button>
                      </div>
                    </article>
                  );
                })}

                {signals.length > 6 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowAllSignals((v) => !v)}
                    className="w-full"
                  >
                    {showAllSignals
                      ? 'Thu gọn danh sách tín hiệu'
                      : `Xem thêm ${signals.length - 6} tín hiệu khác`}
                  </Button>
                )}
              </div>
            )}
          </div>
        </CardContent>
      </Card>
    </section>
  );
}
