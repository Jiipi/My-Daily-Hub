import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  Check,
  Download,
  Lock,
  LogOut,
  RefreshCw,
  SlidersHorizontal,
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
import { useTodayVn } from '@/lib/use-today-vn';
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
import { cn } from '@/lib/cn';
import { grabSetOn, parseDeepWorkWindow } from '../../../shared/roadmap/logic';
import {
  MONDAY_FIRST_ORDER,
  RHYTHM_RULES,
  WD_FULL,
  WD_SHORT
} from '../../../shared/roadmap/plan';
import type {
  CalendarViewMode,
  ProfileDna,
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
  const { state: trackerState, rawDocs, hasAnySqlData } = tracker;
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

  useEffect(() => {
    if (dnaQuery.data) {
      const { updatedAt: _u, ...rest } = dnaQuery.data;
      setDnaDraft(rest);
      setFavColorsInput(rest.styleDna.favoriteColors.join(', '));
      setNeverWearInput(rest.styleDna.neverWear.join(', '));
    }
  }, [dnaQuery.data]);

  const showSettingsError = (fallback: string) => (err: unknown) => {
    if ((err as { status?: number })?.status !== 401) {
      toast.error(err instanceof Error ? err.message : fallback);
    }
  };

  const saveDnaMutation = useMutation({
    mutationFn: api.updateProfileDna,
    onSuccess: () => {
      toast.success('Đã lưu Hồ sơ DNA — Lịch, Tủ đồ, Kho làm nguội & Google Trends đã đồng bộ');
      void queryClient.invalidateQueries({ queryKey: ['profile-dna'] });
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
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
        'Khung Deep Work sáng phải theo dạng HH:mm - HH:mm nằm trong 07:35–12:55 (VD: 08:30 - 11:30).'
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

  // Dev tools (Weather override & cron trigger)
  const briefingQuery = useQuery({
    queryKey: ['briefing', 'today'],
    queryFn: () => api.getTodayBriefing()
  });
  const weatherOverrideMutation = useMutation({
    mutationFn: (preset: WeatherOverridePreset) => api.setWeatherPreset(preset),
    onSuccess: () => {
      toast.success('Đã chuyển kịch bản thời tiết Đà Nẵng');
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: showSettingsError('Không thể đổi kịch bản thời tiết')
  });
  const runCronMutation = useMutation({
    mutationFn: () => api.regenerateBriefing(),
    onSuccess: () => {
      toast.success('Đã chạy Cron 05:50 sáng (Thời tiết + Lịch + Game Radar)');
      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
    },
    onError: showSettingsError('Không thể chạy Cron 05:50')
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
      toast.error('Không thấy dữ liệu lt90:* trong localStorage của trình duyệt này.');
      return;
    }
    openImportPreview('localStorage trình duyệt (lt90:*)', snap.payload);
  };

  const handleLoadFromVpsBackup = async () => {
    try {
      const data = await api.getTrackerBackup();
      if (!data.exists || !data.payload) {
        toast.error('Chưa có bản sao lưu nào trong bảng tracker_backups trên VPS.');
        return;
      }
      openImportPreview('Bản sao lưu VPS SQLite (/api/tracker/backup)', data.payload);
    } catch (err) {
      if ((err as { status?: number })?.status !== 401) {
        toast.error(err instanceof Error ? err.message : 'Không tải được bản sao lưu VPS');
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
        `Đã nhập ${res.importedDays} ngày (${res.overwrittenDays} ngày ghi đè) và ${res.appCount} CV vào SQLite!`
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
          Tùy biến giao diện Paper &amp; Ink, lịch Grab, Hồ sơ DNA và nhập/xuất toàn bộ dữ liệu Lộ trình 90 ngày sang SQLite.
        </p>
      </section>

      <TrackerLoadGuard
        isError={tracker.isError}
        error={tracker.error}
        isFetching={tracker.isFetching}
        onRetry={() => void tracker.refetch()}
      />

      <div className="grid gap-4 lg:grid-cols-2 items-start">
        {/* 1. Appearance & Preferences */}
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <SlidersHorizontal className="size-4 text-accent" />
              <span>Giao diện &amp; Lịch</span>
            </CardTitle>
            <CardDescription>Đồng bộ tự động vào SQLite trên VPS</CardDescription>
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
              <span className="text-xs font-medium text-ink">Màu điểm nhấn (5 preset)</span>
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

        {/* 2. 3-Source Data Migration & JSON Export */}
        <Card id="import" className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Upload className="size-4 text-accent" />
              <span>Nhập &amp; Xuất dữ liệu Lộ trình 90 ngày</span>
            </CardTitle>
            <CardDescription>
              Dữ liệu Lộ trình lưu trực tiếp trên SQLite VPS (định dạng 1:1 với lo-trinh-90-ngay v2).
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
                  <span>1. Nhập từ localStorage trình duyệt (lt90:*)</span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  className="justify-start h-10"
                  onClick={() => void handleLoadFromVpsBackup()}
                >
                  <Upload className="size-4 text-accent" />
                  <span>2. Nhập từ bản sao lưu VPS (/api/tracker/backup)</span>
                </Button>

                <label className="inline-flex items-center gap-2 h-10 px-3 rounded-md border border-border bg-background hover:bg-muted text-sm font-medium cursor-pointer transition-colors">
                  <Upload className="size-4 text-accent" />
                  <span>3. Nhập từ tệp JSON sao lưu (.json)</span>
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
                Nếu dữ liệu cũ của bạn vẫn đang nằm trên <strong>Supabase</strong>, mở{' '}
                <a href="/classic" className="font-semibold text-accent underline">
                  /classic
                </a>{' '}
                để đăng nhập Supabase và đồng bộ về trình duyệt (hoặc tải file JSON), rồi quay lại đây nhập 1 chạm.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border">
              <Button type="button" onClick={() => void handleExportV2()}>
                <Download className="size-4" />
                <span>Xuất JSON v2</span>
              </Button>
              <a
                href="/classic"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md border border-border text-xs font-medium text-ink-secondary hover:bg-surface-2"
              >
                <Archive className="size-3.5" />
                <span>Mở Tracker cũ (/classic)</span>
              </a>
            </div>
          </CardContent>
        </Card>

        {/* 3. Grab Days & Template Week */}
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Ngày chạy Grab &amp; Tuần mẫu</CardTitle>
            <CardDescription>
              Áp dụng từ hôm nay ({todayVn}), giữ nguyên toàn bộ lịch sử những ngày đã qua.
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

        {/* 4. Profile DNA + Security + Dev Tools */}
        <div className="space-y-4 min-w-0">
          {dnaDraft && (
            <Card className="min-w-0">
              <CardHeader>
                <CardTitle>Hồ sơ DNA cá nhân</CardTitle>
                <CardDescription>
                  Điều khiển bộ lọc khí hậu &amp; tủ đồ Đà Nẵng, 3 trụ cột Nội dung / Google Trends, khung Deep Work và ngưỡng Kho làm nguội.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveDna} className="space-y-4">
                  {/* Khí hậu & Trang phục */}
                  <div className="space-y-2.5">
                    <p className="text-[11px] font-mono uppercase tracking-wider text-ink-muted">
                      Khí hậu &amp; Phong cách Đà Nẵng
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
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
                          <option value="minimalist">Minimalist</option>
                          <option value="smart_casual">Smart Casual</option>
                          <option value="streetwear">Streetwear</option>
                          <option value="sporty">Sporty</option>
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
                      DNA Sáng tạo (lọc Cầu nối Hook &amp; Google Trends VN)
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
                      Khung Deep Work &amp; Ngưỡng Kho Làm Nguội (VND)
                    </p>
                    <div className="space-y-1">
                      <Label htmlFor="dna-dw" className="text-xs">
                        Khung Deep Work sáng (đồng bộ Khung ngày mẫu, VD: 08:30 - 11:30)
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

                  <Button type="submit" size="sm" disabled={saveDnaMutation.isPending}>
                    Lưu Hồ sơ DNA
                  </Button>
                </form>
              </CardContent>
            </Card>
          )}

          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Wrench className="size-4 text-accent" />
                <span>Khóa PIN &amp; Công cụ kiểm thử</span>
              </CardTitle>
              <CardDescription>
                Giả lập thời tiết Đà Nẵng, chạy Cron 05:50 hoặc khóa phiên truy cập.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="dev-weather" className="text-xs">Chế độ thời tiết Đà Nẵng</Label>
                <select
                  id="dev-weather"
                  value={briefingQuery.data?.runtimeMode.weatherOverride ?? 'live'}
                  onChange={(e) =>
                    weatherOverrideMutation.mutate(e.target.value as WeatherOverridePreset)
                  }
                  className="h-9 w-full rounded-md border border-input bg-surface px-2.5 text-xs text-ink"
                >
                  <option value="live">Thời tiết Đà Nẵng thật (Open-Meteo Live)</option>
                  <option value="heavy_rain_oct">Giả lập: Mưa Bão Tháng 10 (88% mưa)</option>
                  <option value="extreme_heat_jun">Giả lập: Nắng Gắt 37°C Tháng 6</option>
                  <option value="cool_humid_dec">Giả lập: Se Lạnh 18°C Tháng 12</option>
                  <option value="dry_warm_mar">Giả lập: Khô Vàng Đẹp Trời Tháng 3</option>
                </select>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={runCronMutation.isPending}
                  onClick={() => runCronMutation.mutate()}
                >
                  <RefreshCw className="size-3.5" />
                  <span>Chạy Cron 05:50 ngay</span>
                </Button>

                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  onClick={() => void logout()}
                >
                  <Lock className="size-3.5" />
                  <LogOut className="size-3.5" />
                  <span>Khóa phiên PIN</span>
                </Button>
              </div>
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
              Hủy
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={importing}
              onClick={() => void handleConfirmImport()}
            >
              {importing ? 'Đang nhập vào SQLite…' : 'Xác nhận nhập dữ liệu'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
