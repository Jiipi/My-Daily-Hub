import React, { useCallback, useEffect, useState } from 'react';
import {
  Sparkles,
  Copy,
  Check,
  Search,
  Video,
  RefreshCw,
  Plus,
  Trash2,
  ThumbsUp,
  ThumbsDown
} from 'lucide-react';
import type {
  ContentBridgeIdea,
  YoutubeChannelItem,
  YoutubePainSignal
} from '../../shared/types';
import { api } from '../lib/api';
import {
  fetchYoutubeSearchSuggestionsVi,
  formatIdeaForGeminiNotebook
} from '../lib/youtube-suggest';

interface ContentStudioPanelProps {
  onToast: (msg: string) => void;
  onActionError: (err: unknown, fallback: string) => void;
  onRefreshBriefing: () => void;
}

export function ContentStudioPanel({
  onToast,
  onActionError,
  onRefreshBriefing
}: ContentStudioPanelProps) {
  const [channels, setChannels] = useState<YoutubeChannelItem[]>([]);
  const [signals, setSignals] = useState<YoutubePainSignal[]>([]);
  const [ideas, setIdeas] = useState<ContentBridgeIdea[]>([]);
  const [loading, setLoading] = useState(false);

  // Bridge generator state
  const [bridgeInput, setBridgeInput] = useState('');
  const [generatingBridge, setGeneratingBridge] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  // YouTube Video Analyzer state
  const [videoUrl, setVideoUrl] = useState('');
  const [videoTitle, setVideoTitle] = useState('');
  const [estimatedMinutes, setEstimatedMinutes] = useState(12);
  const [analyzingVideo, setAnalyzingVideo] = useState(false);

  // YouTube Channel + Autocomplete state
  const [newChannelId, setNewChannelId] = useState('');
  const [newChannelTitle, setNewChannelTitle] = useState('');
  const [syncingRss, setSyncingRss] = useState(false);
  const [keywordSeed, setKeywordSeed] = useState('');
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [searchingSuggest, setSearchingSuggest] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getContentOverview();
      setChannels(res.channels);
      setSignals(res.signals);
      setIdeas(res.ideas);
    } catch (err) {
      onActionError(err, 'Không thể tải dữ liệu Nội dung');
    } finally {
      setLoading(false);
    }
  }, [onActionError]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSeedDemo = async () => {
    try {
      await api.seedContentDemo();
      onToast('Đã nạp kênh mẫu, tín hiệu nỗi đau khán giả & ý tưởng mẫu!');
      await loadData();
      onRefreshBriefing();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi nạp dữ liệu mẫu');
    }
  };

  const handleGenerateBridge = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bridgeInput.trim()) return;
    setGeneratingBridge(true);
    try {
      await api.generateContentBridge({
        sourceType: 'custom',
        sourceSummary: bridgeInput.trim()
      });
      setBridgeInput('');
      onToast('Đã sinh 3 góc mở bài 3 giây & dàn ý 3 ý chính!');
      await loadData();
      onRefreshBriefing();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể sinh dàn ý');
    } finally {
      setGeneratingBridge(false);
    }
  };

  const handleCopyIdea = async (idea: ContentBridgeIdea) => {
    const md = formatIdeaForGeminiNotebook(idea);
    try {
      await navigator.clipboard.writeText(md);
      await api.markIdeaCopiedToStudio(idea.id);
      setCopiedId(idea.id);
      onToast('Đã sao chép dàn ý! Dán thẳng vào Gemini Notebook hoặc Google Flow để sản xuất.');
      setTimeout(() => setCopiedId((c) => (c === idea.id ? null : c)), 2500);
      await loadData();
    } catch (err) {
      onActionError(err, 'Không thể truy cập bộ nhớ tạm của trình duyệt');
    }
  };

  const handleAnalyzeVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!videoUrl.trim()) return;
    setAnalyzingVideo(true);
    try {
      await api.analyzeYoutubeVideo({
        videoUrl: videoUrl.trim(),
        videoTitle: videoTitle.trim(),
        estimatedMinutes
      });
      setVideoUrl('');
      setVideoTitle('');
      onToast('Đã phân tích cấu trúc Hook & giữ chân khán giả!');
      await loadData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Đường dẫn YouTube chưa hợp lệ');
    } finally {
      setAnalyzingVideo(false);
    }
  };

  const handleSyncRss = async () => {
    setSyncingRss(true);
    try {
      const res = await api.syncYoutubeRss();
      onToast(`Đã quét RSS 0 quota (${res.syncedVideos} video mới)!`);
      await loadData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Lỗi đồng bộ RSS');
    } finally {
      setSyncingRss(false);
    }
  };

  const handleAddChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChannelId.trim() || !newChannelTitle.trim()) return;
    try {
      await api.addYoutubeChannel({
        channelId: newChannelId.trim(),
        channelTitle: newChannelTitle.trim()
      });
      setNewChannelId('');
      setNewChannelTitle('');
      onToast('Đã thêm kênh YouTube vào radar RSS!');
      await loadData();
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'Không thể thêm kênh');
    }
  };

  const handleSearchSuggest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!keywordSeed.trim()) return;
    setSearchingSuggest(true);
    try {
      const list = await fetchYoutubeSearchSuggestionsVi(keywordSeed.trim());
      setSuggestions(list);
    } finally {
      setSearchingSuggest(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
      {/* Cột Trái (7/12): Cầu Nối Đời Sống -> Nội Dung */}
      <section className="lg:col-span-7 space-y-4">
        <div className="bg-white rounded-3xl border border-stone-200 p-5 space-y-4">
          <div className="flex items-start justify-between gap-2 flex-wrap">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Cầu Nối Đời Sống → Nội Dung (Document, Don’t Create)
              </h2>
              <p className="text-xs text-slate-500">
                Biến trải nghiệm thật hôm nay thành 3 câu Hook 3 giây đầu + dàn ý đẩy sang Gemini Notebook / Google Flow
              </p>
            </div>
            {ideas.length === 0 && signals.length === 0 && (
              <button
                type="button"
                onClick={handleSeedDemo}
                className="px-3 py-2 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center gap-1.5 hover:bg-amber-300 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" /> Nạp dữ liệu mẫu Sáng tạo
              </button>
            )}
          </div>

          <form onSubmit={handleGenerateBridge} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              maxLength={400}
              value={bridgeInput}
              onChange={(e) => setBridgeInput(e.target.value)}
              placeholder="Ghi 1 khoảnh khắc/bài học thật hôm nay (VD: Lý do mình bỏ 3 app ghi chú để chỉ giữ 3 MITs mỗi sáng)..."
              className="flex-1 rounded-2xl border border-stone-300 bg-stone-50 px-3.5 py-2.5 text-xs focus:bg-white focus:border-slate-900 focus:outline-none"
            />
            <button
              type="submit"
              disabled={generatingBridge || !bridgeInput.trim()}
              className="px-4 py-2.5 rounded-2xl bg-slate-900 text-white text-xs font-semibold shrink-0 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              {generatingBridge ? 'Đang rút Hook...' : '✨ Sinh 3 Hook & Dàn Ý'}
            </button>
          </form>

          {loading ? (
            <p className="text-xs text-slate-400 py-4 text-center">Đang tải kho ý tưởng...</p>
          ) : ideas.length === 0 ? (
            <p className="text-xs text-slate-500 bg-stone-50 rounded-2xl p-4 border border-stone-200/70">
              Chưa có thẻ ý tưởng nào. Bạn có thể nhập ở ô trên, hoặc bấm nút <strong>✨ Tạo góc Video</strong> ngay trên bất kỳ Set đồ / MIT nào ở màn hình Bản tin Sáng!
            </p>
          ) : (
            <div className="space-y-3">
              {ideas.map((idea) => (
                <div
                  key={idea.id}
                  className="rounded-2xl border border-stone-200 p-4 space-y-3 bg-stone-50/40"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md bg-amber-100 text-amber-900">
                        {idea.pillar}
                      </span>
                      <p className="text-xs font-bold text-slate-900 mt-1.5">
                        Chất liệu gốc: {idea.sourceSummary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyIdea(idea)}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 shrink-0 hover:bg-slate-800 cursor-pointer"
                    >
                      {copiedId === idea.id ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" /> Đã chép
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" /> Đẩy sang Gemini Notebook
                        </>
                      )}
                    </button>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-[11px] font-bold text-slate-600">
                      3 Góc Mở Bài 3 Giây Đầu (Hook):
                    </p>
                    {idea.hooks3s.map((h, i) => (
                      <div
                        key={i}
                        className="text-xs text-slate-800 bg-white rounded-xl border border-stone-200/80 px-3 py-2"
                      >
                        <strong>#{i + 1}:</strong> {h}
                      </div>
                    ))}
                  </div>

                  <div className="space-y-1">
                    <p className="text-[11px] font-bold text-slate-600">Dàn ý 3 nhịp chính:</p>
                    <ul className="list-disc list-inside text-xs text-slate-600 space-y-1">
                      {idea.outline3Points.map((pt, i) => (
                        <li key={i}>{pt}</li>
                      ))}
                    </ul>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] text-slate-400">
                      {idea.status === 'copied_to_studio'
                        ? '✓ Đã sao chép sang công cụ sản xuất'
                        : idea.dateVn}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.sendFeedback({
                              domain: 'content',
                              targetRefId: idea.id,
                              vote: 1,
                              reasonTag: 'used_now'
                            });
                            onToast('Đã ghi nhận kiểu Hook hợp giọng điệu của bạn!');
                          } catch (err) {
                            onActionError(err, 'Không thể gửi phản hồi');
                          }
                        }}
                        className="p-1.5 rounded-lg border border-stone-200 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                      >
                        <ThumbsUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await api.sendFeedback({
                              domain: 'content',
                              targetRefId: idea.id,
                              vote: -1,
                              reasonTag: 'wrong_style'
                            });
                            onToast('Đã ghi nhận để tránh lối mở bài này lần sau.');
                          } catch (err) {
                            onActionError(err, 'Không thể gửi phản hồi');
                          }
                        }}
                        className="p-1.5 rounded-lg border border-stone-200 text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                      >
                        <ThumbsDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Cột Phải (5/12): Khai Thác Nỗi Đau & Phân Tích Video YouTube Agentic */}
      <section className="lg:col-span-5 space-y-4">
        {/* Quét Cụm Từ Tìm Kiếm Thật YouTube VN */}
        <div className="bg-white rounded-3xl border border-stone-200 p-5 space-y-3">
          <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
            <Search className="w-4 h-4 text-slate-700" /> Quét Từ Khóa Khán Giả Tìm Thật (YouTube VN)
          </h3>
          <form onSubmit={handleSearchSuggest} className="flex gap-2">
            <input
              type="text"
              value={keywordSeed}
              onChange={(e) => setKeywordSeed(e.target.value)}
              placeholder="Nhập chủ đề (VD: máy hút ẩm đà nẵng, bàn phím cơ)..."
              className="flex-1 rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={searchingSuggest || !keywordSeed.trim()}
              className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
            >
              Quét
            </button>
          </form>
          {suggestions.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {suggestions.map((sug, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setBridgeInput(`Giải đáp câu hỏi tìm kiếm thật: "${sug}"`)}
                  className="text-[11px] px-2.5 py-1 rounded-full bg-stone-100 hover:bg-amber-100 text-slate-800 border border-stone-200 cursor-pointer transition"
                >
                  + {sug}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Phân tích Video YouTube Công Khai (Agentic Mode) */}
        <div className="bg-white rounded-3xl border border-stone-200 p-5 space-y-3.5">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Video className="w-4 h-4 text-rose-600" /> Mổ Xẻ Hook Video YouTube (Agentic Mode)
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Tự bật `mediaProcessing: AGENTIC` tiết kiệm 88% token cho video dài &ge; 5 phút
            </p>
          </div>

          <form onSubmit={handleAnalyzeVideo} className="space-y-2.5 text-xs">
            <input
              type="url"
              value={videoUrl}
              onChange={(e) => setVideoUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2"
            />
            <div className="grid grid-cols-3 gap-2">
              <input
                type="text"
                value={videoTitle}
                onChange={(e) => setVideoTitle(e.target.value)}
                placeholder="Tiêu đề gợi nhớ (tùy chọn)"
                className="col-span-2 rounded-xl border border-stone-300 bg-stone-50 px-3 py-2"
              />
              <select
                value={estimatedMinutes}
                onChange={(e) => setEstimatedMinutes(Number(e.target.value))}
                className="rounded-xl border border-stone-300 bg-stone-50 px-2 py-2"
              >
                <option value={3}>Ngắn (&lt;5p)</option>
                <option value={12}>Dài (&ge;5p Agentic)</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={analyzingVideo || !videoUrl.trim()}
              className="w-full py-2.5 rounded-xl bg-slate-900 text-white font-semibold cursor-pointer disabled:opacity-50"
            >
              {analyzingVideo ? 'Đang phân tích cấu trúc mở bài...' : 'Phân Tích Cấu Trúc Hook & Nỗi Đau'}
            </button>
          </form>

          {/* Radar Kênh Mẫu RSS */}
          <div className="pt-3 border-t border-stone-100 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-slate-700">
                Kênh Mẫu RSS ({channels.length}/20 · 0 Quota)
              </span>
              <button
                type="button"
                disabled={syncingRss || channels.length === 0}
                onClick={handleSyncRss}
                className="text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 underline cursor-pointer disabled:opacity-40"
              >
                <RefreshCw className={`w-3 h-3 ${syncingRss ? 'animate-spin' : ''}`} /> Quét RSS
              </button>
            </div>

            <form onSubmit={handleAddChannel} className="flex gap-1.5 text-xs">
              <input
                type="text"
                value={newChannelId}
                onChange={(e) => setNewChannelId(e.target.value)}
                placeholder="Channel ID (UC...)"
                className="w-32 rounded-xl border border-stone-300 bg-stone-50 px-2.5 py-1.5"
              />
              <input
                type="text"
                value={newChannelTitle}
                onChange={(e) => setNewChannelTitle(e.target.value)}
                placeholder="Tên kênh mẫu..."
                className="flex-1 rounded-xl border border-stone-300 bg-stone-50 px-2.5 py-1.5"
              />
              <button
                type="submit"
                className="px-2.5 py-1.5 rounded-xl bg-stone-200 hover:bg-stone-300 text-slate-900 font-bold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
              </button>
            </form>

            {channels.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {channels.map((ch) => (
                  <span
                    key={ch.id}
                    className="inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-full bg-stone-100 border border-stone-200 text-slate-700"
                  >
                    {ch.channelTitle}
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await api.deleteYoutubeChannel(ch.id);
                          await loadData();
                        } catch (err) {
                          onActionError(err, 'Không thể xóa kênh');
                        }
                      }}
                      className="text-slate-400 hover:text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Tín hiệu Nỗi đau & Phân tích đã lưu */}
          {signals.length > 0 && (
            <div className="pt-2 space-y-2.5">
              {signals.slice(0, 6).map((sig) => (
                <div
                  key={sig.id}
                  className="rounded-2xl bg-stone-50 border border-stone-200/80 p-3 space-y-1.5 text-xs"
                >
                  <div className="flex items-start justify-between gap-2">
                    <a
                      href={sig.videoUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="font-bold text-slate-900 hover:underline leading-snug"
                    >
                      {sig.videoTitle}
                    </a>
                    <span className="text-[10px] text-slate-500 shrink-0">{sig.channelTitle}</span>
                  </div>

                  {sig.painQuestion && (
                    <p className="text-[11px] text-amber-950 bg-amber-50 border border-amber-200/70 rounded-xl px-2.5 py-1.5">
                      {sig.painQuestion}
                    </p>
                  )}

                  {sig.hookAnalysis && (
                    <div className="text-[11px] text-slate-700 space-y-1 pt-1 border-t border-stone-200/70">
                      <p>
                        <strong>Hook 3s:</strong> {sig.hookAnalysis.openingHook3s}
                      </p>
                      <p>
                        <strong>Góc làm lại tại Đà Nẵng:</strong>{' '}
                        {sig.hookAnalysis.personalAdaptationAngle}
                      </p>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() =>
                      setBridgeInput(
                        `Trả lời nỗi đau khán giả từ "${sig.videoTitle}": ${sig.painQuestion ?? ''}`.slice(
                          0,
                          380
                        )
                      )
                    }
                    className="text-[11px] font-semibold text-slate-800 underline cursor-pointer"
                  >
                    → Đưa vào Cầu nối sinh dàn ý riêng
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
