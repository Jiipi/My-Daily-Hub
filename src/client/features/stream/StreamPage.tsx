import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Archive,
  Check,
  ChevronDown,
  Cpu,
  Download,
  ExternalLink,
  FolderArchive,
  Gauge,
  Loader2,
  Mic,
  Minus,
  Monitor,
  MoreHorizontal,
  Pencil,
  Plus,
  Radio,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Star,
  Trash2,
  Upload,
  Wifi
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { useDirtyFormGuard } from '@/lib/use-today-vn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { StatTile } from '@/components/ui/stat-tile';
import { Switch } from '@/components/ui/switch';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { formatDdMmVn, getVnDateParts } from '../../../shared/date-vn';
import {
  getCanvasDimensions,
  minUploadMbpsFor,
  recommendedBitrateFor,
  STREAM_CHECKLIST_ITEMS,
  STREAM_ENCODER_META,
  STREAM_OVERLAY_KIND_LABEL,
  STREAM_PLATFORM_META,
  STREAM_QUALITY_LABELS
} from '../../../shared/stream-kit';
import {
  recommendStreamConfig,
  type StreamHardwareProbe,
  type StreamRecommendation
} from '../../../shared/stream-recommend';
import type {
  StreamBackupPlatform,
  StreamEncoder,
  StreamEncoderQuality,
  StreamKitConfig,
  StreamObsBackup,
  StreamOverlayItem,
  StreamOverlayKind,
  StreamPlatform,
  StreamResolution,
  StreamScaleFilter
} from '../../../shared/types';
import { runStreamMachineProbe, type ProbeStage } from './probe-machine';
import {
  triggerStreamDownload,
  useDeleteStreamObsBackup,
  useStreamKit,
  useUpdateStreamKitConfig,
  useUpdateStreamObsBackup,
  useUploadStreamObsBackup
} from './queries';

type StreamTab = 'quick' | 'customize' | 'backups';

const CHECKLIST_STORAGE_KEY = 'nhip:stream-checklist:v1';
const MAX_BACKUP_BYTES = 4 * 1024 * 1024;

const PLATFORMS: StreamPlatform[] = ['youtube', 'facebook', 'tiktok'];
const BACKUP_PLATFORM_LABELS: Record<StreamBackupPlatform, string> = {
  all: 'Dùng chung',
  youtube: 'YouTube 16:9',
  facebook: 'Facebook 16:9',
  tiktok: 'TikTok 9:16'
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function readSavedChecklist(): Record<string, boolean> {
  try {
    const raw = sessionStorage.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, boolean>)
      : {};
  } catch {
    return {};
  }
}

