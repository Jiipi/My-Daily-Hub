import { useEffect, useMemo, useState } from 'react';
import NumberFlow from '@number-flow/react';
import {
  Check,
  CheckCircle2,
  Clock,
  Coins,
  Compass,
  Copy,
  Flame,
  Heart,
  KeyRound,
  Loader2,
  MoreHorizontal,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  ShieldAlert,
  Sparkles,
  Swords,
  Trash2,
  Users,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { normalizeVietnameseSearch } from '@/lib/platform';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { RingProgress } from '@/components/ui/ring-progress';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState, ErrorState } from '@/components/ui/state-blocks';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { addDaysVn, getVnDateParts } from '../../../shared/date-vn';
import {
  computeLiveResin,
  formatCountdownVi,
  GENSHIN_ELEMENT_META,
  GENSHIN_ELEMENTS_ORDER
} from '../../../shared/genshin-drive-helpers';
import type {
  GenshinAccountView,
  GenshinElement,
  GenshinExpeditionItem
} from '../../../shared/types';
import { GenshinConnectDialog } from './GenshinConnectDialog';
import {
  useDeleteGenshinAccount,
  useGenshinAccounts,
  useSyncGenshinAccount
} from './queries';

type GenshinTab = 'daily' | 'characters';
type CharacterSortMode = 'level' | 'fetter_farm' | 'constellation' | 'rarity';

const CHIP =
  'inline-flex min-h-10 sm:min-h-8 cursor-pointer items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors duration-120';
const CHIP_ON = 'border-accent bg-accent-soft text-accent-soft-fg';
const CHIP_OFF = 'border-border bg-surface text-ink-muted hover:text-ink hover:border-border-strong';

function formatVnClockTarget(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const hhmm = new Intl.DateTimeFormat('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'Asia/Ho_Chi_Minh'
  }).format(d);
  const nowDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(
    new Date()
  );
  const tomorrowDay = addDaysVn(nowDay, 1);
  const targetDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(d);
  if (targetDay === nowDay) return `hôm nay ${hhmm}`;
  if (targetDay === tomorrowDay) return `ngày mai ${hhmm}`;
  const [, mm, dd] = targetDay.split('-');
  return `${dd}/${mm} ${hhmm}`;
}

function isFetchedBeforeLatestGenshinReset(fetchedAtIso: string | null, nowMs: number): boolean {
  if (!fetchedAtIso) return false;
  const fetchedMs = Date.parse(fetchedAtIso);
  if (!Number.isFinite(fetchedMs)) return false;
  // Server Asia reset lúc 04:00 UTC+8 = 03:00 giờ VN (UTC+7)
  const vnNow = getVnDateParts(new Date(nowMs));
  const resetDateVn = vnNow.hour < 3 ? addDaysVn(vnNow.dateVn, -1) : vnNow.dateVn;
  const resetMs = Date.parse(`${resetDateVn}T03:00:00+07:00`);
  return Number.isFinite(resetMs) && fetchedMs < resetMs;
}

function formatLastSynced(iso: string | null): string {
  if (!iso) return 'Chưa đồng bộ';
  const diffMin = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000));
  if (diffMin < 1) return 'Vừa đồng bộ';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const h = Math.floor(diffMin / 60);
  if (h < 24) return `${h} giờ trước`;
  return `${Math.floor(h / 24)} ngày trước`;
}

function getExpeditionRemainingSec(exp: GenshinExpeditionItem, nowMs: number): number {
  if (exp.status === 'Finished') return 0;
  if (exp.finishAt) {
    const finishMs = Date.parse(exp.finishAt);
    if (Number.isFinite(finishMs)) {
      return Math.max(0, Math.ceil((finishMs - nowMs) / 1000));
    }
  }
  return Math.max(0, exp.remainedSec);
}

function ExpeditionAvatar({ src, finished }: { src: string | null; finished: boolean }) {
  const [failed, setFailed] = useState(false);
  return (
    <div
      className={cn(
        'relative size-8 shrink-0 overflow-hidden rounded-full border bg-surface-2 flex items-center justify-center',
        finished ? 'border-status-success' : 'border-border'
      )}
    >
      {src && !failed ? (
        <img
          src={src}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <Compass className="size-3.5 text-ink-muted" aria-hidden="true" />
      )}
    </div>
  );
}

function WeaponThumb({ src, alt }: { src: string | null; alt: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span
        aria-hidden="true"
        className="size-5 shrink-0 rounded bg-surface-2 border border-border/60 inline-flex items-center justify-center text-ink-muted"
      >
        <Swords className="size-3" />
      </span>
    );
  }
  return (
    <img
      src={src}
      alt={alt}
      loading="lazy"
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className="size-5 shrink-0 rounded object-contain bg-surface-2 border border-border/60"
    />
  );
}

