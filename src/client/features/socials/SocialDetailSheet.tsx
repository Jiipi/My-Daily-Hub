import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Check,
  Clock,
  Copy,
  ExternalLink,
  FileText,
  Globe,
  Hash,
  Layers,
  Link2,
  ListChecks,
  Pencil,
  Plus,
  RefreshCw,
  Repeat2,
  SlidersHorizontal,
  Sparkles,
  Target,
  Trash2,
  Wrench,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { addDaysVn, formatDdMmVn, isoToDateVn } from '../../../shared/date-vn';
import {
  formatCompactNumberVi,
  SOCIAL_PLATFORMS,
  SOCIAL_POST_FORMAT_LABELS,
  SOCIAL_POST_STATUS_LABELS,
  SOCIAL_ROLE_LABELS,
  SOCIAL_STATUS_LABELS
} from '../../../shared/social-platforms';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import type {
  SocialAccountExtra,
  SocialAccountView,
  SocialExtraFeedItem,
  SocialHashtagSet,
  SocialMetricSnapshot,
  SocialPostItem,
  SocialQuickLink
} from '../../../shared/types';
import { PlatformIcon, PlatformPill } from './PlatformBadge';
import { SocialGrowthChart } from './SocialGrowthChart';
import { computeEngagementRatePct } from './SocialPostDetailSheet';

type DetailTab = 'growth' | 'content' | 'kit';

type ChannelKitPayload = Pick<
  SocialAccountExtra,
  'weeklyTargetPosts' | 'bestPostTimes' | 'pillars' | 'hashtagSets' | 'ctaTemplate' | 'quickLinks'
>;

interface SocialDetailSheetProps {
  account: SocialAccountView | null;
  snapshots: SocialMetricSnapshot[];
  posts: SocialPostItem[];
  syncing: boolean;
  savingSnapshot: boolean;
  deletingSnapshot: boolean;
  savingKit: boolean;
  onClose: () => void;
  onSync: (id: string) => void;
  onEdit: (account: SocialAccountView) => void;
  onCreatePost: (account: SocialAccountView) => void;
  onSelectPost: (post: SocialPostItem) => void;
  onRepurposeFeedItem: (account: SocialAccountView, item: SocialExtraFeedItem) => void;
  onUpsertSnapshot: (
    accountId: string,
    payload: {
      dateVn?: string;
      metricPrimary: number;
      metricSecondary?: number;
      metricTertiary?: number;
      note?: string | null;
    },
    onDone?: () => void
  ) => void;
  onDeleteSnapshot: (snapshotId: string) => void;
  onSaveChannelKit: (accountId: string, extraKit: ChannelKitPayload) => void;
}

const LANG_SWATCH_COLORS = [
  'bg-accent',
  'bg-status-success',
  'bg-status-warning',
  'bg-ink-secondary',
  'bg-border-strong'
];

