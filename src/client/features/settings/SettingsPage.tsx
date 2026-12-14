import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Check,
  Download,
  Image as ImageIcon,
  Loader2,
  LogOut,
  RefreshCw,
  SlidersHorizontal,
  Target,
  Trash2,
  Upload,
  Wrench
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { compressWallpaperImage } from '@/lib/image-pipeline';
import { useAuth } from '@/app/providers/AuthProvider';
import {
  ACCENT_PRESETS,
  type AccentKey,
  type ReducedMotionPref,
  type ThemeMode,
  useTheme
} from '@/app/providers/ThemeProvider';
import {
  PREFERENCES_KEY,
  useDeleteWallpaper,
  usePreferences,
  useUpdatePreferences,
  useUploadWallpaper
} from '@/features/preferences/queries';
import { TrackerLoadGuard } from '@/features/tracker/TrackerLoadGuard';
import { LocationPickerPopover } from '@/features/today/LocationPickerPopover';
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
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/cn';
import { normalizeCity, SUPPORTED_CITY_LIST } from '../../../shared/city';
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
  UserPreferences,
  WeatherOverridePreset
} from '../../../shared/types';

type SettingsTab = 'appearance' | 'personal' | 'data';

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
  const location = useLocation();
  const queryClient = useQueryClient();
  const { logout } = useAuth();
  const { theme, setTheme, accent, setAccent, reducedMotion, setReducedMotion } = useTheme();
  const { preferences } = usePreferences();
  const updatePrefs = useUpdatePreferences();
  const uploadWallpaper = useUploadWallpaper();
  const deleteWallpaper = useDeleteWallpaper();
  const wallpaperInputRef = useRef<HTMLInputElement | null>(null);
  const wallpaperOpacityTimerRef = useRef<number | null>(null);
  const [compressingWallpaper, setCompressingWallpaper] = useState(false);

  useEffect(() => {
    return () => {
      if (wallpaperOpacityTimerRef.current !== null) {
        window.clearTimeout(wallpaperOpacityTimerRef.current);
      }
    };
  }, []);

  const handleWallpaperFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      toast.error('Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.');
      return;
    }
    setCompressingWallpaper(true);
    try {
      let payload: Blob = file;
      try {
        payload = await compressWallpaperImage(file);
      } catch {
        if (file.size > 2 * 1024 * 1024) {
          throw new Error('Ảnh quá lớn (tối đa 2 MB).');
        }
      }
      uploadWallpaper.mutate(payload);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể đọc tệp ảnh.');
    } finally {
      setCompressingWallpaper(false);
    }
  };

  const handleWallpaperOpacityChange = (nextOpacity: number) => {
    const clamped = Math.min(0.65, Math.max(0.1, Math.round(nextOpacity * 100) / 100));
    queryClient.setQueryData<UserPreferences>(PREFERENCES_KEY, (prev) =>
      prev ? { ...prev, wallpaperOpacity: clamped } : { ...preferences, wallpaperOpacity: clamped }
    );
    if (wallpaperOpacityTimerRef.current !== null) {
      window.clearTimeout(wallpaperOpacityTimerRef.current);
    }
    wallpaperOpacityTimerRef.current = window.setTimeout(() => {
      wallpaperOpacityTimerRef.current = null;
      updatePrefs.mutate({ wallpaperOpacity: clamped });
    }, 200);
  };
  const tracker = useTrackerDocs();
  const { state: trackerState, rawDocs, hasAnySqlData, isReady: trackerIsReady } = tracker;
  const putDoc = usePutTrackerDoc();

  const todayVn = useTodayVn();

  const [activeTab, setActiveTab] = useState<SettingsTab>(() =>
    location.hash === '#import' ? 'data' : 'appearance'
  );

  useEffect(() => {
    if (location.hash === '#import') {
      setActiveTab('data');
    }
  }, [location.hash]);

  // Ngữ cảnh cá nhân (backed by ProfileDna API)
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
      dnaDraft.boundaries.coolingTiersVnd.hours48Max !==
        saved.boundaries.coolingTiersVnd.hours48Max ||
      dnaDraft.boundaries.coolingTiersVnd.days7Max !== saved.boundaries.coolingTiersVnd.days7Max ||
      dnaDraft.boundaries.coolingTiersVnd.days30Max !== saved.boundaries.coolingTiersVnd.days30Max
    );
  }, [dnaDraft, dnaQuery.data, favColorsInput, neverWearInput]);

  dnaDirtyRef.current = dnaDirty;

  useEffect(() => {
    if (!dnaQuery.data) return;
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [trackerIsReady, savedRoadmapStart, savedBackbone]);

  const handleSaveRoadmapCycle = (e: React.FormEvent) => {
    e.preventDefault();
    if (!trackerIsReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong.');
      return;
    }
    if (!isDayKey(roadmapStartDraft)) {
      toast.error('Ngày bắt đầu không hợp lệ.');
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
          toast.success(`Đã lưu chu kỳ 90 ngày từ ${formatVnFullDate(roadmapStartDraft)}`);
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
      toast.success('Đã lưu ngữ cảnh cá nhân.');
      void queryClient.invalidateQueries({ queryKey: ['profile-dna'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
      void queryClient.invalidateQueries({ queryKey: ['wardrobe'] });
      void queryClient.invalidateQueries({ queryKey: ['protection'] });
    },
    onError: showSettingsError('Không thể lưu ngữ cảnh cá nhân')
  });

  const handleSaveDna = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dnaDraft) return;
    const rawDw = dnaDraft.boundaries.deepWorkWindow.trim() || '08:30 - 11:30';
    const parsedDw = parseDeepWorkWindow(rawDw);
    if (!parsedDw) {
      toast.error('Khung tập trung sâu cần dạng HH:mm - HH:mm trong 07:35–12:55.');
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
      toast.error('Ngưỡng Chờ mua phải tăng dần (48h < 7 ngày < 30 ngày).');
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
      dnaDraft.contentDna.pillars[0].trim() || 'Chủ đề 1',
      dnaDraft.contentDna.pillars[1].trim() || 'Chủ đề 2',
      dnaDraft.contentDna.pillars[2].trim() || 'Chủ đề 3'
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

  // Connection status & DEV tools
  const briefingQuery = useQuery({
    queryKey: ['briefing', 'today', todayVn],
    queryFn: () => api.getTodayBriefing()
  });
  const weatherOverrideMutation = useMutation({
    mutationFn: (preset: WeatherOverridePreset) => api.setWeatherPreset(preset),
    onSuccess: () => {
      toast.success('Đã chuyển kịch bản thời tiết');
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: showSettingsError('Không thể đổi kịch bản thời tiết')
  });
  const runCronMutation = useMutation({
    mutationFn: () => api.regenerateBriefing(),
    onSuccess: () => {
      toast.success('Đã làm mới dữ liệu hôm nay');
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: showSettingsError('Không thể làm mới dữ liệu')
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
        toast.error('Chưa có bản sao lưu trên máy chủ.');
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
      toast.error('Dữ liệu trên máy chủ chưa tải xong.');
      return;
    }
    setImporting(true);
    try {
      if (hasAnySqlData) {
        try {
          const current = await api.exportTrackerV2();
          downloadJsonBlob(current, `lo-trinh-90-ngay-before-import-${todayVn}.json`);
        } catch (backupErr) {
          toast.error(
            backupErr instanceof Error
              ? `Không thể tạo bản sao lưu trước khi ghi đè (${backupErr.message}).`
              : 'Không thể tạo bản sao lưu trước khi ghi đè.'
          );
          return;
        }
      }
      const res = await api.importTrackerV2(preview.payload);
      await queryClient.invalidateQueries({ queryKey: TRACKER_DOCS_KEY });
      toast.success(
        `Đã nhập ${res.importedDays} ngày (${res.overwrittenDays} ghi đè) và ${res.appCount} CV.`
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

  const currentGrabDays = grabSetOn(trackerState, todayVn);
  const toggleGrabWeekday = (dow: number, checked: boolean) => {
    if (!tracker.isReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong.');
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
          toast.success('Đã cập nhật lịch chạy Grab từ hôm nay');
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
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-5">
        <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
          Cài đặt
        </h1>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => void logout()}
          className="min-h-9 text-status-danger-fg hover:bg-status-danger-soft hover:text-status-danger-fg"
        >
          <LogOut className="size-3.5" aria-hidden="true" />
          <span>Khoá phiên PIN</span>
        </Button>
      </header>

      <TrackerLoadGuard
        isError={tracker.isError}
        error={tracker.error}
        isFetching={tracker.isFetching}
        onRetry={() => void tracker.refetch()}
      />

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as SettingsTab)}
        className="space-y-5"
      >
        <TabsList className="h-auto group-data-[orientation=horizontal]/tabs:h-auto w-full sm:w-fit flex-wrap justify-start gap-1 p-1 bg-surface-2">
          <TabsTrigger
            value="appearance"
            className="flex-none h-auto min-h-9 px-3 py-1.5 text-xs sm:text-sm"
          >
            Giao diện
          </TabsTrigger>
          <TabsTrigger
            value="personal"
            className="flex-none h-auto min-h-9 px-3 py-1.5 text-xs sm:text-sm"
          >
            Cá nhân &amp; Lịch
            {(dnaDirty || roadmapDirty) && (
              <span className="ml-1 size-1.5 rounded-full bg-status-warning inline-block" />
            )}
          </TabsTrigger>
          <TabsTrigger
            value="data"
            className="flex-none h-auto min-h-9 px-3 py-1.5 text-xs sm:text-sm"
          >
            Dữ liệu &amp; Nâng cao
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: GIAO DIỆN */}
        <TabsContent value="appearance">
          <Card className="min-w-0 max-w-2xl">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <SlidersHorizontal className="size-4 text-accent" aria-hidden="true" />
                <span>Hiển thị &amp; Chủ đề</span>
              </CardTitle>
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
                        {active && <Check className="size-3.5" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="pref-weekstart" className="text-xs">
                    Ngày đầu tuần
                  </Label>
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
                  <Label htmlFor="pref-timefmt" className="text-xs">
                    Định dạng giờ
                  </Label>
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
                  <Label htmlFor="pref-calview" className="text-xs">
                    Chế độ Lịch mặc định
                  </Label>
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
                  <Label htmlFor="pref-rm" className="text-xs">
                    Giảm chuyển động
                  </Label>
                  <select
                    id="pref-rm"
                    value={reducedMotion}
                    onChange={(e) =>
                      handleReducedMotionChange(e.target.value as ReducedMotionPref)
                    }
                    className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-sm text-ink"
                  >
                    <option value="system">Theo hệ điều hành</option>
                    <option value="always">Luôn giảm</option>
                    <option value="never">Đầy đủ</option>
                  </select>
                </div>
              </div>

              <label className="flex items-center justify-between gap-3 rounded-lg border border-border bg-bg px-3 py-2.5 cursor-pointer">
                <span className="text-xs font-medium text-ink">
                  Hiện Khung ngày mẫu trên Hôm nay
                </span>
                <Switch
                  checked={preferences.showTemplateSchedule}
                  onCheckedChange={(v) =>
                    updatePrefs.mutate({ showTemplateSchedule: Boolean(v) })
                  }
                />
              </label>

              {/* Ảnh nền tuỳ chỉnh (mặc định tắt) */}
              <div className="rounded-lg border border-border bg-bg p-3 space-y-3">
                <label className="flex items-center justify-between gap-3 cursor-pointer">
                  <span className="inline-flex items-center gap-2 text-xs font-medium text-ink">
                    <ImageIcon className="size-3.5 text-ink-muted" aria-hidden="true" />
                    <span>Ảnh nền tuỳ chỉnh</span>
                  </span>
                  <Switch
                    aria-label="Bật ảnh nền tuỳ chỉnh"
                    checked={preferences.wallpaperEnabled}
                    onCheckedChange={(v) =>
                      updatePrefs.mutate({ wallpaperEnabled: Boolean(v) })
                    }
                  />
                </label>

                {(preferences.wallpaperEnabled || Boolean(preferences.wallpaperUrl)) && (
                  <div className="space-y-3 pt-2.5 border-t border-border">
                    <div className="flex flex-wrap items-center gap-3">
                      {preferences.wallpaperUrl && (
                        <div className="h-12 w-20 rounded-md border border-border overflow-hidden bg-surface shrink-0">
                          <img
                            src={preferences.wallpaperUrl}
                            alt="Xem trước ảnh nền"
                            className="size-full object-cover"
                          />
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={wallpaperInputRef}
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={(e) => void handleWallpaperFileChange(e)}
                          className="sr-only"
                          aria-label="Chọn tệp ảnh nền"
                        />
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={compressingWallpaper || uploadWallpaper.isPending}
                          onClick={() => wallpaperInputRef.current?.click()}
                        >
                          {compressingWallpaper || uploadWallpaper.isPending ? (
                            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Upload className="size-3.5" aria-hidden="true" />
                          )}
                          <span>{preferences.wallpaperUrl ? 'Đổi ảnh' : 'Tải ảnh lên'}</span>
                        </Button>
                        {preferences.wallpaperUrl && (
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={deleteWallpaper.isPending}
                            onClick={() => deleteWallpaper.mutate()}
                            className="text-ink-muted hover:text-status-danger-fg"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                            <span>Xoá ảnh</span>
                          </Button>
                        )}
                      </div>
                    </div>

                    {preferences.wallpaperEnabled && preferences.wallpaperUrl && (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs">
                          <Label htmlFor="pref-wallpaper-opacity" className="text-xs text-ink-secondary">
                            Độ rõ ảnh nền
                          </Label>
                          <span className="font-mono tabular-nums text-ink-muted">
                            {Math.round(preferences.wallpaperOpacity * 100)}%
                          </span>
                        </div>
                        <input
                          id="pref-wallpaper-opacity"
                          type="range"
                          min={0.1}
                          max={0.65}
                          step={0.05}
                          value={preferences.wallpaperOpacity}
                          onChange={(e) => handleWallpaperOpacityChange(Number(e.target.value))}
                          className="w-full accent-[var(--accent)] cursor-pointer"
                        />
                      </div>
                    )}
                  </div>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: CÁ NHÂN & LỊCH */}
        <TabsContent value="personal">
          <div className="grid gap-5 lg:grid-cols-2 items-start">
            <div className="space-y-5 min-w-0">
              {/* Lịch Grab */}
              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle className="text-base">
                    Ngày chạy Grab{' '}
                    <span className="font-mono text-xs font-normal text-ink-muted">
                      (áp dụng từ {formatDdMmVn(todayVn)})
                    </span>
                  </CardTitle>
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

                  <details className="rounded-lg border border-border bg-bg px-3 py-2">
                    <summary className="text-xs font-medium text-ink-secondary hover:text-ink cursor-pointer py-1">
                      9 luật giữ nhịp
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

              {/* Chu kỳ Lộ trình 90 ngày */}
              <Card className="min-w-0">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <CardTitle className="flex items-center gap-2 text-base">
                      <Target className="size-4 text-accent" aria-hidden="true" />
                      <span>Chu kỳ Lộ trình 90 ngày</span>
                    </CardTitle>
                    {roadmapDirty && (
                      <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-[11px]">
                        Chưa lưu
                      </Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSaveRoadmapCycle} className="space-y-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="roadmap-start-date" className="text-xs">
                        Ngày bắt đầu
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
                          {formatVnFullDate(roadmapStartDraft)} →{' '}
                          {formatVnFullDate(roadmapEndVn(roadmapStartDraft))} (
                          {planWeeksCount(roadmapStartDraft)} tuần)
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <Label htmlFor="roadmap-backbone" className="text-xs">
                          Mục tiêu chính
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
                        Mặc định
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

            {/* Ngữ cảnh cá nhân */}
            {dnaDraft && (
              <Card className="min-w-0">
                <CardHeader>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <CardTitle className="text-base">Ngữ cảnh cá nhân</CardTitle>
                    {dnaDirty && (
                      <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-[11px]">
                        Chưa lưu
                      </Badge>
                    )}
                  </div>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleSaveDna} className="space-y-4">
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                        Thời tiết &amp; Trang phục
                      </p>
                      <div className="rounded-lg border border-border bg-bg p-3 flex flex-wrap items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-ink">
                            Vị trí thời tiết (Định vị GPS / Chọn khu vực)
                          </p>
                          <p className="text-[11px] text-ink-muted">
                            Dùng đúng toạ độ khu vực bạn chọn để dự báo thời tiết và gợi ý trang phục.
                          </p>
                        </div>
                        <LocationPickerPopover
                          currentName={
                            dnaDraft.climatePrefs.locationName?.trim() ||
                            (normalizeCity(dnaDraft.climatePrefs.city) === 'hcm'
                              ? 'TP.HCM'
                              : 'Đà Nẵng')
                          }
                          currentSource={dnaDraft.climatePrefs.locationSource}
                        />
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div className="space-y-1">
                          <Label htmlFor="dna-city" className="text-xs">
                            Thành phố mặc định
                          </Label>
                          <select
                            id="dna-city"
                            value={normalizeCity(dnaDraft.climatePrefs.city)}
                            onChange={(e) =>
                              setDnaDraft({
                                ...dnaDraft,
                                climatePrefs: {
                                  ...dnaDraft.climatePrefs,
                                  city: e.target.value as SupportedCity,
                                  locationName: null,
                                  latitude: null,
                                  longitude: null,
                                  locationSource: 'preset'
                                }
                              })
                            }
                            className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
                          >
                            {SUPPORTED_CITY_LIST.map((c) => (
                              <option key={c.id} value={c.id}>
                                {c.name}
                              </option>
                            ))}
                          </select>
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="dna-commute" className="text-xs">
                            Di chuyển
                          </Label>
                          <select
                            id="dna-commute"
                            value={dnaDraft.climatePrefs.commuteMode}
                            onChange={(e) =>
                              setDnaDraft({
                                ...dnaDraft,
                                climatePrefs: {
                                  ...dnaDraft.climatePrefs,
                                  commuteMode:
                                    e.target.value as ProfileDna['climatePrefs']['commuteMode']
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
                          <Label htmlFor="dna-heat" className="text-xs">
                            Nhạy cảm nhiệt
                          </Label>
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
                            <option value="high_sweat">Dễ nóng</option>
                            <option value="cold_sensitive">Sợ lạnh</option>
                          </select>
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="dna-style" className="text-xs">
                            Phong cách
                          </Label>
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
                            <option value="streetwear">Đường phố</option>
                            <option value="sporty">Thể thao</option>
                          </select>
                        </div>
                      </div>

                      <label className="flex items-center justify-between gap-2 rounded-md border border-border bg-bg px-3 py-2 cursor-pointer">
                        <span className="text-xs text-ink">Ưu tiên áo khoác trượt nước khi mưa</span>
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
                            Màu ưa thích
                          </Label>
                          <Input
                            id="dna-colors"
                            value={favColorsInput}
                            onChange={(e) => setFavColorsInput(e.target.value)}
                            placeholder="Đen, Trắng, Navy…"
                            className="h-9 text-xs"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="dna-never" className="text-xs">
                            Tránh mặc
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

                    <div className="space-y-2.5 pt-3 border-t border-border">
                      <p className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                        Nội dung
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                        <div className="space-y-1">
                          <Label htmlFor="dna-platform" className="text-xs">
                            Nền tảng
                          </Label>
                          <select
                            id="dna-platform"
                            value={dnaDraft.contentDna.mainPlatform}
                            onChange={(e) =>
                              setDnaDraft({
                                ...dnaDraft,
                                contentDna: {
                                  ...dnaDraft.contentDna,
                                  mainPlatform:
                                    e.target.value as ProfileDna['contentDna']['mainPlatform']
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
                          <Label htmlFor="dna-tone" className="text-xs">
                            Giọng điệu
                          </Label>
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
                            placeholder="Gần gũi, thực tế…"
                            className="h-9 text-xs"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        {([0, 1, 2] as const).map((idx) => (
                          <div key={idx} className="space-y-1">
                            <Label htmlFor={`dna-pillar-${idx}`} className="text-xs">
                              Chủ đề #{idx + 1}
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

                    <div className="space-y-2.5 pt-3 border-t border-border">
                      <p className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                        Tập trung &amp; Ngưỡng Chờ mua (VNĐ)
                      </p>
                      <div className="space-y-1">
                        <Label htmlFor="dna-dw" className="text-xs">
                          Khung tập trung sáng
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
                            ['hours48Max', '48h ≤'],
                            ['days7Max', '7 ngày ≤'],
                            ['days30Max', '30 ngày ≤']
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
                              {(dnaDraft.boundaries.coolingTiersVnd[field] || 0).toLocaleString(
                                'vi-VN'
                              )}
                              ₫
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2 pt-1">
                      {dnaDirty && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={resetDnaDraft}
                        >
                          Huỷ thay đổi
                        </Button>
                      )}
                      <Button type="submit" size="sm" disabled={saveDnaMutation.isPending}>
                        Lưu ngữ cảnh
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>

        {/* TAB 3: DỮ LIỆU & NÂNG CAO */}
        <TabsContent value="data" className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2 items-start">
            {/* Dữ liệu & Sao lưu */}
            <Card id="import" className="min-w-0">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Upload className="size-4 text-accent" aria-hidden="true" />
                  <span>Dữ liệu &amp; Sao lưu</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="justify-start h-10"
                    onClick={handleLoadFromLocalStorage}
                  >
                    <Upload className="size-4 text-accent" aria-hidden="true" />
                    <span>1. Nhập từ dữ liệu đã lưu trên trình duyệt</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    className="justify-start h-10"
                    onClick={() => void handleLoadFromVpsBackup()}
                  >
                    <Upload className="size-4 text-accent" aria-hidden="true" />
                    <span>2. Nhập từ bản sao lưu trên máy chủ</span>
                  </Button>

                  <label className="inline-flex items-center gap-2 h-10 px-3 rounded-md border border-border bg-background hover:bg-muted text-sm font-medium cursor-pointer transition-colors">
                    <Upload className="size-4 text-accent" aria-hidden="true" />
                    <span>3. Nhập từ tệp sao lưu (.json)</span>
                    <input
                      type="file"
                      accept="application/json,.json"
                      onChange={(e) => void handleLoadFromJsonFile(e)}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
                  <Button type="button" onClick={() => void handleExportV2()}>
                    <Download className="size-4" aria-hidden="true" />
                    <span>Xuất sao lưu</span>
                  </Button>
                  <a
                    href="/classic"
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border border-border text-xs font-medium text-ink-secondary hover:bg-surface-2 hover:text-ink"
                  >
                    <Archive className="size-3.5" aria-hidden="true" />
                    <span>Mở bản Lộ trình cũ</span>
                  </a>
                </div>
              </CardContent>
            </Card>

            {/* Kết nối dịch vụ */}
            <Card className="min-w-0">
              <CardHeader className="flex flex-row items-center justify-between gap-2">
                <CardTitle className="text-base">Kết nối dịch vụ</CardTitle>
                {briefingQuery.isError && (
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={() => void briefingQuery.refetch()}
                  >
                    <RefreshCw className="size-3.5" aria-hidden="true" />
                    <span>Thử lại</span>
                  </Button>
                )}
              </CardHeader>
              <CardContent className="space-y-2">
                {(
                  [
                    ['Gemini AI', briefingQuery.data?.runtimeMode.aiLive],
                    ['YouTube Data', briefingQuery.data?.runtimeMode.youtubeApiLive],
                    ['Giá game Steam', briefingQuery.data?.runtimeMode.itadLive],
                    ['TMDB (Phim)', briefingQuery.data?.runtimeMode.tmdbLive]
                  ] as const
                ).map(([label, live]) => (
                  <div
                    key={label}
                    className="rounded-lg border border-border bg-bg px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-medium text-ink">{label}</span>
                    <Badge
                      className={
                        briefingQuery.isError
                          ? 'bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-[10px]'
                          : live
                            ? 'bg-status-success-soft text-status-success-fg border border-status-success/30 text-[10px]'
                            : 'bg-surface-2 text-ink-muted border border-border text-[10px]'
                      }
                    >
                      {briefingQuery.isLoading
                        ? 'Đang kiểm tra…'
                        : briefingQuery.isError
                          ? 'Lỗi'
                          : live
                            ? 'Đang chạy'
                            : 'Chưa cấu hình'}
                    </Badge>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <MemoryRulesSection />

          {import.meta.env.DEV && (
            <details className="rounded-xl border border-border bg-surface px-4 py-3">
              <summary className="flex items-center gap-2 text-xs font-semibold text-ink-secondary cursor-pointer py-1">
                <Wrench className="size-3.5 text-accent" aria-hidden="true" />
                <span>Công cụ phát triển (DEV)</span>
                {briefingQuery.data && briefingQuery.data.runtimeMode.weatherOverride !== 'live' && (
                  <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-[10px]">
                    Giả lập thời tiết
                  </Badge>
                )}
              </summary>
              <div className="space-y-3 pt-3 mt-2 border-t border-border max-w-md">
                <div className="space-y-1">
                  <Label htmlFor="dev-weather" className="text-xs">
                    Kịch bản thời tiết
                  </Label>
                  <select
                    id="dev-weather"
                    value={briefingQuery.data?.runtimeMode.weatherOverride ?? 'live'}
                    onChange={(e) =>
                      weatherOverrideMutation.mutate(e.target.value as WeatherOverridePreset)
                    }
                    className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-xs text-ink"
                  >
                    <option value="live">Thời tiết thực tế</option>
                    <option value="heavy_rain_oct">Giả lập: Mưa lớn</option>
                    <option value="extreme_heat_jun">Giả lập: Nắng gắt 37°C</option>
                    <option value="cool_humid_dec">Giả lập: Se lạnh 18°C</option>
                    <option value="dry_warm_mar">Giả lập: Nắng nhẹ</option>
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
                  <span>Làm mới bản tin sáng</span>
                </Button>
              </div>
            </details>
          )}
        </TabsContent>
      </Tabs>

      {/* Import Preview Dialog */}
      <Dialog open={Boolean(preview)} onOpenChange={(o) => !o && setPreview(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">Xem trước trước khi nhập</DialogTitle>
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
                  <div className="text-[11px] text-ink-muted">Ngày nhập</div>
                </div>
                <div className="rounded-lg border border-border bg-surface-2 p-2.5">
                  <div className="font-display text-xl font-semibold text-status-warning-fg tabular-nums">
                    {preview.overwriteDays}
                  </div>
                  <div className="text-[11px] text-ink-muted">Ghi đè</div>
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
                  Bản sao lưu dữ liệu hiện tại sẽ tự tải về trước khi ghi đè.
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
              {importing ? 'Đang nhập…' : 'Xác nhận nhập'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
