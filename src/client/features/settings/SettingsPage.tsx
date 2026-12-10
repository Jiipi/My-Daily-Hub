import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Check,
  Download,
  Lock,
  LogOut,
  RefreshCw,
  SlidersHorizontal,
  Target,
  Upload,
  Wrench
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useAuth } from '@/app/providers/AuthProvider';
import {
  ACCENT_PRESETS,
  type AccentKey,
  type ReducedMotionPref,
  type ThemeMode,
  useTheme
} from '@/app/providers/ThemeProvider';
import { usePreferences, useUpdatePreferences } from '@/features/preferences/queries';
import { TrackerLoadGuard } from '@/features/tracker/TrackerLoadGuard';
import { MemoryRulesSection } from './MemoryRulesSection';
import {
  readClassicLocalStorageSnapshot,
  TRACKER_DOCS_KEY,
  usePutTrackerDoc,
  useTrackerDocs
} from '@/features/tracker/queries';
import { useDirtyFormGuard, useTodayVn } from '@/lib/use-today-vn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/cn';
import { getCityConfig, normalizeCity, SUPPORTED_CITY_LIST } from '../../../shared/city';
import { formatDdMmVn } from '../../../shared/date-vn';
import {
  formatVnFullDate,
  getRoadmapBackbone,
  getRoadmapStartVn,
  grabSetOn,
  isDayKey,
  parseDeepWorkWindow,
  planWeeksCount,
  roadmapEndVn
} from '../../../shared/roadmap/logic';
import {
  MONDAY_FIRST_ORDER,
  RHYTHM_RULES,
  ROADMAP_BACKBONE_DEFAULT,
  ROADMAP_START_VN,
  WD_FULL,
  WD_SHORT
} from '../../../shared/roadmap/plan';
import type {
  CalendarViewMode,
  ProfileDna,
  SupportedCity,
  TrackerExportV2,
  WeatherOverridePreset
} from '../../../shared/types';

interface ImportPreviewState {
  sourceLabel: string;
  payload: TrackerExportV2;
  totalDays: number;
  overwriteDays: number;
  appCount: number;
}

