import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Archive,
  Check,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  FolderArchive,
  Gauge,
  Layers,
  Loader2,
  Mic,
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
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
    return typeof parsed === 'object' && parsed !== null ? (parsed as Record<string, boolean>) : {};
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

  // Session overrides for Quick Setup tab (pre-filled from saved config)
  const [quickPlatform, setQuickPlatform] = useState<StreamPlatform>(config.activePlatform);
  const [quickEncoder, setQuickEncoder] = useState<StreamEncoder>(config.encoder);
  const [quickResolution, setQuickResolution] = useState<StreamResolution>(config.resolution);
  const [quickFps, setQuickFps] = useState<30 | 60>(config.fps);
  const [quickBitrate, setQuickBitrate] = useState<number>(config.videoBitrateKbps);
  const [quickAudioBitrate, setQuickAudioBitrate] = useState<128 | 160 | 192>(config.audioBitrateKbps);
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

  // New overlay mini-form inside Customize tab
  const [ovName, setOvName] = useState('');
  const [ovKind, setOvKind] = useState<StreamOverlayKind>('alert');
  const [ovUrl, setOvUrl] = useState('');
  const [ovWidth, setOvWidth] = useState('800');
  const [ovHeight, setOvHeight] = useState('450');

  // Backup upload form
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [bkName, setBkName] = useState('');
  const [bkPlatform, setBkPlatform] = useState<StreamBackupPlatform>('all');
  const [bkNote, setBkNote] = useState('');
  const [bkDefault, setBkDefault] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // Session checklist
  const [checkedMap, setCheckedMap] = useState<Record<string, boolean>>(readSavedChecklist);

  // Auto-check hardware & upload probe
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

  const applyRecommendation = (rec: StreamRecommendation, downloadNow: boolean) => {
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
    if (downloadNow) {
      const qs = new URLSearchParams({
        platform: rec.platform,
        encoder: rec.encoder,
        resolution: rec.resolution,
        fps: String(rec.fps),
        bitrate: String(rec.videoBitrateKbps),
        audioBitrate: String(rec.audioBitrateKbps),
        quality: rec.encoderQuality,
        scale: rec.scaleFilter,
        overlayFps: String(rec.overlayFps),
        highPriority: rec.highPriority ? '1' : '0'
      }).toString();
      triggerStreamDownload(`/api/stream/download/setup-bat?${qs}`);
      toast.success(
        `Đã áp dụng (${encLabel} · ${rec.resolution}${rec.fps} · ${rec.videoBitrateKbps} kbps) và tải file Setup OBS (.bat).`
      );
    } else {
      toast.success(
        `Đã áp dụng cấu hình đề xuất: ${encLabel} · ${rec.resolution}${rec.fps} · ${rec.videoBitrateKbps} kbps · Audio ${rec.audioBitrateKbps} kbps.`
      );
    }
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
      draftHydrated && prevSavedJsonRef.current !== '' && JSON.stringify(draft) !== prevSavedJsonRef.current;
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

  const completedChecklistCount = STREAM_CHECKLIST_ITEMS.filter((item) => Boolean(checkedMap[item.id])).length;

  const handleAddOverlay = () => {
    const name = ovName.trim();
    const url = ovUrl.trim();
    if (!name) {
      toast.error('Nhập tên cho Overlay (VD: Alert Box, Khung Chat).');
      return;
    }
    try {
      const parsed = new URL(url);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        toast.error('Link overlay phải bắt đầu bằng https:// hoặc http://.');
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
      toast.error('Hãy chọn tệp .zip backup OBS.');
      return;
    }
    if (selectedFile.size > MAX_BACKUP_BYTES) {
      toast.error('Tệp vượt quá 4 MB. Chỉ nén thư mục profiles và scenes, không nén cả phần mềm OBS.');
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
        }
      }
    );
  };

  return (
    <div className="space-y-6">
      <section className="space-y-2 border-b border-border pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
              Stream Tiệm Net
            </h1>
            <p className="text-sm text-ink-secondary">
              Dựng trọn bộ OBS Portable (không cần quyền Admin), khử ồn mic quán net và bung lại cấu hình cá nhân trong 2–3 phút.
            </p>
          </div>
          {isDirty && (
            <Badge className="border border-status-warning/30 bg-status-warning-soft text-status-warning-fg">
              Cấu hình OBS chưa lưu
            </Badge>
          )}
        </div>

        <div
          className="flex flex-wrap gap-1.5 pt-2"
          role="tablist"
          aria-label="Khu vực thiết lập Stream"
        >
          {(
            [
              { id: 'quick', label: 'Dựng máy nhanh', icon: Radio },
              { id: 'customize', label: 'Tuỳ chỉnh OBS', icon: Sliders },
              { id: 'backups', label: `Kho Backup (${backups.length})`, icon: FolderArchive }
            ] as const
          ).map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(item.id)}
                className={cn(
                  'inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 text-sm font-medium transition-colors',
                  active
                    ? 'border-accent bg-accent-soft text-accent-soft-fg'
                    : 'border-border bg-surface text-ink-secondary hover:text-ink'
                )}
              >
                <Icon className="size-4 shrink-0" aria-hidden="true" />
                {item.label}
              </button>
            );
          })}
        </div>
      </section>

      {isError && (
        <div
          className="flex flex-wrap items-center gap-3 rounded-lg border border-status-danger/40 bg-status-danger-soft px-4 py-3 text-sm text-status-danger-fg"
          role="alert"
        >
          <AlertCircle className="size-4 shrink-0" aria-hidden="true" />
          <span className="flex-1">
            {error instanceof Error ? error.message : 'Không tải được dữ liệu cấu hình Stream.'}
          </span>
          <Button type="button" variant="outline" size="sm" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      )}

      {/* TAB 1: DỰNG MÁY NHANH */}
      {tab === 'quick' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="min-w-0 space-y-5 lg:col-span-7">
            <Card className="min-w-0">
              <CardHeader>
                <div className="flex flex-wrap items-start justify-between gap-2.5">
                  <div className="space-y-1">
                    <CardTitle className="flex items-center gap-2 text-lg">
                      <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-xs font-semibold text-accent-soft-fg">
                        1
                      </span>
                      Chọn cấu hình buổi live hôm nay
                    </CardTitle>
                    <CardDescription>
                      Bấm tự kiểm tra để chọn đúng cấu hình cho máy & mạng này (OBS luôn dùng bản mới nhất).
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={probeStage === 'hardware' || probeStage === 'network'}
                    onClick={() => void handleRunProbe()}
                    className="h-auto min-h-9 whitespace-normal py-1.5 text-xs font-medium"
                  >
                    {probeStage === 'hardware' || probeStage === 'network' ? (
                      <Loader2 className="size-3.5 shrink-0 animate-spin" aria-hidden="true" />
                    ) : (
                      <Gauge className="size-3.5 shrink-0" aria-hidden="true" />
                    )}
                    {probeStage === 'hardware'
                      ? 'Đang đọc phần cứng…'
                      : probeStage === 'network'
                        ? 'Đang đo mạng Upload…'
                        : probeResult
                          ? 'Kiểm tra lại máy'
                          : 'Tự kiểm tra cấu hình máy'}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {probeResult && recommendation && (
                  <div
                    className="rounded-xl border border-accent/40 bg-accent-soft/35 p-3.5 space-y-3"
                    aria-live="polite"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-accent-soft-fg">
                        <Cpu className="size-3.5 shrink-0" aria-hidden="true" />
                        Đề xuất cho máy này ({STREAM_PLATFORM_META[recommendation.platform].shortLabel})
                      </p>
                      <Badge className="bg-accent text-accent-fg text-[11px]">
                        {recommendation.tierLabel}
                      </Badge>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-2 text-xs">
                      <div className="rounded-lg border border-border bg-surface px-2.5 py-2">
                        <span className="block text-[11px] text-ink-muted">Card đồ hoạ</span>
                        <span className="block truncate font-medium text-ink" title={recommendation.gpu.raw ?? undefined}>
                          {recommendation.gpu.displayName}
                        </span>
                      </div>
                      <div className="rounded-lg border border-border bg-surface px-2.5 py-2">
                        <span className="block text-[11px] text-ink-muted">CPU · RAM · Màn hình</span>
                        <span className="block font-mono text-[11px] font-medium tabular-nums text-ink">
                          {probeResult.cpuCores} luồng ·{' '}
                          {probeResult.ramGb !== null
                            ? probeResult.ramGb >= 8
                              ? '≥ 8 GB RAM'
                              : `${probeResult.ramGb} GB RAM`
                            : 'RAM ẩn'}{' '}
                          · {probeResult.screenWidth}×{probeResult.screenHeight}
                        </span>
                      </div>
                      <div className="rounded-lg border border-border bg-surface px-2.5 py-2 sm:col-span-2">
                        <div className="flex flex-wrap items-center justify-between gap-1">
                          <span className="text-[11px] text-ink-muted">Tốc độ Upload (đo tới máy chủ Nhịp)</span>
                          <span className="font-mono text-xs font-semibold tabular-nums text-ink">
                            {probeResult.uploadMbps !== null
                              ? `${probeResult.uploadMbps.toFixed(1)} Mbps${probeResult.pingMs ? ` · Ping ${probeResult.pingMs} ms` : ''}`
                              : 'Chưa đo được'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-lg border border-border bg-surface p-2.5 space-y-1.5">
                      <p className="font-mono text-sm font-semibold tabular-nums text-ink">
                        {STREAM_ENCODER_META[recommendation.encoder].shortLabel} ·{' '}
                        {recommendation.resolution} {recommendation.fps} FPS · {recommendation.videoBitrateKbps} kbps
                      </p>
                      <p className="font-mono text-[11px] tabular-nums text-ink-muted">
                        Audio {recommendation.audioBitrateKbps} kbps ·{' '}
                        {recommendation.scaleFilter === 'lanczos' ? 'Lanczos' : 'Bicubic'} ·{' '}
                        {STREAM_QUALITY_LABELS[recommendation.encoderQuality]} · Overlay {recommendation.overlayFps} FPS
                      </p>
                      {recommendation.reasons.length > 0 && (
                        <ul className="space-y-0.5 text-xs text-ink-secondary">
                          {recommendation.reasons.map((r) => (
                            <li key={r}>• {r}</li>
                          ))}
                        </ul>
                      )}
                      {recommendation.warnings.length > 0 && (
                        <ul className="space-y-1 pt-1 text-xs text-status-warning-fg">
                          {recommendation.warnings.map((w) => (
                            <li key={w} className="flex items-start gap-1.5">
                              <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                              <span>{w}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        className="h-auto min-h-9 whitespace-normal py-1.5 text-xs"
                        onClick={() => applyRecommendation(recommendation, true)}
                      >
                        <Download className="size-3.5 shrink-0" aria-hidden="true" />
                        Áp dụng & Tải Setup OBS (.bat)
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-auto min-h-9 whitespace-normal py-1.5 text-xs"
                        onClick={() => applyRecommendation(recommendation, false)}
                      >
                        <Check className="size-3.5 shrink-0" aria-hidden="true" />
                        Áp dụng vào Bước 1
                      </Button>
                    </div>
                  </div>
                )}
                <div className="grid gap-2.5 sm:grid-cols-3" role="group" aria-label="Chọn nền tảng stream">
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
                          'flex min-h-20 cursor-pointer flex-col items-start justify-between rounded-xl border p-3 text-left transition-colors',
                          selected
                            ? 'border-accent bg-accent-soft text-accent-soft-fg'
                            : 'border-border bg-surface hover:border-border-strong'
                        )}
                      >
                        <span className="text-sm font-semibold">{meta.shortLabel}</span>
                        <span className="text-xs opacity-80">{meta.orientation}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <span className="text-xs font-medium text-ink-muted">Bộ mã hoá (Encoder)</span>
                    <div
                      className={cn(
                        'grid gap-1.5',
                        quickEncodersForPlatform.length > 3 ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-3'
                      )}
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
                            'min-h-10 cursor-pointer rounded-lg border px-2 text-xs font-medium transition-colors',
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
                    <span className="text-xs font-medium text-ink-muted">Độ phân giải & FPS</span>
                    <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-5" role="group" aria-label="Chọn độ phân giải">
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
                              'min-h-10 cursor-pointer rounded-lg border px-2 text-xs font-medium transition-colors',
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

                <div className="rounded-xl border border-border bg-surface-2/60 p-3 text-xs text-ink-secondary space-y-1.5">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono tabular-nums text-ink">
                    <span>
                      Khung: {quickDims.outputWidth}×{quickDims.outputHeight} · {quickFps} FPS
                    </span>
                    <span className="text-ink-muted">·</span>
                    <span>Video {quickBitrate} kbps</span>
                    <span className="text-ink-muted">·</span>
                    <span>Mạng cần ≥ {minUploadMbpsFor(quickBitrate)} Mbps upload</span>
                  </div>
                  <p>
                    {quickResolution === '1440p' || quickResolution === '2160p'
                      ? quickPlatform === 'youtube'
                        ? 'Xuất 2K/4K giúp YouTube mở khoá bộ mã hoá VP9 — hình game sắc nét hơn hẳn 1080p (nên dùng card RTX & mạng khoẻ).'
                        : 'Lưu ý: Facebook và TikTok thường giới hạn luồng ở 1080p60; chọn 2K/4K có thể bị nền tảng nén xuống 1080p.'
                      : quickMeta.note}
                  </p>
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    <Badge variant="outline" className="text-[11px]">
                      {quickScaleFilter === 'lanczos' ? 'Lanczos (sắc nét)' : 'Bicubic'}
                    </Badge>
                    <Badge variant="outline" className="text-[11px]">
                      Audio {quickAudioBitrate} kbps
                    </Badge>
                    <Badge variant="outline" className="text-[11px]">
                      {quickQuality === 'quality' ? 'Preset cao (p6)' : quickQuality === 'performance' ? 'Preset nhẹ (p4)' : 'Preset cân bằng (p5)'}
                    </Badge>
                    {quickHighPriority && (
                      <Badge variant="outline" className="text-[11px]">
                        Ưu tiên OBS cao
                      </Badge>
                    )}
                    <Badge variant="outline" className="text-[11px]">
                      <Mic className="mr-1 size-3" aria-hidden="true" />
                      {activeMicFilterCount}/4 bộ lọc khử ồn quán net
                    </Badge>
                    <Badge variant="outline" className="text-[11px]">
                      <Layers className="mr-1 size-3" aria-hidden="true" />
                      {activeSceneCount} Scene dựng sẵn
                    </Badge>
                    <Badge variant="outline" className="text-[11px]">
                      {enabledOverlayCount} Overlay ({quickOverlayFps} FPS)
                    </Badge>
                  </div>
                </div>
              </CardContent>
            </Card>

            <Card className="min-w-0">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-lg">
                  <span className="inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-accent-soft font-mono text-xs font-semibold text-accent-soft-fg">
                    2
                  </span>
                  Tải và chạy 1 chạm trên máy tiệm net
                </CardTitle>
                <CardDescription>
                  Tải file về rồi bấm đúp — tự kiểm tra hoặc tải OBS Portable chính chủ (không cần Admin), bung Profile + Scene + lọc Mic và mở OBS luôn.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <Button
                  type="button"
                  size="lg"
                  className="h-auto min-h-12 w-full whitespace-normal py-3 text-center text-sm font-semibold leading-snug"
                  disabled={isLoading}
                  onClick={() => {
                    triggerStreamDownload(`/api/stream/download/setup-bat?${quickQueryString}`);
                    toast.success('Đã tải file Setup OBS (.bat). Bấm đúp để chạy trên máy tiệm net.');
                  }}
                >
                  <Download className="size-4 shrink-0" aria-hidden="true" />
                  <span>
                    Tải file Setup OBS (.bat) — {quickMeta.shortLabel} {quickResolution}
                    {quickFps}
                  </span>
                </Button>

                <div className="grid gap-2 sm:grid-cols-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto min-h-10 whitespace-normal py-2 text-center"
                    onClick={() => {
                      triggerStreamDownload(`/api/stream/download/config-zip?${quickQueryString}`);
                      toast.success('Đã tải gói cấu hình (.zip) gồm cả hướng dẫn nhập tay.');
                    }}
                  >
                    <Archive className="size-4 shrink-0" aria-hidden="true" />
                    Tải gói cấu hình (.zip)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto min-h-10 whitespace-normal py-2 text-center"
                    onClick={() => {
                      triggerStreamDownload('/api/stream/download/cleanup-bat');
                      toast.success('Đã tải file DON-DEP-KHI-VE.bat.');
                    }}
                  >
                    <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
                    Tải file Dọn máy khi về (.bat)
                  </Button>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-ink-muted">
                  <span>Windows SmartScreen hỏi? Chọn “More info → Run anyway”.</span>
                  <a
                    href="https://obsproject.com/download"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-accent hover:underline"
                  >
                    Tải OBS chính chủ
                    <ExternalLink className="size-3" aria-hidden="true" />
                  </a>
                </div>

                {defaultBackup && (
                  <div className="mt-2 rounded-xl border border-accent/30 bg-accent-soft/50 p-3.5 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-accent-soft-fg">
                          Hoặc bung gói Backup OBS cá nhân của bạn
                        </p>
                        <p className="text-sm font-medium text-ink">
                          {defaultBackup.name}{' '}
                          <span className="font-mono text-xs font-normal text-ink-muted">
                            ({formatFileSize(defaultBackup.sizeBytes)} · {BACKUP_PLATFORM_LABELS[defaultBackup.platform]})
                          </span>
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        className="min-h-9"
                        onClick={() => {
                          triggerStreamDownload(`/api/stream/backups/${encodeURIComponent(defaultBackup.id)}/download?mode=bundle`);
                          toast.success(`Đã tải bộ cài từ backup "${defaultBackup.name}". Giải nén rồi bấm đúp file 1-BUNG-BACKUP.`);
                        }}
                      >
                        <Download className="size-3.5" aria-hidden="true" />
                        Tải bộ cài Backup (.zip)
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          <div className="min-w-0 space-y-5 lg:col-span-5">
            <Card className="min-w-0">
              <CardHeader>
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="flex items-center gap-2 text-lg">
                    <span className="inline-flex size-6 items-center justify-center rounded-full bg-accent-soft font-mono text-xs font-semibold text-accent-soft-fg">
                      3
                    </span>
                    Checklist 60 giây tại quán
                  </CardTitle>
                  <span className="font-mono text-xs tabular-nums text-ink-muted">
                    {completedChecklistCount}/{STREAM_CHECKLIST_ITEMS.length}
                  </span>
                </div>
                <CardDescription>
                  Soát nhanh trước khi bấm Bắt đầu Live và trước khi đứng dậy trả máy.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                <ul className="space-y-2.5">
                  {STREAM_CHECKLIST_ITEMS.map((item) => {
                    const checked = Boolean(checkedMap[item.id]);
                    return (
                      <li key={item.id}>
                        <label
                          className={cn(
                            'flex cursor-pointer items-start gap-2.5 rounded-lg border p-2.5 transition-colors',
                            item.phase === 'after'
                              ? 'border-status-warning/30 bg-status-warning-soft/40'
                              : 'border-border bg-surface',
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

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <a
                    href="https://www.speedtest.net/"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-9 items-center gap-1.5 rounded-md border border-border px-2.5 text-xs font-medium text-ink-secondary hover:bg-surface-2 hover:text-ink"
                  >
                    Đo tốc độ mạng (Speedtest)
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setCheckedMap({})}
                    disabled={completedChecklistCount === 0}
                    className="text-xs text-ink-muted"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    Đặt lại cho buổi sau
                  </Button>
                </div>

                {config.notes.trim() && (
                  <div className="rounded-lg border border-border bg-surface-2/60 p-3 text-xs text-ink-secondary">
                    <p className="mb-1 font-medium text-ink">Ghi chú cá nhân của bạn</p>
                    <p className="whitespace-pre-line">{config.notes}</p>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* TAB 2: TUỲ CHỈNH OBS */}
      {tab === 'customize' && (
        <form onSubmit={handleSaveCustomize} className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-2">
            <Card>
              <CardHeader>
                <CardTitle>Thông số mặc định & Encoder</CardTitle>
                <CardDescription>
                  Lưu 1 lần trên máy chủ riêng — lần sau mở trang Dựng máy nhanh sẽ nạp sẵn đúng thông số này.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="st-platform">Nền tảng chính</Label>
                    <select
                      id="st-platform"
                      value={draft.activePlatform}
                      onChange={(e) => {
                        const p = e.target.value as StreamPlatform;
                        const rec = recommendedBitrateFor(p, draft.resolution, draft.fps);
                        setDraft((prev) => ({ ...prev, activePlatform: p, videoBitrateKbps: rec }));
                      }}
                      className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink"
                    >
                      {PLATFORMS.map((p) => (
                        <option key={p} value={p}>
                          {STREAM_PLATFORM_META[p].label} ({STREAM_PLATFORM_META[p].orientation})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="st-encoder">Bộ mã hoá (Encoder)</Label>
                    <select
                      id="st-encoder"
                      value={draft.encoder}
                      onChange={(e) => setDraft((prev) => ({ ...prev, encoder: e.target.value as StreamEncoder }))}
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
                    <Label htmlFor="st-resolution">Độ phân giải xuất</Label>
                    <select
                      id="st-resolution"
                      value={draft.resolution}
                      onChange={(e) => {
                        const res = e.target.value as StreamResolution;
                        setDraft((prev) => ({
                          ...prev,
                          resolution: res,
                          videoBitrateKbps: recommendedBitrateFor(prev.activePlatform, res, prev.fps)
                        }));
                      }}
                      className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink"
                    >
                      <option value="720p">720p (HD nhẹ mạng)</option>
                      <option value="1080p">1080p (Full HD)</option>
                      <option value="1440p">1440p (2K — mở khoá VP9 nét trên YouTube)</option>
                      <option value="2160p">2160p (4K Ultra HD)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="st-fps">Khung hình (FPS)</Label>
                    <select
                      id="st-fps"
                      value={String(draft.fps)}
                      onChange={(e) => {
                        const fps = (e.target.value === '30' ? 30 : 60) as 30 | 60;
                        setDraft((prev) => ({
                          ...prev,
                          fps,
                          videoBitrateKbps: recommendedBitrateFor(prev.activePlatform, prev.resolution, fps)
                        }));
                      }}
                      className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink"
                    >
                      <option value="60">60 FPS (Mượt cho game)</option>
                      <option value="30">30 FPS (Trò chuyện / mạng yếu)</option>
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
                          videoBitrateKbps: Math.max(1500, Math.min(35000, Number.parseInt(e.target.value, 10) || 4500))
                        }))
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="st-abitrate">Audio Bitrate (kbps)</Label>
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
                      <option value="160">160 kbps (Chuẩn)</option>
                      <option value="192">192 kbps (Nhạc / giọng rõ)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="st-quality">Mức Preset chất lượng Encoder</Label>
                    <select
                      id="st-quality"
                      value={draft.encoderQuality}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          encoderQuality: e.target.value as StreamEncoderQuality
                        }))
                      }
                      className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink"
                    >
                      <option value="performance">{STREAM_QUALITY_LABELS.performance}</option>
                      <option value="balanced">{STREAM_QUALITY_LABELS.balanced}</option>
                      <option value="quality">{STREAM_QUALITY_LABELS.quality}</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="st-scale">Bộ lọc thu phóng (Downscale)</Label>
                    <select
                      id="st-scale"
                      value={draft.scaleFilter}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          scaleFilter: e.target.value as StreamScaleFilter
                        }))
                      }
                      className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink"
                    >
                      <option value="bicubic">Bicubic (16 mẫu — nhẹ)</option>
                      <option value="lanczos">Lanczos (36 mẫu — sắc nét cho máy mạnh)</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="st-ov-fps">FPS cho Browser Overlay</Label>
                    <select
                      id="st-ov-fps"
                      value={String(draft.overlayFps)}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          overlayFps: (e.target.value === '60' ? 60 : 30) as 30 | 60
                        }))
                      }
                      className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink"
                    >
                      <option value="30">30 FPS (Tiết kiệm CPU)</option>
                      <option value="60">60 FPS (Alert mượt cho máy mạnh)</option>
                    </select>
                  </div>

                  <div className="flex items-end">
                    <label className="flex min-h-10 w-full cursor-pointer items-center justify-between gap-2 rounded-md border border-border px-3 text-sm text-ink">
                      <span>Ưu tiên tiến trình OBS (AboveNormal)</span>
                      <Switch
                        checked={draft.highPriority}
                        onCheckedChange={(checked) =>
                          setDraft((prev) => ({ ...prev, highPriority: checked }))
                        }
                      />
                    </label>
                  </div>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="st-rtmp">Máy chủ RTMP tuỳ chọn (cho TikTok Live RTMP, không bắt buộc)</Label>
                  <Input
                    id="st-rtmp"
                    type="url"
                    value={draft.customRtmpServer}
                    placeholder="rtmp://push-rtmp-l11-sg.tiktokcdn.com/game/"
                    onChange={(e) => setDraft((prev) => ({ ...prev, customRtmpServer: e.target.value }))}
                  />
                  <p className="text-xs text-ink-muted">
                    Chỉ lưu địa chỉ máy chủ RTMP — tuyệt đối không lưu Stream Key bí mật vào file cài đặt tiệm net.
                  </p>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="st-notes">Ghi chú cá nhân hiện trên trang Dựng máy nhanh</Label>
                  <Textarea
                    id="st-notes"
                    rows={3}
                    maxLength={500}
                    value={draft.notes}
                    placeholder="VD: Chỉnh mic Windows 85%, tắt tăng âm +20dB, đặt webcam góc phải dưới..."
                    onChange={(e) => setDraft((prev) => ({ ...prev, notes: e.target.value }))}
                  />
                </div>
              </CardContent>
            </Card>

            <div className="space-y-5">
              <Card>
                <CardHeader>
                  <CardTitle>Bộ lọc Mic quán net & Scene mẫu</CardTitle>
                  <CardDescription>
                    Tự nhúng sẵn vào Scene OBS để triệt tiếng ồn quạt, tiếng nói xung quanh và bàn phím cơ.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Bộ lọc Mic (4 lớp chuẩn quán net)
                    </p>
                    {(
                      [
                        { key: 'rnnoise', label: 'Khử ồn AI (RNNoise)', desc: 'Lọc tiếng quạt, máy lạnh và tiếng nói xung quanh' },
                        { key: 'noiseGate', label: 'Noise Gate (-42dB / -34dB)', desc: 'Chặn tiếng gõ bàn phím cơ khi không nói' },
                        { key: 'compressor', label: 'Compressor (4:1)', desc: 'Giữ giọng nói đều, không lúc nhỏ lúc to' },
                        { key: 'limiter', label: 'Limiter (-1.5dB)', desc: 'Chống vỡ tiếng khi cười lớn hoặc giao tranh' }
                      ] as const
                    ).map((item) => (
                      <label
                        key={item.key}
                        className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg border border-border px-3 py-2"
                      >
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-ink">{item.label}</span>
                          <span className="block text-xs text-ink-muted">{item.desc}</span>
                        </span>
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
                    <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                      Các Scene tự dựng sẵn trong OBS
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      {(
                        [
                          { key: 'startingSoon', label: '1. Sắp lên sóng' },
                          { key: 'gameplayCam', label: '2. Chơi Game + Cam' },
                          { key: 'justChatting', label: '3. Trò chuyện (Full Cam)' },
                          { key: 'beRightBack', label: '4. Tạm nghỉ' }
                        ] as const
                      ).map((sc) => (
                        <label
                          key={sc.key}
                          className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 py-1.5 text-sm text-ink"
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
                <CardHeader>
                  <CardTitle>Link Overlay (Browser Source)</CardTitle>
                  <CardDescription>
                    Dán link Alert Box, Khung Chat, Donate/QR từ StreamElements / Streamlabs / PlayerDuo — tự gắn thẳng vào các Scene.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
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

                  <div className="grid gap-2 sm:grid-cols-2">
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
                        Loại vị trí
                      </Label>
                      <select
                        id="st-ov-kind"
                        value={ovKind}
                        onChange={(e) => setOvKind(e.target.value as StreamOverlayKind)}
                        className="h-9 w-full rounded-md border border-border bg-surface px-2.5 text-sm text-ink"
                      >
                        <option value="alert">Alert Box (Giữa trên)</option>
                        <option value="chat">Khung Chat (Góc phải)</option>
                        <option value="donate">Donate / QR (Góc trái dưới)</option>
                        <option value="custom">Overlay khác</option>
                      </select>
                    </div>
                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor="st-ov-url" className="text-xs">
                        Link Browser Source (https://...)
                      </Label>
                      <Input
                        id="st-ov-url"
                        type="url"
                        value={ovUrl}
                        placeholder="https://streamelements.com/overlay/..."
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
                        variant="outline"
                        className="h-9 w-full"
                        onClick={handleAddOverlay}
                      >
                        <Plus className="size-4" aria-hidden="true" />
                        Thêm Overlay
                      </Button>
                    </div>
                  </div>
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
              Hoàn tác chỉnh sửa
            </Button>
            <Button type="submit" disabled={!isReady || updateConfig.isPending} className="min-h-10">
              {updateConfig.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              {updateConfig.isPending ? 'Đang lưu…' : 'Lưu cấu hình OBS'}
            </Button>
          </div>
        </form>
      )}

      {/* TAB 3: KHO BACKUP OBS CÁ NHÂN */}
      {tab === 'backups' && (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="min-w-0 space-y-5 lg:col-span-5">
            <Card className="min-w-0">
              <CardHeader>
                <CardTitle>Tạo & tải lên gói Backup OBS</CardTitle>
                <CardDescription>
                  Khi đã chỉnh được bộ OBS ưng ý (khung cam, hiệu ứng, vị trí đẹp), xuất thành file .zip gọn nhẹ (≤ 4 MB) rồi lưu ở đây để ra tiệm net nào cũng bung lại y hệt.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="rounded-xl border border-border bg-surface-2/60 p-3 space-y-2">
                  <p className="text-xs font-medium text-ink">
                    Cách tạo file backup gọn nhẹ trong 5 giây (đã tự xoá Stream Key):
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="min-h-9 w-full"
                    onClick={() => {
                      triggerStreamDownload('/api/stream/download/export-bat');
                      toast.success('Đã tải SAO-LUU-OBS-HIEN-TAI.bat. Chạy trên máy đang có OBS đẹp để tạo file .zip trên Desktop.');
                    }}
                  >
                    <Download className="size-3.5" aria-hidden="true" />
                    Tải script Sao lưu OBS hiện tại (.bat)
                  </Button>
                </div>

                <form onSubmit={handleUploadBackup} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="bk-file">Chọn tệp Backup (.zip, tối đa 4 MB)</Label>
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
                        Đã chọn: <span className="font-medium text-ink">{selectedFile.name}</span> (
                        {formatFileSize(selectedFile.size)})
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="bk-name">Tên gói Backup</Label>
                    <Input
                      id="bk-name"
                      value={bkName}
                      maxLength={80}
                      placeholder="VD: Bộ OBS Valorant + Cam góc phải"
                      onChange={(e) => setBkName(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="bk-platform">Áp dụng cho nền tảng</Label>
                    <select
                      id="bk-platform"
                      value={bkPlatform}
                      onChange={(e) => setBkPlatform(e.target.value as StreamBackupPlatform)}
                      className="h-10 w-full rounded-md border border-border bg-surface px-3 text-sm text-ink"
                    >
                      <option value="all">Dùng chung nhiều nền tảng</option>
                      <option value="youtube">YouTube 16:9</option>
                      <option value="facebook">Facebook 16:9</option>
                      <option value="tiktok">TikTok 9:16</option>
                    </select>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="bk-note">Ghi chú (không bắt buộc)</Label>
                    <Textarea
                      id="bk-note"
                      rows={2}
                      maxLength={240}
                      value={bkNote}
                      placeholder="VD: Đã gắn sẵn Alert StreamElements + bộ lọc mic..."
                      onChange={(e) => setBkNote(e.target.value)}
                    />
                  </div>

                  <label className="flex min-h-10 cursor-pointer items-center justify-between gap-2 rounded-lg border border-border px-3 text-sm text-ink">
                    <span>Đặt làm gói Backup mặc định</span>
                    <Switch checked={bkDefault} onCheckedChange={setBkDefault} />
                  </label>

                  <Button
                    type="submit"
                    className="h-10 w-full"
                    disabled={!selectedFile || uploadBackup.isPending}
                  >
                    {uploadBackup.isPending ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Upload className="size-4" aria-hidden="true" />
                    )}
                    {uploadBackup.isPending ? 'Đang tải lên…' : 'Lưu gói Backup lên Nhịp'}
                  </Button>
                </form>
              </CardContent>
            </Card>
          </div>

          <div className="space-y-4 lg:col-span-7">
            <Card>
              <CardHeader>
                <CardTitle>Các gói Backup đã lưu ({backups.length}/10)</CardTitle>
                <CardDescription>
                  Bấm “Tải bộ cài 1 chạm” để nhận file .zip có sẵn script tự tải OBS Portable và bung đúng bộ cấu hình này.
                </CardDescription>
              </CardHeader>
              <CardContent>
                {backups.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-border px-4 py-10 text-center space-y-1.5">
                    <CheckCircle2 className="mx-auto size-7 text-ink-muted" aria-hidden="true" />
                    <p className="text-sm font-medium text-ink">Chưa có gói Backup OBS cá nhân nào</p>
                    <p className="text-xs text-ink-muted">
                      Trước mắt bạn cứ dùng tab “Dựng máy nhanh” để có bộ OBS chuẩn trong 2 phút. Khi nào chỉnh đẹp hơn thì xuất .zip đẩy lên đây.
                    </p>
                  </div>
                ) : (
                  <ul className="space-y-3">
                    {backups.map((bk) => {
                      const createdLabel = formatDdMmVn(getVnDateParts(new Date(bk.createdAt)).dateVn);
                      return (
                        <li
                          key={bk.id}
                          className={cn(
                            'rounded-xl border p-3.5 space-y-2.5',
                            bk.isDefault ? 'border-accent/50 bg-accent-soft/30' : 'border-border bg-surface'
                          )}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <h3 className="text-sm font-semibold text-ink">{bk.name}</h3>
                                {bk.isDefault && (
                                  <Badge className="bg-accent text-accent-fg text-[11px]">Mặc định</Badge>
                                )}
                                <Badge variant="outline" className="text-[11px]">
                                  {BACKUP_PLATFORM_LABELS[bk.platform]}
                                </Badge>
                              </div>
                              <p className="font-mono text-xs text-ink-muted tabular-nums">
                                {bk.fileName} · {formatFileSize(bk.sizeBytes)} · Lưu ngày {createdLabel}
                              </p>
                              {bk.note && <p className="text-xs text-ink-secondary">{bk.note}</p>}
                            </div>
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
                                toast.success(`Đã tải bộ cài 1 chạm cho "${bk.name}".`);
                              }}
                            >
                              <Download className="size-3.5" aria-hidden="true" />
                              Tải bộ cài 1 chạm (.zip)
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
          </div>
        </div>
      )}
    </div>
  );
}
