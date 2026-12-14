import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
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
  MoreHorizontal,
  Plus,
  Radio,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Star,
  Trash2,
  Upload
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

  // Session overrides for Quick Setup tab
  const [quickPlatform, setQuickPlatform] = useState<StreamPlatform>(config.activePlatform);
  const [quickEncoder, setQuickEncoder] = useState<StreamEncoder>(config.encoder);
  const [quickResolution, setQuickResolution] = useState<StreamResolution>(config.resolution);
  const [quickFps, setQuickFps] = useState<30 | 60>(config.fps);
  const [quickBitrate, setQuickBitrate] = useState<number>(config.videoBitrateKbps);
  const [quickAudioBitrate, setQuickAudioBitrate] = useState<128 | 160 | 192>(
    config.audioBitrateKbps
  );
  const [quickQuality, setQuickQuality] = useState<StreamEncoderQuality>(config.encoderQuality);
  const [quickScaleFilter, setQuickScaleFilter] = useState<StreamScaleFilter>(config.scaleFilter);
  const [quickOverlayFps, setQuickOverlayFps] = useState<30 | 60>(config.overlayFps);
  const [quickHighPriority, setQuickHighPriority] = useState<boolean>(config.highPriority);
  const quickHydratedRef = useRef(false);

  // Full editable draft for Customize tab
  const [draft, setDraft] = useState<Omit<StreamKitConfig, 'updatedAt'>>(() => {
    const { updatedAt: _u, ...rest } = config;
    return rest;
  });
  const prevSavedJsonRef = useRef<string>('');
  const [draftHydrated, setDraftHydrated] = useState(false);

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

  // Session checklist
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(readSavedChecklist);

  // Hardware & upload probe
  const [probeStage, setProbeStage] = useState<ProbeStage>('idle');
  const [probeResult, setProbeResult] = useState<StreamHardwareProbe | null>(null);
  const recommendation: StreamRecommendation | null = useMemo(
    () => (probeResult ? recommendStreamConfig(probeResult, quickPlatform) : null),
    [probeResult, quickPlatform]
  );

  const handleRunProbe = async () => {
    if (probeStage === 'hardware' || probeStage === 'network') return;
    const res = await runStreamMachineProbe(setProbeStage);
    setProbeResult(res);
  };

  const applyRecommendation = (rec: StreamRecommendation) => {
    setQuickEncoder(rec.encoder);
    setQuickResolution(rec.resolution);
    setQuickFps(rec.fps);
    setQuickBitrate(rec.videoBitrateKbps);
    setQuickAudioBitrate(rec.audioBitrateKbps);
    setQuickQuality(rec.encoderQuality);
    setQuickScaleFilter(rec.scaleFilter);
    setQuickOverlayFps(rec.overlayFps);
    setQuickHighPriority(rec.highPriority);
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
    if (!quickHydratedRef.current) {
      quickHydratedRef.current = true;
      setQuickPlatform(config.activePlatform);
      setQuickEncoder(config.encoder);
      setQuickResolution(config.resolution);
      setQuickFps(config.fps);
      setQuickBitrate(config.videoBitrateKbps);
      setQuickAudioBitrate(config.audioBitrateKbps);
      setQuickQuality(config.encoderQuality);
      setQuickScaleFilter(config.scaleFilter);
      setQuickOverlayFps(config.overlayFps);
      setQuickHighPriority(config.highPriority);
    }
    const hadUnsavedEdits =
      draftHydrated &&
      prevSavedJsonRef.current !== '' &&
      JSON.stringify(draft) !== prevSavedJsonRef.current;
    prevSavedJsonRef.current = savedConfigJson;
    if (!hadUnsavedEdits) {
      setDraft(savedConfigNoTs);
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
    setQuickPlatform(platform);
    setQuickResolution(meta.defaultResolution);
    setQuickFps(meta.defaultFps);
    setQuickBitrate(recommendedBitrateFor(platform, meta.defaultResolution, meta.defaultFps));
    if (platform !== 'youtube' && (quickEncoder === 'nvenc_hevc' || quickEncoder === 'nvenc_av1')) {
      setQuickEncoder('nvenc');
    }
  };

  const selectQuickQuality = (resolution: StreamResolution, fps: 30 | 60) => {
    setQuickResolution(resolution);
    setQuickFps(fps);
    setQuickBitrate(recommendedBitrateFor(quickPlatform, resolution, fps));
    if (resolution === '1440p' || resolution === '2160p') {
      setQuickScaleFilter('lanczos');
    }
  };

  const quickQueryString = useMemo(() => {
    const params = new URLSearchParams({
      platform: quickPlatform,
      encoder: quickEncoder,
      resolution: quickResolution,
      fps: String(quickFps),
      bitrate: String(quickBitrate),
      audioBitrate: String(quickAudioBitrate),
      quality: quickQuality,
      scale: quickScaleFilter,
      overlayFps: String(quickOverlayFps),
      highPriority: quickHighPriority ? '1' : '0'
    });
    return params.toString();
  }, [
    quickPlatform,
    quickEncoder,
    quickResolution,
    quickFps,
    quickBitrate,
    quickAudioBitrate,
    quickQuality,
    quickScaleFilter,
    quickOverlayFps,
    quickHighPriority
  ]);

  const quickEncodersForPlatform: StreamEncoder[] =
    quickPlatform === 'youtube'
      ? ['nvenc', 'nvenc_hevc', 'nvenc_av1', 'amd', 'x264']
      : ['nvenc', 'amd', 'x264'];

  const quickDims = getCanvasDimensions(quickPlatform, quickResolution);
  const quickMeta = STREAM_PLATFORM_META[quickPlatform];
  const activeMicFilterCount = Object.values(config.micFilters).filter(Boolean).length;
  const activeSceneCount = Math.max(1, Object.values(config.scenes).filter(Boolean).length);
  const enabledOverlayCount = config.overlays.filter((o) => o.enabled).length;
  const defaultBackup = backups.find((b) => b.isDefault) ?? backups[0] ?? null;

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
    updateConfig.mutate(draft, {
      onSuccess: (res) => {
        setQuickPlatform(res.config.activePlatform);
        setQuickEncoder(res.config.encoder);
        setQuickResolution(res.config.resolution);
        setQuickFps(res.config.fps);
        setQuickBitrate(res.config.videoBitrateKbps);
        setQuickAudioBitrate(res.config.audioBitrateKbps);
        setQuickQuality(res.config.encoderQuality);
        setQuickScaleFilter(res.config.scaleFilter);
        setQuickOverlayFps(res.config.overlayFps);
        setQuickHighPriority(res.config.highPriority);
      }
    });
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

  const showResolutionWarning =
    (quickResolution === '1440p' || quickResolution === '2160p') && quickPlatform !== 'youtube';

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3 border-b border-border pb-5">
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
          Stream Tiệm Net
        </h1>
        {isDirty && (
          <Badge className="border border-status-warning/30 bg-status-warning-soft text-status-warning-fg">
            Cấu hình chưa lưu
          </Badge>
        )}
      </header>

      {isError && (
        <div
          className="flex flex-wrap items-center gap-3 rounded-lg border border-status-danger/40 bg-status-danger-soft px-4 py-3 text-sm text-status-danger-fg"
          role="alert"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">
            {error instanceof Error ? error.message : 'Không tải được dữ liệu Stream.'}
          </span>
          <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      )}

      <Tabs value={tab} onValueChange={(v) => setTab(v as StreamTab)} className="space-y-5">
        <TabsList className="h-auto group-data-[orientation=horizontal]/tabs:h-auto w-full sm:w-fit flex-nowrap overflow-x-auto justify-start gap-1 p-1 bg-surface-2">
          <TabsTrigger value="quick" className="flex-none shrink-0 whitespace-nowrap h-auto min-h-9 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm">
            <Radio className="size-3.5 shrink-0" aria-hidden="true" />
            <span>Dựng nhanh</span>
          </TabsTrigger>
          <TabsTrigger value="customize" className="flex-none shrink-0 whitespace-nowrap h-auto min-h-9 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm">
            <Sliders className="size-3.5 shrink-0" aria-hidden="true" />
            <span>Tuỳ chỉnh OBS</span>
          </TabsTrigger>
          <TabsTrigger value="backups" className="flex-none shrink-0 whitespace-nowrap h-auto min-h-9 px-2.5 sm:px-3 py-1.5 text-xs sm:text-sm">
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
                className="min-h-9 text-xs"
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
                      className="min-h-9 shrink-0"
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
                  const selected = quickPlatform === p;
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
                        aria-pressed={quickEncoder === enc}
                        title={STREAM_ENCODER_META[enc].description}
                        onClick={() => setQuickEncoder(enc)}
                        className={cn(
                          'min-h-9 cursor-pointer rounded-md border px-2.5 text-xs font-medium transition-colors',
                          quickEncoder === enc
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
                      const active = quickResolution === opt.res && quickFps === opt.fps;
                      return (
                        <button
                          key={opt.label}
                          type="button"
                          aria-pressed={active}
                          onClick={() => selectQuickQuality(opt.res, opt.fps)}
                          className={cn(
                            'min-h-9 cursor-pointer rounded-md border px-2.5 text-xs font-medium transition-colors',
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

              {/* Single mono spec strip */}
              <div className="rounded-lg border border-border bg-surface-2/60 px-3 py-2 space-y-1">
                <p className="font-mono text-xs tabular-nums text-ink">
                  {quickDims.outputWidth}×{quickDims.outputHeight} · {quickFps} FPS ·{' '}
                  {quickBitrate} kbps · ≥{minUploadMbpsFor(quickBitrate)} Mbps · Audio{' '}
                  {quickAudioBitrate} · {activeMicFilterCount}/4 lọc mic · {activeSceneCount} scene
                  {enabledOverlayCount > 0 ? ` · ${enabledOverlayCount} overlay` : ''}
                </p>
                {showResolutionWarning && (
                  <p className="text-xs text-status-warning-fg">
                    Facebook / TikTok thường giới hạn luồng ở 1080p60.
                  </p>
                )}
              </div>

              {/* Primary Download Actions */}
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  type="button"
                  size="lg"
                  className="min-h-11 flex-1 sm:flex-none"
                  disabled={isLoading}
                  onClick={() => {
                    triggerStreamDownload(`/api/stream/download/setup-bat?${quickQueryString}`);
                    toast.success('Đã tải Setup OBS (.bat).');
                  }}
                >
                  <Download className="size-4 shrink-0" aria-hidden="true" />
                  <span>
                    Tải Setup OBS (.bat) — {quickMeta.shortLabel} {quickResolution}
                    {quickFps}
                  </span>
                </Button>

                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => {
                    triggerStreamDownload('/api/stream/download/cleanup-bat');
                    toast.success('Đã tải DON-DEP-KHI-VE.bat.');
                  }}
                >
                  <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                  <span>Dọn máy (.bat)</span>
                </Button>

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
                        triggerStreamDownload(
                          `/api/stream/download/config-zip?${quickQueryString}`
                        );
                        toast.success('Đã tải gói cấu hình (.zip).');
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
                    <p className="border-t border-border px-2.5 pt-2 text-[11px] text-ink-muted">
                      Windows SmartScreen: chọn &ldquo;More info → Run anyway&rdquo;.
                    </p>
                  </PopoverContent>
                </Popover>
              </div>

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
                    className="min-h-9 shrink-0"
                    onClick={() => {
                      triggerStreamDownload(
                        `/api/stream/backups/${encodeURIComponent(defaultBackup.id)}/download?mode=bundle`
                      );
                      toast.success(`Đã tải bộ cài "${defaultBackup.name}".`);
                    }}
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    <span>Tải bộ cài Backup (.zip)</span>
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          {/* Collapsible Checklist */}
          <details className="group rounded-xl border border-border bg-surface">
            <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-sm font-semibold text-ink">
              <span className="flex items-center gap-2">
                <span>Checklist tại quán</span>
                <span className="font-mono text-xs font-normal tabular-nums text-ink-muted">
                  {completedChecklistCount}/{STREAM_CHECKLIST_ITEMS.length}
                </span>
              </span>
              <ChevronDown
                className="size-4 text-ink-muted transition-transform duration-180 group-open:rotate-180"
                aria-hidden="true"
              />
            </summary>

            <div className="space-y-3 border-t border-border p-4">
              <ul className="space-y-2">
                {STREAM_CHECKLIST_ITEMS.map((item) => {
                  const checked = Boolean(checkedMap[item.id]);
                  return (
                    <li key={item.id}>
                      <label
                        className={cn(
                          'flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition-colors',
                          item.phase === 'after'
                            ? 'border-status-warning/30 bg-status-warning-soft/35'
                            : 'border-border bg-bg',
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

              {completedChecklistCount > 0 && (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setCheckedMap({})}
                    className="text-xs text-ink-muted"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    <span>Đặt lại</span>
                  </Button>
                </div>
              )}
            </div>
          </details>

          {config.notes.trim() && (
            <div className="rounded-xl border border-border bg-surface-2/50 p-3.5 text-xs text-ink-secondary">
              <p className="mb-1 font-medium text-ink">Ghi chú cá nhân</p>
              <p className="whitespace-pre-line">{config.notes}</p>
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
                      <select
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
                        className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink"
                      >
                        {PLATFORMS.map((p) => (
                          <option key={p} value={p}>
                            {STREAM_PLATFORM_META[p].shortLabel}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="st-encoder">Encoder</Label>
                      <select
                        id="st-encoder"
                        value={draft.encoder}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            encoder: e.target.value as StreamEncoder
                          }))
                        }
                        className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink"
                      >
                        <option value="nvenc">{STREAM_ENCODER_META.nvenc.label}</option>
                        <option value="nvenc_hevc">{STREAM_ENCODER_META.nvenc_hevc.label}</option>
                        <option value="nvenc_av1">{STREAM_ENCODER_META.nvenc_av1.label}</option>
                        <option value="amd">{STREAM_ENCODER_META.amd.label}</option>
                        <option value="x264">{STREAM_ENCODER_META.x264.label}</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="st-resolution">Độ phân giải</Label>
                      <select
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
                        className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink"
                      >
                        <option value="720p">720p</option>
                        <option value="1080p">1080p</option>
                        <option value="1440p">1440p (2K)</option>
                        <option value="2160p">2160p (4K)</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="st-fps">FPS</Label>
                      <select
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
                        className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink"
                      >
                        <option value="60">60 FPS</option>
                        <option value="30">30 FPS</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="st-vbitrate">Video Bitrate (kbps)</Label>
                      <Input
                        id="st-vbitrate"
                        type="number"
                        min={1500}
                        max={35000}
                        step={100}
                        value={draft.videoBitrateKbps}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            videoBitrateKbps: Math.max(
                              1500,
                              Math.min(35000, Number.parseInt(e.target.value, 10) || 4500)
                            )
                          }))
                        }
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="st-abitrate">Audio Bitrate</Label>
                      <select
                        id="st-abitrate"
                        value={String(draft.audioBitrateKbps)}
                        onChange={(e) =>
                          setDraft((prev) => ({
                            ...prev,
                            audioBitrateKbps: Number(e.target.value) as 128 | 160 | 192
                          }))
                        }
                        className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink"
                      >
                        <option value="128">128 kbps</option>
                        <option value="160">160 kbps</option>
                        <option value="192">192 kbps</option>
                      </select>
                    </div>
                  </div>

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
                          <select
                            id="st-quality"
                            value={draft.encoderQuality}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                encoderQuality: e.target.value as StreamEncoderQuality
                              }))
                            }
                            className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-ink"
                          >
                            <option value="performance">{STREAM_QUALITY_LABELS.performance}</option>
                            <option value="balanced">{STREAM_QUALITY_LABELS.balanced}</option>
                            <option value="quality">{STREAM_QUALITY_LABELS.quality}</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor="st-scale" className="text-xs">
                            Downscale
                          </Label>
                          <select
                            id="st-scale"
                            value={draft.scaleFilter}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                scaleFilter: e.target.value as StreamScaleFilter
                              }))
                            }
                            className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-ink"
                          >
                            <option value="bicubic">Bicubic</option>
                            <option value="lanczos">Lanczos</option>
                          </select>
                        </div>

                        <div className="space-y-1">
                          <Label htmlFor="st-ov-fps" className="text-xs">
                            FPS Overlay
                          </Label>
                          <select
                            id="st-ov-fps"
                            value={String(draft.overlayFps)}
                            onChange={(e) =>
                              setDraft((prev) => ({
                                ...prev,
                                overlayFps: (e.target.value === '60' ? 60 : 30) as 30 | 60
                              }))
                            }
                            className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-xs text-ink"
                          >
                            <option value="30">30 FPS</option>
                            <option value="60">60 FPS</option>
                          </select>
                        </div>

                        <div className="flex items-end">
                          <label className="flex min-h-9 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border bg-surface px-2.5 text-xs text-ink">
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
                      className="min-h-9"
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
                                className="inline-flex min-h-9 min-w-9 cursor-pointer items-center justify-center rounded-md text-ink-muted hover:bg-status-danger-soft hover:text-status-danger-fg"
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
                          <select
                            id="st-ov-kind"
                            value={ovKind}
                            onChange={(e) => setOvKind(e.target.value as StreamOverlayKind)}
                            className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm text-ink"
                          >
                            <option value="alert">Alert Box</option>
                            <option value="chat">Khung Chat</option>
                            <option value="donate">Donate / QR</option>
                            <option value="custom">Khác</option>
                          </select>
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
                            className="h-9 w-full"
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
                onClick={() => setDraft(savedConfigNoTs)}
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
                  className="min-h-9"
                  onClick={() => {
                    triggerStreamDownload('/api/stream/download/export-bat');
                    toast.success('Đã tải SAO-LUU-OBS-HIEN-TAI.bat.');
                  }}
                >
                  <Download className="size-3.5" aria-hidden="true" />
                  <span>Script sao lưu (.bat)</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  className="min-h-9"
                  onClick={() => setUploadDialogOpen(true)}
                >
                  <Upload className="size-3.5" aria-hidden="true" />
                  <span>Tải gói backup</span>
                </Button>
              </div>
            </CardHeader>

            <CardContent>
              {backups.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center space-y-2">
                  <p className="text-sm text-ink-secondary">Chưa có gói backup OBS nào.</p>
                </div>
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
                            className="min-h-9"
                            onClick={() => {
                              triggerStreamDownload(
                                `/api/stream/backups/${encodeURIComponent(bk.id)}/download?mode=bundle`
                              );
                              toast.success(`Đã tải bộ cài "${bk.name}".`);
                            }}
                          >
                            <Download className="size-3.5" aria-hidden="true" />
                            <span>Tải bộ cài (.zip)</span>
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="min-h-9"
                            onClick={() =>
                              triggerStreamDownload(
                                `/api/stream/backups/${encodeURIComponent(bk.id)}/download?mode=raw`
                              )
                            }
                          >
                            Tải file gốc
                          </Button>
                          {!bk.isDefault && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="min-h-9 text-xs"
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
                                className="min-h-9 text-xs"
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
                                className="min-h-9 text-xs"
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
                              className="ml-auto min-h-9 text-xs text-status-danger-fg hover:bg-status-danger-soft"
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
              <select
                id="bk-platform"
                value={bkPlatform}
                onChange={(e) => setBkPlatform(e.target.value as StreamBackupPlatform)}
                className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink"
              >
                <option value="all">Dùng chung</option>
                <option value="youtube">YouTube 16:9</option>
                <option value="facebook">Facebook 16:9</option>
                <option value="tiktok">TikTok 9:16</option>
              </select>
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
    </div>
  );
}