function downloadJsonBlob(obj: unknown, filename: string) {
  const blob = new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function SettingsPage() {
  const queryClient = useQueryClient();
  const { logout } = useAuth();
  const { theme, setTheme, accent, setAccent, reducedMotion, setReducedMotion } = useTheme();
  const { preferences } = usePreferences();
  const updatePrefs = useUpdatePreferences();
  const tracker = useTrackerDocs();
  const { state: trackerState, rawDocs, hasAnySqlData, isReady: trackerIsReady } = tracker;
  const putDoc = usePutTrackerDoc();

  const todayVn = useTodayVn();

  // Profile DNA
  const dnaQuery = useQuery({
    queryKey: ['profile-dna'],
    queryFn: () => api.getProfileDna()
  });
  const [dnaDraft, setDnaDraft] = useState<Omit<ProfileDna, 'updatedAt'> | null>(null);
  const [favColorsInput, setFavColorsInput] = useState('');
  const [neverWearInput, setNeverWearInput] = useState('');
  const hasInitializedDnaRef = useRef(false);
  const dnaDirtyRef = useRef(false);

  const dnaDirty = useMemo(() => {
    if (!dnaDraft || !dnaQuery.data) return false;
    const saved = dnaQuery.data;
    const normalizedFav = favColorsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10)
      .join('|');
    const savedFav = saved.styleDna.favoriteColors.join('|');
    const normalizedNever = neverWearInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 15)
      .join('|');
    const savedNever = saved.styleDna.neverWear.join('|');
    return (
      normalizeCity(dnaDraft.climatePrefs.city) !== normalizeCity(saved.climatePrefs.city) ||
      dnaDraft.climatePrefs.commuteMode !== saved.climatePrefs.commuteMode ||
      dnaDraft.climatePrefs.heatSensitivity !== saved.climatePrefs.heatSensitivity ||
      dnaDraft.climatePrefs.preferWaterproofOuter !== saved.climatePrefs.preferWaterproofOuter ||
      dnaDraft.styleDna.archetype !== saved.styleDna.archetype ||
      normalizedFav !== savedFav ||
      normalizedNever !== savedNever ||
      dnaDraft.contentDna.mainPlatform !== saved.contentDna.mainPlatform ||
      dnaDraft.contentDna.tone !== saved.contentDna.tone ||
      dnaDraft.contentDna.pillars.join('|') !== saved.contentDna.pillars.join('|') ||
      dnaDraft.boundaries.deepWorkWindow !== saved.boundaries.deepWorkWindow ||
      dnaDraft.boundaries.coolingTiersVnd.hours48Max !== saved.boundaries.coolingTiersVnd.hours48Max ||
      dnaDraft.boundaries.coolingTiersVnd.days7Max !== saved.boundaries.coolingTiersVnd.days7Max ||
      dnaDraft.boundaries.coolingTiersVnd.days30Max !== saved.boundaries.coolingTiersVnd.days30Max
    );
  }, [dnaDraft, dnaQuery.data, favColorsInput, neverWearInput]);

  dnaDirtyRef.current = dnaDirty;

  useEffect(() => {
    if (!dnaQuery.data) return;
    // Không ghi đè bản nháp người dùng đang sửa khi trình duyệt focus/refetch ngầm
    if (hasInitializedDnaRef.current && dnaDirtyRef.current) return;
    const { updatedAt: _u, ...rest } = dnaQuery.data;
    setDnaDraft({
      ...rest,
      climatePrefs: {
        ...rest.climatePrefs,
        city: normalizeCity(rest.climatePrefs.city)
      }
    });
    setFavColorsInput(rest.styleDna.favoriteColors.join(', '));
    setNeverWearInput(rest.styleDna.neverWear.join(', '));
    hasInitializedDnaRef.current = true;
  }, [dnaQuery.data]);

  const savedRoadmapStart = getRoadmapStartVn(trackerState);
  const savedBackbone = getRoadmapBackbone(trackerState);
  const [roadmapStartDraft, setRoadmapStartDraft] = useState(savedRoadmapStart);
  const [backboneDraft, setBackboneDraft] = useState(savedBackbone);
  const prevSavedRoadmapRef = useRef({
    start: savedRoadmapStart,
    backbone: savedBackbone,
    ready: trackerIsReady
  });
  const [roadmapHydrated, setRoadmapHydrated] = useState(trackerIsReady);
  const roadmapDirty =
    trackerIsReady &&
    roadmapHydrated &&
    (roadmapStartDraft !== savedRoadmapStart || backboneDraft.trim() !== savedBackbone.trim());

  useEffect(() => {
    if (!trackerIsReady) return;
    const prev = prevSavedRoadmapRef.current;
    const userHadUnsavedEdits =
      prev.ready &&
      (roadmapStartDraft !== prev.start || backboneDraft.trim() !== prev.backbone.trim());
    prevSavedRoadmapRef.current = {
      start: savedRoadmapStart,
      backbone: savedBackbone,
      ready: true
    };
    if (!userHadUnsavedEdits) {
      setRoadmapStartDraft(savedRoadmapStart);
      setBackboneDraft(savedBackbone);
    }
    setRoadmapHydrated(true);
    // Chỉ đồng bộ khi dữ liệu đã lưu từ server sẵn sàng hoặc thay đổi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackerIsReady, savedRoadmapStart, savedBackbone]);

  const handleSaveRoadmapCycle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackerIsReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong — chưa thể lưu cấu hình lộ trình.');
      return;
    }
    if (!isDayKey(roadmapStartDraft)) {
      toast.error('Ngày bắt đầu lộ trình chưa hợp lệ.');
      return;
    }
    const cleanBackbone = backboneDraft.trim().slice(0, 400);
    const {
      roadmapStartVn: _oldStart,
      backboneGoal: _oldBackbone,
      ...restPrefs
    } = trackerState.prefs;
    putDoc.mutate(
      {
        id: 'prefs',
        data: {
          ...restPrefs,
          roadmapStartVn: roadmapStartDraft,
          ...(cleanBackbone ? { backboneGoal: cleanBackbone } : {})
        }
      },
      {
        onSuccess: () => {
          toast.success(
            `Đã lưu chu kỳ 90 ngày từ ${formatVnFullDate(roadmapStartDraft)}`
          );
        }
      }
    );
  };

  const handleResetRoadmapCycle = () => {
    setRoadmapStartDraft(ROADMAP_START_VN);
    setBackboneDraft(ROADMAP_BACKBONE_DEFAULT);
  };

  useDirtyFormGuard(dnaDirty || roadmapDirty);

  useEffect(() => {
    if (!dnaDirty && !roadmapDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [dnaDirty, roadmapDirty]);

  const resetDnaDraft = () => {
    if (!dnaQuery.data) return;
    const { updatedAt: _u, ...rest } = dnaQuery.data;
    setDnaDraft({
      ...rest,
      climatePrefs: {
        ...rest.climatePrefs,
        city: normalizeCity(rest.climatePrefs.city)
      }
    });
    setFavColorsInput(rest.styleDna.favoriteColors.join(', '));
    setNeverWearInput(rest.styleDna.neverWear.join(', '));
  };

  const showSettingsError = (fallback: string) => (err: unknown) => {
    if ((err as { status?: number })?.status !== 401) {
      toast.error(err instanceof Error ? err.message : fallback);
    }
  };

  const saveDnaMutation = useMutation({
    mutationFn: api.updateProfileDna,
    onSuccess: (res, savedPayload) => {
      dnaDirtyRef.current = false;
      queryClient.setQueryData<ProfileDna>(['profile-dna'], {
        ...savedPayload,
        updatedAt: res.updatedAt
      });
      toast.success('Đã lưu Hồ sơ DNA — Thời tiết, Tủ đồ, Kho làm nguội & Xu hướng đã đồng bộ');
      void queryClient.invalidateQueries({ queryKey: ['profile-dna'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['wardrobe'] });
      void queryClient.invalidateQueries({ queryKey: ['content', 'trends-vn'] });
      void queryClient.invalidateQueries({ queryKey: ['protection'] });
    },
    onError: showSettingsError('Không thể lưu Hồ sơ DNA')
  });

  const handleSaveDna = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dnaDraft) return;
    const rawDw = dnaDraft.boundaries.deepWorkWindow.trim() || '08:30 - 11:30';
    const parsedDw = parseDeepWorkWindow(rawDw);
    if (!parsedDw) {
      toast.error(
        'Khung tập trung sâu buổi sáng phải theo dạng HH:mm - HH:mm nằm trong 07:35–12:55 (VD: 08:30 - 11:30).'
      );
      return;
    }
    const normalizedDw = `${parsedDw.start} - ${parsedDw.end}`;
    const { hours48Max, days7Max, days30Max } = dnaDraft.boundaries.coolingTiersVnd;
    if (
      !Number.isFinite(hours48Max) ||
      !Number.isFinite(days7Max) ||
      !Number.isFinite(days30Max) ||
      hours48Max < 10_000 ||
      days7Max < 50_000 ||
      days30Max < 100_000 ||
      !(hours48Max < days7Max && days7Max < days30Max)
    ) {
      toast.error('Ngưỡng tiền Kho làm nguội phải tăng dần (48h < 7 ngày < 30 ngày, tối thiểu 10k / 50k / 100k).');
      return;
    }
    const favoriteColors = favColorsInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 10);
    const neverWear = neverWearInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 15);
    const pillars: [string, string, string] = [
      dnaDraft.contentDna.pillars[0].trim() || 'Trụ cột 1',
      dnaDraft.contentDna.pillars[1].trim() || 'Trụ cột 2',
      dnaDraft.contentDna.pillars[2].trim() || 'Trụ cột 3'
    ];
    saveDnaMutation.mutate({
      ...dnaDraft,
      styleDna: {
        ...dnaDraft.styleDna,
        favoriteColors,
        neverWear
      },
      contentDna: {
        ...dnaDraft.contentDna,
        pillars,
        tone: dnaDraft.contentDna.tone.trim()
      },
      boundaries: {
        ...dnaDraft.boundaries,
        deepWorkWindow: normalizedDw
      }
    });
  };

  // Dev tools (Weather override & refresh briefing) + Connection status
  const briefingQuery = useQuery({
    queryKey: ['briefing', 'today', todayVn],
    queryFn: () => api.getTodayBriefing()
  });
  const weatherOverrideMutation = useMutation({
    mutationFn: (preset: WeatherOverridePreset) => api.setWeatherPreset(preset),
    onSuccess: () => {
      toast.success('Đã chuyển kịch bản thời tiết thử nghiệm');
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: showSettingsError('Không thể đổi kịch bản thời tiết')
  });
  const runCronMutation = useMutation({
    mutationFn: () => api.regenerateBriefing(),
    onSuccess: () => {
      toast.success('Đã làm mới bản tin sáng (Thời tiết + Lịch + Giá game)');
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: showSettingsError('Không thể làm mới bản tin sáng')
  });

  // 3-source Import preview dialog
  const [preview, setPreview] = useState<ImportPreviewState | null>(null);
  const [importing, setImporting] = useState(false);

  const openImportPreview = (sourceLabel: string, raw: unknown) => {
    if (
      !raw ||
      typeof raw !== 'object' ||
      (raw as { app?: unknown }).app !== 'lo-trinh-90-ngay' ||
      typeof (raw as { days?: unknown }).days !== 'object' ||
      (raw as { days?: unknown }).days === null
    ) {
      toast.error('Dữ liệu không đúng định dạng lo-trinh-90-ngay v2.');
      return;
    }
    const payload = raw as TrackerExportV2;
    const incomingDayKeys = Object.keys(payload.days);
    let overwriteDays = 0;
    for (const k of incomingDayKeys) {
      if (`d-${k}` in rawDocs) overwriteDays++;
    }
    setPreview({
      sourceLabel,
      payload,
      totalDays: incomingDayKeys.length,
      overwriteDays,
      appCount: Array.isArray(payload.apps?.list) ? payload.apps.list.length : 0
    });
  };

  const handleLoadFromLocalStorage = () => {
    const snap = readClassicLocalStorageSnapshot();
    if (!snap) {
      toast.error('Không tìm thấy dữ liệu bản cũ trên trình duyệt này.');
      return;
    }
    openImportPreview('Dữ liệu đã lưu trên trình duyệt', snap.payload);
  };

  const handleLoadFromVpsBackup = async () => {
    try {
      const data = await api.getTrackerBackup();
      if (!data.exists || !data.payload) {
        toast.error('Chưa có bản sao lưu nào trên máy chủ.');
        return;
      }
      openImportPreview('Bản sao lưu trên máy chủ', data.payload);
    } catch (err) {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không tải được bản sao lưu máy chủ');
      }
    }
  };

  const handleLoadFromJsonFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text()) as unknown;
      openImportPreview(`Tệp JSON (${file.name})`, parsed);
    } catch {
      toast.error('Không đọc được tệp JSON này.');
    }
  };

  const handleConfirmImport = async () => {
    if (!preview) return;
    if (!tracker.isReady) {
      toast.error(
        'Dữ liệu hiện tại trên máy chủ chưa tải xong hoặc đang lỗi mạng — vui lòng tải lại trước khi nhập.'
      );
      return;
    }
    setImporting(true);
    try {
      // Always export a full backup whenever SQLite already holds ANY tracker doc (days, CVs, funds, Grab rules)
      if (hasAnySqlData) {
        try {
          const current = await api.exportTrackerV2();
          downloadJsonBlob(current, `lo-trinh-90-ngay-before-import-${todayVn}.json`);
        } catch (backupErr) {
          toast.error(
            backupErr instanceof Error
              ? `Không thể tạo bản sao lưu trước khi ghi đè (${backupErr.message}) — đã dừng nhập để bảo vệ dữ liệu cũ.`
              : 'Không thể tạo bản sao lưu trước khi ghi đè — đã dừng nhập để bảo vệ dữ liệu cũ.'
          );
          return;
        }
      }
      const res = await api.importTrackerV2(preview.payload);
      await queryClient.invalidateQueries({ queryKey: TRACKER_DOCS_KEY });
      toast.success(
        `Đã nhập ${res.importedDays} ngày (${res.overwrittenDays} ngày ghi đè) và ${res.appCount} hồ sơ CV!`
      );
      setPreview(null);
    } catch (err) {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Nhập dữ liệu thất bại');
      }
    } finally {
      setImporting(false);
    }
  };

  const handleExportV2 = async () => {
    try {
      const data = await api.exportTrackerV2();
      downloadJsonBlob(data, `lo-trinh-90-ngay-${todayVn}.json`);
      toast.success('Đã xuất tệp sao lưu JSON v2');
    } catch (err) {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Xuất JSON thất bại');
      }
    }
  };

  // Grab days schedule toggle (applies from today forward, preserving past days)
  const currentGrabDays = grabSetOn(trackerState, todayVn);
  const toggleGrabWeekday = (dow: number, checked: boolean) => {
    if (!tracker.isReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong — đã chặn đổi lịch Grab để bảo vệ cài đặt quỹ.');
      return;
    }
    const nextDays = currentGrabDays
      .filter((x) => x !== dow)
      .concat(checked ? [dow] : [])
      .sort((a, b) => a - b);
    const nextRules = trackerState.prefs.grab
      .filter((g) => g.from !== todayVn)
      .concat([{ from: todayVn, days: nextDays }])
      .sort((a, b) => a.from.localeCompare(b.from));

    putDoc.mutate(
      {
        id: 'prefs',
        data: { ...trackerState.prefs, grab: nextRules }
      },
      {
        onSuccess: () => {
          toast.success('Đã cập nhật lịch chạy Grab áp dụng từ hôm nay');
        }
      }
    );
  };

  const handleThemeChange = (next: ThemeMode) => {
    setTheme(next);
    updatePrefs.mutate({ theme: next });
  };

  const handleAccentChange = (next: AccentKey) => {
    setAccent(next);
    updatePrefs.mutate({ accent: next });
  };

  const handleReducedMotionChange = (next: ReducedMotionPref) => {
    setReducedMotion(next);
    updatePrefs.mutate({ reducedMotion: next });
  };

  return (
    <div className="space-y-6">
      <section className="space-y-1">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink">
          Cài đặt &amp; Dữ liệu
        </h1>
        <p className="text-sm text-ink-secondary">
          Tuỳ biến giao diện, lịch Grab, Hồ sơ DNA, nhập/xuất dữ liệu và kiểm tra kết nối dịch vụ.
        </p>
      </section>

      <TrackerLoadGuard
        isError={tracker.isError}
        error={tracker.error}
        isFetching={tracker.isFetching}
        onRetry={() => void tracker.refetch()}
      />

      <div className="grid gap-4 lg:grid-cols-2 items-start">
        {/* 1. Giao diện */}
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <SlidersHorizontal className="size-4 text-accent" />
              <span>Giao diện</span>
            </CardTitle>
            <CardDescription>Chế độ sáng/tối, màu điểm nhấn và tuỳ chọn hiển thị lịch</CardDescription>
          </CardHeader>
          <CardContent className="space-y-5">
            <div className="space-y-2">
              <span className="text-xs font-medium text-ink">Chế độ màu</span>
              <div className="grid grid-cols-3 gap-2">
                {(
                  [
                    ['light', 'Sáng'],
                    ['dark', 'Tối'],
                    ['system', 'Hệ thống']
                  ] as const
                ).map(([m, label]) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => handleThemeChange(m)}
                    aria-pressed={theme === m}
                    className={cn(
                      'h-9 rounded-md border text-xs font-medium cursor-pointer transition-colors',
                      theme === m
                        ? 'border-accent bg-accent-soft text-accent-soft-fg font-semibold'
                        : 'border-border bg-bg text-ink-secondary hover:bg-surface-2'
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <span className="text-xs font-medium text-ink">Màu điểm nhấn</span>
              <div className="flex flex-wrap gap-2">
                {ACCENT_PRESETS.map((p) => {
                  const active = accent === p.key;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => handleAccentChange(p.key)}
                      aria-pressed={active}
                      className={cn(
                        'inline-flex items-center gap-2 rounded-md border px-3 h-9 text-xs font-medium cursor-pointer',
                        active
                          ? 'border-accent bg-accent-soft text-accent-soft-fg'
                          : 'border-border bg-bg text-ink hover:bg-surface-2'
                      )}
                    >
                      <span
                        className="size-3 rounded-full border border-border-strong"
                        style={{ backgroundColor: p.swatch }}
                        aria-hidden="true"
                      />
                      <span>{p.label}</span>
                      {active && <Check className="size-3.5" />}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="pref-weekstart" className="text-xs">Ngày đầu tuần</Label>
                <select
                  id="pref-weekstart"
                  value={preferences.weekStartsOn}
                  onChange={(e) =>
                    updatePrefs.mutate({ weekStartsOn: Number(e.target.value) as 0 | 1 })
                  }
                  className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-sm text-ink"
                >
                  <option value={1}>Thứ Hai</option>
                  <option value={0}>Chủ Nhật</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="pref-timefmt" className="text-xs">Định dạng giờ</Label>
                <select
                  id="pref-timefmt"
                  value={preferences.timeFormat}
                  onChange={(e) =>
                    updatePrefs.mutate({ timeFormat: e.target.value as '24h' | '12h' })
                  }
                  className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-sm text-ink"
                >
                  <option value="24h">24 giờ (14:30)</option>
                  <option value="12h">12 giờ (2:30 PM)</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="pref-calview" className="text-xs">Chế độ Lịch mặc định</Label>
                <select
                  id="pref-calview"
                  value={preferences.defaultCalendarView}
                  onChange={(e) =>
                    updatePrefs.mutate({
                      defaultCalendarView: e.target.value as CalendarViewMode
                    })
                  }
                  className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-sm text-ink"
                >
                  <option value="week">Tuần</option>
                  <option value="month">Tháng</option>
                  <option value="day">Ngày</option>
                  <option value="agenda">Lịch trình</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="pref-rm" className="text-xs">Giảm chuyển động</Label>
                <select
                  id="pref-rm"
                  value={reducedMotion}
                  onChange={(e) => handleReducedMotionChange(e.target.value as ReducedMotionPref)}
                  className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-sm text-ink"
                >
                  <option value="system">Theo hệ điều hành</option>
                  <option value="always">Luôn giảm chuyển động</option>
                  <option value="never">Đầy đủ (tiết chế)</option>
                </select>
              </div>
            </div>

            <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-bg px-3 py-2.5 cursor-pointer">
              <span className="text-xs font-medium text-ink">
                Hiển thị lớp Khung ngày mẫu trên Lịch &amp; Hôm nay
              </span>
              <Switch
                checked={preferences.showTemplateSchedule}
                onCheckedChange={(v) => updatePrefs.mutate({ showTemplateSchedule: Boolean(v) })}
              />
            </label>
          </CardContent>
        </Card>

        {/* 2. Dữ liệu */}
        <Card id="import" className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="size-4 text-accent" />
              <span>Dữ liệu &amp; Sao lưu</span>
            </CardTitle>
            <CardDescription>
              Nhập hoặc xuất toàn bộ nhật ký Lộ trình 90 ngày, hồ sơ CV và quỹ tiết kiệm.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink uppercase tracking-wider font-mono">
                Nhập từ 3 nguồn (có xem trước trước khi ghi)
              </p>
              <div className="grid gap-2">
                <Button
                  type="button"
                  variant="outline"
                  className="justify-start h-10"
                  onClick={handleLoadFromLocalStorage}
                >
                  <Upload className="size-4 text-accent" />
                  <span>1. Nhập từ dữ liệu đã lưu trên trình duyệt</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  className="justify-start h-10"
                  onClick={() => void handleLoadFromVpsBackup()}
                >
                  <Upload className="size-4 text-accent" />
                  <span>2. Nhập từ bản sao lưu trên máy chủ</span>
                </Button>

                <label className="inline-flex items-center gap-2 h-10 px-3 rounded-md border border-border bg-background hover:bg-muted text-sm font-medium cursor-pointer transition-colors">
                  <Upload className="size-4 text-accent" />
                  <span>3. Nhập từ tệp sao lưu (.json)</span>
                  <input
                    type="file"
                    accept="application/json,.json"
                    onChange={(e) => void handleLoadFromJsonFile(e)}
                    className="sr-only"
                  />
                </label>
              </div>
            </div>

            <div className="rounded-lg border border-border bg-surface-2/60 p-3 text-xs text-ink-secondary space-y-1.5">
              <p>
                Nếu dữ liệu cũ của bạn vẫn nằm trên bản cũ, hãy mở{' '}
                <a href="/classic" className="font-semibold text-accent underline">
                  bản Lộ trình cũ
                </a>{' '}
                để đồng bộ về trình duyệt hoặc tải tệp sao lưu, rồi quay lại đây nhập 1 chạm.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
              <Button type="button" onClick={() => void handleExportV2()}>
                <Download className="size-4" />
                <span>Xuất tệp sao lưu</span>
              </Button>
              <a
                href="/classic"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border text-xs font-medium text-ink-secondary hover:bg-surface-2"
              >
                <Archive className="size-3.5" />
                <span>Mở bản Lộ trình cũ</span>
              </a>
            </div>
          </CardContent>
        </Card>

        {/* 3. Lịch & Grab + Lộ trình 90 ngày */}
        <div className="space-y-4 min-w-0">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle>Lịch &amp; Ngày chạy Grab</CardTitle>
              <CardDescription>
                Áp dụng từ hôm nay ({formatDdMmVn(todayVn)}), giữ nguyên toàn bộ lịch sử những ngày đã qua.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-7 gap-1.5">
                {MONDAY_FIRST_ORDER.map((dow) => {
                  const checked = currentGrabDays.includes(dow);
                  return (
                    <label
                      key={dow}
                      className={cn(
                        'flex flex-col items-center justify-center gap-1.5 rounded-lg border py-2 cursor-pointer text-xs font-medium transition-colors',
                        checked
                          ? 'border-accent bg-accent-soft text-accent-soft-fg'
                          : 'border-border bg-bg text-ink-secondary hover:bg-surface-2'
                      )}
                    >
                      <span>{WD_SHORT[dow]}</span>
                      <Checkbox
                        aria-label={`Chạy Grab ${WD_FULL[dow]}`}
                        checked={checked}
                        onCheckedChange={(v) => toggleGrabWeekday(dow, Boolean(v))}
                      />
                    </label>
                  );
                })}
              </div>

              <ul className="divide-y divide-border rounded-lg border border-border bg-bg overflow-hidden text-xs">
                {MONDAY_FIRST_ORDER.map((dow) => {
                  const g = currentGrabDays.includes(dow);
                  const nextG = currentGrabDays.includes((dow + 1) % 7);
                  const bed = nextG ? '22:30' : '23:30';
                  return (
                    <li key={dow} className="px-3 py-2 flex items-start justify-between gap-2">
                      <span className="font-medium text-ink w-20 shrink-0">{WD_FULL[dow]}</span>
                      <span className="text-ink-muted flex-1">
                        {(() => {
                          const dw = parseDeepWorkWindow(dnaDraft?.boundaries.deepWorkWindow);
                          const dwLabel = dw ? `${dw.start}–${dw.end}` : '08:30–11:30';
                          return g
                            ? `Chạy Grab 06:30–21:00 · Ngủ ${bed}`
                            : `IT ${dwLabel} · Content · Stream ${nextG ? '19:30–22:00' : '20:00–23:00'}`;
                        })()}
                      </span>
                      <Badge variant={g ? 'outline' : 'secondary'} className="text-[10px] shrink-0">
                        {g ? 'Grab' : 'Tự do'}
                      </Badge>
                    </li>
                  );
                })}
              </ul>

              <details className="rounded-lg border border-border bg-bg px-3 py-2">
                <summary className="text-xs font-semibold text-accent cursor-pointer py-1">
                  Xem 9 luật giữ nhịp
                </summary>
                <ul className="list-disc pl-4 space-y-1.5 text-xs text-ink-secondary pt-2">
                  {RHYTHM_RULES.map(([bold, body]) => (
                    <li key={bold}>
                      <strong className="text-ink">{bold}</strong> {body}
                    </li>
                  ))}
                </ul>
              </details>
            </CardContent>
          </Card>

          <Card className="min-w-0">
            <CardHeader>
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <CardTitle className="flex items-center gap-2">
                  <Target className="size-4 text-accent" aria-hidden="true" />
                  <span>Chu kỳ Lộ trình 90 ngày</span>
                </CardTitle>
                {roadmapDirty && (
                  <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-[11px]">
                    Chưa lưu thay đổi
                  </Badge>
                )}
              </div>
              <CardDescription>
                Chỉnh ngày bắt đầu để mở chu kỳ 90 ngày mới và sửa câu mục tiêu Xương sống hiển thị trên trang Mục tiêu.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveRoadmapCycle} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="roadmap-start-date" className="text-xs">
                    Ngày bắt đầu chu kỳ 90 ngày
                  </Label>
                  <Input
                    id="roadmap-start-date"
                    type="date"
                    value={roadmapStartDraft}
                    onChange={(e) => setRoadmapStartDraft(e.target.value)}
                    className="font-mono h-9 bg-bg"
                  />
                  {isDayKey(roadmapStartDraft) && (
                    <p className="text-[11px] font-mono tabular-nums text-ink-muted">
                      Chu kỳ: {formatVnFullDate(roadmapStartDraft)} →{' '}
                      {formatVnFullDate(roadmapEndVn(roadmapStartDraft))} (
                      {planWeeksCount(roadmapStartDraft)} tuần)
                    </p>
                  )}
                </div>

                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor="roadmap-backbone" className="text-xs">
                      Mục tiêu Xương sống
                    </Label>
                    <span className="text-[11px] font-mono tabular-nums text-ink-muted">
                      {backboneDraft.length}/400
                    </span>
                  </div>
                  <Textarea
                    id="roadmap-backbone"
                    rows={3}
                    maxLength={400}
                    value={backboneDraft}
                    onChange={(e) => setBackboneDraft(e.target.value)}
                    placeholder={ROADMAP_BACKBONE_DEFAULT}
                    className="bg-bg text-sm"
                  />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={handleResetRoadmapCycle}
                    disabled={putDoc.isPending}
                    className="text-xs text-ink-muted hover:text-ink"
                  >
                    Về mặc định ban đầu
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={putDoc.isPending || !trackerIsReady || !isDayKey(roadmapStartDraft)}
                  >
                    {putDoc.isPending ? 'Đang lưu…' : 'Lưu lộ trình'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* 4. Profile DNA + Security + Dev Tools */}
        <div className="space-y-4 min-w-0">
          {dnaDraft && (
            <Card className="min-w-0">
              <CardHeader>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <CardTitle>Hồ sơ DNA cá nhân</CardTitle>
                  {dnaDirty && (
                    <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-[11px]">
                      Chưa lưu thay đổi
                    </Badge>
                  )}
                </div>
                <CardDescription>
                  Điều khiển thành phố &amp; thời tiết ({getCityConfig(dnaDraft.climatePrefs.city).name}), bộ lọc tủ đồ, 3 trụ cột nội dung, khung làm việc sâu và ngưỡng Kho làm nguội.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveDna} className="space-y-4">
                  {/* Thành phố, Khí hậu & Trang phục */}
                  <div className="space-y-2.5">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                      Thành phố, Khí hậu &amp; Phong cách
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <Label htmlFor="dna-city" className="text-xs">Thành phố</Label>
                        <select
                          id="dna-city"
                          value={normalizeCity(dnaDraft.climatePrefs.city)}
                          onChange={(e) =>
                            setDnaDraft({
                              ...dnaDraft,
                              climatePrefs: {
                                ...dnaDraft.climatePrefs,
                                city: e.target.value as SupportedCity
                              }
                            })
                          }
                          className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
                        >
                          {SUPPORTED_CITY_LIST.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} ({c.rainySeasonLabel})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="dna-commute" className="text-xs">Di chuyển</Label>
                        <select
                          id="dna-commute"
                          value={dnaDraft.climatePrefs.commuteMode}
                          onChange={(e) =>
                            setDnaDraft({
                              ...dnaDraft,
                              climatePrefs: {
                                ...dnaDraft.climatePrefs,
                                commuteMode: e.target.value as ProfileDna['climatePrefs']['commuteMode']
                              }
                            })
                          }
                          className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
                        >
                          <option value="motorbike">Xe máy</option>
                          <option value="car">Ô tô</option>
                          <option value="walk_bus">Đi bộ / Bus</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="dna-heat" className="text-xs">Nhạy cảm nhiệt</Label>
                        <select
                          id="dna-heat"
                          value={dnaDraft.climatePrefs.heatSensitivity}
                          onChange={(e) =>
                            setDnaDraft({
                              ...dnaDraft,
                              climatePrefs: {
                                ...dnaDraft.climatePrefs,
                                heatSensitivity:
                                  e.target.value as ProfileDna['climatePrefs']['heatSensitivity']
                              }
                            })
                          }
                          className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
                        >
                          <option value="normal">Bình thường</option>
                          <option value="high_sweat">Dễ nóng / ra mồ hôi</option>
                          <option value="cold_sensitive">Sợ lạnh / cần giữ ấm</option>
                        </select>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="dna-style" className="text-xs">Phong cách chính</Label>
                        <select
                          id="dna-style"
                          value={dnaDraft.styleDna.archetype}
                          onChange={(e) =>
                            setDnaDraft({
                              ...dnaDraft,
                              styleDna: {
                                ...dnaDraft.styleDna,
                                archetype: e.target.value as ProfileDna['styleDna']['archetype']
                              }
                            })
                          }
                          className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
                        >
                          <option value="minimalist">Tối giản</option>
                          <option value="smart_casual">Gọn lịch sự</option>
                          <option value="streetwear">Năng động đường phố</option>
                          <option value="sporty">Thể thao</option>
                        </select>
                      </div>
                    </div>

                    <label className="flex items-center justify-between gap-2 rounded-md border border-border bg-bg px-3 py-2 cursor-pointer">
                      <span className="text-xs text-ink">Ưu tiên áo khoác trượt nước khi trời mưa</span>
                      <Switch
                        checked={dnaDraft.climatePrefs.preferWaterproofOuter}
                        onCheckedChange={(v) =>
                          setDnaDraft({
                            ...dnaDraft,
                            climatePrefs: {
                              ...dnaDraft.climatePrefs,
                              preferWaterproofOuter: Boolean(v)
                            }
                          })
                        }
                      />
                    </label>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div className="space-y-1">
                        <Label htmlFor="dna-colors" className="text-xs">
                          Màu ưa thích (cách bằng dấu phẩy)
                        </Label>
                        <Input
                          id="dna-colors"
                          value={favColorsInput}
                          onChange={(e) => setFavColorsInput(e.target.value)}
                          placeholder="Đen, Trắng, Navy, Kem…"
                          className="h-9 text-xs"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor="dna-never" className="text-xs">
                          Không bao giờ mặc (cách bằng dấu phẩy)
                        </Label>
                        <Input
                          id="dna-never"
                          value={neverWearInput}
                          onChange={(e) => setNeverWearInput(e.target.value)}
                          placeholder="Hồng neon, Da lộn khi mưa…"
                          className="h-9 text-xs"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Nội dung & 3 trụ cột */}
                  <div className="space-y-2.5 pt-3 border-t border-border">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                      Định hướng nội dung (gợi ý mở bài &amp; xu hướng)
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <div className="space-y-1">
                        <Label htmlFor="dna-platform" className="text-xs">Nền tảng chính</Label>
                        <select
                          id="dna-platform"
                          value={dnaDraft.contentDna.mainPlatform}
                          onChange={(e) =>
                            setDnaDraft({
                              ...dnaDraft,
                              contentDna: {
                                ...dnaDraft.contentDna,
                                mainPlatform: e.target.value as ProfileDna['contentDna']['mainPlatform']
                              }
                            })
                          }
                          className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
                        >
                          <option value="youtube">YouTube</option>
                          <option value="tiktok">TikTok</option>
                          <option value="reels">Reels</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2 space-y-1">
                        <Label htmlFor="dna-tone" className="text-xs">Giọng điệu kênh</Label>
                        <Input
                          id="dna-tone"
                          value={dnaDraft.contentDna.tone}
                          onChange={(e) =>
                            setDnaDraft({
                              ...dnaDraft,
                              contentDna: {
                                ...dnaDraft.contentDna,
                                tone: e.target.value
                              }
                            })
                          }
                          maxLength={160}
                          placeholder="Gần gũi, thực tế, không rao giảng…"
                          className="h-9 text-xs"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {([0, 1, 2] as const).map((idx) => (
                        <div key={idx} className="space-y-1">
                          <Label htmlFor={`dna-pillar-${idx}`} className="text-xs">
                            Trụ cột #{idx + 1}
                          </Label>
                          <Input
                            id={`dna-pillar-${idx}`}
                            value={dnaDraft.contentDna.pillars[idx]}
                            onChange={(e) => {
                              const nextPillars: [string, string, string] = [
                                dnaDraft.contentDna.pillars[0],
                                dnaDraft.contentDna.pillars[1],
                                dnaDraft.contentDna.pillars[2]
                              ];
                              nextPillars[idx] = e.target.value;
                              setDnaDraft({
                                ...dnaDraft,
                                contentDna: {
                                  ...dnaDraft.contentDna,
                                  pillars: nextPillars
                                }
                              });
                            }}
                            maxLength={80}
                            className="h-9 text-xs"
                          />
                        </div>
                      ))}
                    </div>
                  </div>

                  {/* Nhịp tập trung & Ngưỡng Kho làm nguội */}
                  <div className="space-y-2.5 pt-3 border-t border-border">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                      Khung tập trung sâu &amp; Ngưỡng Kho Làm Nguội (VND)
                    </p>
                    <div className="space-y-1">
                      <Label htmlFor="dna-dw" className="text-xs">
                        Khung tập trung sâu buổi sáng (đồng bộ Khung ngày mẫu, VD: 08:30 - 11:30)
                      </Label>
                      <Input
                        id="dna-dw"
                        value={dnaDraft.boundaries.deepWorkWindow}
                        onChange={(e) =>
                          setDnaDraft({
                            ...dnaDraft,
                            boundaries: {
                              ...dnaDraft.boundaries,
                              deepWorkWindow: e.target.value
                            }
                          })
                        }
                        placeholder="08:30 - 11:30"
                        className="h-9 font-mono text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {(
                        [
                          ['hours48Max', 'Khóa 48h ≤'],
                          ['days7Max', 'Khóa 7 ngày ≤'],
                          ['days30Max', 'Khóa 30 ngày ≤']
                        ] as const
                      ).map(([field, label]) => (
                        <div key={field} className="space-y-1">
                          <Label htmlFor={`dna-tier-${field}`} className="text-[11px]">
                            {label}
                          </Label>
                          <Input
                            id={`dna-tier-${field}`}
                            type="number"
                            step={50000}
                            min={10000}
                            value={dnaDraft.boundaries.coolingTiersVnd[field]}
                            onChange={(e) =>
                              setDnaDraft({
                                ...dnaDraft,
                                boundaries: {
                                  ...dnaDraft.boundaries,
                                  coolingTiersVnd: {
                                    ...dnaDraft.boundaries.coolingTiersVnd,
                                    [field]: Number(e.target.value) || 0
                                  }
                                }
                              })
                            }
                            className="h-9 font-mono text-xs tabular-nums"
                          />
                          <p className="text-[10px] font-mono tabular-nums text-ink-muted">
                            {(dnaDraft.boundaries.coolingTiersVnd[field] || 0).toLocaleString('vi-VN')}₫
                          </p>
                        </div>
                      ))}
                    </div>
                  </div>

                  {dnaDirty && (
                    <div className="rounded-lg border border-status-warning/40 bg-status-warning-soft/60 px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs text-status-warning-fg">
                      <span>Bạn có thay đổi Hồ sơ DNA chưa lưu. Hãy lưu trước khi rời trang.</span>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={resetDnaDraft}
                        className="bg-surface text-ink"
                      >
                        Huỷ thay đổi
                      </Button>
                    </div>
                  )}

                  <Button type="submit" size="sm" disabled={saveDnaMutation.isPending}>
                    Lưu Hồ sơ DNA
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          {/* Kết nối dịch vụ */}
          <Card className="min-w-0">
            <CardHeader className="flex flex-row items-start justify-between gap-2">
              <div className="min-w-0">
                <CardTitle className="flex items-center gap-2">
                  <SlidersHorizontal className="size-4 text-accent" aria-hidden="true" />
                  <span>Kết nối dịch vụ</span>
                </CardTitle>
                <CardDescription>
                  Các tính năng chưa cấu hình khoá sẽ tự chạy chế độ mẫu và hiện nhãn rõ trên giao diện.
                </CardDescription>
              </div>
              {briefingQuery.isError && (
                <Button
                  type="button"
                  size="xs"
                  variant="outline"
                  onClick={() => void briefingQuery.refetch()}
                  className="shrink-0"
                >
                  <RefreshCw className="size-3.5" aria-hidden="true" />
                  <span>Thử lại</span>
                </Button>
              )}
            </CardHeader>
            <CardContent className="space-y-2">
              {(
                [
                  ['Gemini AI', briefingQuery.data?.runtimeMode.aiLive, 'Tóm tắt sáng, phân tích video, gợi ý phối đồ & mở bài'],
                  ['YouTube Data', briefingQuery.data?.runtimeMode.youtubeApiLive, 'Đọc câu hỏi thật từ bình luận kênh theo dõi'],
                  ['ITAD (Giá game)', briefingQuery.data?.runtimeMode.itadLive, 'Đối chiếu đáy giá lịch sử game Steam VND'],
                  ['TMDB (Phim & chương trình)', briefingQuery.data?.runtimeMode.tmdbLive, 'Tra cứu nhanh áp phích & thông tin phim']
                ] as const
              ).map(([label, live, hint]) => (
                <div
                  key={label}
                  className="rounded-lg border border-border bg-bg px-3 py-2 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-ink">{label}</p>
                    <p className="text-[11px] text-ink-muted truncate">{hint}</p>
                  </div>
                  <Badge
                    className={
                      briefingQuery.isError
                        ? 'bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-[10px] shrink-0'
                        : live
                          ? 'bg-status-success-soft text-status-success-fg border border-status-success/30 text-[10px] shrink-0'
                          : 'bg-surface-2 text-ink-muted border border-border text-[10px] shrink-0'
                    }
                  >
                    {briefingQuery.isLoading
                      ? 'Đang kiểm tra…'
                      : briefingQuery.isError
                        ? 'Không kiểm tra được'
                        : live
                          ? 'Đang chạy'
                          : 'Chưa cấu hình'}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Bảo mật & Công cụ nhà phát triển (thu gọn) */}
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Lock className="size-4 text-accent" aria-hidden="true" />
                <span>Khoá phiên truy cập</span>
              </CardTitle>
              <CardDescription>
                Khoá màn hình bằng mã PIN khi dùng chung máy tính hoặc rời khỏi bàn làm việc.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <Button
                type="button"
                size="sm"
                variant="destructive"
                onClick={() => void logout()}
              >
                <LogOut className="size-3.5" aria-hidden="true" />
                <span>Khoá phiên PIN</span>
              </Button>

              <details className="rounded-lg border border-border bg-bg px-3 py-2">
                <summary className="flex items-center gap-2 text-xs font-semibold text-ink-secondary cursor-pointer py-1">
                  <Wrench className="size-3.5 text-accent" aria-hidden="true" />
                  <span>Công cụ nhà phát triển</span>
                  {briefingQuery.data && briefingQuery.data.runtimeMode.weatherOverride !== 'live' && (
                    <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-[10px]">
                      Đang giả lập thời tiết
                    </Badge>
                  )}
                </summary>
                <div className="space-y-3 pt-3 mt-2 border-t border-border">
                  <div className="space-y-1">
                    <Label htmlFor="dev-weather" className="text-xs">Kịch bản thời tiết thử nghiệm</Label>
                    <select
                      id="dev-weather"
                      value={briefingQuery.data?.runtimeMode.weatherOverride ?? 'live'}
                      onChange={(e) =>
                        weatherOverrideMutation.mutate(e.target.value as WeatherOverridePreset)
                      }
                      className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-xs text-ink"
                    >
                      <option value="live">Thời tiết thực tế (Mặc định)</option>
                      <option value="heavy_rain_oct">Giả lập: Mưa lớn (88% mưa)</option>
                      <option value="extreme_heat_jun">Giả lập: Nắng gắt 37°C</option>
                      <option value="cool_humid_dec">Giả lập: Se lạnh 18°C</option>
                      <option value="dry_warm_mar">Giả lập: Nắng nhẹ đẹp trời</option>
                    </select>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={runCronMutation.isPending}
                    onClick={() => runCronMutation.mutate()}
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    <span>Làm mới bản tin sáng ngay</span>
                  </Button>
                </div>
              </details>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* 5. Tier-3 AI Memory Rules (<= 20 active + 90-day decay) */}
      <MemoryRulesSection />

      {/* Import Preview & Confirmation Dialog */}
      <Dialog open={Boolean(preview)} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">Xem trước dữ liệu trước khi nhập</DialogTitle>
            <DialogDescription>
              Nguồn: <strong>{preview?.sourceLabel}</strong>
            </DialogDescription>
          </DialogHeader>

          {preview && (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg border border-border bg-surface-2 p-2.5">
                  <div className="font-display text-xl font-semibold text-ink tabular-nums">
                    {preview.totalDays}
                  </div>
                  <div className="text-[11px] text-ink-muted">Ngày sẽ nhập</div>
                </div>
                <div className="rounded-lg border border-border bg-surface-2 p-2.5">
                  <div className="font-display text-xl font-semibold text-status-warning-fg tabular-nums">
                    {preview.overwriteDays}
                  </div>
                  <div className="text-[11px] text-ink-muted">Ngày ghi đè</div>
                </div>
                <div className="rounded-lg border border-border bg-surface-2 p-2.5">
                  <div className="font-display text-xl font-semibold text-ink tabular-nums">
                    {preview.appCount}
                  </div>
                  <div className="text-[11px] text-ink-muted">Hồ sơ CV</div>
                </div>
              </div>
              {hasAnySqlData && (
                <p className="text-xs bg-status-warning-soft text-status-warning-fg rounded-lg p-2.5">
                  Hệ thống sẽ bắt buộc tải về một bản sao dự phòng JSON của toàn bộ dữ liệu hiện tại (ngày, CV, quỹ &amp; cài đặt) trước khi ghi đè. Nếu sao lưu lỗi, quá trình nhập sẽ tự dừng.
                </p>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setPreview(null)}>
              Huỷ
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={importing}
              onClick={() => void handleConfirmImport()}
            >
              {importing ? 'Đang nhập dữ liệu…' : 'Xác nhận nhập dữ liệu'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