export function StreamPage() {
  const { config, backups, isLoading, isError, error, refetch, isReady } = useStreamKit();
  const updateConfig = useUpdateStreamKitConfig();
  const uploadBackup = useUploadStreamObsBackup();
  const updateBackup = useUpdateStreamObsBackup();
  const deleteBackup = useDeleteStreamObsBackup();

  const [tab, setTab] = useState<StreamTab>('quick');

  // State cấu hình làm việc hợp nhất giữa tab Dựng nhanh và Tuỳ chỉnh OBS
  const [draft, setDraft] = useState<Omit<StreamKitConfig, 'updatedAt'>>(() => {
    const { updatedAt: _u, ...rest } = config;
    return rest;
  });
  const prevSavedJsonRef = useRef<string>('');
  const [draftHydrated, setDraftHydrated] = useState(false);
  // Ô Bitrate tùy chỉnh: giữ chuỗi đang gõ, chỉ ép khoảng 1.500–35.000 khi rời ô (không ép từng phím gõ).
  const [bitrateText, setBitrateText] = useState<string | null>(null);

  // New overlay form toggle inside Customize tab
  const [overlayFormOpen, setOverlayFormOpen] = useState(false);
  const [ovName, setOvName] = useState('');
  const [ovKind, setOvKind] = useState<StreamOverlayKind>('alert');
  const [ovUrl, setOvUrl] = useState('');
  const [ovWidth, setOvWidth] = useState('800');
  const [ovHeight, setOvHeight] = useState('450');

  // Backup upload dialog
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [bkName, setBkName] = useState('');
  const [bkPlatform, setBkPlatform] = useState<StreamBackupPlatform>('all');
  const [bkNote, setBkNote] = useState('');
  const [bkDefault, setBkDefault] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Edit backup dialog
  const [editingBackup, setEditingBackup] = useState<StreamObsBackup | null>(null);
  const [editBkName, setEditBkName] = useState('');
  const [editBkPlatform, setEditBkPlatform] = useState<StreamBackupPlatform>('all');
  const [editBkNote, setEditBkNote] = useState('');

  // Session checklist
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(readSavedChecklist);

  // Hardware & upload probe
  const [probeStage, setProbeStage] = useState<ProbeStage>('idle');
  const [probeResult, setProbeResult] = useState<StreamHardwareProbe | null>(null);
  const recommendation: StreamRecommendation | null = useMemo(
    () => (probeResult ? recommendStreamConfig(probeResult, draft.activePlatform) : null),
    [probeResult, draft.activePlatform]
  );

  const handleRunProbe = async () => {
    if (probeStage === 'hardware' || probeStage === 'network') return;
    const res = await runStreamMachineProbe(setProbeStage);
    setProbeResult(res);
  };

  const applyRecommendation = (rec: StreamRecommendation) => {
    setBitrateText(null);
    setDraft((prev) => ({
      ...prev,
      encoder: rec.encoder,
      resolution: rec.resolution,
      fps: rec.fps,
      videoBitrateKbps: rec.videoBitrateKbps,
      audioBitrateKbps: rec.audioBitrateKbps,
      encoderQuality: rec.encoderQuality,
      scaleFilter: rec.scaleFilter,
      overlayFps: rec.overlayFps,
      highPriority: rec.highPriority
    }));
    const encLabel = STREAM_ENCODER_META[rec.encoder].shortLabel;
    toast.success(
      `Đã áp dụng: ${encLabel} · ${rec.resolution}${rec.fps} · ${rec.videoBitrateKbps} kbps.`
    );
  };

  const savedConfigNoTs = useMemo(() => {
    const { updatedAt: _u, ...rest } = config;
    return rest;
  }, [config]);
  const savedConfigJson = useMemo(() => JSON.stringify(savedConfigNoTs), [savedConfigNoTs]);

  useEffect(() => {
    if (!isReady) return;
    const hadUnsavedEdits =
      draftHydrated &&
      prevSavedJsonRef.current !== '' &&
      JSON.stringify(draft) !== prevSavedJsonRef.current;
    prevSavedJsonRef.current = savedConfigJson;
    if (!hadUnsavedEdits) {
      setDraft(savedConfigNoTs);
      setBitrateText(null);
    }
    setDraftHydrated(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isReady, savedConfigJson]);

  const isDirty = isReady && draftHydrated && JSON.stringify(draft) !== savedConfigJson;
  useDirtyFormGuard(isDirty);

  useEffect(() => {
    try {
      sessionStorage.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(checkedMap));
    } catch {
      // ignore storage quota errors
    }
  }, [checkedMap]);

  const selectQuickPlatform = (platform: StreamPlatform) => {
    const meta = STREAM_PLATFORM_META[platform];
    setBitrateText(null);
    setDraft((prev) => ({
      ...prev,
      activePlatform: platform,
      resolution: meta.defaultResolution,
      fps: meta.defaultFps,
      videoBitrateKbps: recommendedBitrateFor(platform, meta.defaultResolution, meta.defaultFps),
      encoder:
        platform !== 'youtube' && (prev.encoder === 'nvenc_hevc' || prev.encoder === 'nvenc_av1')
          ? 'nvenc'
          : prev.encoder
    }));
  };

  const selectQuickQuality = (resolution: StreamResolution, fps: 30 | 60) => {
    setBitrateText(null);
    setDraft((prev) => ({
      ...prev,
      resolution,
      fps,
      videoBitrateKbps: recommendedBitrateFor(prev.activePlatform, resolution, fps),
      scaleFilter:
        resolution === '1440p' || resolution === '2160p' ? 'lanczos' : prev.scaleFilter
    }));
  };

  const adjustQuickBitrate = (delta: number) => {
    setBitrateText(null);
    setDraft((prev) => ({
      ...prev,
      videoBitrateKbps: Math.max(1500, Math.min(35000, prev.videoBitrateKbps + delta))
    }));
  };

  const handleSaveQuickAsDefault = () => {
    if (!isReady) return;
    updateConfig.mutate(draft);
  };

  const quickEncodersForPlatform: StreamEncoder[] =
    draft.activePlatform === 'youtube'
      ? ['nvenc', 'nvenc_hevc', 'nvenc_av1', 'amd', 'x264']
      : ['nvenc', 'amd', 'x264'];

  const quickDims = getCanvasDimensions(draft.activePlatform, draft.resolution);
  const quickMeta = STREAM_PLATFORM_META[draft.activePlatform];
  const minUploadNeeded = minUploadMbpsFor(draft.videoBitrateKbps);
  const recommendedBitrate = recommendedBitrateFor(draft.activePlatform, draft.resolution, draft.fps);
  const probedUploadMbps = probeResult?.uploadMbps ?? null;
  const uploadMeetsTarget = probedUploadMbps !== null ? probedUploadMbps >= minUploadNeeded : null;

  const activeMicFilterCount = Object.values(draft.micFilters).filter(Boolean).length;
  const activeSceneCount = Math.max(1, Object.values(draft.scenes).filter(Boolean).length);
  const enabledOverlayCount = draft.overlays.filter((o) => o.enabled).length;
  const defaultBackup = backups.find((b) => b.isDefault) ?? backups[0] ?? null;

  const beforeChecklistItems = useMemo(
    () => STREAM_CHECKLIST_ITEMS.filter((i) => i.phase === 'before'),
    []
  );
  const afterChecklistItems = useMemo(
    () => STREAM_CHECKLIST_ITEMS.filter((i) => i.phase === 'after'),
    []
  );
  const completedBeforeCount = beforeChecklistItems.filter((item) =>
    Boolean(checkedMap[item.id])
  ).length;
  const completedChecklistCount = STREAM_CHECKLIST_ITEMS.filter((item) =>
    Boolean(checkedMap[item.id])
  ).length;

  const handleAddOverlay = () => {
    const name = ovName.trim();
    const url = ovUrl.trim();
    if (!name) {
      toast.error('Nhập tên Overlay.');
      return;
    }
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        toast.error('Link overlay cần bắt đầu bằng https:// hoặc http://.');
        return;
      }
    } catch {
      toast.error('Link overlay chưa đúng định dạng URL.');
      return;
    }
    if (draft.overlays.length >= 12) {
      toast.error('Tối đa 12 link Overlay.');
      return;
    }
    const width = Math.max(100, Math.min(3840, Number.parseInt(ovWidth, 10) || 800));
    const height = Math.max(60, Math.min(2160, Number.parseInt(ovHeight, 10) || 450));
    const item: StreamOverlayItem = {
      id: `ov-${Date.now().toString(36)}`,
      name: name.slice(0, 60),
      kind: ovKind,
      url,
      width,
      height,
      enabled: true
    };
    setDraft((prev) => ({ ...prev, overlays: [...prev.overlays, item] }));
    setOvName('');
    setOvUrl('');
    setOverlayFormOpen(false);
  };

  const handleSaveCustomize = (e: FormEvent) => {
    e.preventDefault();
    updateConfig.mutate(draft);
  };

  const handleUploadBackup = (e: FormEvent) => {
    e.preventDefault();
    if (!selectedFile) {
      toast.error('Chọn tệp .zip backup OBS.');
      return;
    }
    if (selectedFile.size > MAX_BACKUP_BYTES) {
      toast.error('Tệp vượt quá 4 MB.');
      return;
    }
    const name = bkName.trim() || selectedFile.name.replace(/\.zip$/i, '') || 'Backup OBS';
    uploadBackup.mutate(
      {
        file: selectedFile,
        name,
        platform: bkPlatform,
        note: bkNote.trim() || undefined,
        isDefault: bkDefault
      },
      {
        onSuccess: () => {
          setSelectedFile(null);
          setBkName('');
          setBkNote('');
          if (fileInputRef.current) fileInputRef.current.value = '';
          setUploadDialogOpen(false);
        }
      }
    );
  };

  const openEditBackupDialog = (bk: StreamObsBackup) => {
    setEditingBackup(bk);
    setEditBkName(bk.name);
    setEditBkPlatform(bk.platform);
    setEditBkNote(bk.note ?? '');
  };

  const handleSaveEditBackup = (e: FormEvent) => {
    e.preventDefault();
    if (!editingBackup) return;
    const trimmedName = editBkName.trim();
    if (!trimmedName) {
      toast.error('Tên gói Backup không được để trống.');
      return;
    }
    const trimmedNote = editBkNote.trim() || null;
    if (
      trimmedName === editingBackup.name &&
      editBkPlatform === editingBackup.platform &&
      trimmedNote === (editingBackup.note ?? null)
    ) {
      setEditingBackup(null);
      return;
    }
    updateBackup.mutate(
      {
        id: editingBackup.id,
        patch: {
          name: trimmedName.slice(0, 80),
          platform: editBkPlatform,
          note: trimmedNote
        }
      },
      {
        onSuccess: () => setEditingBackup(null)
      }
    );
  };

  const showResolutionWarning =
    (draft.resolution === '1440p' || draft.resolution === '2160p') &&
    draft.activePlatform !== 'youtube';
  const showCodecWarning =
    (draft.encoder === 'nvenc_hevc' || draft.encoder === 'nvenc_av1') &&
    draft.activePlatform !== 'youtube';

  return (
    <div className="space-y-6">
      <header className="bento-hero-surface rounded-[var(--radius-xl)] border border-accent/25 p-5 sm:p-6 flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Stream Tiệm Net
          </h1>
          <p className="text-xs sm:text-sm text-ink-secondary">
            Dựng nhanh OBS Portable, kiểm tra phần cứng &amp; mạng, dọn sạch dấu vết trước khi trả máy.
          </p>
        </div>
        {isDirty && (
          <Badge className="border border-status-warning/30 bg-status-warning-soft text-status-warning-fg">
            Cấu hình chưa lưu
          </Badge>
        )}
      </header>

      {isError && (
        <ErrorState
          compact
          title="Không tải được dữ liệu Stream"
          description={
            error instanceof Error ? error.message : 'Kết nối tạm gián đoạn. Hãy thử tải lại.'
          }
          onRetry={() => void refetch()}
        />
      )}

      {isLoading && !isReady ? (
        <div className="space-y-5" aria-busy="true" aria-label="Đang tải cấu hình Stream">
          <Skeleton className="h-11 w-full sm:w-80 rounded-lg" />
          <div className="rounded-xl border border-border bg-surface p-5 space-y-4">
            <div className="grid gap-2 sm:grid-cols-3">
              <Skeleton className="h-14 rounded-lg" />
              <Skeleton className="h-14 rounded-lg" />
              <Skeleton className="h-14 rounded-lg" />
            </div>
            <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-24 rounded-[var(--radius-lg)]" />
              ))}
            </div>
            <Skeleton className="h-11 w-56 rounded-md" />
          </div>
          <div className="grid gap-4 lg:grid-cols-12">
            <Skeleton className="h-48 lg:col-span-7 rounded-xl" />
            <Skeleton className="h-48 lg:col-span-5 rounded-xl" />
          </div>
        </div>
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(v as StreamTab)} className="space-y-5">
          <TabsList className="h-auto group-data-[orientation=horizontal]/tabs:h-auto w-full sm:w-fit flex-nowrap overflow-x-auto justify-start gap-1 p-1 bg-surface-2">
            <TabsTrigger
              value="quick"
              className="flex-none shrink-0 whitespace-nowrap h-auto min-h-11 sm:min-h-9 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm"
            >
              <Radio className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Dựng nhanh</span>
            </TabsTrigger>
            <TabsTrigger
              value="customize"
              className="flex-none shrink-0 whitespace-nowrap h-auto min-h-11 sm:min-h-9 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm"
            >
              <Sliders className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Tuỳ chỉnh OBS</span>
            </TabsTrigger>
            <TabsTrigger
              value="backups"
              className="flex-none shrink-0 whitespace-nowrap h-auto min-h-11 sm:min-h-9 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm"
            >
              <FolderArchive className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Kho Backup ({backups.length})</span>
            </TabsTrigger>
          </TabsList>

          {/* TAB 1: DỰNG NHANH */}
          <TabsContent value="quick" className="space-y-5">
            <Card className="min-w-0">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <CardTitle className="text-base">Cấu hình buổi live</CardTitle>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={probeStage === 'hardware' || probeStage === 'network'}
                  onClick={() => void handleRunProbe()}
                  className="min-h-10 sm:min-h-9 text-xs"
                >
                  {probeStage === 'hardware' || probeStage === 'network' ? (
                    <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
                  ) : (
                    <Gauge className="size-3.5 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {probeStage === 'hardware'
                      ? 'Đang đọc phần cứng…'
                      : probeStage === 'network'
                        ? 'Đang đo Upload…'
                        : probeResult
                          ? 'Kiểm tra lại'
                          : 'Kiểm tra máy'}
                  </span>
                </Button>
              </CardHeader>

              <CardContent className="space-y-4">
                {/* Compact Hardware Probe Result */}
                {probeResult && recommendation && (
                  <div
                    className="rounded-xl border border-accent/40 bg-accent-soft/30 p-3 space-y-2"
                    aria-live="polite"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 space-y-0.5">
                        <p className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-ink">
                          <Cpu className="size-3.5 text-accent shrink-0" aria-hidden="true" />
                          <span>{recommendation.gpu.displayName}</span>
                          <span className="font-mono font-normal text-ink-muted">
                            · {probeResult.cpuCores} luồng
                            {probeResult.uploadMbps !== null
                              ? ` · Upload ${probeResult.uploadMbps.toFixed(1)} Mbps`
                              : ''}
                          </span>
                        </p>
                        <p className="font-mono text-xs tabular-nums text-accent-soft-fg">
                          Đề xuất: {STREAM_ENCODER_META[recommendation.encoder].shortLabel} ·{' '}
                          {recommendation.resolution} {recommendation.fps} FPS ·{' '}
                          {recommendation.videoBitrateKbps} kbps
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        onClick={() => applyRecommendation(recommendation)}
                        className="min-h-10 sm:min-h-9 shrink-0"
                      >
                        <Check className="size-3.5" aria-hidden="true" />
                        <span>Áp dụng</span>
                      </Button>
                    </div>

                    {recommendation.warnings.length > 0 && (
                      <ul className="space-y-1 text-xs text-status-warning-fg">
                        {recommendation.warnings.map((w) => (
                          <li key={w} className="flex items-start gap-1.5">
                            <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                            <span>{w}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}

                {/* Platform selector */}
                <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="Chọn nền tảng">
                  {PLATFORMS.map((p) => {
                    const meta = STREAM_PLATFORM_META[p];
                    const selected = draft.activePlatform === p;
                    return (
                      <button
                        key={p}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => selectQuickPlatform(p)}
                        className={cn(
                          'flex min-h-14 cursor-pointer flex-col items-start justify-center rounded-lg border px-3 py-2 text-left transition-colors',
                          selected
                            ? 'border-accent bg-accent-soft text-accent-soft-fg'
                            : 'border-border bg-surface hover:border-border-strong'
                        )}
                      >
                        <span className="text-sm font-semibold">{meta.shortLabel}</span>
                        <span className="text-[11px] opacity-80">{meta.orientation}</span>
                      </button>
                    );
                  })}
                </div>

                {/* Encoder + Resolution */}
                <div className="grid gap-3 md:grid-cols-2">
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-ink-muted">Encoder</span>
                    <div
                      className="flex flex-wrap gap-1.5"
                      role="group"
                      aria-label="Chọn Encoder"
                    >
                      {quickEncodersForPlatform.map((enc) => (
                        <button
                          key={enc}
                          type="button"
                          aria-pressed={draft.encoder === enc}
                          title={STREAM_ENCODER_META[enc].description}
                          onClick={() => setDraft((prev) => ({ ...prev, encoder: enc }))}
                          className={cn(
                            'min-h-10 sm:min-h-9 cursor-pointer rounded-md border px-2.5 text-xs font-medium transition-colors',
                            draft.encoder === enc
                              ? 'border-accent bg-accent-soft text-accent-soft-fg'
                              : 'border-border bg-surface text-ink-secondary hover:text-ink'
                          )}
                        >
                          {STREAM_ENCODER_META[enc].shortLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-ink-muted">Độ phân giải &amp; FPS</span>
                    <div
                      className="flex flex-wrap gap-1.5"
                      role="group"
                      aria-label="Chọn độ phân giải"
                    >
                      {(
                        [
                          { res: '720p', fps: 60, label: '720p60' },
                          { res: '1080p', fps: 30, label: '1080p30' },
                          { res: '1080p', fps: 60, label: '1080p60' },
                          { res: '1440p', fps: 60, label: '2K 60' },
                          { res: '2160p', fps: 60, label: '4K 60' }
                        ] as const
                      ).map((opt) => {
                        const active = draft.resolution === opt.res && draft.fps === opt.fps;
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            aria-pressed={active}
                            onClick={() => selectQuickQuality(opt.res, opt.fps)}
                            className={cn(
                              'min-h-10 sm:min-h-9 cursor-pointer rounded-md border px-2.5 text-xs font-medium transition-colors',
                              active
                                ? 'border-accent bg-accent-soft text-accent-soft-fg'
                                : 'border-border bg-surface text-ink-secondary hover:text-ink'
                            )}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Pre-Flight Readiness Strip: 4 crisp tiles */}
                <div
                  aria-label="Thông số sẵn sàng lên sóng"
                  className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4"
                >
                  <StatTile
                    label="Khung hình"
                    value={`${quickDims.outputWidth}×${quickDims.outputHeight}`}
                    hint={`${draft.fps} FPS · ${STREAM_ENCODER_META[draft.encoder].shortLabel}`}
                    icon={<Monitor className="size-3.5" />}
                  />

                  {/* Bitrate Tile with compact -/+ stepper */}
                  <div className="min-w-0 rounded-[var(--radius-lg)] border border-border bg-surface p-3 sm:p-3.5 shadow-[var(--shadow-card),var(--card-inset-highlight)]">
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted truncate">
                        Bitrate
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label="Giảm bitrate 500 kbps"
                          disabled={draft.videoBitrateKbps <= 1500}
                          onClick={() => adjustQuickBitrate(-500)}
                          className="inline-flex min-h-10 min-w-10 sm:min-h-6 sm:min-w-6 cursor-pointer items-center justify-center rounded-lg sm:rounded border border-border bg-surface-2 text-ink hover:border-border-strong disabled:opacity-40"
                        >
                          <Minus className="size-3" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          aria-label="Tăng bitrate 500 kbps"
                          disabled={draft.videoBitrateKbps >= 35000}
                          onClick={() => adjustQuickBitrate(500)}
                          className="inline-flex min-h-10 min-w-10 sm:min-h-6 sm:min-w-6 cursor-pointer items-center justify-center rounded-lg sm:rounded border border-border bg-surface-2 text-ink hover:border-border-strong disabled:opacity-40"
                        >
                          <Plus className="size-3" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                    <div className="mt-1.5 font-display text-xl sm:text-2xl font-semibold tabular-nums leading-tight text-ink truncate">
                      {draft.videoBitrateKbps.toLocaleString('vi-VN')}{' '}
                      <span className="font-mono text-xs font-normal text-ink-muted">kbps</span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-ink-secondary truncate">
                      Audio {draft.audioBitrateKbps} · Đề xuất {recommendedBitrate.toLocaleString('vi-VN')}
                    </p>
                  </div>

                  {/* Upload Needed / Measured Tile */}
                  <div
                    className={cn(
                      'min-w-0 rounded-[var(--radius-lg)] border p-3 sm:p-3.5 transition-colors duration-120 shadow-[var(--shadow-card),var(--card-inset-highlight)]',
                      uploadMeetsTarget === true
                        ? 'border-status-success/35 bg-status-success-soft/45'
                        : uploadMeetsTarget === false
                          ? 'border-status-warning/40 bg-status-warning-soft/45'
                          : 'border-border bg-surface'
                    )}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <span className="text-[11px] font-medium uppercase tracking-wider text-ink-muted truncate">
                        {probedUploadMbps !== null ? 'Upload đo được' : 'Upload cần'}
                      </span>
                      {probedUploadMbps !== null ? (
                        <span
                          className={cn(
                            'shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-normal',
                            uploadMeetsTarget
                              ? 'bg-status-success-soft text-status-success-fg'
                              : 'bg-status-warning-soft text-status-warning-fg'
                          )}
                        >
                          {uploadMeetsTarget ? 'ĐẠT' : 'CẢNH BÁO'}
                        </span>
                      ) : (
                        <span
                          aria-hidden="true"
                          className="size-6 rounded-md bg-surface-2 text-ink-secondary flex items-center justify-center shrink-0"
                        >
                          <Wifi className="size-3.5" />
                        </span>
                      )}
                    </div>
                    <div
                      className={cn(
                        'mt-1.5 font-display text-xl sm:text-2xl font-semibold tabular-nums leading-tight truncate',
                        uploadMeetsTarget === true
                          ? 'text-status-success-fg'
                          : uploadMeetsTarget === false
                            ? 'text-status-warning-fg'
                            : 'text-ink'
                      )}
                    >
                      {probedUploadMbps !== null
                        ? `${probedUploadMbps.toFixed(1)} Mbps`
                        : `≥ ${minUploadNeeded} Mbps`}
                    </div>
                    <p className="mt-0.5 text-[11px] text-ink-secondary truncate">
                      {probedUploadMbps !== null
                        ? `Yêu cầu tối thiểu ≥ ${minUploadNeeded} Mbps`
                        : 'Bấm "Kiểm tra máy" để đo mạng'}
                    </p>
                  </div>

                  {/* Mic & Scene Tile */}
                  <StatTile
                    label="Mic & Scene"
                    value={`${activeMicFilterCount}/4 lọc · ${activeSceneCount} scene`}
                    hint={
                      enabledOverlayCount > 0
                        ? `${enabledOverlayCount} overlay đang bật`
                        : draft.highPriority
                          ? 'Chưa bật overlay · Ưu tiên OBS'
                          : 'Chưa bật overlay'
                    }
                    icon={<Mic className="size-3.5" />}
                  />
                </div>

                {showResolutionWarning && (
                  <p className="flex items-center gap-1.5 rounded-lg border border-status-warning/35 bg-status-warning-soft/40 px-3 py-2 text-xs text-status-warning-fg">
                    <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>Facebook / TikTok thường giới hạn luồng ở 1080p60.</span>
                  </p>
                )}

                {showCodecWarning && (
                  <p className="flex items-center gap-1.5 rounded-lg border border-status-warning/35 bg-status-warning-soft/40 px-3 py-2 text-xs text-status-warning-fg">
                    <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      HEVC / AV1 chỉ hỗ trợ trên YouTube — khi xuất file cho Facebook / TikTok sẽ tự
                      chuyển về H.264 NVENC an toàn.
                    </span>
                  </p>
                )}

                {/* Primary Pre-Stream Download Actions */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button
                    type="button"
                    size="lg"
                    className="min-h-11"
                    disabled={isLoading}
                    onClick={() => {
                      void triggerStreamDownload('/api/stream/download/setup-bat', {
                        method: 'POST',
                        body: draft,
                        successMessage: 'Đã tải Setup OBS (.bat).',
                        fallbackFilename: `nhip-setup-obs-${draft.activePlatform}-${draft.resolution}${draft.fps}.bat`
                      });
                    }}
                  >
                    <Download className="size-4 shrink-0" aria-hidden="true" />
                    <span>Tải Setup OBS (.bat)</span>
                  </Button>

                  <span className="inline-flex min-h-9 items-center rounded-md border border-border bg-surface-2/70 px-2.5 font-mono text-xs tabular-nums text-ink-secondary">
                    {quickMeta.shortLabel} · {draft.resolution}
                    {draft.fps}
                  </span>

                  {isDirty && (
                    <Button
                      type="button"
                      variant="outline"
                      disabled={updateConfig.isPending}
                      onClick={handleSaveQuickAsDefault}
                      className="min-h-11"
                    >
                      {updateConfig.isPending ? (
                        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <Save className="size-4" aria-hidden="true" />
                      )}
                      <span>Lưu làm mặc định</span>
                    </Button>
                  )}

                  <Popover>
                    <PopoverTrigger
                      render={
                        <Button
                          type="button"
                          variant="outline"
                          className="min-h-11"
                          aria-label="Tải xuống khác"
                        >
                          <MoreHorizontal className="size-4" aria-hidden="true" />
                          <span>Khác</span>
                        </Button>
                      }
                    />
                    <PopoverContent align="end" className="w-64 space-y-1.5 p-2">
                      <button
                        type="button"
                        onClick={() => {
                          void triggerStreamDownload('/api/stream/download/config-zip', {
                            method: 'POST',
                            body: draft,
                            successMessage: 'Đã tải gói cấu hình (.zip).',
                            fallbackFilename: `nhip-obs-config-${draft.activePlatform}-${draft.resolution}${draft.fps}.zip`
                          });
                        }}
                        className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-left text-xs font-medium text-ink hover:bg-surface-2"
                      >
                        <Archive className="size-3.5 text-ink-muted" aria-hidden="true" />
                        <span>Tải gói cấu hình (.zip)</span>
                      </button>
                      <a
                        href="https://obsproject.com/download"
                        target="_blank"
                        rel="noopener noreferrer"
                        className="flex min-h-9 w-full items-center gap-2 rounded-md px-2.5 text-xs font-medium text-ink hover:bg-surface-2"
                      >
                        <ExternalLink className="size-3.5 text-ink-muted" aria-hidden="true" />
                        <span>Tải OBS chính chủ</span>
                      </a>
                    </PopoverContent>
                  </Popover>
                </div>

                <details className="group rounded-lg border border-border bg-surface-2/40 text-xs">
                  <summary className="flex min-h-9 cursor-pointer list-none items-center justify-between px-3 font-medium text-ink-secondary hover:text-ink">
                    <span>Tệp Setup (.bat) làm gì &amp; cách mở qua Windows SmartScreen?</span>
                    <ChevronDown
                      className="size-3.5 shrink-0 transition-transform duration-180 group-open:rotate-180"
                      aria-hidden="true"
                    />
                  </summary>
                  <div className="space-y-1.5 border-t border-border px-3 py-2.5 text-ink-secondary leading-relaxed">
                    <p>
                      • Tự tìm OBS có sẵn trên máy (hoặc hỗ trợ cài nhanh), nạp sẵn Profile{' '}
                      <strong className="text-ink">
                        {quickMeta.shortLabel} {draft.resolution}
                        {draft.fps}
                      </strong>
                      , {activeMicFilterCount} lọc Mic, {activeSceneCount} Scene &amp; Overlay (không
                      chứa Stream Key).
                    </p>
                    <p>
                      • Nếu Windows hiện bảng xanh <strong className="text-ink">SmartScreen</strong>:
                      bấm <strong className="text-ink">More info</strong> →{' '}
                      <strong className="text-ink">Run anyway</strong>.
                    </p>
                  </div>
                </details>

                {defaultBackup && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent/30 bg-accent-soft/30 px-3 py-2.5">
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-ink truncate">
                        Backup mặc định: {defaultBackup.name}{' '}
                        <span className="font-mono font-normal text-ink-muted">
                          ({formatFileSize(defaultBackup.sizeBytes)})
                        </span>
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="min-h-10 sm:min-h-9 shrink-0"
                      onClick={() => {
                        void triggerStreamDownload(
                          `/api/stream/backups/${encodeURIComponent(defaultBackup.id)}/download?mode=bundle`,
                          {
                            successMessage: `Đã tải bộ cài "${defaultBackup.name}".`,
                            fallbackFilename: `nhip-cai-backup-${defaultBackup.id}.zip`
                          }
                        );
                      }}
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                      <span>Tải bộ cài Backup (.zip)</span>
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Cybercafe Safety Checklist — mở sẵn, tách 2 thẻ Trước khi lên sóng & Trước khi trả máy */}
            <section
              aria-label="Checklist an toàn tại quán net"
              className="grid gap-4 lg:grid-cols-12 items-start"
            >
              <Card className="min-w-0 lg:col-span-7">
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-base">
                    <span>Trước khi lên sóng</span>
                    <span className="font-mono text-xs font-normal tabular-nums text-ink-muted">
                      {completedBeforeCount}/{beforeChecklistItems.length}
                    </span>
                  </CardTitle>
                  {completedChecklistCount > 0 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => setCheckedMap({})}
                      className="min-h-9 text-xs text-ink-muted"
                    >
                      <RotateCcw className="size-3.5" aria-hidden="true" />
                      <span>Đặt lại</span>
                    </Button>
                  )}
                </CardHeader>
                <CardContent>
                  <ul className="space-y-2">
                    {beforeChecklistItems.map((item) => {
                      const checked = Boolean(checkedMap[item.id]);
                      return (
                        <li key={item.id}>
                          <label
                            className={cn(
                              'flex cursor-pointer items-start gap-2.5 rounded-lg border border-border bg-bg p-2.5 transition-colors',
                              checked && 'opacity-70'
                            )}
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(val) =>
                                setCheckedMap((prev) => ({ ...prev, [item.id]: Boolean(val) }))
                              }
                              className="mt-0.5"
                            />
                            <span className="min-w-0 flex-1 space-y-0.5">
                              <span
                                className={cn(
                                  'block text-sm font-medium leading-snug text-ink',
                                  checked && 'line-through text-ink-muted'
                                )}
                              >
                                {item.label}
                              </span>
                              <span className="block text-xs text-ink-muted">{item.hint}</span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </CardContent>
              </Card>

              {/* Thẻ cảnh báo an toàn Trước khi trả máy chứa nút DON-DEP-KHI-VE.bat */}
              <Card className="min-w-0 lg:col-span-5 border-status-warning/45 bg-status-warning-soft/35">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base text-status-warning-fg">
                    <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                    <span>Trước khi trả máy</span>
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <ul className="space-y-2">
                    {afterChecklistItems.map((item) => {
                      const checked = Boolean(checkedMap[item.id]);
                      return (
                        <li key={item.id}>
                          <label
                            className={cn(
                              'flex cursor-pointer items-start gap-2.5 rounded-lg border border-status-warning/30 bg-surface/85 p-2.5 transition-colors',
                              checked && 'opacity-75'
                            )}
                          >
                            <Checkbox
                              checked={checked}
                              onCheckedChange={(val) =>
                                setCheckedMap((prev) => ({ ...prev, [item.id]: Boolean(val) }))
                              }
                              className="mt-0.5"
                            />
                            <span className="min-w-0 flex-1 space-y-0.5">
                              <span
                                className={cn(
                                  'block text-sm font-medium leading-snug text-ink',
                                  checked && 'line-through text-ink-muted'
                                )}
                              >
                                {item.label}
                              </span>
                              <span className="block text-xs text-ink-secondary">{item.hint}</span>
                            </span>
                          </label>
                        </li>
                      );
                    })}
                  </ul>

                  <Button
                    type="button"
                    variant="outline"
                    className="min-h-11 w-full bg-surface text-ink border-status-warning/45 hover:bg-status-warning-soft/60"
                    onClick={() => {
                      void triggerStreamDownload('/api/stream/download/cleanup-bat', {
                        successMessage: 'Đã tải DON-DEP-KHI-VE.bat.',
                        fallbackFilename: 'DON-DEP-KHI-VE.bat'
                      });
                    }}
                  >
                    <ShieldCheck className="size-4 shrink-0 text-status-warning-fg" aria-hidden="true" />
                    <span>Tải DON-DEP-KHI-VE.bat</span>
                  </Button>
                </CardContent>
              </Card>
            </section>

            {draft.notes.trim() && (
              <div className="rounded-xl border border-border bg-surface-2/50 p-3.5 text-xs text-ink-secondary">
                <p className="mb-1 font-medium text-ink">Ghi chú cá nhân</p>
                <p className="whitespace-pre-line">{draft.notes}</p>
              </div>
            )}
          </TabsContent>

          {/* TAB 2: TUỲ CHỈNH OBS */}
          <TabsContent value="customize">
            <form onSubmit={handleSaveCustomize} className="space-y-5">
              <div className="grid gap-5 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">Thông số mặc định</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="st-platform">Nền tảng</Label>
                        <Select
                          id="st-platform"
                          value={draft.activePlatform}
                          onChange={(e) => {
                            const p = e.target.value as StreamPlatform;
                            const rec = recommendedBitrateFor(p, draft.resolution, draft.fps);
                            setDraft((prev) => ({
                              ...prev,
                              activePlatform: p,
                              videoBitrateKbps: rec
                            }));
                          }}
                        >
                          {PLATFORMS.map((p) => (
                            <option key={p} value={p}>
                              {STREAM_PLATFORM_META[p].shortLabel}
                            </option>
                          ))}
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="st-encoder">Encoder</Label>
                        <Select
                          id="st-encoder"
                          value={draft.encoder}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              encoder: e.target.value as StreamEncoder
                            }))
                          }
                        >
                          <option value="nvenc">{STREAM_ENCODER_META.nvenc.label}</option>
                          <option value="nvenc_hevc">{STREAM_ENCODER_META.nvenc_hevc.label}</option>
                          <option value="nvenc_av1">{STREAM_ENCODER_META.nvenc_av1.label}</option>
                          <option value="amd">{STREAM_ENCODER_META.amd.label}</option>
                          <option value="x264">{STREAM_ENCODER_META.x264.label}</option>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="st-resolution">Độ phân giải</Label>
                        <Select
                          id="st-resolution"
                          value={draft.resolution}
                          onChange={(e) => {
                            const res = e.target.value as StreamResolution;
                            setDraft((prev) => ({
                              ...prev,
                              resolution: res,
                              videoBitrateKbps: recommendedBitrateFor(
                                prev.activePlatform,
                                res,
                                prev.fps
                              )
                            }));
                          }}
                        >
                          <option value="720p">720p</option>
                          <option value="1080p">1080p</option>
                          <option value="1440p">1440p (2K)</option>
                          <option value="2160p">2160p (4K)</option>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="st-fps">FPS</Label>
                        <Select
                          id="st-fps"
                          value={String(draft.fps)}
                          onChange={(e) => {
                            const fps = (e.target.value === '30' ? 30 : 60) as 30 | 60;
                            setDraft((prev) => ({
                              ...prev,
                              fps,
                              videoBitrateKbps: recommendedBitrateFor(
                                prev.activePlatform,
                                prev.resolution,
                                fps
                              )
                            }));
                          }}
                        >
                          <option value="60">60 FPS</option>
                          <option value="30">30 FPS</option>
                        </Select>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="st-vbitrate">Video Bitrate (kbps)</Label>
                        <Input
                          id="st-vbitrate"
                          type="number"
                          min={1500}
                          max={35000}
                          step={100}
                          value={bitrateText ?? String(draft.videoBitrateKbps)}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setBitrateText(raw);
                            const parsed = Number.parseInt(raw, 10);
                            if (Number.isFinite(parsed) && parsed >= 1500 && parsed <= 35000) {
                              setDraft((prev) => ({ ...prev, videoBitrateKbps: parsed }));
                            }
                          }}
                          onBlur={() => {
                            const parsed = Number.parseInt(bitrateText ?? '', 10);
                            if (bitrateText !== null) {
                              const next = Number.isFinite(parsed)
                                ? Math.max(1500, Math.min(35000, parsed))
                                : draft.videoBitrateKbps;
                              setDraft((prev) => ({ ...prev, videoBitrateKbps: next }));
                            }
                            setBitrateText(null);
                          }}
                          aria-describedby="st-vbitrate-hint"
                        />
                        <p id="st-vbitrate-hint" className="text-[11px] text-ink-muted">
                          Từ 1.500 đến 35.000 kbps.
                        </p>
                        <div
                          className="flex flex-wrap gap-1 pt-0.5"
                          role="group"
                          aria-label="Chọn nhanh Bitrate"
                        >
                          {([3500, 6000, 9000, 15000] as const).map((preset) => (
                            <button
                              key={preset}
                              type="button"
                              aria-pressed={draft.videoBitrateKbps === preset}
                              onClick={() => {
                                setBitrateText(null);
                                setDraft((prev) => ({ ...prev, videoBitrateKbps: preset }));
                              }}
                              className={cn(
                                'min-h-8 sm:min-h-7 cursor-pointer rounded border px-2 font-mono text-[11px] tabular-nums transition-colors',
                                draft.videoBitrateKbps === preset
                                  ? 'border-accent bg-accent-soft text-accent-soft-fg'
                                  : 'border-border bg-surface-2/60 text-ink-secondary hover:text-ink'
                              )}
                            >
                              {preset.toLocaleString('vi-VN')}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="st-abitrate">Audio Bitrate</Label>
                        <Select
                          id="st-abitrate"
                          value={String(draft.audioBitrateKbps)}
                          onChange={(e) =>
                            setDraft((prev) => ({
                              ...prev,
                              audioBitrateKbps: Number(e.target.value) as 128 | 160 | 192
                            }))
                          }
                        >
                          <option value="128">128 kbps</option>
                          <option value="160">160 kbps</option>
                          <option value="192">192 kbps</option>
                        </Select>
                      </div>
                    </div>

                    {showResolutionWarning && (
                      <p className="flex items-center gap-1.5 rounded-lg border border-status-warning/35 bg-status-warning-soft/40 px-3 py-2 text-xs text-status-warning-fg">
                        <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>Facebook / TikTok thường giới hạn luồng ở 1080p60.</span>
                      </p>
                    )}

                    {showCodecWarning && (
                      <p className="flex items-center gap-1.5 rounded-lg border border-status-warning/35 bg-status-warning-soft/40 px-3 py-2 text-xs text-status-warning-fg">
                        <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                        <span>
                          HEVC / AV1 chỉ hỗ trợ trên YouTube — hệ thống sẽ tự chuyển về H.264 NVENC
                          khi xuất cấu hình cho Facebook / TikTok.
                        </span>
                      </p>
                    )}

                    {/* Advanced encoder settings collapsed */}
                    <details className="group rounded-lg border border-border bg-surface-2/40">
                      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between px-3 text-xs font-medium text-ink-secondary hover:text-ink">
                        <span>Thông số nâng cao</span>
                        <ChevronDown
                          className="size-3.5 transition-transform duration-180 group-open:rotate-180"
                          aria-hidden="true"
                        />
                      </summary>

                      <div className="space-y-3 border-t border-border p-3">
                        <div className="grid gap-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label htmlFor="st-quality" className="text-xs">
                              Preset Encoder
                            </Label>
                            <Select
                              id="st-quality"
                              selectSize="sm"
                              value={draft.encoderQuality}
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  encoderQuality: e.target.value as StreamEncoderQuality
                                }))
                              }
                            >
                              <option value="performance">
                                {STREAM_QUALITY_LABELS.performance}
                              </option>
                              <option value="balanced">{STREAM_QUALITY_LABELS.balanced}</option>
                              <option value="quality">{STREAM_QUALITY_LABELS.quality}</option>
                            </Select>
                          </div>

                          <div className="space-y-1">
                            <Label htmlFor="st-scale" className="text-xs">
                              Downscale
                            </Label>
                            <Select
                              id="st-scale"
                              selectSize="sm"
                              value={draft.scaleFilter}
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  scaleFilter: e.target.value as StreamScaleFilter
                                }))
                              }
                            >
                              <option value="bicubic">Bicubic</option>
                              <option value="lanczos">Lanczos</option>
                            </Select>
                          </div>

                          <div className="space-y-1">
                            <Label htmlFor="st-ov-fps" className="text-xs">
                              FPS Overlay
                            </Label>
                            <Select
                              id="st-ov-fps"
                              selectSize="sm"
                              value={String(draft.overlayFps)}
                              onChange={(e) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  overlayFps: (e.target.value === '60' ? 60 : 30) as 30 | 60
                                }))
                              }
                            >
                              <option value="30">30 FPS</option>
                              <option value="60">60 FPS</option>
                            </Select>
                          </div>

                          <div className="flex items-end">
                            <label className="flex min-h-10 sm:min-h-8 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border bg-surface px-2.5 text-xs text-ink">
                              <span>Ưu tiên OBS (AboveNormal)</span>
                              <Switch
                                checked={draft.highPriority}
                                onCheckedChange={(checked) =>
                                  setDraft((prev) => ({ ...prev, highPriority: checked }))
                                }
                              />
                            </label>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor="st-rtmp" className="text-xs">
                            RTMP tuỳ chọn (không lưu Stream Key)
                          </Label>
                          <Input
                            id="st-rtmp"
                            type="url"
                            value={draft.customRtmpServer}
                            placeholder="rtmp://..."
                            onChange={(e) =>
                              setDraft((prev) => ({ ...prev, customRtmpServer: e.target.value }))
                            }
                            className="h-9 text-xs"
                          />
                        </div>
                      </div>
                    </details>

                    <div className="space-y-1.5">
                      <Label htmlFor="st-notes">Ghi chú cá nhân</Label>
                      <Textarea
                        id="st-notes"
                        rows={2}
                        maxLength={500}
                        value={draft.notes}
                        placeholder="VD: Chỉnh mic Windows 85%, đặt webcam góc phải dưới…"
                        onChange={(e) => setDraft((prev) => ({ ...prev, notes: e.target.value }))}
                      />
                    </div>
                  </CardContent>
                </Card>

                <div className="space-y-5">
                  <Card>
                    <CardHeader>
                      <CardTitle className="text-base">Lọc Mic &amp; Scene mẫu</CardTitle>
                    </CardHeader>
                    <CardContent className="space-y-4">
                      <div className="grid gap-2 sm:grid-cols-2">
                        {(
                          [
                            { key: 'rnnoise', label: 'RNNoise (khử ồn)' },
                            { key: 'noiseGate', label: 'Noise Gate (-42dB)' },
                            { key: 'compressor', label: 'Compressor (4:1)' },
                            { key: 'limiter', label: 'Limiter (-1.5dB)' }
                          ] as const
                        ).map((item) => (
                          <label
                            key={item.key}
                            className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-2 text-xs font-medium text-ink"
                          >
                            <span>{item.label}</span>
                            <Switch
                              checked={draft.micFilters[item.key]}
                              onCheckedChange={(checked) =>
                                setDraft((prev) => ({
                                  ...prev,
                                  micFilters: { ...prev.micFilters, [item.key]: checked }
                                }))
                              }
                            />
                          </label>
                        ))}
                      </div>

                      <div className="space-y-2 border-t border-border pt-3">
                        <p className="text-xs font-medium text-ink-muted">Scene dựng sẵn</p>
                        <div className="grid gap-2 sm:grid-cols-2">
                          {(
                            [
                              { key: 'startingSoon', label: 'Sắp lên sóng' },
                              { key: 'gameplayCam', label: 'Game + Cam' },
                              { key: 'justChatting', label: 'Trò chuyện' },
                              { key: 'beRightBack', label: 'Tạm nghỉ' }
                            ] as const
                          ).map((sc) => (
                            <label
                              key={sc.key}
                              className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-ink"
                            >
                              <span>{sc.label}</span>
                              <Switch
                                checked={draft.scenes[sc.key]}
                                onCheckedChange={(checked) =>
                                  setDraft((prev) => ({
                                    ...prev,
                                    scenes: { ...prev.scenes, [sc.key]: checked }
                                  }))
                                }
                              />
                            </label>
                          ))}
                        </div>
                      </div>
                    </CardContent>
                  </Card>

                  <Card>
                    <CardHeader className="flex flex-row items-center justify-between gap-2">
                      <CardTitle className="text-base">
                        Overlay ({draft.overlays.length})
                      </CardTitle>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setOverlayFormOpen((v) => !v)}
                        className="min-h-10 sm:min-h-9"
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                        <span>{overlayFormOpen ? 'Đóng' : 'Thêm Overlay'}</span>
                      </Button>
                    </CardHeader>
                    <CardContent className="space-y-3">
                      {draft.overlays.length === 0 && !overlayFormOpen && (
                        <p className="text-xs text-ink-muted">Chưa có link Browser Source nào.</p>
                      )}

                      {draft.overlays.length > 0 && (
                        <ul className="space-y-2">
                          {draft.overlays.map((ov) => (
                            <li
                              key={ov.id}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-surface-2/50 px-3 py-2"
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-ink">
                                  {ov.name}{' '}
                                  <span className="font-mono text-xs font-normal text-ink-muted">
                                    ({ov.width}×{ov.height})
                                  </span>
                                </p>
                                <p className="truncate text-xs text-ink-muted">
                                  {STREAM_OVERLAY_KIND_LABEL[ov.kind]} · {ov.url}
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <Switch
                                  aria-label={`Bật/tắt overlay ${ov.name}`}
                                  checked={ov.enabled}
                                  onCheckedChange={(checked) =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      overlays: prev.overlays.map((x) =>
                                        x.id === ov.id ? { ...x, enabled: checked } : x
                                      )
                                    }))
                                  }
                                />
                                <button
                                  type="button"
                                  aria-label={`Xoá overlay ${ov.name}`}
                                  onClick={() =>
                                    setDraft((prev) => ({
                                      ...prev,
                                      overlays: prev.overlays.filter((x) => x.id !== ov.id)
                                    }))
                                  }
                                  className="inline-flex min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-status-danger-soft hover:text-status-danger-fg"
                                >
                                  <Trash2 className="size-4" aria-hidden="true" />
                                </button>
                              </div>
                            </li>
                          ))}
                        </ul>
                      )}

                      {overlayFormOpen && (
                        <div className="grid gap-2 rounded-lg border border-border bg-bg p-3 sm:grid-cols-2">
                          <div className="space-y-1">
                            <Label htmlFor="st-ov-name" className="text-xs">
                              Tên Overlay
                            </Label>
                            <Input
                              id="st-ov-name"
                              value={ovName}
                              maxLength={60}
                              placeholder="VD: Alert Box"
                              onChange={(e) => setOvName(e.target.value)}
                            />
                          </div>
                          <div className="space-y-1">
                            <Label htmlFor="st-ov-kind" className="text-xs">
                              Vị trí
                            </Label>
                            <Select
                              id="st-ov-kind"
                              value={ovKind}
                              onChange={(e) => setOvKind(e.target.value as StreamOverlayKind)}
                            >
                              <option value="alert">Alert Box</option>
                              <option value="chat">Khung Chat</option>
                              <option value="donate">Donate / QR</option>
                              <option value="custom">Khác</option>
                            </Select>
                          </div>
                          <div className="space-y-1 sm:col-span-2">
                            <Label htmlFor="st-ov-url" className="text-xs">
                              Link Browser Source
                            </Label>
                            <Input
                              id="st-ov-url"
                              type="url"
                              value={ovUrl}
                              placeholder="https://streamelements.com/overlay/…"
                              onChange={(e) => setOvUrl(e.target.value)}
                            />
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            <div className="space-y-1">
                              <Label htmlFor="st-ov-w" className="text-xs">
                                Rộng (px)
                              </Label>
                              <Input
                                id="st-ov-w"
                                type="number"
                                min={100}
                                max={3840}
                                value={ovWidth}
                                onChange={(e) => setOvWidth(e.target.value)}
                              />
                            </div>
                            <div className="space-y-1">
                              <Label htmlFor="st-ov-h" className="text-xs">
                                Cao (px)
                              </Label>
                              <Input
                                id="st-ov-h"
                                type="number"
                                min={60}
                                max={2160}
                                value={ovHeight}
                                onChange={(e) => setOvHeight(e.target.value)}
                              />
                            </div>
                          </div>
                          <div className="flex items-end">
                            <Button
                              type="button"
                              className="min-h-10 sm:min-h-9 w-full"
                              onClick={handleAddOverlay}
                            >
                              <Plus className="size-4" aria-hidden="true" />
                              <span>Thêm</span>
                            </Button>
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={!isDirty || updateConfig.isPending}
                  onClick={() => {
                    setDraft(savedConfigNoTs);
                    setBitrateText(null);
                  }}
                  className="min-h-10"
                >
                  Hoàn tác
                </Button>
                <Button
                  type="submit"
                  disabled={!isReady || updateConfig.isPending}
                  className="min-h-10"
                >
                  {updateConfig.isPending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Save className="size-4" aria-hidden="true" />
                  )}
                  <span>{updateConfig.isPending ? 'Đang lưu…' : 'Lưu cấu hình OBS'}</span>
                </Button>
              </div>
            </form>
          </TabsContent>

          {/* TAB 3: KHO BACKUP */}
          <TabsContent value="backups">
            <Card>
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3">
                <CardTitle className="text-base">Gói Backup đã lưu ({backups.length}/10)</CardTitle>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-10 sm:min-h-9"
                    onClick={() => {
                      void triggerStreamDownload('/api/stream/download/export-bat', {
                        successMessage: 'Đã tải SAO-LUU-OBS-HIEN-TAI.bat.',
                        fallbackFilename: 'SAO-LUU-OBS-HIEN-TAI.bat'
                      });
                    }}
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    <span>Script sao lưu (.bat)</span>
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    className="min-h-10 sm:min-h-9"
                    disabled={backups.length >= 10}
                    title={
                      backups.length >= 10
                        ? 'Đã lưu tối đa 10 gói backup — hãy xoá bớt gói cũ trước khi tải thêm'
                        : undefined
                    }
                    onClick={() => setUploadDialogOpen(true)}
                  >
                    <Upload className="size-3.5" aria-hidden="true" />
                    <span>{backups.length >= 10 ? 'Đã đầy 10/10 gói' : 'Tải gói backup'}</span>
                  </Button>
                </div>
              </CardHeader>

              <CardContent>
                {backups.length === 0 ? (
                  <EmptyState
                    icon={<FolderArchive className="size-5" />}
                    title="Chưa có gói backup OBS nào."
                    description="Lưu sẵn bộ Scene, nguồn và bộ lọc OBS để mang sang bất kỳ máy tiệm net nào chỉ với 1 file giải nén."
                    action={
                      <Button
                        type="button"
                        className="min-h-10"
                        onClick={() => setUploadDialogOpen(true)}
                      >
                        <Upload className="size-4" aria-hidden="true" />
                        <span>Tải tệp .zip lên ngay</span>
                      </Button>
                    }
                  >
                    <ol className="mt-3 grid w-full max-w-xl grid-cols-1 gap-2 sm:grid-cols-2 text-left text-xs">
                      <li className="rounded-lg border border-border bg-surface p-3 space-y-0.5">
                        <span className="font-mono text-[10px] font-semibold text-accent">
                          BƯỚC 1
                        </span>
                        <p className="font-medium text-ink">Xuất cấu hình OBS hiện tại</p>
                        <p className="text-[11px] text-ink-muted">
                          Chạy <code>SAO-LUU-OBS-HIEN-TAI.bat</code> trên máy đã chỉnh sẵn OBS để gom
                          ra file .zip (không gồm Stream Key).
                        </p>
                      </li>
                      <li className="rounded-lg border border-border bg-surface p-3 space-y-0.5">
                        <span className="font-mono text-[10px] font-semibold text-accent">
                          BƯỚC 2
                        </span>
                        <p className="font-medium text-ink">Tải lên Kho Backup</p>
                        <p className="text-[11px] text-ink-muted">
                          Đặt làm mặc định để tải nhanh bộ cài OBS ở tab Dựng nhanh mỗi khi ra quán.
                        </p>
                      </li>
                    </ol>
                  </EmptyState>
                ) : (
                  <ul className="space-y-3">
                    {backups.map((bk) => {
                      const createdLabel = formatDdMmVn(
                        getVnDateParts(new Date(bk.createdAt)).dateVn
                      );
                      return (
                        <li
                          key={bk.id}
                          className={cn(
                            'rounded-xl border p-3.5 space-y-2.5',
                            bk.isDefault
                              ? 'border-accent/50 bg-accent-soft/30'
                              : 'border-border bg-surface'
                          )}
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <h3 className="text-sm font-semibold text-ink">{bk.name}</h3>
                              {bk.isDefault && (
                                <Badge className="bg-accent text-accent-fg text-[11px]">
                                  Mặc định
                                </Badge>
                              )}
                              <Badge variant="outline" className="text-[11px]">
                                {BACKUP_PLATFORM_LABELS[bk.platform]}
                              </Badge>
                            </div>
                            <p className="font-mono text-xs text-ink-muted tabular-nums">
                              {bk.fileName} · {formatFileSize(bk.sizeBytes)} · {createdLabel}
                            </p>
                            {bk.note && <p className="text-xs text-ink-secondary">{bk.note}</p>}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              className="min-h-10 sm:min-h-9"
                              onClick={() => {
                                void triggerStreamDownload(
                                  `/api/stream/backups/${encodeURIComponent(bk.id)}/download?mode=bundle`,
                                  {
                                    successMessage: `Đã tải bộ cài "${bk.name}".`,
                                    fallbackFilename: `nhip-cai-backup-${bk.id}.zip`
                                  }
                                );
                              }}
                            >
                              <Download className="size-3.5" aria-hidden="true" />
                              <span>Tải bộ cài (.zip)</span>
                            </Button>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="min-h-10 sm:min-h-9"
                              onClick={() => {
                                void triggerStreamDownload(
                                  `/api/stream/backups/${encodeURIComponent(bk.id)}/download?mode=raw`,
                                  {
                                    successMessage: `Đã tải file gốc "${bk.fileName}".`,
                                    fallbackFilename: bk.fileName
                                  }
                                );
                              }}
                            >
                              Tải file gốc
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="min-h-10 sm:min-h-9 text-xs"
                              onClick={() => openEditBackupDialog(bk)}
                            >
                              <Pencil className="size-3.5" aria-hidden="true" />
                              <span>Sửa</span>
                            </Button>
                            {!bk.isDefault && (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="min-h-10 sm:min-h-9 text-xs"
                                disabled={updateBackup.isPending}
                                onClick={() =>
                                  updateBackup.mutate({ id: bk.id, patch: { isDefault: true } })
                                }
                              >
                                <Star className="size-3.5" aria-hidden="true" />
                                Đặt mặc định
                              </Button>
                            )}
                            {confirmDeleteId === bk.id ? (
                              <div className="ml-auto flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="destructive"
                                  className="min-h-10 sm:min-h-9 text-xs"
                                  disabled={deleteBackup.isPending}
                                  onClick={() => {
                                    deleteBackup.mutate(bk.id, {
                                      onSuccess: () => setConfirmDeleteId(null)
                                    });
                                  }}
                                >
                                  <Check className="size-3.5" aria-hidden="true" />
                                  Xác nhận xoá
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  className="min-h-10 sm:min-h-9 text-xs"
                                  onClick={() => setConfirmDeleteId(null)}
                                >
                                  Huỷ
                                </Button>
                              </div>
                            ) : (
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                className="ml-auto min-h-10 sm:min-h-9 text-xs text-status-danger-fg hover:bg-status-danger-soft"
                                onClick={() => setConfirmDeleteId(bk.id)}
                              >
                                <Trash2 className="size-3.5" aria-hidden="true" />
                                Xoá
                              </Button>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      )}

      {/* Upload Backup Dialog */}
      <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Tải gói Backup OBS</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleUploadBackup} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="bk-file">Tệp Backup (.zip, ≤ 4 MB)</Label>
              <Input
                ref={fileInputRef}
                id="bk-file"
                type="file"
                accept=".zip,application/zip"
                onChange={(e) => {
                  const file = e.target.files?.[0] ?? null;
                  setSelectedFile(file);
                  if (file && !bkName.trim()) {
                    setBkName(file.name.replace(/\.zip$/i, '').slice(0, 80));
                  }
                }}
              />
              {selectedFile && (
                <p className="text-xs text-ink-muted">
                  {selectedFile.name} ({formatFileSize(selectedFile.size)})
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bk-name">Tên gói Backup</Label>
              <Input
                id="bk-name"
                value={bkName}
                maxLength={80}
                placeholder="VD: OBS Valorant + Cam góc phải"
                onChange={(e) => setBkName(e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bk-platform">Nền tảng</Label>
              <Select
                id="bk-platform"
                value={bkPlatform}
                onChange={(e) => setBkPlatform(e.target.value as StreamBackupPlatform)}
              >
                <option value="all">Dùng chung</option>
                <option value="youtube">YouTube 16:9</option>
                <option value="facebook">Facebook 16:9</option>
                <option value="tiktok">TikTok 9:16</option>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="bk-note">Ghi chú (tuỳ chọn)</Label>
              <Textarea
                id="bk-note"
                rows={2}
                maxLength={240}
                value={bkNote}
                placeholder="Ghi chú ngắn…"
                onChange={(e) => setBkNote(e.target.value)}
              />
            </div>

            <label className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 text-sm text-ink">
              <span>Đặt làm mặc định</span>
              <Switch checked={bkDefault} onCheckedChange={setBkDefault} />
            </label>

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setUploadDialogOpen(false)}
              >
                Huỷ
              </Button>
              <Button type="submit" disabled={!selectedFile || uploadBackup.isPending}>
                {uploadBackup.isPending ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="size-4" aria-hidden="true" />
                )}
                <span>{uploadBackup.isPending ? 'Đang tải…' : 'Lưu Backup'}</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Edit Backup Metadata Dialog */}
      <Dialog
        open={editingBackup !== null}
        onOpenChange={(open) => {
          if (!open) setEditingBackup(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Sửa thông tin gói Backup</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSaveEditBackup} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="edit-bk-name">Tên gói Backup</Label>
              <Input
                id="edit-bk-name"
                value={editBkName}
                maxLength={80}
                onChange={(e) => setEditBkName(e.target.value)}
                autoFocus
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-bk-platform">Nền tảng</Label>
              <Select
                id="edit-bk-platform"
                value={editBkPlatform}
                onChange={(e) => setEditBkPlatform(e.target.value as StreamBackupPlatform)}
              >
                <option value="all">Dùng chung</option>
                <option value="youtube">YouTube 16:9</option>
                <option value="facebook">Facebook 16:9</option>
                <option value="tiktok">TikTok 9:16</option>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="edit-bk-note">Ghi chú</Label>
              <Textarea
                id="edit-bk-note"
                rows={2}
                maxLength={240}
                value={editBkNote}
                placeholder="Ghi chú ngắn…"
                onChange={(e) => setEditBkNote(e.target.value)}
              />
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingBackup(null)}
              >
                Huỷ
              </Button>
              <Button type="submit" disabled={updateBackup.isPending}>
                {updateBackup.isPending && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                <span>Lưu thay đổi</span>
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
