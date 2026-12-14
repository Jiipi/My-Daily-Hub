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
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  Users,
  X
} from 'lucide-react';
import { cn } from '@/lib/cn';
import { normalizeVietnameseSearch } from '@/lib/platform';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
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
  return targetDay === nowDay ? `hôm nay lúc ${hhmm}` : `ngày mai lúc ${hhmm}`;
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

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [connectOpen, setConnectOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<GenshinAccountView | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);

  // Bộ lọc nhân vật
  const [elementFilter, setElementFilter] = useState<'all' | GenshinElement>('all');
  const [rarityFilter, setRarityFilter] = useState<'all' | 5 | 4>('all');
  const [charQuery, setCharQuery] = useState('');

  // Đồng hồ nội suy Nhựa Nguyên Chất theo thời gian thực mỗi 30 giây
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
    <div className="mx-auto max-w-6xl space-y-5 pb-10">
      {/* Đầu trang */}
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h1 className="font-display text-xl font-semibold tracking-tight text-ink sm:text-2xl">
            Genshin Impact
          </h1>
          <p className="text-sm text-ink-muted">
            Theo dõi Nhựa Nguyên Chất theo thời gian thực, Ủy thác hằng ngày, Động Ấm và dàn Nhân vật qua HoYoLAB
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeAccount && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={syncAccount.isPending}
              onClick={() => syncAccount.mutate({ id: activeAccount.id, force: true })}
            >
              {syncAccount.isPending ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <RefreshCw className="size-4" aria-hidden="true" />
              )}
              Làm mới
            </Button>
          )}
          <Button type="button" size="sm" onClick={openAddDialog}>
            <Plus className="size-4" aria-hidden="true" />
            Kết nối HoYoLAB
          </Button>
        </div>
      </header>

      {/* Thanh chuyển nhiều tài khoản (nếu có >= 1 tài khoản) */}
      {accounts.length > 0 && activeAccount && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface p-2.5">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Chọn tài khoản Genshin">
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

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-ink-muted">
              {formatLastSynced(activeAccount.lastSyncedAt)}
            </span>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              onClick={() => openEditDialog(activeAccount)}
              className="h-8 px-2 text-xs"
            >
              <KeyRound className="size-3.5" aria-hidden="true" />
              Cookie / Tên
            </Button>
            <Popover open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    aria-label={`Gỡ tài khoản ${activeAccount.label}`}
                    className="h-8 px-2 text-xs text-status-danger-fg hover:bg-status-danger-soft"
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Gỡ
                  </Button>
                }
              />
              <PopoverContent className="w-60 space-y-2.5 p-3" align="end">
                <p className="text-xs leading-relaxed text-ink">
                  Gỡ tài khoản <strong>{activeAccount.label}</strong> và xoá cookie đã lưu trên Nhịp?
                </p>
                <div className="flex justify-end gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setDeleteConfirmOpen(false)}
                    className="h-7 text-xs"
                  >
                    Huỷ
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="destructive"
                    disabled={deleteAccount.isPending}
                    onClick={() => {
                      setDeleteConfirmOpen(false);
                      deleteAccount.mutate(activeAccount.id);
                    }}
                    className="h-7 text-xs"
                  >
                    Xác nhận gỡ
                  </Button>
                </div>
              </PopoverContent>
            </Popover>
          </div>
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
          <div className="flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent-soft-fg">
            <Sparkles className="size-6" aria-hidden="true" />
          </div>
          <div className="max-w-md space-y-1.5">
            <h2 className="font-display text-base font-semibold text-ink">
              Chưa kết nối tài khoản Genshin Impact
            </h2>
            <p className="text-xs leading-relaxed text-ink-muted">
              Kết nối bằng Cookie HoYoLAB (chỉ đọc) để tự động nhận diện nhân vật, hiển thị{' '}
              <strong className="text-ink">Nhựa Nguyên Chất đếm trực tiếp từng phút</strong>, Ủy thác
              ngày, Tiền Động Ấm, Thám hiểm và toàn bộ dàn Nhân vật sở hữu.
            </p>
          </div>
          <Button type="button" onClick={openAddDialog}>
            <Plus className="size-4" aria-hidden="true" />
            Kết nối tài khoản HoYoLAB ngay
          </Button>
        </div>
      ) : (
        <>
          {/* Cảnh báo trạng thái đồng bộ (nếu hết hạn cookie / riêng tư / 1034) */}
          {(activeAccount.syncStatus !== 'ok' || activeAccount.syncMessage) && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-status-warning-soft px-3.5 py-2.5 text-xs text-ink"
            >
              <div className="flex min-w-0 items-start gap-2">
                <ShieldAlert className="mt-0.5 size-4 shrink-0 text-status-warning" aria-hidden="true" />
                <span>{activeAccount.syncMessage}</span>
              </div>
              {activeAccount.syncStatus === 'cookie_expired' && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openEditDialog(activeAccount)}
                  className="h-7 shrink-0 text-xs"
                >
                  Cập nhật Cookie
                </Button>
              )}
            </div>
          )}

          {/* Khối Nhựa Nguyên Chất & 4 thẻ trạng thái trong ngày */}
          <section aria-label="Nhựa Nguyên Chất và Ghi chú hằng ngày" className="space-y-3">
            <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
              {/* Thẻ Nhựa Nguyên Chất nổi bật */}
              <div className="flex flex-col justify-between gap-3 rounded-xl border border-border bg-surface p-4 lg:col-span-5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-medium text-ink-muted">
                      {activeAccount.nickname} · {activeAccount.regionName} · AR {activeAccount.level}
                    </p>
                    <h2 className="mt-0.5 font-display text-base font-semibold text-ink">
                      Nhựa Nguyên Chất
                    </h2>
                  </div>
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
                            'h-full rounded-full transition-all duration-300',
                            liveResin.pct >= 90 ? 'bg-status-danger-fg' : 'bg-accent'
                          )}
                          style={{ width: `${liveResin.pct}%` }}
                        />
                      </div>
                      <p className="flex items-center gap-1.5 text-xs text-ink-secondary">
                        <Clock className="size-3.5 shrink-0 text-ink-muted" aria-hidden="true" />
                        {liveResin.isFull ? (
                          <strong className="font-medium text-status-danger-fg">
                            Nhựa đã đầy {liveResin.maxResin}/{liveResin.maxResin} — vào xả nhựa ngay!
                          </strong>
                        ) : (
                          <span>
                            Đầy 200 nhựa {formatVnClockTarget(activeAccount.dailyNote.resinFullAt)} (còn{' '}
                            <strong className="font-medium text-ink">
                              {formatCountdownVi(liveResin.remainingSec)}
                            </strong>
                            )
                          </span>
                        )}
                      </p>
                    </div>
                  </>
                ) : (
                  <p className="py-4 text-xs text-ink-muted">
                    Chưa đọc được Ghi chú thời gian thực từ HoYoLAB. Hãy bật quyền Ghi chú thời gian thực trong ứng dụng HoYoLAB rồi bấm Làm mới.
                  </p>
                )}
              </div>

              {/* 4 Ô Ghi chú hằng ngày */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:col-span-7">
                {/* 1. Ủy thác ngày */}
                <div className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-surface p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-muted">Ủy thác mỗi ngày</span>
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
                        ? 'Đã nhận thưởng Hiệp hội Nhà Mạo Hiểm'
                        : 'Chưa nhận thưởng cộng thêm từ Katheryne'}
                  </p>
                </div>

                {/* 2. Tiền Động Ấm */}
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
                        ? 'Đã đầy Tiền Động Ấm — vào thu ngay'
                        : `Đầy ${formatVnClockTarget(activeAccount.dailyNote.homeCoinFullAt)}`}
                  </p>
                </div>

                {/* 3. Boss tuần & Thám hiểm */}
                <div className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-surface p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-muted">Thám hiểm & Boss tuần</span>
                    <Compass className="size-4 text-ink-muted" aria-hidden="true" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs text-ink">
                      Phái đi thám hiểm:{' '}
                      <strong className="font-mono">
                        {activeAccount.dailyNote
                          ? `${activeAccount.dailyNote.currentExpeditionNum}/${activeAccount.dailyNote.maxExpeditionNum}`
                          : '--'}
                      </strong>{' '}
                      {activeAccount.dailyNote && (
                        <span className="text-ink-muted">
                          (
                          {
                            activeAccount.dailyNote.expeditions.filter((ex) => ex.status === 'Finished')
                              .length
                          }{' '}
                          xong)
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-ink">
                      Boss tuần giảm nửa nhựa:{' '}
                      <strong className="font-mono">
                        {activeAccount.dailyNote
                          ? `còn ${activeAccount.dailyNote.remainResinDiscountNum}/${activeAccount.dailyNote.resinDiscountNumLimit}`
                          : '--'}
                      </strong>
                    </p>
                  </div>
                </div>

                {/* 4. Máy biến đổi tham số */}
                <div className="flex flex-col justify-between gap-2 rounded-xl border border-border bg-surface p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-ink-muted">Máy Biến Đổi Tham Số</span>
                    <Sparkles className="size-4 text-ink-muted" aria-hidden="true" />
                  </div>
                  <p className="text-sm font-semibold text-ink">
                    {activeAccount.dailyNote
                      ? activeAccount.dailyNote.transformer.recoveryLabel
                      : '--'}
                  </p>
                  <p className="text-xs text-ink-secondary">
                    {activeAccount.dailyNote?.transformer.ready
                      ? 'Có thể đổi nguyên liệu tuần này ngay'
                      : 'Chu kỳ hồi 7 ngày / lần'}
                  </p>
                </div>
              </div>
            </div>

            {/* Tổng quan Chiến tích */}
            {activeAccount.stats && (
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
                <div className="rounded-xl border border-border bg-surface px-3 py-2.5">
                  <p className="text-[11px] text-ink-muted">Ngày hoạt động</p>
                  <p className="mt-0.5 font-mono text-base font-semibold text-ink">
                    {activeAccount.stats.activeDays}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface px-3 py-2.5">
                  <p className="text-[11px] text-ink-muted">Thành tựu</p>
                  <p className="mt-0.5 font-mono text-base font-semibold text-ink">
                    {activeAccount.stats.achievements}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface px-3 py-2.5">
                  <p className="text-[11px] text-ink-muted">Nhân vật</p>
                  <p className="mt-0.5 font-mono text-base font-semibold text-ink">
                    {activeAccount.stats.avatarsCount}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface px-3 py-2.5">
                  <p className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                    <Trophy className="size-3" aria-hidden="true" />
                    La Hoàn
                  </p>
                  <p className="mt-0.5 font-mono text-base font-semibold text-ink">
                    {activeAccount.stats.spiralAbyss}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface px-3 py-2.5">
                  <p className="text-[11px] text-ink-muted">Nhà Hát Giả Tưởng</p>
                  <p className="mt-0.5 font-mono text-base font-semibold text-ink">
                    {activeAccount.stats.theaterProgress ?? '-'}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface px-3 py-2.5">
                  <p className="text-[11px] text-ink-muted">Rương Siêu Cấp</p>
                  <p className="mt-0.5 font-mono text-base font-semibold text-ink">
                    {activeAccount.stats.luxuriousChests}
                  </p>
                </div>
              </div>
            )}
          </section>

          {/* Tủ Nhân Vật Sở Hữu */}
          <section aria-label="Danh sách nhân vật sở hữu" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Users className="size-4 text-accent" aria-hidden="true" />
                <h2 className="font-display text-base font-semibold text-ink">
                  Nhân vật sở hữu ({activeAccount.characters.length})
                </h2>
              </div>

              <div className="relative w-full sm:w-64">
                <Label htmlFor="genshin-char-search" className="sr-only">
                  Tìm tên nhân vật hoặc vũ khí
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
                  className="h-9 pr-8 pl-8 text-xs sm:h-8"
                />
                {charQuery && (
                  <button
                    type="button"
                    onClick={() => setCharQuery('')}
                    aria-label="Xoá chữ tìm nhân vật"
                    className="absolute top-1/2 right-1.5 flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-ink-muted hover:text-ink"
                  >
                    <X className="size-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>

            {activeAccount.characters.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Lọc nhân vật theo nguyên tố và độ hiếm">
                <button
                  type="button"
                  aria-pressed={elementFilter === 'all'}
                  onClick={() => setElementFilter('all')}
                  className={cn(CHIP, elementFilter === 'all' ? CHIP_ON : CHIP_OFF)}
                >
                  Tất cả nguyên tố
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
                <span className="mx-0.5 hidden h-4 w-px bg-border sm:inline-block" aria-hidden="true" />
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
            )}

            {activeAccount.characters.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-surface p-6 text-center text-xs text-ink-muted">
                Chưa có danh sách nhân vật. Hãy bật Công khai Chiến tích trên HoYoLAB rồi bấm{' '}
                <strong className="text-ink">Làm mới</strong>.
              </div>
            ) : filteredCharacters.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border bg-surface p-6 text-center text-xs text-ink-muted">
                Không tìm thấy nhân vật nào khớp bộ lọc hiện tại.
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
                {filteredCharacters.map((ch) => {
                  const elMeta = GENSHIN_ELEMENT_META[ch.element] ?? GENSHIN_ELEMENT_META.Other;
                  return (
                    <article
                      key={ch.id}
                      className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-surface p-2.5 transition-shadow hover:shadow-[var(--shadow-sm)]"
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
          </section>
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
    </div>
  );
}