export function GenshinPage() {
  const { accounts, isLoading, isError, error, refetch } = useGenshinAccounts();
  const syncAccount = useSyncGenshinAccount();
  const deleteAccount = useDeleteGenshinAccount();

  const [activeTab, setActiveTab] = useState<GenshinTab>('daily');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<GenshinAccountView | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingDeleteAccount, setPendingDeleteAccount] = useState<GenshinAccountView | null>(null);
  const [copiedUid, setCopiedUid] = useState(false);

  // Bộ lọc & sắp xếp nhân vật
  const [elementFilter, setElementFilter] = useState<'all' | GenshinElement>('all');
  const [rarityFilter, setRarityFilter] = useState<'all' | 5 | 4>('all');
  const [charSort, setCharSort] = useState<CharacterSortMode>('level');
  const [charQuery, setCharQuery] = useState('');

  // Đồng hồ nội suy Nhựa Nguyên Chất & Thám hiểm mỗi 30 giây
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const activeAccount = useMemo(() => {
    if (accounts.length === 0) return null;
    if (selectedId) {
      const found = accounts.find((a) => a.id === selectedId);
      if (found) return found;
    }
    return accounts[0];
  }, [accounts, selectedId]);

  const liveResin = useMemo(() => {
    if (!activeAccount?.dailyNote) return null;
    return computeLiveResin(activeAccount.dailyNote, nowMs);
  }, [activeAccount?.dailyNote, nowMs]);

  const filteredCharacters = useMemo(() => {
    const list = activeAccount?.characters ?? [];
    const q = normalizeVietnameseSearch(charQuery);
    const filtered = list.filter((ch) => {
      if (elementFilter !== 'all' && ch.element !== elementFilter) return false;
      if (rarityFilter !== 'all' && ch.rarity !== rarityFilter) return false;
      if (q) {
        const elVi = GENSHIN_ELEMENT_META[ch.element]?.labelVi ?? '';
        const haystack = normalizeVietnameseSearch(
          `${ch.name} ${ch.weapon?.name ?? ''} ${elVi} c${ch.constellation}`
        );
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (charSort === 'fetter_farm') {
        const aUnmaxed = a.fetter < 10 ? 0 : 1;
        const bUnmaxed = b.fetter < 10 ? 0 : 1;
        if (aUnmaxed !== bUnmaxed) return aUnmaxed - bUnmaxed;
        if (a.fetter !== b.fetter) return b.fetter - a.fetter;
        if (a.level !== b.level) return b.level - a.level;
        return b.rarity - a.rarity;
      }
      if (charSort === 'constellation') {
        if (a.constellation !== b.constellation) return b.constellation - a.constellation;
        if (a.rarity !== b.rarity) return b.rarity - a.rarity;
        return b.level - a.level;
      }
      if (charSort === 'rarity') {
        if (a.rarity !== b.rarity) return b.rarity - a.rarity;
        if (a.level !== b.level) return b.level - a.level;
        return b.constellation - a.constellation;
      }
      // default: level
      if (a.level !== b.level) return b.level - a.level;
      if (a.rarity !== b.rarity) return b.rarity - a.rarity;
      return b.fetter - a.fetter;
    });
  }, [activeAccount?.characters, elementFilter, rarityFilter, charQuery, charSort]);

  const openAddDialog = () => {
    setEditingAccount(null);
    setConnectOpen(true);
  };

  const openEditDialog = (acc: GenshinAccountView) => {
    setEditingAccount(acc);
    setConnectOpen(true);
  };

  const handleCopyUid = async (uid: string) => {
    try {
      await navigator.clipboard.writeText(uid);
      setCopiedUid(true);
      toast.success(`Đã chép UID ${uid}.`);
      window.setTimeout(() => setCopiedUid(false), 1800);
    } catch {
      toast.error('Không tự chép được UID.');
    }
  };

  const resetCharacterFilters = () => {
    setElementFilter('all');
    setRarityFilter('all');
    setCharQuery('');
  };

  const daily = activeAccount?.dailyNote ?? null;
  const isDailyStaleAfterReset = isFetchedBeforeLatestGenshinReset(
    daily?.fetchedAt ?? activeAccount?.lastSyncedAt ?? null,
    nowMs
  );
  const resinTone: 'accent' | 'warning' | 'danger' = !liveResin
    ? 'accent'
    : liveResin.pct >= 95
      ? 'danger'
      : liveResin.pct >= 80
        ? 'warning'
        : 'accent';
  const condensedCount = liveResin ? Math.floor(liveResin.currentResin / 40) : 0;

  const homeCoinPct = daily
    ? Math.min(100, Math.round((daily.currentHomeCoin / Math.max(1, daily.maxHomeCoin)) * 100))
    : 0;
  const homeCoinFull = Boolean(daily && (daily.homeCoinRecoverySec <= 0 || homeCoinPct >= 95));

  const katheryneUnclaimed = Boolean(
    daily && daily.finishedTasks >= daily.totalTasks && !daily.isExtraTaskRewardReceived
  );
  const katheryneClaimed = Boolean(daily?.isExtraTaskRewardReceived);

  const expeditionList = daily?.expeditions ?? [];
  const finishedExpeditionsCount = expeditionList.filter(
    (ex) => getExpeditionRemainingSec(ex, nowMs) <= 0
  ).length;
  const allExpeditionsReady =
    expeditionList.length > 0 && finishedExpeditionsCount === expeditionList.length;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Genshin Impact"
        description={
          !activeAccount
            ? 'Theo dõi Nhựa Nguyên Chất theo thời gian thực, Thám hiểm, Ủy thác ngày và dàn nhân vật HoYoLAB.'
            : undefined
        }
        meta={
          activeAccount ? (
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs sm:text-sm text-ink-secondary">
              <span className="font-medium text-ink">{activeAccount.nickname}</span>
              <span aria-hidden="true">·</span>
              <span>{activeAccount.regionName}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono text-xs font-medium text-ink">
                AR {activeAccount.level}
              </span>
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={() => void handleCopyUid(activeAccount.gameUid)}
                aria-label={`Sao chép UID ${activeAccount.gameUid}`}
                title="Chép UID"
                className="inline-flex min-h-7 cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface-2 px-2 font-mono text-xs tabular-nums text-ink hover:border-border-strong transition-colors"
              >
                <span>UID {activeAccount.gameUid}</span>
                {copiedUid ? (
                  <Check className="size-3 text-status-success-fg" aria-hidden="true" />
                ) : (
                  <Copy className="size-3 text-ink-muted" aria-hidden="true" />
                )}
              </button>
            </div>
          ) : undefined
        }
        actions={
          (activeAccount || accounts.length > 0) ? (
            <div className="flex flex-wrap items-center gap-2">
              {activeAccount && (
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={syncAccount.isPending}
                    onClick={() => syncAccount.mutate({ id: activeAccount.id, force: true })}
                  >
                    {syncAccount.isPending ? (
                      <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="size-4" aria-hidden="true" />
                    )}
                    <span>Làm mới</span>
                  </Button>

                  <Popover open={menuOpen} onOpenChange={setMenuOpen}>
                    <PopoverTrigger
                      render={
                        <Button
                          type="button"
                          variant="outline"
                          size="icon-sm"
                          aria-label="Quản lý tài khoản Genshin"
                        >
                          <MoreHorizontal className="size-4" aria-hidden="true" />
                        </Button>
                      }
                    />
                    <PopoverContent align="end" className="w-56 space-y-1 p-1.5">
                      <p className="px-2.5 py-1.5 text-xs text-ink-muted border-b border-border">
                        {formatLastSynced(activeAccount.lastSyncedAt)}
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          openEditDialog(activeAccount);
                        }}
                        className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-left text-xs font-medium text-ink hover:bg-surface-2"
                      >
                        <KeyRound className="size-3.5 text-ink-muted" aria-hidden="true" />
                        <span>Cookie / Tên</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setMenuOpen(false);
                          setPendingDeleteAccount(activeAccount);
                        }}
                        className="flex min-h-9 w-full cursor-pointer items-center gap-2 rounded-md px-2.5 text-left text-xs font-medium text-status-danger-fg hover:bg-status-danger-soft"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                        <span>Gỡ tài khoản</span>
                      </button>
                    </PopoverContent>
                  </Popover>
                </>
              )}

              {accounts.length > 0 && (
                <Button type="button" size="sm" onClick={openAddDialog}>
                  <Plus className="size-4" aria-hidden="true" />
                  <span>Kết nối HoYoLAB</span>
                </Button>
              )}
            </div>
          ) : undefined
        }
      />

      {/* Thanh chuyển nhiều tài khoản (chỉ hiện khi > 1 tài khoản) */}
      {accounts.length > 1 && activeAccount && (
        <div
          className="flex flex-wrap items-center gap-1.5"
          role="group"
          aria-label="Chọn tài khoản Genshin"
        >
          {accounts.map((acc) => {
            const isSelected = acc.id === activeAccount.id;
            const est = acc.dailyNote ? computeLiveResin(acc.dailyNote, nowMs) : null;
            return (
              <button
                key={acc.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() => setSelectedId(acc.id)}
                className={cn(CHIP, isSelected ? CHIP_ON : CHIP_OFF)}
              >
                <span className="max-w-36 truncate">{acc.label}</span>
                <span className="font-mono text-xs">AR {acc.level}</span>
                {est && (
                  <span className="rounded bg-surface px-1 py-0.5 font-mono text-xs text-ink">
                    {est.currentResin}/{est.maxResin}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Trạng thái đang tải / Lỗi / Trống */}
      {isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-44 w-full rounded-xl" />
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-28 rounded-xl" />
            ))}
          </div>
        </div>
      ) : isError ? (
        <ErrorState
          title="Chưa tải được dữ liệu Genshin Impact"
          description={
            error instanceof Error ? error.message : 'Kết nối tạm gián đoạn. Hãy thử tải lại.'
          }
          onRetry={() => void refetch()}
        />
      ) : !activeAccount ? (
        <EmptyState
          icon={<Compass className="size-5" />}
          title="Kết nối tài khoản HoYoLAB"
          description="Theo dõi Nhựa Nguyên Chất nội suy theo thời gian thực, 5 lượt Thám hiểm, Ủy thác ngày và dàn nhân vật của bạn ngay tại Nhịp."
          action={
            <Button type="button" className="min-h-10" onClick={openAddDialog}>
              <Plus className="size-4" aria-hidden="true" />
              <span>Kết nối HoYoLAB</span>
            </Button>
          }
        >
          <div className="mt-4 grid w-full max-w-2xl grid-cols-2 gap-2.5 sm:grid-cols-4 text-left text-xs">
            {[
              {
                icon: <Flame className="size-3.5 text-accent" />,
                title: 'Nhựa thời gian thực',
                desc: 'Đếm ngược giờ đầy & số Nhựa Cô Đặc ép được.'
              },
              {
                icon: <Compass className="size-3.5 text-status-success-fg" />,
                title: '5 Thám hiểm',
                desc: 'Avatar từng nhân vật kèm thời gian hoàn tất.'
              },
              {
                icon: <Coins className="size-3.5 text-status-warning-fg" />,
                title: 'Ủy thác & Động Ấm',
                desc: 'Nhắc nhận Katheryne, Tiền Động Ấm & Biến Đổi.'
              },
              {
                icon: <Users className="size-3.5 text-ev-plum-fg" />,
                title: 'Dàn nhân vật',
                desc: 'Lọc theo nguyên tố, 5★/4★, vũ khí & cày Yêu thích.'
              }
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-lg border border-border bg-surface p-2.5 space-y-1"
              >
                <div className="inline-flex size-6 items-center justify-center rounded-md bg-surface-2">
                  {item.icon}
                </div>
                <p className="font-medium text-ink leading-snug">{item.title}</p>
                <p className="text-xs text-ink-muted leading-snug">{item.desc}</p>
              </div>
            ))}
          </div>
        </EmptyState>
      ) : (
        <>
          {(activeAccount.syncStatus !== 'ok' || activeAccount.syncMessage) && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-status-warning/40 bg-status-warning-soft/50 px-3.5 py-2.5 text-xs text-ink"
            >
              <div className="flex min-w-0 items-start gap-2">
                <ShieldAlert
                  className="mt-0.5 size-4 shrink-0 text-status-warning-fg"
                  aria-hidden="true"
                />
                <span>
                  {activeAccount.syncMessage ||
                    (activeAccount.syncStatus === 'cookie_expired'
                      ? 'Cookie HoYoLAB đã hết hạn — vui lòng cập nhật lại Cookie để tiếp tục đồng bộ.'
                      : 'Chưa đồng bộ được dữ liệu mới từ HoYoLAB. Đang hiển thị bản lưu gần nhất.')}
                </span>
              </div>
              {activeAccount.syncStatus === 'cookie_expired' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openEditDialog(activeAccount)}
                  className="min-h-9 shrink-0 bg-surface text-xs"
                >
                  Cập nhật Cookie
                </Button>
              )}
            </div>
          )}

          <Tabs
            value={activeTab}
            onValueChange={(v) => setActiveTab(v as GenshinTab)}
            className="space-y-5"
          >
            <TabsList className="h-auto group-data-[orientation=horizontal]/tabs:h-auto w-full sm:w-fit flex-wrap justify-start gap-1 p-1 bg-surface-2">
              <TabsTrigger
                value="daily"
                className="flex-none h-auto min-h-11 sm:min-h-9 px-3 py-1.5 text-xs sm:text-sm"
              >
                Hằng ngày
              </TabsTrigger>
              <TabsTrigger
                value="characters"
                className="flex-none h-auto min-h-11 sm:min-h-9 px-3 py-1.5 text-xs sm:text-sm"
              >
                Nhân vật ({activeAccount.characters.length})
              </TabsTrigger>
            </TabsList>

            {/* TAB 1: HẰNG NGÀY */}
            <TabsContent value="daily">
              <section
                aria-label="Nhựa Nguyên Chất và Ghi chú hằng ngày"
                className="grid grid-cols-1 gap-3 lg:grid-cols-12"
              >
                {/* Nhựa Nguyên Chất — Hero card với RingProgress + NumberFlow + Nhựa Cô Đặc */}
                <div
                  className={cn(
                    'flex flex-col justify-between gap-4 rounded-xl border p-4 sm:p-5 lg:col-span-5 shadow-[var(--shadow-card)] transition-colors',
                    resinTone === 'danger'
                      ? 'border-status-danger/45 bg-status-danger-soft/35'
                      : resinTone === 'warning'
                        ? 'border-status-warning/45 bg-status-warning-soft/30'
                        : 'border-border bg-surface'
                  )}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-normal text-ink">
                      Nhựa Nguyên Chất
                    </h2>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-mono text-xs font-semibold tabular-nums',
                        resinTone === 'danger'
                          ? 'bg-status-danger-soft text-status-danger-fg'
                          : resinTone === 'warning'
                            ? 'bg-status-warning-soft text-status-warning-fg'
                            : 'bg-accent-soft text-accent-soft-fg'
                      )}
                    >
                      <Flame className="size-3.5" aria-hidden="true" />
                      {liveResin ? `${liveResin.pct}%` : '--'}
                    </span>
                  </div>

                  {liveResin && daily ? (
                    <>
                      <div className="flex items-center gap-4">
                        <RingProgress
                          value={liveResin.pct}
                          size={76}
                          strokeWidth={6}
                          tone={resinTone}
                          label={`${liveResin.pct}%`}
                          ariaLabel={`Nhựa Nguyên Chất ${liveResin.currentResin} trên ${liveResin.maxResin}`}
                        />
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex items-baseline gap-1.5">
                            <span className="font-mono text-4xl font-bold tracking-tight tabular-nums text-ink">
                              <NumberFlow value={liveResin.currentResin} />
                            </span>
                            <span className="font-mono text-lg text-ink-muted">
                              / {liveResin.maxResin}
                            </span>
                          </div>
                          <div className="inline-flex items-center gap-1.5 rounded-md border border-border/80 bg-surface/90 px-2 py-0.5 text-xs font-medium text-ink-secondary">
                            <Sparkles className="size-3 text-accent shrink-0" aria-hidden="true" />
                            <span>
                              Ép được{' '}
                              <strong className="font-mono font-semibold text-ink tabular-nums">
                                {condensedCount}
                              </strong>{' '}
                              Nhựa Cô Đặc
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="space-y-1.5 border-t border-border/70 pt-3">
                        <p className="flex items-center gap-1.5 text-xs text-ink-secondary">
                          <Clock className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                          {liveResin.isFull ? (
                            <strong className="font-medium text-status-danger-fg">
                              Đã đầy nhựa — nên tiêu ngay để không lãng phí
                            </strong>
                          ) : (
                            <span>
                              Đầy {formatVnClockTarget(daily.resinFullAt)} · còn{' '}
                              <strong className="font-medium text-ink">
                                {formatCountdownVi(liveResin.remainingSec)}
                              </strong>
                            </span>
                          )}
                        </p>
                      </div>
                    </>
                  ) : (
                    <p className="py-4 text-xs text-ink-muted">
                      Bật Ghi chú thời gian thực trên HoYoLAB rồi bấm Làm mới.
                    </p>
                  )}
                </div>

                {/* 4 Ô Ghi chú hằng ngày */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-7">
                  {/* 1. Ủy thác ngày */}
                  <div
                    className={cn(
                      'flex flex-col justify-between gap-2 rounded-xl border p-3.5 transition-colors',
                      katheryneUnclaimed
                        ? 'border-status-warning/45 bg-status-warning-soft/35'
                        : katheryneClaimed
                          ? 'border-status-success/35 bg-status-success-soft/25'
                          : 'border-border bg-surface'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink-muted">Ủy thác ngày</span>
                      <CheckCircle2
                        className={cn(
                          'size-4',
                          katheryneClaimed
                            ? 'text-status-success-fg'
                            : katheryneUnclaimed
                              ? 'text-status-warning-fg'
                              : 'text-ink-muted'
                        )}
                        aria-hidden="true"
                      />
                    </div>
                    <p className="font-mono text-2xl font-bold tabular-nums text-ink">
                      {daily ? `${daily.finishedTasks} / ${daily.totalTasks}` : '--'}
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-ink-secondary">
                        {!daily
                          ? 'Chưa có dữ liệu'
                          : isDailyStaleAfterReset
                            ? 'Dữ liệu trước mốc reset 03:00 — bấm Làm mới'
                            : katheryneClaimed
                              ? 'Đã nhận thưởng Katheryne'
                              : katheryneUnclaimed
                                ? 'Chưa nhận thưởng Katheryne!'
                                : 'Chưa nhận Katheryne'}
                      </p>
                      {isDailyStaleAfterReset ? (
                        <Badge className="bg-surface-2 text-ink-muted border border-border text-xs">
                          Cần làm mới
                        </Badge>
                      ) : (
                        katheryneUnclaimed && (
                          <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/35 text-xs">
                            Nhận ngay
                          </Badge>
                        )
                      )}
                    </div>
                  </div>

                  {/* 2. Tiền Động Ấm + progress bar */}
                  <div
                    className={cn(
                      'flex flex-col justify-between gap-2 rounded-xl border p-3.5 transition-colors',
                      homeCoinFull
                        ? 'border-status-warning/45 bg-status-warning-soft/35'
                        : 'border-border bg-surface'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink-muted">Tiền Động Ấm</span>
                      <span className="inline-flex items-center gap-1 font-mono text-xs tabular-nums text-ink-muted">
                        {daily ? `${homeCoinPct}%` : ''}
                        <Coins
                          className={cn(
                            'size-4',
                            homeCoinFull ? 'text-status-warning-fg' : 'text-ink-muted'
                          )}
                          aria-hidden="true"
                        />
                      </span>
                    </div>
                    <p className="font-mono text-xl sm:text-2xl font-bold tabular-nums text-ink">
                      {daily
                        ? `${daily.currentHomeCoin.toLocaleString('vi-VN')} / ${daily.maxHomeCoin.toLocaleString('vi-VN')}`
                        : '--'}
                    </p>
                    <div className="space-y-1.5">
                      {daily && (
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                          <div
                            className={cn(
                              'h-full rounded-full transition-[width] duration-260 ease-[var(--ease-spring-out)]',
                              homeCoinFull ? 'bg-status-warning' : 'bg-accent'
                            )}
                            style={{ width: `${homeCoinPct}%` }}
                          />
                        </div>
                      )}
                      <p className="text-xs text-ink-secondary">
                        {!daily
                          ? 'Chưa có dữ liệu'
                          : daily.homeCoinRecoverySec <= 0
                            ? 'Đã đầy Tiền Động Ấm — nhớ vào thu!'
                            : `Đầy ${formatVnClockTarget(daily.homeCoinFullAt)}`}
                      </p>
                    </div>
                  </div>

                  {/* 3. Thám hiểm (5 avatar + timer từng người) & Boss tuần */}
                  <div
                    className={cn(
                      'flex flex-col justify-between gap-2.5 rounded-xl border p-3.5 sm:col-span-2 lg:col-span-1 transition-colors',
                      allExpeditionsReady
                        ? 'border-status-success/40 bg-status-success-soft/25'
                        : 'border-border bg-surface'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink-muted">
                        Thám hiểm{' '}
                        {daily && (
                          <strong className="font-mono text-ink">
                            {daily.currentExpeditionNum}/{daily.maxExpeditionNum}
                          </strong>
                        )}
                      </span>
                      <span className="font-mono text-xs text-ink-secondary">
                        Boss tuần:{' '}
                        <strong className="text-ink">
                          {daily
                            ? `${daily.remainResinDiscountNum}/${daily.resinDiscountNumLimit}`
                            : '--'}
                        </strong>
                      </span>
                    </div>

                    {expeditionList.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-2">
                        {expeditionList.map((exp, idx) => {
                          const remSec = getExpeditionRemainingSec(exp, nowMs);
                          const isFinished = remSec <= 0;
                          return (
                            <div
                              key={`${exp.avatarSideIcon ?? 'exp'}-${idx}`}
                              className="flex items-center gap-1.5 rounded-full border border-border/80 bg-surface/90 pr-2 pl-0.5 py-0.5"
                            >
                              <ExpeditionAvatar src={exp.avatarSideIcon} finished={isFinished} />
                              <span
                                className={cn(
                                  'font-mono text-xs font-semibold tabular-nums',
                                  isFinished ? 'text-status-success-fg' : 'text-ink-secondary'
                                )}
                              >
                                {isFinished ? 'Xong' : formatCountdownVi(remSec)}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-xs text-ink-muted">
                        {daily ? 'Chưa cử nhân vật đi thám hiểm.' : 'Chưa có dữ liệu'}
                      </p>
                    )}
                  </div>

                  {/* 4. Máy Biến Đổi Tham Số */}
                  <div
                    className={cn(
                      'flex flex-col justify-between gap-2 rounded-xl border p-3.5 sm:col-span-2 lg:col-span-1 transition-colors',
                      daily?.transformer.ready
                        ? 'border-status-warning/45 bg-status-warning-soft/35'
                        : 'border-border bg-surface'
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink-muted">
                        Máy Biến Đổi Tham Số
                      </span>
                      <Repeat
                        className={cn(
                          'size-4',
                          daily?.transformer.ready ? 'text-status-warning-fg' : 'text-ink-muted'
                        )}
                        aria-hidden="true"
                      />
                    </div>
                    <p className="text-sm font-semibold text-ink">
                      {daily ? daily.transformer.recoveryLabel : '--'}
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs text-ink-secondary">
                        {daily?.transformer.ready ? 'Đã hồi xong' : 'Đang hồi chiêu'}
                      </p>
                      {daily?.transformer.ready && (
                        <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/35 text-xs">
                          Sẵn sàng
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
              </section>
            </TabsContent>

            {/* TAB 2: NHÂN VẬT */}
            <TabsContent value="characters" className="space-y-4">
              {activeAccount.stats && (
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-border bg-surface px-3.5 py-2.5 font-mono text-xs tabular-nums text-ink-secondary">
                  <span>
                    <strong className="text-ink">{activeAccount.stats.activeDays}</strong> ngày
                  </span>
                  <span>·</span>
                  <span>
                    <strong className="text-ink">{activeAccount.stats.achievements}</strong> thành
                    tựu
                  </span>
                  <span>·</span>
                  <span>
                    La Hoàn <strong className="text-ink">{activeAccount.stats.spiralAbyss}</strong>
                  </span>
                  <span>·</span>
                  <span>
                    Nhà Hát{' '}
                    <strong className="text-ink">
                      {activeAccount.stats.theaterProgress ?? '—'}
                    </strong>
                  </span>
                  <span>·</span>
                  <span>
                    <strong className="text-ink">{activeAccount.stats.luxuriousChests}</strong>{' '}
                    rương siêu cấp
                  </span>
                </p>
              )}

              {activeAccount.characters.length > 0 && (
                <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
                  <div
                    className="flex flex-wrap items-center gap-1.5"
                    role="group"
                    aria-label="Lọc nhân vật"
                  >
                    <button
                      type="button"
                      aria-pressed={elementFilter === 'all'}
                      onClick={() => setElementFilter('all')}
                      className={cn(CHIP, elementFilter === 'all' ? CHIP_ON : CHIP_OFF)}
                    >
                      Tất cả
                    </button>
                    {GENSHIN_ELEMENTS_ORDER.map((el) => {
                      const active = elementFilter === el;
                      return (
                        <button
                          key={el}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setElementFilter(active ? 'all' : el)}
                          className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}
                        >
                          {GENSHIN_ELEMENT_META[el].shortVi}
                        </button>
                      );
                    })}
                    <span
                      className="mx-0.5 hidden h-4 w-px bg-border sm:inline-block"
                      aria-hidden="true"
                    />
                    {(['all', 5, 4] as const).map((r) => {
                      const active = rarityFilter === r;
                      return (
                        <button
                          key={String(r)}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setRarityFilter(r)}
                          className={cn(CHIP, active ? CHIP_ON : CHIP_OFF)}
                        >
                          {r === 'all' ? '4★ & 5★' : `${r}★`}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                    <div className="w-full sm:w-48">
                      <Label htmlFor="genshin-char-sort" className="sr-only">
                        Sắp xếp nhân vật
                      </Label>
                      <Select
                        id="genshin-char-sort"
                        selectSize="sm"
                        value={charSort}
                        onChange={(e) => setCharSort(e.target.value as CharacterSortMode)}
                      >
                        <option value="level">Cấp cao nhất</option>
                        <option value="fetter_farm">Cày Độ yêu thích (&lt; 10)</option>
                        <option value="constellation">Cung mệnh cao nhất</option>
                        <option value="rarity">5★ trước</option>
                      </Select>
                    </div>

                    <div className="relative w-full sm:w-56">
                      <Label htmlFor="genshin-char-search" className="sr-only">
                        Tìm nhân vật hoặc vũ khí
                      </Label>
                      <Search
                        className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-ink-muted"
                        aria-hidden="true"
                      />
                      <Input
                        id="genshin-char-search"
                        value={charQuery}
                        placeholder="Tìm nhân vật, vũ khí, C6…"
                        onChange={(e) => setCharQuery(e.target.value)}
                        className="h-10 pr-10 pl-8 text-xs sm:h-8 sm:pr-8"
                      />
                      {charQuery && (
                        <button
                          type="button"
                          onClick={() => setCharQuery('')}
                          aria-label="Xoá chữ tìm nhân vật"
                          className="absolute top-1/2 right-0 sm:right-1 flex min-h-10 min-w-10 sm:min-h-6 sm:min-w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-ink-muted hover:text-ink"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {activeAccount.characters.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Users className="size-4" />}
                  title="Chưa có danh sách nhân vật"
                  description="Bật Công khai Chiến tích trên HoYoLAB rồi bấm Làm mới."
                />
              ) : filteredCharacters.length === 0 ? (
                <EmptyState
                  compact
                  icon={<Search className="size-4" />}
                  title="Không có nhân vật nào khớp bộ lọc"
                  action={
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={resetCharacterFilters}
                    >
                      Xoá bộ lọc
                    </Button>
                  }
                />
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {filteredCharacters.map((ch) => {
                    const elMeta = GENSHIN_ELEMENT_META[ch.element] ?? GENSHIN_ELEMENT_META.Other;
                    const isFiveStar = ch.rarity >= 5;
                    return (
                      <article
                        key={ch.id}
                        className={cn(
                          'flex min-w-0 flex-col overflow-hidden rounded-xl border bg-surface p-2.5 transition-colors duration-180 hover:border-border-strong shadow-[var(--shadow-card)]',
                          isFiveStar ? 'border-ev-amber-border/60' : 'border-border'
                        )}
                      >
                        <div className="flex items-start gap-2.5">
                          <div
                            className={cn(
                              'relative size-12 shrink-0 overflow-hidden rounded-lg border bg-surface-2',
                              isFiveStar ? 'border-ev-amber-border' : 'border-ev-plum-border/70'
                            )}
                          >
                            {ch.icon ? (
                              <img
                                src={ch.icon}
                                alt={`Ảnh ${ch.name}`}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                className="size-full object-cover"
                              />
                            ) : (
                              <div className="flex size-full items-center justify-center text-ink-muted">
                                <Swords className="size-5" aria-hidden="true" />
                              </div>
                            )}
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <h3 className="truncate text-sm font-semibold text-ink" title={ch.name}>
                              {ch.name}
                            </h3>
                            <div className="flex flex-wrap items-center gap-1">
                              <span
                                className={cn(
                                  'rounded px-1.5 py-0.5 text-xs font-medium',
                                  elMeta.badgeClass
                                )}
                              >
                                {elMeta.shortVi}
                              </span>
                              <span
                                className={cn(
                                  'rounded border px-1 py-0.5 font-mono text-xs font-semibold',
                                  isFiveStar
                                    ? 'bg-ev-amber-bg text-ev-amber-fg border-ev-amber-border'
                                    : 'bg-ev-plum-bg text-ev-plum-fg border-ev-plum-border'
                                )}
                              >
                                {ch.rarity}★
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between border-t border-border/60 pt-2 font-mono text-xs tabular-nums text-ink-secondary">
                          <span>Lv.{ch.level}</span>
                          <span className="rounded bg-surface-2 px-1.5 py-0.5 font-semibold text-ink">
                            C{ch.constellation}
                          </span>
                          <span
                            className={cn(
                              'inline-flex items-center gap-0.5',
                              ch.fetter < 10 && 'text-accent font-medium'
                            )}
                            title="Độ yêu thích"
                          >
                            <Heart className="size-3 text-ink-muted" aria-hidden="true" />
                            {ch.fetter}
                          </span>
                        </div>

                        {ch.weapon && (
                          <div className="mt-1.5 flex items-center justify-between gap-1.5 rounded-md bg-surface-2/70 px-1.5 py-1 text-xs">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <WeaponThumb src={ch.weapon.icon} alt={ch.weapon.name} />
                              <span className="truncate text-ink" title={ch.weapon.name}>
                                {ch.weapon.name}
                              </span>
                            </div>
                            <span className="shrink-0 font-mono text-xs tabular-nums text-ink-muted">
                              Lv.{ch.weapon.level} · R{ch.weapon.refinement}
                            </span>
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              )}
            </TabsContent>
          </Tabs>
        </>
      )}

      <GenshinConnectDialog
        open={connectOpen}
        editingAccount={editingAccount}
        onOpenChange={setConnectOpen}
        onConnected={(list) => {
          if (list.length > 0) setSelectedId(list[0].id);
        }}
      />

      <Dialog
        open={pendingDeleteAccount !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDeleteAccount(null);
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Gỡ tài khoản HoYoLAB?</DialogTitle>
            <DialogDescription>
              Gỡ <strong className="text-ink">{pendingDeleteAccount?.label}</strong> và xoá cookie
              đã lưu?
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setPendingDeleteAccount(null)}
            >
              Huỷ
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={deleteAccount.isPending}
              onClick={() => {
                if (!pendingDeleteAccount) return;
                deleteAccount.mutate(pendingDeleteAccount.id);
                setPendingDeleteAccount(null);
              }}
            >
              Gỡ tài khoản
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
