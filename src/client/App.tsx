import React, { useCallback, useEffect, useState } from 'react';
import {
  CloudRain,
  Sun,
  Wind,
  CloudSun,
  CheckCircle2,
  Circle,
  Plus,
  Shirt,
  SlidersHorizontal,
  RefreshCw,
  LogOut,
  AlertTriangle,
  ThumbsUp,
  ThumbsDown,
  Lock,
  PauseCircle,
  PlayCircle,
  Sparkles,
  Trash2,
  Calendar,
  Copy,
  BellRing,
  LayoutGrid,
  Video,
  PiggyBank
} from 'lucide-react';
import type {
  ConditionalAlertCard,
  ContentSourceType,
  TodayBriefingResponse,
  WeatherOverridePreset
} from '../shared/types';
import { api } from './lib/api';
import { formatIdeaForGeminiNotebook } from './lib/youtube-suggest';
import { PinLockScreen } from './components/PinLockScreen';
import { ProfileDnaModal } from './components/ProfileDnaModal';
import { WardrobeDrawer } from './components/WardrobeDrawer';
import { QuickCaptureModal, type QuickCaptureTab } from './components/QuickCaptureModal';
import { ContentStudioPanel } from './components/ContentStudioPanel';
import { WealthAndRadarPanel } from './components/WealthAndRadarPanel';

type ActiveWorkspaceView = 'briefing' | 'content' | 'wealth';

