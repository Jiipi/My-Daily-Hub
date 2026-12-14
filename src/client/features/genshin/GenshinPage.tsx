import { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Coins,
  Compass,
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
  Swords,
  Trash2,
  X
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { normalizeVietnameseSearch } from '@/lib/platform';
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  computeLiveResin,
  formatCountdownVi,
  GENSHIN_ELEMENT_META,
  GENSHIN_ELEMENTS_ORDER
} from '../../../shared/genshin-drive-helpers';
import type { GenshinAccountView, GenshinElement } from '../../../shared/types';
import { GenshinConnectDialog } from './GenshinConnectDialog';
import {
  useDeleteGenshinAccount,
  useGenshinAccounts,
  useSyncGenshinAccount
} from './queries';

type GenshinTab = 'daily' | 'characters';

const CHIP =
  'inline-flex min-h-9 sm:min-h-8 cursor-pointer items-center gap-1 rounded-md border px-2.5 text-xs font-medium transition-colors';
const CHIP_ON = 'border-accent bg-accent-soft text-accent-soft-fg';
const CHIP_OFF = 'border-border bg-surface text-ink-muted hover:text-ink';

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
  const targetDay = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(d);
  return targetDay === nowDay ? `hôm nay ${hhmm}` : `ngày mai ${hhmm}`;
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

  // Bộ lọc nhân vật
  const [elementFilter, setElementFilter] = useState<'all' | GenshinElement>('all');
  const [rarityFilter, setRarityFilter] = useState<'all' | 5 | 4>('all');
  const [charQuery, setCharQuery] = useState('');

  // Đồng hồ nội suy Nhựa Nguyên Chất mỗi 30 giây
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
    return list.filter((ch) => {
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
  }, [activeAccount?.characters, elementFilter, rarityFilter, charQuery]);

  const openAddDialog = () => {
    setEditingAccount(null);
    setConnectOpen(true);
  };

  const openEditDialog = (acc: GenshinAccountView) => {
    setEditingAccount(acc);
    setConnectOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Đầu trang */}
      <header className="flex flex-col gap-4 border-b border-border pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 space-y-1">
          <h1 className="font-display text-3xl font-semibold tracking-tight text-ink sm:text-4xl">
            Genshin Impact
          </h1>
          {activeAccount && (
            <p className="text-sm text-ink-secondary">
              {activeAccount.nickname} · {activeAccount.regionName} · AR {activeAccount.level}
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {activeAccount && (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={syncAccount.isPending}
                onClick={() => syncAccount.mutate({ id: activeAccount.id, force: true })}
                className="min-h-10"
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
                      size="icon"
                      aria-label="Quản lý tài khoản Genshin"
                      className="min-h-10 min-w-10"
                    >
                      <MoreHorizontal className="size-4" aria-hidden="true" />
                    </Button>
                  }
                />
                <PopoverContent align="end" className="w-56 space-y-1 p-1.5">
                  <p className="px-2.5 py-1.5 text-[11px] text-ink-muted border-b border-border">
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

          <Button type="button" onClick={openAddDialog} className="min-h-10">
            <Plus className="size-4" aria-hidden="true" />
            <span>Kết nối HoYoLAB</span>
          </Button>
        </div>
      </header>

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
                <span className="font-mono text-[11px]">AR {acc.level}</span>
                {est && (
                  <span className="rounded bg-surface px-1 py-0.5 font-mono text-[10px] text-ink">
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
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-border bg-surface p-8 text-center">
          <AlertCircle className="size-6 text-status-danger-fg" aria-hidden="true" />
          <p className="text-sm text-ink">
            {error instanceof Error ? error.message : 'Chưa tải được dữ liệu Genshin.'}
          </p>
          <Button type="button" size="sm" variant="outline" onClick={() => void refetch()}>
            Thử lại
          </Button>
        </div>
      ) : !activeAccount ? (
        <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-border bg-surface px-4 py-10 text-center sm:px-8">
          <div className="flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-ink-muted">
            <Compass className="size-6" aria-hidden="true" />
          </div>
          <p className="text-sm text-ink-secondary max-w-md">
            Chưa kết nối tài khoản HoYoLAB. Kết nối để xem Nhựa, Ủy thác và dàn nhân vật.
          </p>
          <Button type="button" onClick={openAddDialog}>
            <Plus className="size-4" aria-hidden="true" />
            Kết nối HoYoLAB
          </Button>
        </div>
      ) : (
        <>
          {(activeAccount.syncStatus !== 'ok' || activeAccount.syncMessage) && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-status-warning-soft px-3.5 py-2.5 text-xs text-ink"
            >
              <div className="flex min-w-0 items-start gap-2">
                <ShieldAlert
                  className="mt-0.5 size-4 shrink-0 text-status-warning"
                  aria-hidden="true"
                />
                <span>{activeAccount.syncMessage}</span>
              </div>
              {activeAccount.syncStatus === 'cookie_expired' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openEditDialog(activeAccount)}
                  className="min-h-8 shrink-0 text-xs"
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
                className="flex-none h-auto min-h-9 px-3 py-1.5 text-xs sm:text-sm"
              >
                Hằng ngày
              </TabsTrigger>
              <TabsTrigger
                value="characters"
                className="flex-none h-auto min-h-9 px-3 py-1.5 text-xs sm:text-sm"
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
                {/* Nhựa Nguyên Chất */}
                <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-4 lg:col-span-5">
                  <div className="flex items-center justify-between gap-2">
                    <h2 className="font-display text-base font-semibold text-ink">
                      Nhựa Nguyên Chất
                    </h2>
                    <span className="inline-flex items-center gap-1 rounded-md bg-accent-soft px-2 py-0.5 font-mono text-xs font-semibold text-accent-soft-fg">
                      <Flame className="size-3.5" aria-hidden="true" />
                      {liveResin ? `${liveResin.pct}%` : '--'}
                    </span>
                  </div>

                  {liveResin && activeAccount.dailyNote ? (
                    <>
                      <div className="flex items-baseline gap-1.5">
                        <span className="font-mono text-4xl font-bold tracking-tight tabular-nums text-ink">
                          {liveResin.currentResin}
                        </span>
                        <span className="font-mono text-lg text-ink-muted">
                          / {liveResin.maxResin}
                        </span>
                      </div>

                      <div className="space-y-1.5">
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-surface-2">
                          <div
                            className={cn(
                              'h-full rounded-full transition-opacity duration-180',
                              liveResin.pct >= 90 ? 'bg-status-danger' : 'bg-accent'
                            )}
                            style={{ width: `${liveResin.pct}%` }}
                          />
                        </div>
                        <p className="flex items-center gap-1.5 text-xs text-ink-secondary">
                          <Clock className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                          {liveResin.isFull ? (
                            <strong className="font-medium text-status-danger-fg">
                              Đã đầy nhựa
                            </strong>
                          ) : (
                            <span>
                              Đầy {formatVnClockTarget(activeAccount.dailyNote.resinFullAt)} · còn{' '}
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
                  <div className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-surface p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink-muted">Ủy thác ngày</span>
                      <CheckCircle2
                        className={cn(
                          'size-4',
                          activeAccount.dailyNote?.isExtraTaskRewardReceived
                            ? 'text-accent'
                            : 'text-ink-muted'
                        )}
                        aria-hidden="true"
                      />
                    </div>
                    <p className="font-mono text-2xl font-bold tabular-nums text-ink">
                      {activeAccount.dailyNote
                        ? `${activeAccount.dailyNote.finishedTasks} / ${activeAccount.dailyNote.totalTasks}`
                        : '--'}
                    </p>
                    <p className="text-xs text-ink-secondary">
                      {!activeAccount.dailyNote
                        ? 'Chưa có dữ liệu'
                        : activeAccount.dailyNote.isExtraTaskRewardReceived
                          ? 'Đã nhận Katheryne'
                          : 'Chưa nhận Katheryne'}
                    </p>
                  </div>

                  <div className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-surface p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink-muted">Tiền Động Ấm</span>
                      <Coins className="size-4 text-ink-muted" aria-hidden="true" />
                    </div>
                    <p className="font-mono text-2xl font-bold tabular-nums text-ink">
                      {activeAccount.dailyNote
                        ? `${activeAccount.dailyNote.currentHomeCoin.toLocaleString('vi-VN')} / ${activeAccount.dailyNote.maxHomeCoin.toLocaleString('vi-VN')}`
                        : '--'}
                    </p>
                    <p className="text-xs text-ink-secondary">
                      {!activeAccount.dailyNote
                        ? 'Chưa có dữ liệu'
                        : activeAccount.dailyNote.homeCoinRecoverySec <= 0
                          ? 'Đã đầy Tiền Động Ấm'
                          : `Đầy ${formatVnClockTarget(activeAccount.dailyNote.homeCoinFullAt)}`}
                    </p>
                  </div>

                  <div className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-surface p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink-muted">
                        Thám hiểm &amp; Boss tuần
                      </span>
                      <Compass className="size-4 text-ink-muted" aria-hidden="true" />
                    </div>
                    <div className="space-y-1 text-xs text-ink">
                      <p>
                        Thám hiểm:{' '}
                        <strong className="font-mono">
                          {activeAccount.dailyNote
                            ? `${activeAccount.dailyNote.currentExpeditionNum}/${activeAccount.dailyNote.maxExpeditionNum}`
                            : '--'}
                        </strong>
                        {activeAccount.dailyNote && (
                          <span className="text-ink-muted">
                            {' '}
                            (
                            {
                              activeAccount.dailyNote.expeditions.filter(
                                (ex) => ex.status === 'Finished'
                              ).length
                            }{' '}
                            xong)
                          </span>
                        )}
                      </p>
                      <p>
                        Boss giảm nhựa:{' '}
                        <strong className="font-mono">
                          {activeAccount.dailyNote
                            ? `${activeAccount.dailyNote.remainResinDiscountNum}/${activeAccount.dailyNote.resinDiscountNumLimit}`
                            : '--'}
                        </strong>
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-surface p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-ink-muted">
                        Máy Biến Đổi Tham Số
                      </span>
                      <Repeat className="size-4 text-ink-muted" aria-hidden="true" />
                    </div>
                    <p className="text-sm font-semibold text-ink">
                      {activeAccount.dailyNote
                        ? activeAccount.dailyNote.transformer.recoveryLabel
                        : '--'}
                    </p>
                    <p className="text-xs text-ink-secondary">
                      {activeAccount.dailyNote?.transformer.ready ? 'Sẵn sàng dùng' : 'Đang hồi'}
                    </p>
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

                  <div className="relative w-full lg:w-64">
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
                      className="h-11 pr-11 pl-8 text-xs sm:h-8 sm:pr-8"
                    />
                    {charQuery && (
                      <button
                        type="button"
                        onClick={() => setCharQuery('')}
                        aria-label="Xoá chữ tìm nhân vật"
                        className="absolute top-1/2 right-0 sm:right-1.5 flex min-h-11 min-w-11 sm:min-h-6 sm:min-w-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-ink-muted hover:text-ink"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              )}

              {activeAccount.characters.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-surface p-6 text-center text-xs text-ink-muted">
                  Chưa có danh sách nhân vật. Bật Công khai Chiến tích trên HoYoLAB rồi bấm Làm mới.
                </div>
              ) : filteredCharacters.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-surface p-6 text-center text-xs text-ink-muted">
                  Không có nhân vật nào khớp bộ lọc.
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                  {filteredCharacters.map((ch) => {
                    const elMeta = GENSHIN_ELEMENT_META[ch.element] ?? GENSHIN_ELEMENT_META.Other;
                    return (
                      <article
                        key={ch.id}
                        className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-surface p-2.5 transition-colors duration-180 hover:border-border-strong"
                      >
                        <div className="flex items-start gap-2.5">
                          <div className="relative size-12 shrink-0 overflow-hidden rounded-lg border border-border bg-surface-2">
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
                                  'rounded px-1.5 py-0.5 text-[10px] font-medium',
                                  elMeta.badgeClass
                                )}
                              >
                                {elMeta.shortVi}
                              </span>
                              <span className="rounded border border-border bg-surface-2 px-1 py-0.5 font-mono text-[10px] font-medium text-ink">
                                {ch.rarity}★
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="mt-2.5 flex items-center justify-between border-t border-border/60 pt-2 font-mono text-[11px] text-ink-secondary">
                          <span>Lv.{ch.level}</span>
                          <span className="rounded bg-surface-2 px-1.5 py-0.5 font-semibold text-ink">
                            C{ch.constellation}
                          </span>
                          <span className="inline-flex items-center gap-0.5" title="Độ yêu thích">
                            <Heart className="size-3 text-ink-muted" aria-hidden="true" />
                            {ch.fetter}
                          </span>
                        </div>

                        {ch.weapon && (
                          <div className="mt-1.5 flex items-center justify-between gap-1.5 rounded-md bg-surface-2/70 px-2 py-1 text-[11px]">
                            <span className="truncate text-ink" title={ch.weapon.name}>
                              {ch.weapon.name}
                            </span>
                            <span className="shrink-0 font-mono text-[10px] text-ink-muted">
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