export function SocialDetailSheet({
  account,
  snapshots,
  posts,
  syncing,
  savingSnapshot,
  deletingSnapshot,
  savingKit,
  onClose,
  onSync,
  onEdit,
  onCreatePost,
  onSelectPost,
  onRepurposeFeedItem,
  onUpsertSnapshot,
  onDeleteSnapshot,
  onSaveChannelKit
}: SocialDetailSheetProps) {
  const todayVn = useTodayVn();
  const [activeTab, setActiveTab] = useState<DetailTab>('growth');
  const [showAllPosts, setShowAllPosts] = useState(false);

  // Inline snapshot quick-add state
  const [snapDate, setSnapDate] = useState(todayVn);
  const [snapM1, setSnapM1] = useState('');
  const [snapM2, setSnapM2] = useState('');
  const [snapM3, setSnapM3] = useState('');
  const [snapNote, setSnapNote] = useState('');

  // Channel Kit editor state
  const [weeklyTarget, setWeeklyTarget] = useState('');
  const [bestTimes, setBestTimes] = useState<string[]>([]);
  const [newTimeInput, setNewTimeInput] = useState('19:30');
  const [pillars, setPillars] = useState<string[]>([]);
  const [newPillarInput, setNewPillarInput] = useState('');
  const [hashtagSets, setHashtagSets] = useState<SocialHashtagSet[]>([]);
  const [newHsName, setNewHsName] = useState('');
  const [newHsTags, setNewHsTags] = useState('');
  const [ctaTemplate, setCtaTemplate] = useState('');
  const [quickLinks, setQuickLinks] = useState<SocialQuickLink[]>([]);
  const [newLinkLabel, setNewLinkLabel] = useState('');
  const [newLinkUrl, setNewLinkUrl] = useState('');

  useEffect(() => {
    if (!account) return;
    setActiveTab('growth');
    setShowAllPosts(false);
    setSnapDate(todayVn);
    setSnapM1(String(account.metricPrimary));
    setSnapM2(String(account.metricSecondary));
    setSnapM3(String(account.metricTertiary));
    setSnapNote('');

    setWeeklyTarget(
      account.extra.weeklyTargetPosts != null ? String(account.extra.weeklyTargetPosts) : ''
    );
    setBestTimes(account.extra.bestPostTimes ?? []);
    setPillars(account.extra.pillars ?? []);
    setHashtagSets(account.extra.hashtagSets ?? []);
    setCtaTemplate(account.extra.ctaTemplate ?? '');
    setQuickLinks(account.extra.quickLinks ?? []);
    setNewPillarInput('');
    setNewHsName('');
    setNewHsTags('');
    setNewLinkLabel('');
    setNewLinkUrl('');
  }, [account, todayVn]);

  const sortedSnapshotsDesc = useMemo(
    () => [...snapshots].sort((a, b) => b.dateVn.localeCompare(a.dateVn)),
    [snapshots]
  );

  const publishedLast7d = useMemo(() => {
    const cutoff = addDaysVn(todayVn, -6);
    return posts.filter((p) => {
      if (p.status !== 'published') return false;
      const d = isoToDateVn(p.publishedAt ?? p.scheduledDateVn ?? p.createdAt);
      return d >= cutoff;
    }).length;
  }, [posts, todayVn]);

  if (!account) return null;

  const meta = SOCIAL_PLATFORMS[account.platform];
  const isApiAutoSync = meta.syncTier !== 'manual_checkin';
  const safeProfileUrl = sanitizeHttpUrl(account.profileUrl);
  const safeStudioUrl = sanitizeHttpUrl(account.studioUrl);
  const safeWebsiteUrl = sanitizeHttpUrl(account.extra.websiteUrl);
  const goalPct =
    account.monthlyGoalTarget && account.monthlyGoalTarget > 0
      ? Math.min(100, Math.round((account.metricPrimary / account.monthlyGoalTarget) * 100))
      : null;
  const weeklyTargetNum = account.extra.weeklyTargetPosts ?? null;
  const weeklyPct =
    weeklyTargetNum && weeklyTargetNum > 0
      ? Math.min(100, Math.round((publishedLast7d / weeklyTargetNum) * 100))
      : null;
  const recentItems = account.extra.recentItems ?? [];
  const languagesPct = account.extra.languagesPct ?? [];
  const languages = account.extra.languages ?? [];

  const handleCopyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`Đã sao chép ${label}.`);
    } catch {
      toast.error('Trình duyệt không cho phép sao chép tự động.');
    }
  };

  const handleAddSnapshot = (e: React.FormEvent) => {
    e.preventDefault();
    const toN = (s: string, fallback: number) => {
      const cleaned = s.replace(/[^\d]/g, '');
      return cleaned ? Math.max(0, Math.floor(Number(cleaned))) : fallback;
    };
    onUpsertSnapshot(
      account.id,
      {
        dateVn: snapDate || todayVn,
        metricPrimary: toN(snapM1, account.metricPrimary),
        metricSecondary: toN(snapM2, account.metricSecondary),
        metricTertiary: toN(snapM3, account.metricTertiary),
        note: snapNote.trim() || null
      },
      () => setSnapNote('')
    );
  };

  const handleSaveKit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedWeekly = weeklyTarget.trim()
      ? Math.min(50, Math.max(0, Math.floor(Number(weeklyTarget.replace(/[^\d]/g, '')) || 0)))
      : null;

    onSaveChannelKit(account.id, {
      weeklyTargetPosts: parsedWeekly,
      bestPostTimes: bestTimes,
      pillars,
      hashtagSets,
      ctaTemplate: ctaTemplate.trim() || null,
      quickLinks
    });
  };

  const handleAddTime = () => {
    const clean = newTimeInput.trim();
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(clean)) {
      toast.error('Giờ vàng phải theo định dạng HH:mm (VD: 19:30).');
      return;
    }
    if (bestTimes.includes(clean)) return;
    if (bestTimes.length >= 8) {
      toast.info('Tối đa 8 khung giờ vàng.');
      return;
    }
    setBestTimes((prev) => [...prev, clean].sort());
  };

  const handleAddPillar = () => {
    const clean = newPillarInput.trim().slice(0, 80);
    if (!clean || pillars.includes(clean)) return;
    if (pillars.length >= 10) {
      toast.info('Tối đa 10 trụ cột nội dung.');
      return;
    }
    setPillars((prev) => [...prev, clean]);
    setNewPillarInput('');
  };

  const handleAddHashtagSet = () => {
    const name = newHsName.trim().slice(0, 60);
    const tags = newHsTags.trim().slice(0, 600);
    if (!name || !tags) {
      toast.error('Nhập tên bộ và danh sách hashtag.');
      return;
    }
    if (hashtagSets.length >= 15) {
      toast.info('Tối đa 15 bộ hashtag cho mỗi kênh.');
      return;
    }
    setHashtagSets((prev) => [
      ...prev,
      { id: `hs-${Date.now().toString(36)}`, name, tags }
    ]);
    setNewHsName('');
    setNewHsTags('');
  };

  const handleAddQuickLink = () => {
    const label = newLinkLabel.trim().slice(0, 60);
    const rawUrl = newLinkUrl.trim();
    const safe = sanitizeHttpUrl(rawUrl);
    if (!label || !safe) {
      toast.error('Nhập nhãn và đường dẫn http(s) hợp lệ.');
      return;
    }
    if (quickLinks.length >= 10) {
      toast.info('Tối đa 10 liên kết nhanh.');
      return;
    }
    setQuickLinks((prev) => [...prev, { label, url: safe }]);
    setNewLinkLabel('');
    setNewLinkUrl('');
  };

  return (
    <Sheet open={Boolean(account)} onOpenChange={(o) => !o && onClose()}>
      <SheetContent
        side="right"
        className="w-full data-[side=right]:w-full data-[side=right]:sm:max-w-2xl overflow-y-auto bg-surface p-5 space-y-5"
      >
        <SheetHeader className="p-0 pb-4 border-b border-border space-y-3 text-left">
          <div className="flex items-start gap-3">
            {account.avatarUrl ? (
              <img
                src={account.avatarUrl}
                alt={account.displayName}
                referrerPolicy="no-referrer"
                className="size-12 rounded-full object-cover border border-border shrink-0"
              />
            ) : (
              <div className="size-12 rounded-full bg-surface-2 text-ink border border-border flex items-center justify-center shrink-0">
                <PlatformIcon platform={account.platform} className="size-5" />
              </div>
            )}
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <PlatformPill platform={account.platform} size="xs" />
                <Badge variant="outline" className="text-xs rounded-[4px]">
                  {SOCIAL_ROLE_LABELS[account.role]}
                </Badge>
                <Badge variant="secondary" className="text-xs rounded-[4px]">
                  {SOCIAL_STATUS_LABELS[account.status]}
                </Badge>
              </div>
              <SheetTitle className="font-display text-xl font-semibold leading-tight truncate text-ink">
                {account.displayName}
              </SheetTitle>
              {account.handle && (
                <p className="font-mono text-xs text-ink-muted truncate">{account.handle}</p>
              )}
            </div>
          </div>

          {/* Action cluster — Sync available on ALL 10 platforms */}
          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant={isApiAutoSync ? 'default' : 'outline'}
              disabled={syncing}
              onClick={() => onSync(account.id)}
            >
              <RefreshCw className={cn('size-3.5', syncing && 'animate-spin')} aria-hidden="true" />
              <span>
                {syncing
                  ? 'Đang cập nhật…'
                  : isApiAutoSync
                    ? 'Đồng bộ ngay'
                    : 'Làm mới hồ sơ'}
              </span>
            </Button>
            <Button
              type="button"
              size="sm"
              variant={isApiAutoSync ? 'outline' : 'default'}
              onClick={() => onCreatePost(account)}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>Lên lịch bài</span>
            </Button>
            {safeProfileUrl && (
              <a
                href={safeProfileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 max-sm:min-h-10 items-center gap-1.5 rounded-[6px] border border-border bg-surface px-2.5 text-xs font-medium text-ink hover:bg-surface-2 transition-colors"
              >
                <ExternalLink className="size-3.5" aria-hidden="true" />
                <span>Mở kênh</span>
              </a>
            )}
            {safeStudioUrl && (
              <a
                href={safeStudioUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 max-sm:min-h-10 items-center gap-1.5 rounded-[6px] border border-border bg-surface px-2.5 text-xs font-medium text-ink-secondary hover:text-ink hover:bg-surface-2 transition-colors"
              >
                <SlidersHorizontal className="size-3.5" aria-hidden="true" />
                <span>Studio</span>
              </a>
            )}
            <Button
              type="button"
              size="icon-sm"
              variant="outline"
              aria-label="Sửa tài khoản"
              onClick={() => onEdit(account)}
            >
              <Pencil className="size-3.5" aria-hidden="true" />
            </Button>
          </div>
        </SheetHeader>

        {account.lastSyncError && (
          <div className="rounded-[6px] border border-status-warning/40 bg-status-warning-soft/55 px-3 py-2 text-xs text-status-warning-fg flex items-start gap-2">
            <AlertTriangle className="size-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{account.lastSyncError}</span>
          </div>
        )}

        {/* 3-Tab Channel Workspace */}
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as DetailTab)}
          className="space-y-4"
        >
          <TabsList className="w-full grid grid-cols-3">
            <TabsTrigger value="growth" className="text-xs gap-1.5 min-h-9">
              <BarChart3 className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Tăng trưởng</span>
            </TabsTrigger>
            <TabsTrigger value="content" className="text-xs gap-1.5 min-h-9">
              <FileText className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                Nội dung ({recentItems.length + posts.length})
              </span>
            </TabsTrigger>
            <TabsTrigger value="kit" className="text-xs gap-1.5 min-h-9">
              <Wrench className="size-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">Chiến lược &amp; Kit</span>
            </TabsTrigger>
          </TabsList>

          {/* ── TAB 1: TĂNG TRƯỞNG & LỊCH SỬ MỐC SỐ LIỆU ── */}
          <TabsContent value="growth" className="mt-0 space-y-4">
            {/* 3-Metric Flat Hairline Strip */}
            <div className="grid grid-cols-3 divide-x divide-border rounded-[8px] border border-border bg-bg/55">
              {[
                {
                  label: meta.metrics.primary,
                  val: account.metricPrimary,
                  delta: account.deltaPrimary7d
                },
                { label: meta.metrics.secondary, val: account.metricSecondary, delta: null },
                { label: meta.metrics.tertiary, val: account.metricTertiary, delta: null }
              ].map((m) => (
                <div key={m.label} className="p-3 space-y-0.5 min-w-0">
                  <p className="text-[11px] font-medium uppercase tracking-wider text-ink-muted truncate">
                    {m.label}
                  </p>
                  <div className="flex items-baseline gap-1.5 flex-wrap">
                    <span className="font-display text-xl font-semibold tabular-nums text-ink">
                      {formatCompactNumberVi(m.val)}
                    </span>
                    {m.delta !== null && m.delta !== 0 && (
                      <span
                        className={cn(
                          'font-mono text-xs font-semibold tabular-nums',
                          m.delta > 0 ? 'text-status-success-fg' : 'text-status-danger-fg'
                        )}
                      >
                        {m.delta > 0 ? `+${formatCompactNumberVi(m.delta)}` : formatCompactNumberVi(m.delta)}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>

            {/* Goal + Weekly Cadence Progress */}
            {(goalPct !== null || weeklyPct !== null) && (
              <div className="rounded-[8px] border border-border bg-bg/45 divide-y divide-border">
                {goalPct !== null && account.monthlyGoalTarget && (
                  <div className="p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                        <Target className="size-3.5 text-accent" aria-hidden="true" />
                        <span>{account.monthlyGoalLabel || `Mục tiêu ${meta.metrics.primary}`}</span>
                      </span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-accent">
                        {goalPct}% ({formatCompactNumberVi(account.metricPrimary)} /{' '}
                        {formatCompactNumberVi(account.monthlyGoalTarget)})
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-surface-3 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-accent transition-[width] duration-260 ease-[var(--ease-spring-out)]"
                        style={{ width: `${goalPct}%` }}
                      />
                    </div>
                  </div>
                )}

                {weeklyPct !== null && weeklyTargetNum && (
                  <div className="p-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-ink">Nhịp đăng bài 7 ngày qua</span>
                      <span className="font-mono text-xs font-semibold tabular-nums text-ink-secondary">
                        {publishedLast7d} / {weeklyTargetNum} bài ({weeklyPct}%)
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-surface-3 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-status-success transition-[width] duration-260 ease-[var(--ease-spring-out)]"
                        style={{ width: `${weeklyPct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Multi-Metric & Multi-Range SVG Chart */}
            <SocialGrowthChart snapshots={snapshots} metricLabels={meta.metrics} />

            {/* Snapshot History: Inline Quick-Add + Table */}
            <div className="rounded-[8px] border border-border bg-surface overflow-hidden">
              <div className="px-3.5 py-2.5 border-b border-border bg-bg/50 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">
                  Lịch sử mốc số liệu ({sortedSnapshotsDesc.length})
                </span>
                <span className="text-[11px] text-ink-muted">
                  Ghi mốc kèm ghi chú sự kiện (VD: Video viral)
                </span>
              </div>

              {/* Inline quick-add form */}
              <form
                onSubmit={handleAddSnapshot}
                className="p-3 border-b border-border bg-bg/25 space-y-2"
              >
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="snap-add-date" className="text-[11px] text-ink-muted">
                      Ngày
                    </Label>
                    <Input
                      id="snap-add-date"
                      type="date"
                      value={snapDate}
                      onChange={(e) => setSnapDate(e.target.value)}
                      className="h-8 font-mono text-xs bg-surface"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="snap-add-m1" className="text-[11px] text-ink-muted truncate block">
                      {meta.metrics.primary}
                    </Label>
                    <Input
                      id="snap-add-m1"
                      inputMode="numeric"
                      value={snapM1}
                      onChange={(e) => setSnapM1(e.target.value)}
                      className="h-8 font-mono text-xs bg-surface tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="snap-add-m2" className="text-[11px] text-ink-muted truncate block">
                      {meta.metrics.secondary}
                    </Label>
                    <Input
                      id="snap-add-m2"
                      inputMode="numeric"
                      value={snapM2}
                      onChange={(e) => setSnapM2(e.target.value)}
                      className="h-8 font-mono text-xs bg-surface tabular-nums"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="snap-add-m3" className="text-[11px] text-ink-muted truncate block">
                      {meta.metrics.tertiary}
                    </Label>
                    <Input
                      id="snap-add-m3"
                      inputMode="numeric"
                      value={snapM3}
                      onChange={(e) => setSnapM3(e.target.value)}
                      className="h-8 font-mono text-xs bg-surface tabular-nums"
                    />
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Input
                    aria-label="Ghi chú sự kiện cho mốc số liệu"
                    value={snapNote}
                    onChange={(e) => setSnapNote(e.target.value)}
                    maxLength={200}
                    placeholder="Ghi chú tuỳ chọn: VD Ra clip review VPS, lên xu hướng…"
                    className="h-8 text-xs bg-surface"
                  />
                  <Button
                    type="submit"
                    size="xs"
                    disabled={savingSnapshot}
                    className="h-8 shrink-0"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>{savingSnapshot ? 'Đang lưu…' : 'Ghi mốc'}</span>
                  </Button>
                </div>
              </form>

              {sortedSnapshotsDesc.length === 0 ? (
                <p className="p-4 text-center text-xs text-ink-muted">
                  Chưa có mốc lịch sử nào. Ghi mốc đầu tiên ngay ở trên.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="border-b border-border bg-bg/40 text-left text-[11px] text-ink-muted">
                        <th className="py-2 pl-3 pr-2 font-medium">Ngày</th>
                        <th className="py-2 px-2 font-medium">{meta.metrics.primary}</th>
                        <th className="py-2 px-2 font-medium hidden sm:table-cell">
                          {meta.metrics.secondary}
                        </th>
                        <th className="py-2 px-2 font-medium">Ghi chú</th>
                        <th className="py-2 pl-2 pr-3 font-medium text-right w-10">Xoá</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {sortedSnapshotsDesc.slice(0, 20).map((snap, idx) => {
                        const prevSnap = sortedSnapshotsDesc[idx + 1];
                        const delta = prevSnap
                          ? snap.metricPrimary - prevSnap.metricPrimary
                          : null;
                        return (
                          <tr key={snap.id} className="hover:bg-bg/40">
                            <td className="py-2 pl-3 pr-2 font-mono tabular-nums text-ink whitespace-nowrap">
                              <div>{formatDdMmVn(snap.dateVn)}</div>
                              <span className="text-[10px] text-ink-muted">
                                {snap.source === 'sync' ? 'Tự động' : 'Thủ công'}
                              </span>
                            </td>
                            <td className="py-2 px-2 font-mono tabular-nums whitespace-nowrap">
                              <span className="font-semibold text-ink">
                                {snap.metricPrimary.toLocaleString('vi-VN')}
                              </span>
                              {delta !== null && delta !== 0 && (
                                <span
                                  className={cn(
                                    'ml-1.5 text-[11px]',
                                    delta > 0 ? 'text-status-success-fg' : 'text-status-danger-fg'
                                  )}
                                >
                                  {delta > 0 ? `+${formatCompactNumberVi(delta)}` : formatCompactNumberVi(delta)}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2 font-mono tabular-nums text-ink-secondary hidden sm:table-cell">
                              {formatCompactNumberVi(snap.metricSecondary)}
                            </td>
                            <td className="py-2 px-2 text-ink-secondary max-w-[160px] truncate">
                              {snap.note || '—'}
                            </td>
                            <td className="py-2 pl-2 pr-3 text-right">
                              <button
                                type="button"
                                disabled={deletingSnapshot}
                                aria-label={`Xoá mốc ngày ${snap.dateVn}`}
                                onClick={() => onDeleteSnapshot(snap.id)}
                                className="inline-flex size-7 items-center justify-center rounded-[4px] text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft cursor-pointer"
                              >
                                <Trash2 className="size-3.5" aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </TabsContent>

          {/* ── TAB 2: NỘI DUNG, LIVE FEED & BÀI ĐĂNG ── */}
          <TabsContent value="content" className="mt-0 space-y-4">
            {/* Profile metadata + GitHub Languages Breakdown */}
            {(account.bioNote ||
              account.extra.bio ||
              languagesPct.length > 0 ||
              languages.length > 0 ||
              account.extra.totalForks != null ||
              safeWebsiteUrl) && (
              <div className="rounded-[8px] border border-border bg-bg/45 p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-ink">Hồ sơ &amp; Thông số kỹ thuật</p>
                  {safeWebsiteUrl && (
                    <a
                      href={safeWebsiteUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs text-accent hover:underline"
                    >
                      <Globe className="size-3" aria-hidden="true" />
                      <span className="truncate max-w-[200px]">
                        {safeWebsiteUrl.replace(/^https?:\/\//, '')}
                      </span>
                    </a>
                  )}
                </div>

                {account.bioNote && (
                  <p className="text-xs text-ink-secondary whitespace-pre-line leading-relaxed">
                    {account.bioNote}
                  </p>
                )}
                {account.extra.bio && account.extra.bio !== account.bioNote && (
                  <p className="text-xs text-ink-muted">{account.extra.bio}</p>
                )}

                {(account.extra.totalForks != null ||
                  account.extra.company ||
                  account.extra.location ||
                  account.extra.accountCreatedAt) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-mono text-ink-secondary pt-0.5">
                    {account.extra.totalForks != null && (
                      <span className="tabular-nums">
                        {account.extra.totalForks.toLocaleString('vi-VN')} forks
                      </span>
                    )}
                    {account.extra.company && <span>{account.extra.company}</span>}
                    {account.extra.location && <span>{account.extra.location}</span>}
                    {account.extra.accountCreatedAt && (
                      <span>Tham gia {isoToDateVn(account.extra.accountCreatedAt)}</span>
                    )}
                  </div>
                )}

                {languagesPct.length > 0 ? (
                  <div className="space-y-1.5 pt-1">
                    <div className="h-2 w-full rounded-full overflow-hidden flex bg-surface-3">
                      {languagesPct.map((lang, i) => (
                        <div
                          key={lang.name}
                          className={cn('h-full', LANG_SWATCH_COLORS[i % LANG_SWATCH_COLORS.length])}
                          style={{ width: `${Math.max(4, lang.pct)}%` }}
                          title={`${lang.name}: ${lang.pct}%`}
                        />
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
                      {languagesPct.map((lang, i) => (
                        <span
                          key={lang.name}
                          className="inline-flex items-center gap-1.5 font-mono text-ink-secondary tabular-nums"
                        >
                          <span
                            className={cn(
                              'size-2 rounded-full',
                              LANG_SWATCH_COLORS[i % LANG_SWATCH_COLORS.length]
                            )}
                            aria-hidden="true"
                          />
                          <span>{lang.name}</span>
                          <span className="text-ink-muted">{lang.pct}%</span>
                        </span>
                      ))}
                    </div>
                  </div>
                ) : languages.length > 0 ? (
                  <div className="flex flex-wrap gap-1 pt-0.5">
                    {languages.map((lang) => (
                      <Badge key={lang} variant="outline" className="text-xs font-mono rounded-[4px]">
                        {lang}
                      </Badge>
                    ))}
                  </div>
                ) : null}
              </div>
            )}

            {/* Live Platform Feed with 1-tap Repurpose */}
            {recentItems.length > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-ink flex items-center gap-1.5">
                    <Sparkles className="size-3.5 text-ink-secondary" aria-hidden="true" />
                    <span>
                      {account.platform === 'github'
                        ? `Top ${recentItems.length} Repositories`
                        : account.platform === 'youtube'
                          ? `${recentItems.length} Video mới nhất trên kênh`
                          : `Hoạt động gần đây (${recentItems.length})`}
                    </span>
                  </p>
                  <span className="text-[11px] text-ink-muted">
                    Bấm Tái chế để nhân bản sang nền tảng khác
                  </span>
                </div>

                <div className="rounded-[8px] border border-border bg-surface divide-y divide-border overflow-hidden">
                  {recentItems.map((item, idx) => {
                    const safeItemUrl = sanitizeHttpUrl(item.url);
                    if (!safeItemUrl) return null;
                    return (
                      <div
                        key={`${safeItemUrl}-${idx}`}
                        className="p-2.5 flex items-start gap-2.5 hover:bg-bg/45 transition-colors"
                      >
                        {item.thumbnailUrl && (
                          <img
                            src={item.thumbnailUrl}
                            alt={item.title}
                            referrerPolicy="no-referrer"
                            className="w-20 aspect-video rounded-[4px] object-cover shrink-0 border border-border"
                          />
                        )}
                        <div className="min-w-0 flex-1 space-y-0.5">
                          <a
                            href={safeItemUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs font-semibold text-ink hover:text-accent line-clamp-2 leading-snug"
                          >
                            {item.title}
                          </a>
                          {item.subtitle && (
                            <p className="text-xs text-ink-muted line-clamp-1">{item.subtitle}</p>
                          )}
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums text-ink-secondary pt-0.5">
                            {item.metricLabel && <span>{item.metricLabel}</span>}
                            {item.publishedAt && (
                              <span>· {formatDdMmVn(isoToDateVn(item.publishedAt))}</span>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => onRepurposeFeedItem(account, item)}
                            title="Tái chế nội dung này sang nhiều nền tảng"
                          >
                            <Repeat2 className="size-3" aria-hidden="true" />
                            <span className="hidden sm:inline">Tái chế</span>
                          </Button>
                          <a
                            href={safeItemUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Mở ${item.title}`}
                            className="inline-flex size-7 items-center justify-center rounded-[6px] border border-border text-ink-muted hover:text-ink hover:bg-bg"
                          >
                            <ExternalLink className="size-3.5" aria-hidden="true" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Channel Scheduled / Drafted / Published Posts */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-ink">
                  Bài đăng &amp; Lịch sản xuất ({posts.length})
                </p>
                <Button type="button" size="xs" variant="outline" onClick={() => onCreatePost(account)}>
                  <Plus className="size-3" aria-hidden="true" />
                  <span>Thêm bài</span>
                </Button>
              </div>

              {posts.length === 0 ? (
                <div className="rounded-[8px] border border-dashed border-border p-4 text-center space-y-2">
                  <p className="text-xs text-ink-muted">Chưa có bài đăng nào gắn với kênh này.</p>
                  <Button type="button" size="xs" variant="outline" onClick={() => onCreatePost(account)}>
                    <Plus className="size-3" aria-hidden="true" />
                    <span>Lên lịch bài đầu tiên</span>
                  </Button>
                </div>
              ) : (
                <div className="rounded-[8px] border border-border bg-surface divide-y divide-border overflow-hidden">
                  {(showAllPosts ? posts : posts.slice(0, 10)).map((post) => {
                    const checklist = post.details?.checklist ?? [];
                    const done = checklist.filter((c) => c.done).length;
                    const er = computeEngagementRatePct(post);
                    return (
                      <button
                        key={post.id}
                        type="button"
                        onClick={() => onSelectPost(post)}
                        className="w-full text-left px-3 py-2.5 flex items-center justify-between gap-2.5 hover:bg-bg/50 transition-colors cursor-pointer"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs font-semibold text-ink truncate">{post.title}</p>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-ink-muted">
                            <span>{SOCIAL_POST_FORMAT_LABELS[post.format]}</span>
                            <span>·</span>
                            <span>{SOCIAL_POST_STATUS_LABELS[post.status]}</span>
                            {post.scheduledDateVn && (
                              <>
                                <span>·</span>
                                <span>{formatDdMmVn(post.scheduledDateVn)}</span>
                              </>
                            )}
                            {checklist.length > 0 && (
                              <>
                                <span>·</span>
                                <span className="inline-flex items-center gap-0.5 tabular-nums">
                                  <ListChecks className="size-3" aria-hidden="true" />
                                  {done}/{checklist.length}
                                </span>
                              </>
                            )}
                            {er !== null && (
                              <>
                                <span>·</span>
                                <span className="text-accent font-semibold tabular-nums">
                                  ER {er.toFixed(1)}%
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                        <span className="text-xs text-accent font-medium shrink-0">Mở →</span>
                      </button>
                    );
                  })}
                  {posts.length > 10 && (
                    <div className="p-1.5 text-center">
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        onClick={() => setShowAllPosts((v) => !v)}
                        className="w-full text-xs text-ink-secondary"
                      >
                        {showAllPosts ? 'Thu gọn' : `Xem thêm ${posts.length - 10} bài đăng`}
                      </Button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </TabsContent>

          {/* ── TAB 3: CHIẾN LƯỢC & BỘ CÔNG CỤ KÊNH (CHANNEL KIT) ── */}
          <TabsContent value="kit" className="mt-0">
            <form onSubmit={handleSaveKit} className="space-y-4">
              {/* Weekly Target & Golden Hours */}
              <div className="rounded-[8px] border border-border bg-bg/45 p-3.5 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="kit-weekly-target" className="text-xs">
                      Mục tiêu số bài / tuần
                    </Label>
                    <Input
                      id="kit-weekly-target"
                      type="number"
                      min={0}
                      max={50}
                      value={weeklyTarget}
                      onChange={(e) => setWeeklyTarget(e.target.value)}
                      placeholder="VD: 3"
                      className="h-8 font-mono text-xs bg-surface"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="kit-add-time" className="text-xs">
                      Thêm khung giờ vàng đăng bài
                    </Label>
                    <div className="flex items-center gap-1.5">
                      <Input
                        id="kit-add-time"
                        type="time"
                        value={newTimeInput}
                        onChange={(e) => setNewTimeInput(e.target.value)}
                        className="h-8 font-mono text-xs bg-surface"
                      />
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        onClick={handleAddTime}
                        className="h-8 shrink-0"
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                        <span>Thêm</span>
                      </Button>
                    </div>
                  </div>
                </div>

                {bestTimes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {bestTimes.map((t) => (
                      <span
                        key={t}
                        className="inline-flex items-center gap-1 rounded-[4px] border border-border bg-surface px-2 py-0.5 font-mono text-xs text-ink"
                      >
                        <Clock className="size-3 text-ink-muted" aria-hidden="true" />
                        <span>{t}</span>
                        <button
                          type="button"
                          aria-label={`Xoá giờ vàng ${t}`}
                          onClick={() => setBestTimes((prev) => prev.filter((x) => x !== t))}
                          className="text-ink-muted hover:text-status-danger-fg cursor-pointer ml-0.5"
                        >
                          <X className="size-3" aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Content Pillars */}
              <div className="rounded-[8px] border border-border bg-bg/45 p-3.5 space-y-2.5">
                <Label htmlFor="kit-add-pillar" className="text-xs font-semibold text-ink block">
                  Trụ cột nội dung (Content Pillars)
                </Label>
                <div className="flex items-center gap-2">
                  <Input
                    id="kit-add-pillar"
                    value={newPillarInput}
                    onChange={(e) => setNewPillarInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddPillar();
                      }
                    }}
                    placeholder="VD: Build in public, Mẹo DevOps, Đời sống Đà Nẵng…"
                    className="h-8 text-xs bg-surface"
                  />
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    disabled={!newPillarInput.trim()}
                    onClick={handleAddPillar}
                    className="h-8 shrink-0"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>Thêm</span>
                  </Button>
                </div>
                {pillars.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {pillars.map((p) => (
                      <span
                        key={p}
                        className="inline-flex items-center gap-1.5 rounded-[4px] border border-border bg-surface px-2 py-1 text-xs text-ink"
                      >
                        <Layers className="size-3 text-ink-muted" aria-hidden="true" />
                        <span>{p}</span>
                        <button
                          type="button"
                          aria-label={`Xoá trụ cột ${p}`}
                          onClick={() => setPillars((prev) => prev.filter((x) => x !== p))}
                          className="text-ink-muted hover:text-status-danger-fg cursor-pointer"
                        >
                          <X className="size-3" aria-hidden="true" />
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Named Hashtag Sets */}
              <div className="rounded-[8px] border border-border bg-bg/45 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
                    <Hash className="size-3.5 text-ink-secondary" aria-hidden="true" />
                    <span>Bộ Hashtag mẫu (chèn 1 chạm khi viết bài)</span>
                  </span>
                  <span className="font-mono text-[11px] text-ink-muted">
                    {hashtagSets.length}/15
                  </span>
                </div>

                {hashtagSets.length > 0 && (
                  <div className="rounded-[6px] border border-border bg-surface divide-y divide-border">
                    {hashtagSets.map((hs) => (
                      <div key={hs.id} className="p-2.5 flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <p className="text-xs font-semibold text-ink">{hs.name}</p>
                          <p className="font-mono text-[11px] text-ink-secondary break-words">
                            {hs.tags}
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => void handleCopyText(hs.tags, `bộ #${hs.name}`)}
                          >
                            <Copy className="size-3" aria-hidden="true" />
                            <span>Copy</span>
                          </Button>
                          <button
                            type="button"
                            aria-label={`Xoá bộ hashtag ${hs.name}`}
                            onClick={() =>
                              setHashtagSets((prev) => prev.filter((x) => x.id !== hs.id))
                            }
                            className="inline-flex size-7 items-center justify-center rounded-[4px] text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft cursor-pointer"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <Input
                    aria-label="Tên bộ hashtag"
                    value={newHsName}
                    onChange={(e) => setNewHsName(e.target.value)}
                    placeholder="Tên bộ (VD: Tech VN)"
                    className="sm:col-span-4 h-8 text-xs bg-surface"
                  />
                  <Input
                    aria-label="Danh sách hashtag"
                    value={newHsTags}
                    onChange={(e) => setNewHsTags(e.target.value)}
                    placeholder="#laptrinh #webdev #danang"
                    className="sm:col-span-6 h-8 font-mono text-xs bg-surface"
                  />
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={handleAddHashtagSet}
                    className="sm:col-span-2 h-8"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>Thêm</span>
                  </Button>
                </div>
              </div>

              {/* CTA Template */}
              <div className="rounded-[8px] border border-border bg-bg/45 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="kit-cta-template" className="text-xs font-semibold text-ink">
                    Mẫu CTA cuối bài / Mô tả chuẩn
                  </Label>
                  {ctaTemplate.trim() && (
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => void handleCopyText(ctaTemplate.trim(), 'mẫu CTA')}
                    >
                      <Copy className="size-3" aria-hidden="true" />
                      <span>Copy CTA</span>
                    </Button>
                  )}
                </div>
                <Textarea
                  id="kit-cta-template"
                  rows={3}
                  maxLength={600}
                  value={ctaTemplate}
                  onChange={(e) => setCtaTemplate(e.target.value)}
                  placeholder="VD: Lưu lại nếu bạn thấy hữu ích · Link source code để dưới comment nhé!"
                  className="bg-surface text-xs"
                />
              </div>

              {/* Custom Quick Links */}
              <div className="rounded-[8px] border border-border bg-bg/45 p-3.5 space-y-2.5">
                <span className="text-xs font-semibold text-ink inline-flex items-center gap-1.5">
                  <Link2 className="size-3.5 text-ink-secondary" aria-hidden="true" />
                  <span>Liên kết nhanh (Canva, Drive, Analytics…)</span>
                </span>

                {quickLinks.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {quickLinks.map((ql, idx) => (
                      <div
                        key={`${ql.url}-${idx}`}
                        className="inline-flex items-center gap-1.5 rounded-[4px] border border-border bg-surface px-2 py-1 text-xs"
                      >
                        <a
                          href={ql.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-ink hover:text-accent inline-flex items-center gap-1"
                        >
                          <span>{ql.label}</span>
                          <ExternalLink className="size-3 text-ink-muted" aria-hidden="true" />
                        </a>
                        <button
                          type="button"
                          aria-label={`Xoá liên kết ${ql.label}`}
                          onClick={() =>
                            setQuickLinks((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-ink-muted hover:text-status-danger-fg cursor-pointer ml-0.5"
                        >
                          <X className="size-3" aria-hidden="true" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <Input
                    aria-label="Tên liên kết nhanh"
                    value={newLinkLabel}
                    onChange={(e) => setNewLinkLabel(e.target.value)}
                    placeholder="VD: Mẫu Thumbnail Canva"
                    className="sm:col-span-4 h-8 text-xs bg-surface"
                  />
                  <Input
                    aria-label="URL liên kết nhanh"
                    value={newLinkUrl}
                    onChange={(e) => setNewLinkUrl(e.target.value)}
                    placeholder="https://..."
                    className="sm:col-span-6 h-8 text-xs bg-surface"
                  />
                  <Button
                    type="button"
                    size="xs"
                    variant="outline"
                    onClick={handleAddQuickLink}
                    className="sm:col-span-2 h-8"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>Thêm</span>
                  </Button>
                </div>
              </div>

              <div className="flex justify-end pt-1">
                <Button type="submit" size="sm" disabled={savingKit}>
                  <Check className="size-3.5" aria-hidden="true" />
                  <span>{savingKit ? 'Đang lưu…' : 'Lưu bộ công cụ kênh'}</span>
                </Button>
              </div>
            </form>
          </TabsContent>
        </Tabs>
      </SheetContent>
    </Sheet>
  );
}