function readInitialHubView(): ActiveWorkspaceView {
  const hash = window.location.hash.replace(/^#/, '').toLowerCase();
  if (hash === 'content' || hash === 'wealth') return hash;
  return 'briefing';
}

const WEATHER_PRESET_LABELS: Record<WeatherOverridePreset, string> = {
  live: 'Thời tiết Đà Nẵng Thật (Live)',
  heavy_rain_oct: 'Giả lập: Mưa Bão Tháng 10 (88% mưa)',
  extreme_heat_jun: 'Giả lập: Hè Nắng Gắt 37°C Tháng 6',
  cool_humid_dec: 'Giả lập: Se Lạnh 18°C Tháng 12',
  dry_warm_mar: 'Giả lập: Khô Vàng Đẹp Trời Tháng 3'
};

export function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [localDevHintPin, setLocalDevHintPin] = useState<string | null>(null);

  const [view, setViewState] = useState<ActiveWorkspaceView>(() => readInitialHubView());
  const setView = useCallback((next: ActiveWorkspaceView) => {
    setViewState(next);
    const targetHash = next === 'briefing' ? '' : `#${next}`;
    if (window.location.hash !== targetHash) {
      window.history.replaceState(null, '', `/hub${targetHash}`);
    }
  }, []);
  const [briefing, setBriefing] = useState<TodayBriefingResponse | null>(null);
  const [loadingBriefing, setLoadingBriefing] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [dnaOpen, setDnaOpen] = useState(false);
  const [wardrobeOpen, setWardrobeOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureTab, setCaptureTab] = useState<QuickCaptureTab>('wardrobe');
  const [captureMitSlot, setCaptureMitSlot] = useState<1 | 2 | 3>(1);
  const [sharedPayload, setSharedPayload] = useState<
    { title: string; url: string } | undefined
  >(undefined);

  const [showWipPanel, setShowWipPanel] = useState(false);
  const [showReviewPanel, setShowReviewPanel] = useState(false);

  // Weekly review inputs
  const [workedWell, setWorkedWell] = useState('');
  const [blockedBy, setBlockedBy] = useState('');
  const [changeOneThing, setChangeOneThing] = useState('');
  const [energyLevel, setEnergyLevel] = useState(4);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast((curr) => (curr === msg ? null : curr));
    }, 3400);
  }, []);

  const handleActionError = useCallback(
    (err: unknown, fallbackMsg: string) => {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        setAuthenticated(false);
        return;
      }
      showToast(err instanceof Error ? err.message : fallbackMsg);
    },
    [showToast]
  );

  const fetchBriefing = useCallback(async () => {
    setLoadingBriefing(true);
    try {
      const data = await api.getTodayBriefing();
      setBriefing(data);
      if (data.weeklyReview) {
        setWorkedWell(data.weeklyReview.workedWell);
        setBlockedBy(data.weeklyReview.blockedBy);
        setChangeOneThing(data.weeklyReview.changeOneThing);
        setEnergyLevel(data.weeklyReview.energyLevel);
      }
    } catch (err) {
      handleActionError(err, 'Lỗi tải Bản tin Sáng');
    } finally {
      setLoadingBriefing(false);
    }
  }, [handleActionError]);

  useEffect(() => {
    const onHash = () => setViewState(readInitialHubView());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    api
      .getAuthStatus()
      .then((res) => {
        setAuthenticated(res.authenticated);
        setLocalDevHintPin(res.localDevHintPin);
        setAuthChecked(true);
      })
      .catch(() => setAuthChecked(true));
  }, []);

  useEffect(() => {
    if (!authenticated) return;
    void fetchBriefing();

    // Nhận dữ liệu chia sẻ nhanh từ Android PWA Share Target (?share_title=...&share_text=...&share_url=...)
    const params = new URLSearchParams(window.location.search);
    const sTitle = params.get('share_title') || '';
    const sText = params.get('share_text') || '';
    const sUrl = params.get('share_url') || '';
    const extractedUrlMatch = (sUrl || sText).match(/https?:\/\/[^\s]+/);
    const cleanUrl = extractedUrlMatch ? extractedUrlMatch[0] : '';
    const cleanTitle = [sTitle, sText.replace(cleanUrl, '').trim()].filter(Boolean).join(' · ');

    if (cleanTitle || cleanUrl) {
      setSharedPayload({ title: cleanTitle, url: cleanUrl });
      setCaptureTab('cooling');
      setCaptureOpen(true);
      window.history.replaceState({}, '', '/hub');
    }
  }, [authenticated, fetchBriefing]);

  if (!authChecked) {
    return (
      <div className="min-h-dvh flex items-center justify-center text-sm text-slate-500">
        Đang khởi động My Daily Hub...
      </div>
    );
  }

  if (!authenticated) {
    return (
      <PinLockScreen
        localDevHintPin={localDevHintPin}
        onUnlocked={() => {
          setAuthenticated(true);
        }}
      />
    );
  }

  const firstEmptyMitSlot = (): 1 | 2 | 3 => {
    const taken = new Set(briefing?.mits.map((m) => m.slot) ?? []);
    if (!taken.has(1)) return 1;
    if (!taken.has(2)) return 2;
    return 3;
  };

  const handleToggleMit = async (id: string, currentStatus: 'todo' | 'done' | 'skipped') => {
    try {
      const next = currentStatus === 'done' ? 'todo' : 'done';
      await api.toggleMit(id, next);
      await fetchBriefing();
    } catch (err) {
      handleActionError(err, 'Không thể cập nhật MIT');
    }
  };

  const handleWearOutfit = async (
    itemIds: string[],
    source: 'ai_pick' | 'deterministic_fallback'
  ) => {
    try {
      const res = await api.wearOutfit(itemIds, source);
      showToast(`Đã ghi nhận mặc set đồ · Khóa giặt tự động tới ${res.washUntilDateVn}`);
      await fetchBriefing();
    } catch (err) {
      handleActionError(err, 'Không thể ghi nhận mặc set đồ');
    }
  };

  const handleSeedWardrobeQuick = async () => {
    try {
      const res = await api.seedStarterWardrobe();
      showToast(`Đã nạp ${res.count} món đồ thực chiến Đà Nẵng!`);
      await fetchBriefing();
    } catch (err) {
      handleActionError(err, 'Không thể nạp tủ đồ mẫu');
    }
  };

  const handleQuickLifeToContent = async (
    sourceType: ContentSourceType,
    summary: string,
    refId?: string
  ) => {
    try {
      showToast('Đang rút 3 góc mở bài 3 giây từ trải nghiệm thật...');
      await api.generateContentBridge({
        sourceType,
        sourceRefId: refId ?? null,
        sourceSummary: summary
      });
      await fetchBriefing();
      showToast('Đã sinh Góc nhìn Nội dung mới ngay trên Bản tin Sáng!');
    } catch (err) {
      handleActionError(err, 'Không thể tạo ý tưởng nội dung');
    }
  };

  const handleConditionalCardAction = async (card: ConditionalAlertCard) => {
    try {
      if (card.type === 'maintenance_due') {
        await api.markMaintenanceServiced(card.refId);
        showToast('Đã ghi nhận bảo dưỡng thiết bị hôm nay!');
        await fetchBriefing();
      } else {
        setView('wealth');
      }
    } catch (err) {
      handleActionError(err, 'Không thể thực hiện thao tác nhanh');
    }
  };

  const handleOutfitFeedback = async (
    outfitId: string,
    itemIds: string[],
    vote: 1 | -1,
    reasonTag: 'used_now' | 'too_hot' | 'wrong_style'
  ) => {
    try {
      await api.sendFeedback({
        domain: 'outfit',
        targetRefId: outfitId,
        vote,
        reasonTag,
        context: { climateMode: briefing?.climate.mode, itemIds }
      });
      showToast(
        vote === 1
          ? 'Đã ghi nhớ gu phối đồ phù hợp hôm nay!'
          : `Đã ghi nhận "${reasonTag === 'too_hot' ? 'Quá nóng/bí' : 'Chưa hợp gu'}" để hạ ưu tiên trong kiểu thời tiết này.`
      );
      if (vote === -1) {
        await fetchBriefing();
      }
    } catch (err) {
      handleActionError(err, 'Không thể gửi phản hồi');
    }
  };

  const handleSwitchWeatherPreset = async (preset: WeatherOverridePreset) => {
    setLoadingBriefing(true);
    try {
      const updated = await api.setWeatherPreset(preset);
      setBriefing(updated);
      showToast(`Đã chuyển sang: ${WEATHER_PRESET_LABELS[preset]}`);
    } catch (err) {
      handleActionError(err, 'Không thể chuyển chế độ thời tiết');
    } finally {
      setLoadingBriefing(false);
    }
  };

  const handleRunCronNow = async () => {
    setLoadingBriefing(true);
    try {
      const updated = await api.regenerateBriefing();
      setBriefing(updated);
      showToast('Đã chạy mô phỏng Cron 05:50 sáng (Thời tiết + Lịch + Game Radar)!');
    } catch (err) {
      handleActionError(err, 'Không thể chạy lại Bản tin Sáng');
    } finally {
      setLoadingBriefing(false);
    }
  };

  const handleProjectStatus = async (
    id: string,
    status: 'active' | 'paused' | 'completed'
  ) => {
    try {
      await api.updateProjectStatus(id, status);
      await fetchBriefing();
    } catch (err) {
      handleActionError(err, 'Không thể đổi trạng thái dự án');
    }
  };

  const handleSaveWeeklyReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!workedWell.trim() || !blockedBy.trim() || !changeOneThing.trim()) return;
    try {
      await api.saveWeeklyReview({
        workedWell: workedWell.trim(),
        blockedBy: blockedBy.trim(),
        changeOneThing: changeOneThing.trim(),
        energyLevel
      });
      showToast('Đã lưu Rà soát Tuần!');
      await fetchBriefing();
    } catch (err) {
      handleActionError(err, 'Không thể lưu Rà soát Tuần');
    }
  };

  const climateIcon =
    briefing?.climate.mode === 'heavy_rain' ? (
      <CloudRain className="w-5 h-5 text-sky-500" />
    ) : briefing?.climate.mode === 'extreme_heat' ? (
      <Sun className="w-5 h-5 text-amber-500" />
    ) : briefing?.climate.mode === 'cool_humid' ? (
      <Wind className="w-5 h-5 text-teal-600" />
    ) : (
      <CloudSun className="w-5 h-5 text-amber-500" />
    );

  return (
    <div className="min-h-dvh pb-32">
      {toast && (
        <div className="fixed bottom-24 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs font-medium px-4 py-2.5 rounded-2xl shadow-lg max-w-[92vw] text-center">
          {toast}
        </div>
      )}

      <div className="bg-[#00463c] text-white">
        <div className="max-w-6xl mx-auto px-4 min-h-[52px] flex items-center justify-between gap-3">
          <a href="/#hom-nay" className="text-[18px] font-bold tracking-tight text-white hover:opacity-90">
            Lộ trình 90 ngày
          </a>
          <a
            href="/#hom-nay"
            className="text-xs font-semibold px-3 py-1.5 rounded-full bg-[#e6f5c8] text-[#10201b] hover:opacity-90 whitespace-nowrap"
          >
            ← Quay về Tracker
          </a>
        </div>
      </div>

      <nav
        aria-label="Điều hướng chính"
        className="bg-white border-b border-stone-200/90"
      >
        <div className="max-w-6xl mx-auto px-2 flex">
          <a href="/#hom-nay" className="flex-1 text-center py-3 px-1 text-sm font-medium text-slate-500 hover:text-slate-900 border-b-[3px] border-transparent whitespace-nowrap">
            Hôm nay
          </a>
          <a href="/#tuan" className="flex-1 text-center py-3 px-1 text-sm font-medium text-slate-500 hover:text-slate-900 border-b-[3px] border-transparent whitespace-nowrap">
            Tuần
          </a>
          <a href="/#muc-tieu" className="flex-1 text-center py-3 px-1 text-sm font-medium text-slate-500 hover:text-slate-900 border-b-[3px] border-transparent whitespace-nowrap">
            Mục tiêu
          </a>
          <a href="/#cv" className="flex-1 text-center py-3 px-1 text-sm font-medium text-slate-500 hover:text-slate-900 border-b-[3px] border-transparent whitespace-nowrap">
            CV
          </a>
          <a href="/hub" aria-current="page" className="flex-1 text-center py-3 px-1 text-sm font-bold text-[#00634f] border-b-[3px] border-[#00634f] whitespace-nowrap">
            Hub
          </a>
          <a href="/#khac" className="flex-1 text-center py-3 px-1 text-sm font-medium text-slate-500 hover:text-slate-900 border-b-[3px] border-transparent whitespace-nowrap">
            Khác
          </a>
        </div>
      </nav>

      <header className="sticky top-0 z-30 bg-[#f7f6f2]/95 backdrop-blur-md border-b border-stone-200/80">
        <div className="max-w-6xl mx-auto px-4 py-2.5 flex items-center justify-between gap-2 flex-wrap">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-sm sm:text-base font-bold text-slate-900">
                {briefing?.greeting ?? 'My Daily Hub'}
              </span>
              <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-stone-200/80 text-slate-700">
                {briefing?.dateVn ?? '...'}
              </span>
            </div>
            <p className="text-[11px] text-slate-500">
              Đọc gọn dưới 5 phút · {briefing?.runtimeMode.aiLive ? 'Gemini Live' : 'Giả lập Local-First'}
              {briefing && briefing.phase2Stats.totalSavedVnd > 0
                ? ` · Đã giữ ví ${briefing.phase2Stats.totalSavedVnd.toLocaleString('vi-VN')}₫`
                : ''}
            </p>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setWardrobeOpen(true)}
              className="px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5 hover:bg-stone-100 cursor-pointer"
            >
              <Shirt className="w-3.5 h-3.5 text-slate-600" />
              <span>Tủ đồ ({briefing?.wardrobeStats.cleanCount ?? 0} sạch)</span>
            </button>

            <button
              type="button"
              onClick={() => setDnaOpen(true)}
              className="px-3 py-2 rounded-xl bg-white border border-stone-200 text-xs font-semibold text-slate-800 flex items-center gap-1.5 hover:bg-stone-100 cursor-pointer"
            >
              <SlidersHorizontal className="w-3.5 h-3.5 text-slate-600" />
              <span className="hidden sm:inline">Hồ sơ DNA</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                try {
                  await api.logout();
                } finally {
                  setAuthenticated(false);
                }
              }}
              title="Khóa màn hình"
              className="p-2 rounded-xl bg-white border border-stone-200 text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Chuyển đổi 3 Không gian tinh gọn + Thanh giả lập Đà Nẵng */}
        <div className="max-w-6xl mx-auto px-4 pb-2.5 flex items-center justify-between gap-2 flex-wrap">
          <div className="inline-flex rounded-2xl bg-stone-200/75 p-1 gap-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setView('briefing')}
              className={`px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition ${
                view === 'briefing' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>Bản Tin Sáng</span>
              {briefing && briefing.conditionalCards.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-amber-400 text-slate-950 text-[10px] font-bold">
                  {briefing.conditionalCards.length}
                </span>
              )}
            </button>
            <button
              type="button"
              onClick={() => setView('content')}
              className={`px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition ${
                view === 'content' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <Video className="w-3.5 h-3.5" />
              <span>Sáng Tạo & Hook</span>
            </button>
            <button
              type="button"
              onClick={() => setView('wealth')}
              className={`px-3 py-1.5 rounded-xl inline-flex items-center gap-1.5 cursor-pointer transition ${
                view === 'wealth' ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              <PiggyBank className="w-3.5 h-3.5" />
              <span>Ví Tiền & Săn Deal</span>
            </button>
          </div>

          {view === 'briefing' && briefing && (
            <div className="flex items-center gap-2 flex-wrap">
              <select
                value={briefing.runtimeMode.weatherOverride}
                onChange={(e) =>
                  handleSwitchWeatherPreset(e.target.value as WeatherOverridePreset)
                }
                className="rounded-xl bg-white border border-stone-300 px-2.5 py-1 text-xs font-medium text-slate-800 cursor-pointer"
              >
                {Object.entries(WEATHER_PRESET_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={loadingBriefing}
                onClick={handleRunCronNow}
                className="text-[11px] font-semibold text-slate-700 hover:text-slate-900 inline-flex items-center gap-1 bg-white border border-stone-200 px-2.5 py-1 rounded-xl cursor-pointer"
              >
                <RefreshCw className={`w-3 h-3 ${loadingBriefing ? 'animate-spin' : ''}`} />
                <span>Chạy Cron 05:50</span>
              </button>
            </div>
          )}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 pt-4">
        {view === 'content' ? (
          <ContentStudioPanel
            onToast={showToast}
            onActionError={handleActionError}
            onRefreshBriefing={() => void fetchBriefing()}
          />
        ) : view === 'wealth' ? (
          <WealthAndRadarPanel
            onToast={showToast}
            onActionError={handleActionError}
            onRefreshBriefing={() => void fetchBriefing()}
            onOpenQuickCooling={() => {
              setSharedPayload(undefined);
              setCaptureTab('cooling');
              setCaptureOpen(true);
            }}
            onCreateContentFromItem={async (sourceType, summary) => {
              await handleQuickLifeToContent(sourceType, summary);
              setView('content');
            }}
          />
        ) : !briefing ? (
          <div className="bg-white rounded-3xl border border-stone-200 p-8 text-center text-sm text-slate-500">
            Đang tổng hợp Bản tin Hành động Buổi sáng...
          </div>
        ) : (
          <div className="space-y-4">
            {/* DẢI CẢNH BÁO CÓ ĐIỀU KIỆN ("Im lặng mặc định": chỉ hiện khi Game chạm đáy, Đồ hết làm nguội, hoặc Thiết bị đến hạn) */}
            {briefing.conditionalCards.length > 0 && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {briefing.conditionalCards.map((card) => (
                  <div
                    key={card.id}
                    className="bg-white rounded-2xl border border-amber-300/90 shadow-xs p-3.5 flex flex-col justify-between gap-2.5"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-900 bg-amber-100 px-2 py-0.5 rounded-full">
                          <BellRing className="w-3 h-3" /> {card.badgeText}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-slate-900 leading-snug">{card.title}</p>
                      <p className="text-[11px] text-slate-600 leading-relaxed">{card.subtitle}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleConditionalCardAction(card)}
                      className="self-start text-[11px] font-bold text-slate-900 underline cursor-pointer"
                    >
                      {card.actionLabel} →
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
              {/* KHỐI 1 (7/12 cột): Bản tin Sáng + 1-3 MITs + Khóa WIP + KHỐI 3: 1 Góc nhìn Nội dung hôm nay */}
              <section className="lg:col-span-7 space-y-4">
                <div className="bg-white rounded-3xl border border-stone-200/90 shadow-xs p-5 space-y-4">
                  <div className="rounded-2xl bg-slate-900 text-stone-50 p-4">
                    <p className="text-[11px] uppercase tracking-wider text-amber-400 font-bold mb-1">
                      Bản Tin Điều Phối Hôm Nay
                    </p>
                    <p className="text-sm sm:text-[15px] leading-relaxed font-medium">
                      {briefing.briefingHeadline}
                    </p>
                  </div>

                  {briefing.calendarAlerts.length > 0 && (
                    <div className="space-y-2">
                      {briefing.calendarAlerts.map((alert, idx) => (
                        <div
                          key={idx}
                          className="rounded-2xl bg-amber-50 border border-amber-200/90 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-950"
                        >
                          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                          <span className="leading-relaxed font-medium">{alert}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
                        <Calendar className="w-3.5 h-3.5" /> Lịch Trình Trong Ngày ({briefing.calendarEvents.length})
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setCaptureTab('calendar');
                          setCaptureOpen(true);
                        }}
                        className="text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
                      >
                        + Thêm mốc lịch
                      </button>
                    </div>

                    {briefing.calendarEvents.length === 0 ? (
                      <p className="text-xs text-slate-400 italic">
                        Hôm nay không có lịch hẹn cố định — trọn thời gian cho MITs.
                      </p>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {briefing.calendarEvents.map((ev) => (
                          <div
                            key={ev.id}
                            className="inline-flex items-center gap-2 rounded-xl bg-stone-100 border border-stone-200 px-3 py-1.5 text-xs"
                          >
                            <span className="font-bold text-slate-900">{ev.timeSlot}</span>
                            <span className="text-slate-700">{ev.privateTitle}</span>
                            <span className="text-[10px] px-1.5 py-0.5 rounded-md bg-white text-slate-500 border border-stone-200">
                              {ev.locationMode === 'outdoor'
                                ? 'Ngoài trời'
                                : ev.locationMode === 'transit'
                                  ? 'Di chuyển'
                                  : 'Trong nhà'}
                            </span>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await api.deleteCalendarEvent(ev.id);
                                  await fetchBriefing();
                                } catch (err) {
                                  handleActionError(err, 'Không thể xóa lịch');
                                }
                              }}
                              title="Xóa lịch này"
                              className="text-slate-400 hover:text-rose-600 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Hộp 1–3 MITs Hôm Nay */}
                  <div className="pt-2 border-t border-stone-100 space-y-2.5">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">
                          1–3 Việc Quan Trọng Nhất Hôm Nay (MITs)
                        </h2>
                        <p className="text-[11px] text-slate-500">
                          Chống ôm đồm: chỉ giữ tối đa 3 đầu việc tạo tác động thật
                        </p>
                      </div>
                      {briefing.mits.length < 3 && (
                        <button
                          type="button"
                          onClick={() => {
                            setCaptureMitSlot(firstEmptyMitSlot());
                            setCaptureTab('mit_wip');
                            setCaptureOpen(true);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-stone-100 hover:bg-stone-200 text-xs font-semibold text-slate-800 cursor-pointer"
                        >
                          + Đặt MIT
                        </button>
                      )}
                    </div>

                    <div className="space-y-2">
                      {([1, 2, 3] as const).map((slotNum) => {
                        const mit = briefing.mits.find((m) => m.slot === slotNum);
                        if (!mit) {
                          return (
                            <button
                              key={slotNum}
                              type="button"
                              onClick={() => {
                                setCaptureMitSlot(slotNum);
                                setCaptureTab('mit_wip');
                                setCaptureOpen(true);
                              }}
                              className="w-full rounded-2xl border border-dashed border-stone-300 px-3.5 py-2.5 text-left text-xs text-slate-400 hover:border-slate-500 hover:text-slate-600 transition cursor-pointer"
                            >
                              + Chọn việc trọng tâm MIT #{slotNum}...
                            </button>
                          );
                        }

                        const isDone = mit.status === 'done';
                        return (
                          <div
                            key={mit.id}
                            className={`rounded-2xl border px-3.5 py-3 flex items-start gap-3 transition ${
                              isDone
                                ? 'bg-emerald-50/60 border-emerald-200/80'
                                : 'bg-stone-50/70 border-stone-200/90'
                            }`}
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleMit(mit.id, mit.status)}
                              className="mt-0.5 text-slate-700 hover:text-emerald-600 cursor-pointer shrink-0"
                            >
                              {isDone ? (
                                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                              ) : (
                                <Circle className="w-5 h-5 text-slate-400" />
                              )}
                            </button>
                            <div className="flex-1 min-w-0">
                              <p
                                className={`text-sm font-semibold leading-snug ${
                                  isDone ? 'line-through text-slate-400' : 'text-slate-900'
                                }`}
                              >
                                {mit.title}
                              </p>
                              <div className="mt-1 flex items-center gap-2 flex-wrap">
                                {mit.projectTitle && (
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-white border border-stone-200 text-slate-600">
                                    Dự án: {mit.projectTitle}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleQuickLifeToContent('mit', mit.title, mit.id)
                                  }
                                  className="text-[11px] font-semibold text-amber-800 hover:underline cursor-pointer"
                                >
                                  ✨ Tạo góc Video
                                </button>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await api.deleteMit(mit.id);
                                  await fetchBriefing();
                                } catch (err) {
                                  handleActionError(err, 'Không thể xóa MIT');
                                }
                              }}
                              className="text-slate-300 hover:text-rose-500 p-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Thanh Khóa Trần WIP <= 3 */}
                  <div className="pt-2 border-t border-stone-100">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5 text-slate-600" />
                        <span className="text-xs font-bold text-slate-800">
                          Rào Chắn WIP: {briefing.activeProjects.length}/3 Dự Án Đang Mở
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowWipPanel((v) => !v)}
                        className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline cursor-pointer"
                      >
                        {showWipPanel ? 'Thu gọn' : 'Quản lý WIP'}
                      </button>
                    </div>

                    {showWipPanel && (
                      <div className="mt-3 space-y-2">
                        {briefing.allProjects.map((proj) => (
                          <div
                            key={proj.id}
                            className="rounded-xl bg-stone-50 border border-stone-200 px-3 py-2 flex items-center justify-between gap-2 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-bold uppercase text-[10px] px-1.5 py-0.5 rounded bg-stone-200 text-slate-700 mr-1.5">
                                {proj.domain}
                              </span>
                              <span
                                className={`font-medium ${
                                  proj.status === 'completed'
                                    ? 'line-through text-slate-400'
                                    : 'text-slate-800'
                                }`}
                              >
                                {proj.title}
                              </span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {proj.status === 'active' ? (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => handleProjectStatus(proj.id, 'paused')}
                                    className="px-2 py-1 rounded-lg bg-amber-100 text-amber-900 font-semibold inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    <PauseCircle className="w-3 h-3" /> Tạm dừng
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleProjectStatus(proj.id, 'completed')}
                                    className="px-2 py-1 rounded-lg bg-emerald-100 text-emerald-900 font-semibold cursor-pointer"
                                  >
                                    Xong
                                  </button>
                                </>
                              ) : proj.status === 'paused' ? (
                                <button
                                  type="button"
                                  onClick={() => handleProjectStatus(proj.id, 'active')}
                                  className="px-2 py-1 rounded-lg bg-slate-900 text-white font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <PlayCircle className="w-3 h-3" /> Mở lại
                                </button>
                              ) : (
                                <span className="text-[11px] text-emerald-700 font-semibold">
                                  Đã hoàn thành
                                </span>
                              )}
                            </div>
                          </div>
                        ))}

                        <button
                          type="button"
                          onClick={() => {
                            setCaptureTab('mit_wip');
                            setCaptureOpen(true);
                          }}
                          className="w-full rounded-xl border border-dashed border-stone-300 py-2 text-xs font-semibold text-slate-600 hover:border-slate-800 cursor-pointer"
                        >
                          + Mở thêm dự án mới (kiểm tra trần 3 WIP)
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* KHỐI 3 CỐ ĐỊNH TRÊN BẢN TIN SÁNG: 1 Góc Nhìn Nội Dung Hôm Nay */}
                <div className="bg-white rounded-3xl border border-stone-200/90 shadow-xs p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                        <Video className="w-4 h-4 text-amber-600" /> 1 Góc Nhìn Nội Dung Hôm Nay
                      </h2>
                      <p className="text-[11px] text-slate-500">
                        Chuyển hóa đời sống thật thành kịch bản ngắn gọn · Đẩy sang Gemini Notebook / Google Flow
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setView('content')}
                      className="text-xs font-semibold text-slate-700 hover:text-slate-900 underline cursor-pointer shrink-0"
                    >
                      Mở Xưởng Hook →
                    </button>
                  </div>

                  {briefing.todayContentSpotlight ? (
                    <div className="rounded-2xl bg-stone-50 border border-stone-200 p-3.5 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                          {briefing.todayContentSpotlight.pillar}
                        </span>
                        <button
                          type="button"
                          onClick={async () => {
                            if (!briefing.todayContentSpotlight) return;
                            try {
                              const md = formatIdeaForGeminiNotebook(
                                briefing.todayContentSpotlight
                              );
                              await navigator.clipboard.writeText(md);
                              await api.markIdeaCopiedToStudio(briefing.todayContentSpotlight.id);
                              showToast(
                                'Đã sao chép dàn ý! Dán thẳng vào Gemini Notebook / Google Flow.'
                              );
                            } catch (err) {
                              handleActionError(err, 'Không thể truy cập bộ nhớ tạm của trình duyệt');
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-slate-900 text-white text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Copy className="w-3 h-3" /> Chép dàn ý
                        </button>
                      </div>
                      <p className="font-bold text-slate-900">
                        Hook 3s gợi ý: “{briefing.todayContentSpotlight.hooks3s[0]}”
                      </p>
                      <p className="text-[11px] text-slate-600">
                        Chất liệu gốc: {briefing.todayContentSpotlight.sourceSummary}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-2xl border border-dashed border-stone-300 p-4 flex items-center justify-between gap-3 text-xs">
                      <span className="text-slate-500">
                        Bấm <strong>✨ Tạo góc Video</strong> trên bất kỳ MIT hoặc Set đồ nào để rút góc mở bài chân thực hôm nay!
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          handleQuickLifeToContent(
                            'outfit',
                            `Cách chọn đồ và giữ nhịp 3 việc trọng tâm dưới thời tiết ${briefing.climate.label} tại Đà Nẵng`
                          )
                        }
                        className="px-3 py-2 rounded-xl bg-slate-900 text-white font-semibold shrink-0 cursor-pointer"
                      >
                        ✨ Sinh ngay
                      </button>
                    </div>
                  )}
                </div>
              </section>

              {/* KHỐI 2 (5/12 cột): Động Cơ Phối Đồ Khí Hậu Đà Nẵng & Mặc 1 Chạm */}
              <section className="lg:col-span-5 space-y-4">
                <div className="bg-white rounded-3xl border border-stone-200/90 shadow-xs p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-10 h-10 rounded-2xl bg-stone-100 border border-stone-200 flex items-center justify-center shrink-0">
                        {climateIcon}
                      </div>
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">
                          {briefing.climate.label}
                        </h2>
                        <p className="text-xs text-slate-500">
                          Đà Nẵng · {briefing.weather.tempCurrentC}°C (thấp {briefing.weather.tempMinC}° / cao{' '}
                          {briefing.weather.tempMaxC}°) · Mưa {briefing.weather.maxRainProbPct}%
                        </p>
                      </div>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed bg-stone-50 rounded-2xl px-3.5 py-2.5 border border-stone-200/70">
                    {briefing.climate.summary}
                  </p>

                  {briefing.climate.hardFilterRulesApplied.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {briefing.climate.hardFilterRulesApplied.map((rule, i) => (
                        <span
                          key={i}
                          className="text-[11px] font-medium px-2.5 py-1 rounded-full bg-sky-50 text-sky-800 border border-sky-200/80"
                        >
                          ✓ {rule}
                        </span>
                      ))}
                    </div>
                  )}

                  {briefing.wardrobeStats.wornTodayCount > 0 && (
                    <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-3.5 py-2 text-xs font-semibold text-emerald-800">
                      ✓ Đã ghi nhận {briefing.wardrobeStats.wornTodayCount} món mặc hôm nay (đã tự chuyển sang chu kỳ giặt 3 ngày).
                    </div>
                  )}

                  {briefing.wardrobeStats.totalActive === 0 ? (
                    <div className="rounded-2xl border border-dashed border-stone-300 p-5 text-center space-y-3 bg-stone-50/50">
                      <p className="text-xs font-semibold text-slate-800">
                        Chưa có món đồ nào trong Tủ đồ thực chiến Đà Nẵng
                      </p>
                      <p className="text-[11px] text-slate-500 leading-relaxed">
                        Nạp thử bộ 10 món mẫu để xem cách hệ thống tự lọc theo thời tiết ngay lập tức!
                      </p>
                      <div className="flex flex-col sm:flex-row gap-2 justify-center">
                        <button
                          type="button"
                          onClick={handleSeedWardrobeQuick}
                          className="px-4 py-2.5 rounded-xl bg-amber-400 text-slate-950 text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:bg-amber-300 cursor-pointer"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Nạp 10 món mẫu Đà Nẵng</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCaptureTab('wardrobe');
                            setCaptureOpen(true);
                          }}
                          className="px-4 py-2.5 rounded-xl bg-slate-900 text-white text-xs font-semibold cursor-pointer"
                        >
                          + Tự chụp món đầu tiên
                        </button>
                      </div>
                    </div>
                  ) : briefing.outfitPicks.length === 0 ? (
                    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 space-y-2">
                      <p className="font-semibold">
                        Không đủ đồ sạch khớp luật thời tiết hôm nay ({briefing.wardrobeStats.washingCount} món đang trong chu kỳ giặt 3 ngày).
                      </p>
                      <button
                        type="button"
                        onClick={() => setWardrobeOpen(true)}
                        className="font-bold underline cursor-pointer"
                      >
                        Mở Tủ đồ để đánh dấu đồ đã khô hoặc thêm món mới →
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {briefing.outfitPicks.map((outfit) => (
                        <div
                          key={outfit.id}
                          className="rounded-2xl border border-stone-200 p-3.5 space-y-3 hover:border-slate-300 transition"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="text-xs font-bold text-slate-900">{outfit.title}</span>
                              <p className="text-[11px] text-slate-500 mt-0.5">{outfit.reason}</p>
                            </div>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-stone-100 text-slate-700 border border-stone-200 shrink-0">
                              {outfit.climateBadge}
                            </span>
                          </div>

                          <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                            {outfit.items.map((it) => (
                              <div
                                key={it.id}
                                className="rounded-xl bg-stone-50 border border-stone-200/80 p-2 text-center"
                              >
                                <img
                                  src={it.imageUrl}
                                  alt={it.name}
                                  className="w-12 h-12 mx-auto object-contain mb-1"
                                />
                                <p className="text-[10px] font-semibold text-slate-800 truncate">
                                  {it.name}
                                </p>
                              </div>
                            ))}
                          </div>

                          <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
                            <div className="flex items-center gap-1.5">
                              <button
                                type="button"
                                disabled={outfit.isWornToday}
                                onClick={() =>
                                  handleWearOutfit(
                                    outfit.items.map((i) => i.id),
                                    outfit.source
                                  )
                                }
                                className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer transition ${
                                  outfit.isWornToday
                                    ? 'bg-emerald-100 text-emerald-800 cursor-default'
                                    : 'bg-slate-900 text-white hover:bg-slate-800'
                                }`}
                              >
                                {outfit.isWornToday ? '✓ Đã chọn mặc' : 'Mặc set này'}
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleQuickLifeToContent(
                                    'outfit',
                                    `${outfit.items.map((i) => i.name).join(' + ')} trong tiết trời ${briefing.climate.label} Đà Nẵng`,
                                    outfit.id
                                  )
                                }
                                title="Biến set đồ thành ý tưởng Video"
                                className="px-2.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold hover:bg-amber-100 cursor-pointer"
                              >
                                ✨ Góc Video
                              </button>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  handleOutfitFeedback(
                                    outfit.id,
                                    outfit.items.map((i) => i.id),
                                    1,
                                    'used_now'
                                  )
                                }
                                title="Hợp gu"
                                className="p-1.5 rounded-lg border border-stone-200 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 cursor-pointer"
                              >
                                <ThumbsUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleOutfitFeedback(
                                    outfit.id,
                                    outfit.items.map((i) => i.id),
                                    -1,
                                    'too_hot'
                                  )
                                }
                                title="Bỏ qua: Hơi nóng/bí"
                                className="px-2 py-1 rounded-lg border border-stone-200 text-[10px] font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <ThumbsDown className="w-3 h-3" /> Nóng/bí
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  handleOutfitFeedback(
                                    outfit.id,
                                    outfit.items.map((i) => i.id),
                                    -1,
                                    'wrong_style'
                                  )
                                }
                                title="Bỏ qua: Sai gu"
                                className="px-2 py-1 rounded-lg border border-stone-200 text-[10px] font-medium text-slate-500 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                              >
                                Sai gu
                              </button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="pt-2 border-t border-stone-100 flex items-center justify-between text-[11px] text-slate-400">
                    <span>Gợi ý bảo quản: {briefing.climate.maintenanceTip}</span>
                  </div>
                  <p className="text-[10px] text-slate-400">
                    Dữ liệu khí tượng Đà Nẵng từ{' '}
                    <a
                      href="https://open-meteo.com/"
                      target="_blank"
                      rel="noreferrer"
                      className="underline"
                    >
                      Open-Meteo.com
                    </a>{' '}
                    (CC BY 4.0).
                  </p>
                </div>
              </section>

              {/* KHỐI RÀ SOÁT CUỐI TUẦN */}
              <section className="lg:col-span-12">
                {briefing.isSunday || showReviewPanel ? (
                  <div className="bg-white rounded-3xl border border-stone-200 p-5 space-y-3">
                    <div className="flex items-center justify-between flex-wrap gap-2">
                      <div>
                        <h2 className="text-sm font-bold text-slate-900">
                          Rà Soát Cuối Tuần 3 Câu Hỏi ({briefing.isoWeekVn})
                        </h2>
                        <p className="text-xs text-slate-500">
                          Cung cấp ngữ cảnh năng lượng cho tuần mới dưới 2 phút
                        </p>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="text-slate-500 font-medium">Năng lượng tuần:</span>
                        {[1, 2, 3, 4, 5].map((lv) => (
                          <button
                            key={lv}
                            type="button"
                            onClick={() => setEnergyLevel(lv)}
                            className={`w-7 h-7 rounded-lg font-bold cursor-pointer border ${
                              energyLevel === lv
                                ? 'bg-slate-900 text-white border-slate-900'
                                : 'bg-stone-50 text-slate-600 border-stone-300'
                            }`}
                          >
                            {lv}
                          </button>
                        ))}
                        {!briefing.isSunday && (
                          <button
                            type="button"
                            onClick={() => setShowReviewPanel(false)}
                            className="ml-2 text-xs text-slate-500 underline cursor-pointer"
                          >
                            Ẩn đi
                          </button>
                        )}
                      </div>
                    </div>
                    <form onSubmit={handleSaveWeeklyReview} className="grid sm:grid-cols-3 gap-3 text-xs">
                      <input
                        type="text"
                        value={workedWell}
                        onChange={(e) => setWorkedWell(e.target.value)}
                        placeholder="1. Tuần qua điều gì hiệu quả nhất?"
                        className="rounded-xl border border-stone-300 px-3 py-2.5 bg-stone-50"
                      />
                      <input
                        type="text"
                        value={blockedBy}
                        onChange={(e) => setBlockedBy(e.target.value)}
                        placeholder="2. Điều gì làm bạn bị kẹt / mất sức?"
                        className="rounded-xl border border-stone-300 px-3 py-2.5 bg-stone-50"
                      />
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={changeOneThing}
                          onChange={(e) => setChangeOneThing(e.target.value)}
                          placeholder="3. Tuần tới đổi đúng 1 điều gì?"
                          className="flex-1 rounded-xl border border-stone-300 px-3 py-2.5 bg-stone-50"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2.5 rounded-xl bg-slate-900 text-white font-semibold shrink-0 cursor-pointer"
                        >
                          Lưu
                        </button>
                      </div>
                    </form>
                  </div>
                ) : (
                  <div className="text-center py-2">
                    <button
                      type="button"
                      onClick={() => setShowReviewPanel(true)}
                      className="text-xs text-slate-500 hover:text-slate-800 underline cursor-pointer"
                    >
                      Mở thẻ Rà soát 3 câu hỏi cuối tuần ({briefing.isoWeekVn})
                    </button>
                  </div>
                )}
              </section>
            </div>
          </div>
        )}
      </main>

      <button
        type="button"
        onClick={() => {
          setCaptureTab(view === 'wealth' ? 'cooling' : 'wardrobe');
          setSharedPayload(undefined);
          setCaptureOpen(true);
        }}
        aria-label="Thao tác nhanh"
        className="fixed bottom-6 right-6 z-40 w-14 h-14 rounded-full bg-slate-900 text-white shadow-xl shadow-slate-900/25 flex items-center justify-center hover:scale-105 active:scale-95 transition cursor-pointer"
      >
        <Plus className="w-6 h-6" />
      </button>

      <ProfileDnaModal
        open={dnaOpen}
        onClose={() => setDnaOpen(false)}
        onSaved={() => {
          showToast('Đã cập nhật Hồ sơ DNA cá nhân!');
          void fetchBriefing();
        }}
      />

      <WardrobeDrawer
        open={wardrobeOpen}
        onClose={() => setWardrobeOpen(false)}
        onChanged={() => void fetchBriefing()}
        onOpenAddPhoto={() => {
          setCaptureTab('wardrobe');
          setCaptureOpen(true);
        }}
      />

      <QuickCaptureModal
        open={captureOpen}
        initialTab={captureTab}
        initialMitSlot={captureMitSlot}
        initialSharedPayload={sharedPayload}
        activeProjects={briefing?.activeProjects ?? []}
        onClose={() => {
          setCaptureOpen(false);
          setSharedPayload(undefined);
        }}
        onSuccess={(msg) => {
          showToast(msg ?? 'Đã cập nhật thành công!');
          void fetchBriefing();
        }}
      />
    </div>
  );
}
