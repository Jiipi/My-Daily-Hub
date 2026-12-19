import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  CalendarDays,
  Check,
  Download,
  Image as ImageIcon,
  Keyboard,
  Loader2,
  RefreshCw,
  Save,
  SlidersHorizontal,
  Target,
  Trash2,
  Upload,
  Wrench
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { compressWallpaperImage } from '@/lib/image-pipeline';
import { getCmdShortcutLabel } from '@/lib/platform';
import {
  ACCENT_PRESETS,
  type AccentKey,
  type DensityMode,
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
import { AccountSecuritySection } from './AccountSecuritySection';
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
import { PageHeader } from '@/components/ui/page-header';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-blocks';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/cn';
import { normalizeCity } from '../../../shared/city';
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

const WALLPAPER_OPACITY_PRESETS: Array<{ label: string; value: number }> = [
  { label: 'Nhẹ 20%', value: 0.2 },
  { label: 'Vừa 35%', value: 0.35 },
  { label: 'Rõ 50%', value: 0.5 }
];

function splitDeepWorkTimes(raw: string): { start: string; end: string } {
  const m = raw.trim().match(/^(\d{2}:\d{2})\s*[-–]\s*(\d{2}:\d{2})$/);
  if (m) return { start: m[1], end: m[2] };
  return { start: '08:30', end: '11:30' };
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
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();
  const {
    theme,
    resolvedTheme,
    setTheme,
    accent,
    setAccent,
    customAccentHex,
    setCustomAccentHex,
    density,
    setDensity,
    reducedMotion,
    setReducedMotion
  } = useTheme();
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

  const handleWallpaperOpacityChange = (nextOpacity: number, immediate = false) => {
    const clamped = Math.min(0.65, Math.max(0.1, Math.round(nextOpacity * 100) / 100));
    queryClient.setQueryData<UserPreferences>(PREFERENCES_KEY, (prev) =>
      prev ? { ...prev, wallpaperOpacity: clamped } : { ...preferences, wallpaperOpacity: clamped }
    );
    if (wallpaperOpacityTimerRef.current !== null) {
      window.clearTimeout(wallpaperOpacityTimerRef.current);
      wallpaperOpacityTimerRef.current = null;
    }
    if (immediate) {
      updatePrefs.mutate({ wallpaperOpacity: clamped });
      return;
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

  const [activeTab, setActiveTab] = useState<SettingsTab>(() => {
    if (
      location.hash === '#import' ||
      location.hash === '#account' ||
      location.hash === '#security'
    ) {
      return 'data';
    }
    const t = searchParams.get('tab');
    return t === 'personal' || t === 'data' ? t : 'appearance';
  });

  const handleTabChange = (next: SettingsTab) => {
    setActiveTab(next);
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === 'appearance') p.delete('tab');
        else p.set('tab', next);
        return p.toString() === prev.toString() ? prev : p;
      },
      { replace: true }
    );
  };

  useEffect(() => {
    if (
      location.hash === '#import' ||
      location.hash === '#account' ||
      location.hash === '#security'
    ) {
      setActiveTab('data');
      const targetId = location.hash.slice(1);
      window.setTimeout(() => {
        document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 90);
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
    if (hasInitializedDnaRef.current && dnaDirtyRef.current) {
      // Vẫn đồng bộ các trường vị trí thời tiết vừa đổi qua LocationPickerPopover để không ghi đè lại toạ độ cũ
      const liveClimate = dnaQuery.data.climatePrefs;
      setDnaDraft((prev) =>
        prev
          ? {
              ...prev,
              climatePrefs: {
                ...prev.climatePrefs,
                city: normalizeCity(liveClimate.city),
                locationName: liveClimate.locationName,
                latitude: liveClimate.latitude,
                longitude: liveClimate.longitude,
                locationSource: liveClimate.locationSource
              }
            }
          : prev
      );
      return;
    }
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

  const submitRoadmapCycle = (): boolean => {
    if (!trackerIsReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong.');
      return false;
    }
    if (!isDayKey(roadmapStartDraft)) {
      toast.error('Ngày bắt đầu không hợp lệ.');
      return false;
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
    return true;
  };

  const handleSaveRoadmapCycle = (e: React.FormEvent) => {
    e.preventDefault();
    submitRoadmapCycle();
  };

  const handleResetRoadmapCycle = () => {
    setRoadmapStartDraft(ROADMAP_START_VN);
    setBackboneDraft(ROADMAP_BACKBONE_DEFAULT);
  };

  const revertRoadmapDraft = () => {
    setRoadmapStartDraft(savedRoadmapStart);
    setBackboneDraft(savedBackbone);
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

  const submitDna = (): boolean => {
    if (!dnaDraft) return false;
    const rawDw = dnaDraft.boundaries.deepWorkWindow.trim() || '08:30 - 11:30';
    const parsedDw = parseDeepWorkWindow(rawDw);
    if (!parsedDw) {
      toast.error('Khung tập trung sâu cần nằm trong khoảng 07:35–12:55 và giờ kết thúc sau giờ bắt đầu.');
      return false;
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
      return false;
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
    const liveClimate = dnaQuery.data?.climatePrefs;
    saveDnaMutation.mutate({
      ...dnaDraft,
      climatePrefs: {
        ...dnaDraft.climatePrefs,
        ...(liveClimate
          ? {
              city: normalizeCity(liveClimate.city),
              locationName: liveClimate.locationName,
              latitude: liveClimate.latitude,
              longitude: liveClimate.longitude,
              locationSource: liveClimate.locationSource
            }
          : {})
      },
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
    return true;
  };

  const handleSaveDna = (e: React.FormEvent) => {
    e.preventDefault();
    submitDna();
  };

  const handleDiscardAllPersonal = () => {
    if (roadmapDirty) revertRoadmapDraft();
    if (dnaDirty) resetDnaDraft();
  };

  const handleSaveAllPersonal = () => {
    if (roadmapDirty) submitRoadmapCycle();
    if (dnaDirty) submitDna();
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

  const handleCustomAccentChange = (hex: string) => {
    setCustomAccentHex(hex);
    if (accent !== 'custom') {
      setAccent('custom');
    }
  };

  const handleDensityChange = (next: DensityMode) => {
    setDensity(next);
    updatePrefs.mutate({ density: next });
  };

  const handleReducedMotionChange = (next: ReducedMotionPref) => {
    setReducedMotion(next);
    updatePrefs.mutate({ reducedMotion: next });
  };

  const deepWorkParts = useMemo(
    () => splitDeepWorkTimes(dnaDraft?.boundaries.deepWorkWindow ?? '08:30 - 11:30'),
    [dnaDraft?.boundaries.deepWorkWindow]
  );

  const shortcutItems = useMemo(
    () => [
      { keys: getCmdShortcutLabel(), desc: 'Mở Bảng lệnh nhanh (đi tới trang, đổi theme)' },
      { keys: 'N', desc: 'Mở Thêm nhanh (Việc, Sự kiện, Link, Chờ mua)' },
      { keys: '1 / T', desc: 'Về trang Hôm nay' },
      { keys: '2', desc: 'Mở Lịch tuần / tháng' },
      { keys: '3', desc: 'Mở danh sách Việc' },
      { keys: '4', desc: 'Mở Thói quen & Tuần' },
      { keys: 'Esc', desc: 'Đóng hộp thoại hoặc bảng lệnh' }
    ],
    []
  );

  return (
    <div className="space-y-4">
      <Tabs
        value={activeTab}
        onValueChange={(v) => handleTabChange(v as SettingsTab)}
        className="space-y-4"
      >
        <PageHeader
          title="Cài đặt"
          description="Tuỳ chỉnh giao diện, lịch trình cá nhân, quy tắc gợi ý và sao lưu dữ liệu."
        >
          <TabsList className="w-full sm:w-fit">
            <TabsTrigger value="appearance" className="flex-none px-3 text-xs">
              Giao diện
            </TabsTrigger>
            <TabsTrigger value="personal" className="flex-none px-3 text-xs">
              Cá nhân &amp; Lịch
              {(dnaDirty || roadmapDirty) && (
                <span className="ml-1 size-1.5 rounded-full bg-status-warning inline-block" />
              )}
            </TabsTrigger>
            <TabsTrigger value="data" className="flex-none px-3 text-xs">
              Tài khoản &amp; Dữ liệu
            </TabsTrigger>
          </TabsList>
        </PageHeader>

        <TrackerLoadGuard
          isError={tracker.isError}
          error={tracker.error}
          isFetching={tracker.isFetching}
          onRetry={() => void tracker.refetch()}
        />

        {/* TAB 1: GIAO DIỆN — Cân bằng 2 cột Desktop (Chủ đề & Ảnh nền + Lịch & Phím tắt) */}
        <TabsContent value="appearance">
          <div className="grid gap-5 lg:grid-cols-2 items-start">
            {/* Cột trái: Chủ đề & Ảnh nền */}
            <Card className="min-w-0">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <SlidersHorizontal className="size-4 text-accent" aria-hidden="true" />
                  <span>Chủ đề &amp; Ảnh nền</span>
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
                          'min-h-10 sm:min-h-9 rounded-md border text-xs font-medium cursor-pointer transition-colors',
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
                      const swatchColor = resolvedTheme === 'dark' ? p.swatchDark : p.swatch;
                      return (
                        <button
                          key={p.key}
                          type="button"
                          onClick={() => handleAccentChange(p.key)}
                          aria-pressed={active}
                          className={cn(
                            'inline-flex items-center gap-2 rounded-lg border px-3 min-h-10 sm:min-h-9 text-xs font-medium cursor-pointer transition-colors',
                            active
                              ? 'border-accent bg-accent-soft text-accent-soft-fg font-semibold'
                              : 'border-border bg-bg text-ink [@media(hover:hover)]:hover:bg-surface-2'
                          )}
                        >
                          <span
                            className="size-3.5 rounded-full border border-border-strong shrink-0"
                            style={{ backgroundColor: swatchColor }}
                            aria-hidden="true"
                          />
                          <span>{p.label}</span>
                          {active && <Check className="size-3.5" aria-hidden="true" />}
                        </button>
                      );
                    })}

                    <label
                      className={cn(
                        'relative inline-flex items-center gap-2 rounded-lg border px-3 min-h-10 sm:min-h-9 text-xs font-medium cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-ring/40',
                        accent === 'custom'
                          ? 'border-accent bg-accent-soft text-accent-soft-fg font-semibold'
                          : 'border-border bg-bg text-ink [@media(hover:hover)]:hover:bg-surface-2'
                      )}
                    >
                      <input
                        type="color"
                        aria-label="Chọn màu điểm nhấn tuỳ chỉnh"
                        value={customAccentHex}
                        onClick={() => {
                          if (accent !== 'custom') handleAccentChange('custom');
                        }}
                        onChange={(e) => handleCustomAccentChange(e.target.value)}
                        className="sr-only"
                      />
                      <span
                        className="size-3.5 rounded-full border border-border-strong shrink-0"
                        style={{ backgroundColor: customAccentHex }}
                        aria-hidden="true"
                      />
                      <span>Tự chọn</span>
                      <span className="font-mono text-xs uppercase opacity-75">
                        {customAccentHex}
                      </span>
                      {accent === 'custom' && <Check className="size-3.5" aria-hidden="true" />}
                    </label>
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-medium text-ink">Mật độ không gian</span>
                  <div className="grid grid-cols-2 gap-2">
                    {(
                      [
                        ['comfortable', 'Thoáng (Chuẩn)'],
                        ['compact', 'Gọn (Nhiều dữ liệu)']
                      ] as const
                    ).map(([d, label]) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => handleDensityChange(d)}
                        aria-pressed={density === d}
                        className={cn(
                          'min-h-10 sm:min-h-9 rounded-lg border text-xs font-medium cursor-pointer transition-colors',
                          density === d
                            ? 'border-accent bg-accent-soft text-accent-soft-fg font-semibold'
                            : 'border-border bg-bg text-ink-secondary [@media(hover:hover)]:hover:bg-surface-2'
                        )}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="pref-rm" className="text-xs">
                    Giảm chuyển động
                  </Label>
                  <Select
                    id="pref-rm"
                    value={reducedMotion}
                    onChange={(e) =>
                      handleReducedMotionChange(e.target.value as ReducedMotionPref)
                    }
                  >
                    <option value="system">Theo hệ điều hành</option>
                    <option value="always">Luôn giảm</option>
                    <option value="never">Đầy đủ</option>
                  </Select>
                </div>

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
                            className="min-h-10 sm:min-h-8"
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
                              className="min-h-10 sm:min-h-8 text-ink-muted hover:text-status-danger-fg"
                            >
                              <Trash2 className="size-3.5" aria-hidden="true" />
                              <span>Xoá ảnh</span>
                            </Button>
                          )}
                        </div>
                      </div>

                      {preferences.wallpaperEnabled && preferences.wallpaperUrl && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between text-xs">
                            <Label
                              htmlFor="pref-wallpaper-opacity"
                              className="text-xs text-ink-secondary"
                            >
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
                          <div
                            className="grid grid-cols-3 gap-1.5 pt-0.5"
                            role="group"
                            aria-label="Mức độ rõ ảnh nền nhanh"
                          >
                            {WALLPAPER_OPACITY_PRESETS.map((preset) => {
                              const active = Math.abs(preferences.wallpaperOpacity - preset.value) < 0.025;
                              return (
                                <button
                                  key={preset.label}
                                  type="button"
                                  aria-pressed={active}
                                  onClick={() => handleWallpaperOpacityChange(preset.value, true)}
                                  className={cn(
                                    'min-h-9 sm:min-h-8 cursor-pointer rounded-md border text-xs font-medium transition-colors',
                                    active
                                      ? 'border-accent bg-accent-soft text-accent-soft-fg'
                                      : 'border-border bg-surface text-ink-secondary hover:text-ink'
                                  )}
                                >
                                  {preset.label}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>

            {/* Cột phải: Lịch & Phím tắt */}
            <div className="space-y-5 min-w-0">
              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <CalendarDays className="size-4 text-accent" aria-hidden="true" />
                    <span>Hiển thị Lịch</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="pref-weekstart" className="text-xs">
                        Ngày đầu tuần
                      </Label>
                      <Select
                        id="pref-weekstart"
                        value={String(preferences.weekStartsOn)}
                        onChange={(e) =>
                          updatePrefs.mutate({ weekStartsOn: Number(e.target.value) as 0 | 1 })
                        }
                      >
                        <option value="1">Thứ Hai</option>
                        <option value="0">Chủ Nhật</option>
                      </Select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pref-timefmt" className="text-xs">
                        Định dạng giờ
                      </Label>
                      <Select
                        id="pref-timefmt"
                        value={preferences.timeFormat}
                        onChange={(e) =>
                          updatePrefs.mutate({ timeFormat: e.target.value as '24h' | '12h' })
                        }
                      >
                        <option value="24h">24 giờ (14:30)</option>
                        <option value="12h">12 giờ (2:30 PM)</option>
                      </Select>
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label htmlFor="pref-calview" className="text-xs">
                        Chế độ Lịch mặc định
                      </Label>
                      <Select
                        id="pref-calview"
                        value={preferences.defaultCalendarView}
                        onChange={(e) =>
                          updatePrefs.mutate({
                            defaultCalendarView: e.target.value as CalendarViewMode
                          })
                        }
                      >
                        <option value="week">Tuần</option>
                        <option value="month">Tháng</option>
                        <option value="day">Ngày</option>
                        <option value="agenda">Lịch trình</option>
                      </Select>
                    </div>
                  </div>

                  <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-bg px-3 py-2.5 cursor-pointer">
                    <span className="text-xs font-medium text-ink">
                      Hiện Khung ngày mẫu trên Hôm nay và Lịch
                    </span>
                    <Switch
                      checked={preferences.showTemplateSchedule}
                      onCheckedChange={(v) =>
                        updatePrefs.mutate({ showTemplateSchedule: Boolean(v) })
                      }
                    />
                  </label>

                  <label className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border bg-bg px-3 py-2.5 cursor-pointer">
                    <div className="min-w-0">
                      <span className="block text-xs font-medium text-ink">
                        Chế độ Lộ trình 90 ngày trên Hôm nay
                      </span>
                      <span className="block text-xs text-ink-muted mt-0.5">
                        Hiện thêm thẻ nhật ký Lộ trình (Grab / Giờ IT / CV / Tiết kiệm) ở cuối trang Hôm nay.
                      </span>
                    </div>
                    <Switch
                      checked={preferences.roadmapModeEnabled}
                      onCheckedChange={(v) =>
                        updatePrefs.mutate({ roadmapModeEnabled: Boolean(v) })
                      }
                    />
                  </label>
                </CardContent>
              </Card>

              <Card className="min-w-0">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <Keyboard className="size-4 text-accent" aria-hidden="true" />
                    <span>Phím tắt bàn phím</span>
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <ul className="divide-y divide-border/70">
                    {shortcutItems.map((sc) => (
                      <li
                        key={sc.keys}
                        className="flex items-center justify-between gap-3 py-2 first:pt-0 last:pb-0 text-xs"
                      >
                        <span className="text-ink-secondary">{sc.desc}</span>
                        <kbd className="shrink-0 rounded-md border border-border bg-surface-2 px-2 py-0.5 font-mono text-xs font-medium text-ink">
                          {sc.keys}
                        </kbd>
                      </li>
                    ))}
                  </ul>
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: CÁ NHÂN & LỊCH */}
        <TabsContent value="personal" className="space-y-5">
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
                      <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-xs">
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
                        className="font-mono h-10 sm:h-9 bg-bg"
                      />
                      {isDayKey(roadmapStartDraft) && (
                        <p className="text-xs font-mono tabular-nums text-ink-muted">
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
                        <span className="text-xs font-mono tabular-nums text-ink-muted">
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
                        className="min-h-10 sm:min-h-8 text-xs text-ink-muted hover:text-ink"
                      >
                        Mặc định
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={putDoc.isPending || !trackerIsReady || !isDayKey(roadmapStartDraft)}
                        className="min-h-10 sm:min-h-8"
                      >
                        {putDoc.isPending ? 'Đang lưu…' : 'Lưu lộ trình'}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            </div>

            {/* Ngữ cảnh cá nhân — có Skeleton & ErrorState rõ ràng */}
            {dnaQuery.isLoading ? (
              <Card className="min-w-0" aria-busy="true" aria-label="Đang tải ngữ cảnh cá nhân">
                <CardHeader>
                  <Skeleton className="h-5 w-40" />
                </CardHeader>
                <CardContent className="space-y-4">
                  <Skeleton className="h-14 w-full rounded-lg" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <Skeleton className="h-10 rounded-md" />
                    <Skeleton className="h-10 rounded-md" />
                    <Skeleton className="h-10 rounded-md" />
                    <Skeleton className="h-10 rounded-md" />
                  </div>
                  <Skeleton className="h-24 w-full rounded-lg" />
                </CardContent>
              </Card>
            ) : dnaQuery.isError ? (
              <ErrorState
                title="Không tải được Ngữ cảnh cá nhân"
                description={
                  dnaQuery.error instanceof Error
                    ? dnaQuery.error.message
                    : 'Kết nối tạm gián đoạn. Thử tải lại cấu hình cá nhân của bạn.'
                }
                onRetry={() => void dnaQuery.refetch()}
              />
            ) : (
              dnaDraft && (
                <Card className="min-w-0">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <CardTitle className="text-base">Ngữ cảnh cá nhân</CardTitle>
                      {dnaDirty && (
                        <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-xs">
                          Chưa lưu
                        </Badge>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent>
                    <form onSubmit={handleSaveDna} className="space-y-4">
                      <div className="space-y-2.5">
                        <p className="text-xs font-mono uppercase tracking-wider text-ink-muted">
                          Thời tiết &amp; Trang phục
                        </p>
                        <div className="rounded-lg border border-border bg-bg p-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-ink">
                              Vị trí thời tiết (Định vị GPS / Chọn khu vực)
                            </p>
                            <p className="text-xs text-ink-muted">
                              Dùng đúng toạ độ khu vực bạn chọn để dự báo thời tiết và gợi ý trang
                              phục.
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

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div className="space-y-1">
                            <Label htmlFor="dna-commute" className="text-xs">
                              Di chuyển
                            </Label>
                            <Select
                              id="dna-commute"
                              selectSize="sm"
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
                            >
                              <option value="motorbike">Xe máy</option>
                              <option value="car">Ô tô</option>
                              <option value="walk_bus">Đi bộ / Bus</option>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor="dna-heat" className="text-xs">
                              Nhạy cảm nhiệt
                            </Label>
                            <Select
                              id="dna-heat"
                              selectSize="sm"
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
                            >
                              <option value="normal">Bình thường</option>
                              <option value="high_sweat">Dễ nóng</option>
                              <option value="cold_sensitive">Sợ lạnh</option>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor="dna-style" className="text-xs">
                              Phong cách
                            </Label>
                            <Select
                              id="dna-style"
                              selectSize="sm"
                              value={dnaDraft.styleDna.archetype}
                              onChange={(e) =>
                                setDnaDraft({
                                  ...dnaDraft,
                                  styleDna: {
                                    ...dnaDraft.styleDna,
                                    archetype:
                                      e.target.value as ProfileDna['styleDna']['archetype']
                                  }
                                })
                              }
                            >
                              <option value="minimalist">Tối giản</option>
                              <option value="smart_casual">Gọn lịch sự</option>
                              <option value="streetwear">Đường phố</option>
                              <option value="sporty">Thể thao</option>
                            </Select>
                          </div>
                        </div>

                        <label className="flex min-h-10 items-center justify-between gap-2 rounded-md border border-border bg-bg px-3 py-2 cursor-pointer">
                          <span className="text-xs text-ink">
                            Ưu tiên áo khoác trượt nước khi mưa
                          </span>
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
                              className="h-10 sm:h-9 text-xs"
                            />
                            <p className="text-xs text-ink-muted">
                              Ngăn cách nhiều màu bằng dấu phẩy (,)
                            </p>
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
                              className="h-10 sm:h-9 text-xs"
                            />
                            <p className="text-xs text-ink-muted">
                              Ngăn cách nhiều món bằng dấu phẩy (,)
                            </p>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-2.5 pt-3 border-t border-border">
                        <p className="text-xs font-mono uppercase tracking-wider text-ink-muted">
                          Nội dung
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <div className="space-y-1">
                            <Label htmlFor="dna-platform" className="text-xs">
                              Nền tảng
                            </Label>
                            <Select
                              id="dna-platform"
                              selectSize="sm"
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
                            >
                              <option value="youtube">YouTube</option>
                              <option value="tiktok">TikTok</option>
                              <option value="reels">Reels</option>
                            </Select>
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
                              className="h-10 sm:h-9 text-xs"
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
                                className="h-10 sm:h-9 text-xs"
                              />
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-3 pt-3 border-t border-border">
                        <p className="text-xs font-mono uppercase tracking-wider text-ink-muted">
                          Tập trung &amp; Ngưỡng Chờ mua (VNĐ)
                        </p>

                        <div className="space-y-1.5">
                          <span className="text-xs font-medium text-ink">
                            Khung tập trung sáng (Deep Work)
                          </span>
                          <div className="grid grid-cols-2 gap-2.5">
                            <div className="space-y-1">
                              <Label htmlFor="dna-dw-start" className="text-xs text-ink-muted">
                                Bắt đầu
                              </Label>
                              <Input
                                id="dna-dw-start"
                                type="time"
                                min="07:35"
                                max="12:50"
                                value={deepWorkParts.start}
                                onChange={(e) => {
                                  const nextStart = e.target.value || '08:30';
                                  setDnaDraft({
                                    ...dnaDraft,
                                    boundaries: {
                                      ...dnaDraft.boundaries,
                                      deepWorkWindow: `${nextStart} - ${deepWorkParts.end}`
                                    }
                                  });
                                }}
                                className="h-10 sm:h-9 font-mono text-xs tabular-nums"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label htmlFor="dna-dw-end" className="text-xs text-ink-muted">
                                Kết thúc
                              </Label>
                              <Input
                                id="dna-dw-end"
                                type="time"
                                min="07:40"
                                max="12:55"
                                value={deepWorkParts.end}
                                onChange={(e) => {
                                  const nextEnd = e.target.value || '11:30';
                                  setDnaDraft({
                                    ...dnaDraft,
                                    boundaries: {
                                      ...dnaDraft.boundaries,
                                      deepWorkWindow: `${deepWorkParts.start} - ${nextEnd}`
                                    }
                                  });
                                }}
                                className="h-10 sm:h-9 font-mono text-xs tabular-nums"
                              />
                            </div>
                          </div>
                          <p className="text-xs font-mono text-ink-muted">
                            Hợp lệ trong khung 07:35–12:55 (trước giờ nghỉ trưa)
                          </p>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {(
                            [
                              ['hours48Max', '48h ≤'],
                              ['days7Max', '7 ngày ≤'],
                              ['days30Max', '30 ngày ≤']
                            ] as const
                          ).map(([field, label]) => (
                            <div key={field} className="space-y-1">
                              <Label htmlFor={`dna-tier-${field}`} className="text-xs">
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
                                className="h-10 sm:h-9 font-mono text-xs tabular-nums"
                              />
                              <p className="text-xs font-mono tabular-nums text-ink-muted">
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
                            className="min-h-10 sm:min-h-8"
                          >
                            Huỷ thay đổi
                          </Button>
                        )}
                        <Button
                          type="submit"
                          size="sm"
                          disabled={saveDnaMutation.isPending}
                          className="min-h-10 sm:min-h-8"
                        >
                          Lưu ngữ cảnh
                        </Button>
                      </div>
                    </form>
                  </CardContent>
                </Card>
              )
            )}
          </div>

          {/* Sticky Bottom Save Bar khi có thay đổi chưa lưu */}
          {(dnaDirty || roadmapDirty) && (
            <div
              role="region"
              aria-label="Thanh lưu thay đổi chưa lưu"
              className="sticky bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-4 z-40 flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-lg)] border border-accent/45 bg-surface/95 px-4 py-3 shadow-[var(--shadow-md)] backdrop-blur-sm"
            >
              <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-ink">
                <span className="size-2 rounded-full bg-status-warning shrink-0" aria-hidden="true" />
                <span>
                  Có thay đổi chưa lưu
                  <span className="hidden sm:inline text-ink-muted font-normal">
                    {' '}
                    ·{' '}
                    {[
                      roadmapDirty ? 'Lộ trình 90 ngày' : null,
                      dnaDirty ? 'Ngữ cảnh cá nhân' : null
                    ]
                      .filter(Boolean)
                      .join(' & ')}
                  </span>
                </span>
              </div>
              <div className="flex items-center gap-2 ml-auto">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={putDoc.isPending || saveDnaMutation.isPending}
                  onClick={handleDiscardAllPersonal}
                  className="min-h-10 sm:min-h-9"
                >
                  Huỷ
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={putDoc.isPending || saveDnaMutation.isPending}
                  onClick={handleSaveAllPersonal}
                  className="min-h-10 sm:min-h-9"
                >
                  {putDoc.isPending || saveDnaMutation.isPending ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="size-3.5" aria-hidden="true" />
                  )}
                  <span>Lưu thay đổi</span>
                </Button>
              </div>
            </div>
          )}
        </TabsContent>

        {/* TAB 3: TÀI KHOẢN, BẢO MẬT & DỮ LIỆU */}
        <TabsContent value="data" className="space-y-5">
          <AccountSecuritySection />

          <div className="grid gap-5 lg:grid-cols-2 items-start">
            {/* Dữ liệu & Sao lưu */}
            <Card id="import" className="min-w-0">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <Upload className="size-4 text-accent" aria-hidden="true" />
                  <span>Lộ trình 90 ngày &amp; CV — Nhập / Xuất</span>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-xs text-ink-muted">
                  Chọn một nguồn bất kỳ để xem trước và nhập dữ liệu Lộ trình 90 ngày (v2):
                </p>
                <div className="grid gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="justify-start min-h-10"
                    onClick={handleLoadFromLocalStorage}
                  >
                    <Upload className="size-4 text-accent shrink-0" aria-hidden="true" />
                    <span className="sr-only">1. </span>
                    <span>Nhập từ dữ liệu đã lưu trên trình duyệt</span>
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    className="justify-start min-h-10"
                    onClick={() => void handleLoadFromVpsBackup()}
                  >
                    <Upload className="size-4 text-accent shrink-0" aria-hidden="true" />
                    <span>Nhập từ bản sao lưu trên máy chủ</span>
                  </Button>

                  <label className="inline-flex items-center gap-2 min-h-10 px-3 rounded-md border border-border bg-background hover:bg-muted text-sm font-medium cursor-pointer transition-colors focus-within:ring-2 focus-within:ring-accent focus-within:ring-offset-2 focus-within:ring-offset-surface">
                    <Upload className="size-4 text-accent shrink-0" aria-hidden="true" />
                    <span>Nhập từ tệp sao lưu (.json)</span>
                    <input
                      type="file"
                      accept="application/json,.json"
                      onChange={(e) => void handleLoadFromJsonFile(e)}
                      className="sr-only"
                    />
                  </label>
                </div>

                <div className="space-y-2 pt-2 border-t border-border">
                  <p className="rounded-lg border border-status-warning/35 bg-status-warning-soft/40 px-3 py-2 text-xs text-status-warning-fg">
                    Tệp xuất chỉ gồm <strong>Lộ trình 90 ngày, tick ngày và CV</strong>. Việc, Lịch, Thói
                    quen, Tủ đồ, Phim, Link đã lưu, Ví &amp; Deal, Mạng xã hội… nằm trong cơ sở dữ liệu
                    máy chủ và <strong>không</strong> có trong tệp này.
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button type="button" className="min-h-10" onClick={() => void handleExportV2()}>
                      <Download className="size-4" aria-hidden="true" />
                      <span>Xuất Lộ trình 90 ngày &amp; CV (.json)</span>
                    </Button>
                    <a
                      href="/classic"
                      className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-md border border-border text-xs font-medium text-ink-secondary hover:bg-surface-2 hover:text-ink"
                    >
                      <Archive className="size-3.5" aria-hidden="true" />
                      <span>Mở bản Lộ trình cũ</span>
                    </a>
                  </div>
                </div>
              </CardContent>
            </Card>

            {/* Cột phải: Kết nối dịch vụ */}
            <div className="space-y-5 min-w-0">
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
                      [
                        'Gemini AI',
                        briefingQuery.data?.runtimeMode.aiLive,
                        'Dùng bộ gợi ý trang phục & bản tin theo quy tắc nội bộ.'
                      ],
                      [
                        'YouTube Data',
                        briefingQuery.data?.runtimeMode.youtubeApiLive,
                        'Đọc kênh qua RSS công khai (ẩn một số thống kê sâu).'
                      ],
                      [
                        'Giá game Steam',
                        briefingQuery.data?.runtimeMode.itadLive,
                        'Tra giá trực tiếp từ Steam Store VN (chưa có lịch sử đáy ITAD).'
                      ],
                      [
                        'TMDB (Phim)',
                        briefingQuery.data?.runtimeMode.tmdbLive,
                        'Tìm phim qua nguồn IMDb công khai.'
                      ]
                    ] as const
                  ).map(([label, live, fallbackImpact]) => (
                    <div
                      key={label}
                      className="rounded-lg border border-border bg-bg px-3 py-2 flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <span className="block text-xs font-medium text-ink">{label}</span>
                        {!briefingQuery.isLoading && !briefingQuery.isError && !live && (
                          <p className="text-xs text-ink-muted leading-snug">
                            {fallbackImpact}
                          </p>
                        )}
                      </div>
                      <Badge
                        className={
                          briefingQuery.isError
                            ? 'shrink-0 bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-xs'
                            : live
                              ? 'shrink-0 bg-status-success-soft text-status-success-fg border border-status-success/30 text-xs'
                              : 'shrink-0 bg-surface-2 text-ink-muted border border-border text-xs'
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
          </div>

          <MemoryRulesSection />

          {import.meta.env.DEV && (
            <details className="rounded-xl border border-border bg-surface px-4 py-3">
              <summary className="flex items-center gap-2 text-xs font-semibold text-ink-secondary cursor-pointer py-1">
                <Wrench className="size-3.5 text-accent" aria-hidden="true" />
                <span>Công cụ phát triển (DEV)</span>
                {briefingQuery.data && briefingQuery.data.runtimeMode.weatherOverride !== 'live' && (
                  <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-xs">
                    Giả lập thời tiết
                  </Badge>
                )}
              </summary>
              <div className="space-y-3 pt-3 mt-2 border-t border-border max-w-md">
                <div className="space-y-1">
                  <Label htmlFor="dev-weather" className="text-xs">
                    Kịch bản thời tiết
                  </Label>
                  <Select
                    id="dev-weather"
                    selectSize="sm"
                    value={briefingQuery.data?.runtimeMode.weatherOverride ?? 'live'}
                    onChange={(e) =>
                      weatherOverrideMutation.mutate(e.target.value as WeatherOverridePreset)
                    }
                  >
                    <option value="live">Thời tiết thực tế</option>
                    <option value="heavy_rain_oct">Giả lập: Mưa lớn</option>
                    <option value="extreme_heat_jun">Giả lập: Nắng gắt 37°C</option>
                    <option value="cool_humid_dec">Giả lập: Se lạnh 18°C</option>
                    <option value="dry_warm_mar">Giả lập: Nắng nhẹ</option>
                  </Select>
                </div>

                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={runCronMutation.isPending}
                  onClick={() => runCronMutation.mutate()}
                  className="min-h-10 sm:min-h-8"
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
                  <div className="font-display text-xl font-normal text-ink tabular-nums">
                    {preview.totalDays}
                  </div>
                  <div className="text-xs text-ink-muted">Ngày nhập</div>
                </div>
                <div className="rounded-lg border border-border bg-surface-2 p-2.5">
                  <div className="font-display text-xl font-normal text-status-warning-fg tabular-nums">
                    {preview.overwriteDays}
                  </div>
                  <div className="text-xs text-ink-muted">Ghi đè</div>
                </div>
                <div className="rounded-lg border border-border bg-surface-2 p-2.5">
                  <div className="font-display text-xl font-normal text-ink tabular-nums">
                    {preview.appCount}
                  </div>
                  <div className="text-xs text-ink-muted">Hồ sơ CV</div>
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
