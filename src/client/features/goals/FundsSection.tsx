import { useEffect, useState } from 'react';
import NumberFlow from '@number-flow/react';
import { ArrowDownRight, ChevronDown, PiggyBank, Save, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { usePutTrackerDoc } from '@/features/tracker/queries';
import {
  computeFundsState,
  formatMoneyShort,
  formatVnShortDate,
  isDayKey,
  type TrackerState
} from '../../../shared/roadmap/logic';
import type {
  TrackerFundId,
  TrackerFundWithdrawal,
  TrackerPrefsDoc
} from '../../../shared/types';

interface FundsSectionProps {
  state: TrackerState;
  isReady?: boolean;
}

const FUND_LABELS: Record<TrackerFundId, string> = {
  sg: 'Quỹ xuống Sài Gòn',
  pc: 'PC mới',
  moto: 'Xe côn'
};

function createWithdrawalId(): string {
  return `wd-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

function vndToMillionsStr(vnd: number): string {
  if (!vnd) return '';
  const m = Math.round((vnd / 1e6) * 100) / 100;
  return String(m);
}

function parseMillionsToVnd(raw: string): number {
  const num = Number.parseFloat(raw.replace(',', '.'));
  if (!Number.isFinite(num) || num <= 0) return 0;
  return Math.min(100_000_000_000, Math.round(num * 1e6));
}

function parseDirectVnd(raw: string): number {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return 0;
  const val = Number.parseInt(digits, 10);
  if (!Number.isFinite(val) || val <= 0) return 0;
  return Math.min(100_000_000_000, val);
}

export function FundsSection({ state, isReady = true }: FundsSectionProps) {
  const todayVn = useTodayVn();
  const putTrackerDoc = usePutTrackerDoc();
  const { funds, current, leftover, total, withdrawn } = computeFundsState(state);
  const withdrawals = (state.prefs.withdrawals ?? [])
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date));

  const hasAnyTarget = funds.some((f) => f.tg > 0);
  const [userToggledEditor, setUserToggledEditor] = useState(false);
  const [editorOpen, setEditorOpen] = useState(!hasAnyTarget);
  const [historyOpen, setHistoryOpen] = useState(false);

  // Withdraw / spent dialog state
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [wdAmountRaw, setWdAmountRaw] = useState('');
  const [wdFundId, setWdFundId] = useState<'' | TrackerFundId>('');
  const [wdDate, setWdDate] = useState(todayVn);
  const [wdNote, setWdNote] = useState('');
  const [wdError, setWdError] = useState('');

  const [draftSg, setDraftSg] = useState(() => vndToMillionsStr(state.prefs.targets.sg));
  const [draftPc, setDraftPc] = useState(() => vndToMillionsStr(state.prefs.targets.pc));
  const [draftMoto, setDraftMoto] = useState(() => vndToMillionsStr(state.prefs.targets.moto));
  const [draftStart, setDraftStart] = useState(() => vndToMillionsStr(state.prefs.start));
  const [draftDirty, setDraftDirty] = useState(false);

  // Sync incoming prefs when loaded from SQLite (skip if user has unsaved edits)
  useEffect(() => {
    if (draftDirty) return;
    setDraftSg(vndToMillionsStr(state.prefs.targets.sg));
    setDraftPc(vndToMillionsStr(state.prefs.targets.pc));
    setDraftMoto(vndToMillionsStr(state.prefs.targets.moto));
    setDraftStart(vndToMillionsStr(state.prefs.start));
  }, [
    draftDirty,
    state.prefs.targets.sg,
    state.prefs.targets.pc,
    state.prefs.targets.moto,
    state.prefs.start
  ]);

  useEffect(() => {
    if (!userToggledEditor) {
      setEditorOpen(!hasAnyTarget);
    }
  }, [hasAnyTarget, userToggledEditor]);

  const handleToggleEditor = () => {
    setUserToggledEditor(true);
    if (editorOpen) {
      setDraftDirty(false);
      setEditorOpen(false);
    } else {
      setEditorOpen(true);
    }
  };

  const openWithdrawDialog = () => {
    setWdAmountRaw('');
    setWdFundId('');
    setWdDate(todayVn);
    setWdNote('');
    setWdError('');
    setWithdrawOpen(true);
  };

  const persistWithdrawals = (nextList: TrackerFundWithdrawal[], successMessage: string, undoList?: TrackerFundWithdrawal[]) => {
    const { withdrawals: _oldWd, ...restPrefs } = state.prefs;
    const nextPrefs: TrackerPrefsDoc = {
      ...restPrefs,
      ...(nextList.length > 0 ? { withdrawals: nextList } : {})
    };
    putTrackerDoc.mutate(
      { id: 'prefs', data: nextPrefs },
      {
        onSuccess: () => {
          if (undoList) {
            toast.success(successMessage, {
              duration: 6000,
              action: {
                label: 'Hoàn tác',
                onClick: () => {
                  const restorePrefs: TrackerPrefsDoc = {
                    ...restPrefs,
                    ...(undoList.length > 0 ? { withdrawals: undoList } : {})
                  };
                  putTrackerDoc.mutate(
                    { id: 'prefs', data: restorePrefs },
                    { onSuccess: () => toast.success('Đã khôi phục khoản rút / chi') }
                  );
                }
              }
            });
          } else {
            toast.success(successMessage);
          }
        }
      }
    );
  };

  const handleRecordWithdrawal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong — chưa thể ghi nhận rút quỹ.');
      return;
    }
    const amount = parseDirectVnd(wdAmountRaw);
    if (amount <= 0) {
      setWdError('Nhập số tiền hợp lệ lớn hơn 0.');
      return;
    }
    const chosenDate = isDayKey(wdDate) ? wdDate : todayVn;
    const entry: TrackerFundWithdrawal = {
      id: createWithdrawalId(),
      date: chosenDate,
      amount,
      note: wdNote.trim().slice(0, 200),
      ...(wdFundId ? { fundId: wdFundId } : {})
    };
    const nextList = [entry, ...(state.prefs.withdrawals ?? [])];
    const nextPrefs: TrackerPrefsDoc = {
      ...state.prefs,
      withdrawals: nextList
    };

    putTrackerDoc.mutate(
      { id: 'prefs', data: nextPrefs },
      {
        onSuccess: () => {
          setWithdrawOpen(false);
          setHistoryOpen(true);
          toast.success(`Đã trừ ${formatMoneyShort(amount)} khỏi tổng quỹ`);
        }
      }
    );
  };

  const handleDeleteWithdrawal = (item: TrackerFundWithdrawal) => {
    if (!isReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong — chưa thể xoá khoản rút.');
      return;
    }
    const previousList = state.prefs.withdrawals ?? [];
    const nextList = previousList.filter((w) => w.id !== item.id);
    persistWithdrawals(
      nextList,
      `Đã xoá khoản rút ${formatMoneyShort(item.amount)}`,
      previousList
    );
  };

  const handleSavePrefs = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong — đã chặn lưu để bảo vệ cài đặt quỹ cũ.');
      return;
    }
    const nextPrefs: TrackerPrefsDoc = {
      ...state.prefs,
      start: parseMillionsToVnd(draftStart),
      targets: {
        sg: parseMillionsToVnd(draftSg),
        pc: parseMillionsToVnd(draftPc),
        moto: parseMillionsToVnd(draftMoto)
      }
    };

    putTrackerDoc.mutate(
      { id: 'prefs', data: nextPrefs },
      {
        onSuccess: () => {
          setDraftDirty(false);
          toast.success('Đã lưu mục tiêu 3 quỹ tiết kiệm');
        }
      }
    );
  };

  const summarySentence = current
    ? current.tg > 0
      ? `Đang dồn cho ${current.name}, còn thiếu ${formatMoneyShort(Math.max(0, current.tg - current.got - current.spent))}.`
      : `Nhập mục tiêu cho ${current.name} để tiền đổ tiếp vào quỹ này.`
    : `Cả 3 quỹ đã đủ${leftover > 0 ? `, dư ${formatMoneyShort(leftover)}` : ''}.`;

  const parsedWdPreview = parseDirectVnd(wdAmountRaw);

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1 min-w-0">
          <CardTitle>
            <h2
              id="goals-funds-heading"
              className="flex items-center gap-2 font-display text-xl font-semibold text-ink"
            >
              <PiggyBank className="size-5 text-accent shrink-0" aria-hidden="true" />
              <span>3 Quỹ tiết kiệm</span>
            </h2>
          </CardTitle>
          <CardDescription className="text-ink-secondary">{summarySentence}</CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="rounded-[var(--radius-md)] border border-border bg-bg px-3.5 py-2">
            <div className="text-[11px] font-mono text-ink-muted">Tổng còn trong quỹ</div>
            <NumberFlow
              value={Math.round(total)}
              locales="vi-VN"
              suffix=" đ"
              className="font-display text-2xl font-semibold tabular-nums text-ink"
            />
            {withdrawn > 0 && (
              <div className="text-[11px] font-mono tabular-nums text-ink-muted">
                Đã rút/chi {formatMoneyShort(withdrawn)}
              </div>
            )}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={openWithdrawDialog}
            disabled={!isReady}
            className="min-h-11 sm:min-h-10 bg-surface"
          >
            <ArrowDownRight className="size-4 text-status-warning-fg" aria-hidden="true" />
            <span>Rút / Đã chi</span>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* 3 Fund Progress Bars */}
        <div className="space-y-4">
          {funds.map((f) => {
            const isActive = Boolean(current && current.id === f.id);
            const achieved = f.got + f.spent;
            const isDone = f.tg > 0 && achieved >= f.tg;
            const pct = f.tg > 0 ? Math.min(100, (achieved / f.tg) * 100) : 0;

            return (
              <div
                key={f.id}
                className={cn(
                  'rounded-[var(--radius-md)] border p-3.5 space-y-2.5 transition-colors duration-120 min-w-0',
                  isActive
                    ? 'border-accent/50 bg-accent-soft/35'
                    : 'border-border bg-bg/60'
                )}
              >
                <div className="flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between">
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span className="font-semibold text-sm text-ink">{f.name}</span>
                    <span className="text-xs text-ink-muted">· {f.note}</span>
                    {isDone ? (
                      <Badge className="bg-status-success-soft text-status-success-fg border-transparent">
                        {f.spent > 0 && f.got === 0 ? 'Đã chi đủ' : 'Đã đủ'}
                      </Badge>
                    ) : isActive && f.tg > 0 ? (
                      <Badge className="bg-accent-soft text-accent-soft-fg border-transparent">
                        Đang dồn
                      </Badge>
                    ) : null}
                  </div>
                  <span className="font-mono text-xs tabular-nums font-medium text-ink shrink-0">
                    {f.tg > 0
                      ? f.spent > 0
                        ? f.got > 0
                          ? `Còn ${formatMoneyShort(f.got)} · Đã chi ${formatMoneyShort(f.spent)} / ${formatMoneyShort(f.tg)}`
                          : `Đã chi ${formatMoneyShort(f.spent)} / ${formatMoneyShort(f.tg)}`
                        : `${formatMoneyShort(f.got)} / ${formatMoneyShort(f.tg)}`
                      : f.spent > 0
                        ? `Đã chi ${formatMoneyShort(f.spent)}`
                        : 'Chưa đặt mục tiêu'}
                  </span>
                </div>

                <div
                  className="h-2.5 w-full rounded-full bg-surface-2 overflow-hidden"
                  role="progressbar"
                  aria-label={f.name}
                  aria-valuenow={Math.round(pct)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={cn(
                      'h-full rounded-full transition-[width] duration-180',
                      isDone ? 'bg-status-success' : 'bg-accent'
                    )}
                    style={{ width: `${pct.toFixed(1)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

        {/* Withdrawal / Spent history */}
        {withdrawals.length > 0 && (
          <div className="rounded-[var(--radius-md)] border border-border bg-bg/50 overflow-hidden">
            <button
              type="button"
              onClick={() => setHistoryOpen((prev) => !prev)}
              aria-expanded={historyOpen}
              aria-controls="funds-withdrawal-history"
              className="flex w-full items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-medium text-ink-secondary hover:bg-surface-2/60 transition-colors cursor-pointer min-h-10"
            >
              <span>
                Lịch sử rút / đã chi ({withdrawals.length} khoản · tổng {formatMoneyShort(withdrawn)})
              </span>
              <ChevronDown
                className={cn(
                  'size-4 text-ink-muted transition-transform duration-180 shrink-0',
                  historyOpen && 'rotate-180'
                )}
                aria-hidden="true"
              />
            </button>

            {historyOpen && (
              <div id="funds-withdrawal-history" className="border-t border-border divide-y divide-border">
                {withdrawals.map((item) => (
                  <div
                    key={item.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs min-w-0"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono tabular-nums text-ink-muted">
                          {isDayKey(item.date) ? formatVnShortDate(item.date) : item.date}
                        </span>
                        {item.fundId && (
                          <Badge variant="outline" className="text-[10px] h-5 px-1.5">
                            {FUND_LABELS[item.fundId]}
                          </Badge>
                        )}
                        <span className="font-medium text-ink break-words">
                          {item.note || 'Khoản rút / đã chi'}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-mono font-semibold tabular-nums text-status-danger-fg">
                        -{Math.round(item.amount).toLocaleString('vi-VN')} đ
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteWithdrawal(item)}
                        disabled={putTrackerDoc.isPending}
                        aria-label={`Xoá khoản rút ${item.note || formatMoneyShort(item.amount)}`}
                        className="min-h-9 min-w-9 sm:min-h-7 sm:min-w-7 rounded-md inline-flex items-center justify-center text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft cursor-pointer"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <Separator />

        {/* Collapsible Editor */}
        <div className="space-y-3">
          <button
            type="button"
            onClick={handleToggleEditor}
            aria-expanded={editorOpen}
            aria-controls="funds-targets-editor"
            className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-2 text-sm font-medium text-ink hover:bg-surface-2 transition-colors duration-120 cursor-pointer min-h-11 sm:min-h-10"
          >
            <span>Sửa mục tiêu và tiền đã có</span>
            <ChevronDown
              className={cn(
                'size-4 text-ink-muted transition-transform duration-180 shrink-0',
                editorOpen && 'rotate-180'
              )}
              aria-hidden="true"
            />
          </button>

          {editorOpen && (
            <form
              id="funds-targets-editor"
              onSubmit={handleSavePrefs}
              className="space-y-4 rounded-[var(--radius-md)] border border-border bg-bg p-4"
            >
              <p className="text-xs text-ink-secondary">
                Nhập theo <strong>triệu đồng</strong>. Tiền ở ô &ldquo;Để dành hôm nay&rdquo; tự đổ vào quỹ đầu tiên chưa đủ, đầy thì tràn sang quỹ sau.
              </p>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="fund-tg-sg" className="text-ink">
                    Quỹ xuống Sài Gòn (triệu đồng)
                  </Label>
                  <Input
                    id="fund-tg-sg"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.5"
                    value={draftSg}
                    onChange={(e) => {
                      setDraftDirty(true);
                      setDraftSg(e.target.value);
                    }}
                    placeholder="Ví dụ: 15"
                    className="bg-surface font-mono tabular-nums"
                  />
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="fund-tg-pc" className="text-ink">
                    PC mới (triệu đồng)
                  </Label>
                  <Input
                    id="fund-tg-pc"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.5"
                    value={draftPc}
                    onChange={(e) => {
                      setDraftDirty(true);
                      setDraftPc(e.target.value);
                    }}
                    placeholder="Ví dụ: 25"
                    className="bg-surface font-mono tabular-nums"
                  />
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="fund-tg-moto" className="text-ink">
                    Xe côn (triệu đồng)
                  </Label>
                  <Input
                    id="fund-tg-moto"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.5"
                    value={draftMoto}
                    onChange={(e) => {
                      setDraftDirty(true);
                      setDraftMoto(e.target.value);
                    }}
                    placeholder="Ví dụ: 45"
                    className="bg-surface font-mono tabular-nums"
                  />
                </div>

                <div className="space-y-1.5 min-w-0">
                  <Label htmlFor="fund-start" className="text-ink">
                    Tiền đã có trước khi dùng web (triệu đồng)
                  </Label>
                  <Input
                    id="fund-start"
                    type="number"
                    inputMode="decimal"
                    min="0"
                    step="0.1"
                    value={draftStart}
                    onChange={(e) => {
                      setDraftDirty(true);
                      setDraftStart(e.target.value);
                    }}
                    placeholder="Ví dụ: 3.5"
                    className="bg-surface font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  disabled={putTrackerDoc.isPending}
                  className="min-h-10 sm:min-h-9"
                >
                  <Save className="size-4" aria-hidden="true" />
                  <span>{putTrackerDoc.isPending ? 'Đang lưu…' : 'Lưu mục tiêu'}</span>
                </Button>
              </div>
            </form>
          )}
        </div>
      </CardContent>

      {/* Withdraw / Spent Dialog */}
      <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
        <DialogContent className="sm:max-w-md bg-surface text-ink border border-border">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-semibold text-ink">
              Ghi khoản rút / đã chi
            </DialogTitle>
            <DialogDescription className="text-ink-secondary">
              Khoản này sẽ được trừ khỏi &ldquo;Tổng còn trong quỹ&rdquo; để tiền đã tiêu không còn bị tính vào tổng.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleRecordWithdrawal} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="wd-amount" className="text-ink">
                  Số tiền (VNĐ)
                </Label>
                {parsedWdPreview > 0 && (
                  <span className="font-mono text-xs font-semibold tabular-nums text-accent">
                    = {parsedWdPreview.toLocaleString('vi-VN')} đ
                  </span>
                )}
              </div>
              <Input
                id="wd-amount"
                type="text"
                inputMode="numeric"
                value={wdAmountRaw}
                onChange={(e) => {
                  setWdAmountRaw(e.target.value);
                  if (wdError) setWdError('');
                }}
                placeholder="Ví dụ: 5000000"
                autoFocus
                aria-invalid={Boolean(wdError)}
                className="bg-bg border-border text-ink font-mono tabular-nums"
              />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {(
                  [
                    [500_000, '500k'],
                    [1_000_000, '1 triệu'],
                    [2_000_000, '2 triệu'],
                    [5_000_000, '5 triệu']
                  ] as const
                ).map(([preset, lbl]) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setWdAmountRaw(String(preset));
                      if (wdError) setWdError('');
                    }}
                    className="rounded-md border border-border bg-bg px-2.5 h-8 text-xs font-mono text-ink-secondary hover:bg-surface-2 hover:text-ink cursor-pointer"
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              {wdError && (
                <p role="alert" className="text-xs font-medium text-status-danger-fg">
                  {wdError}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="wd-fund" className="text-ink">
                  Chi từ quỹ
                </Label>
                <select
                  id="wd-fund"
                  value={wdFundId}
                  onChange={(e) => setWdFundId(e.target.value as '' | TrackerFundId)}
                  className="h-10 w-full rounded-md border border-border bg-bg px-2.5 text-sm text-ink outline-none focus-visible:border-accent cursor-pointer"
                >
                  <option value="">Quỹ chung (trừ vào tổng)</option>
                  <option value="sg">Quỹ xuống Sài Gòn</option>
                  <option value="pc">PC mới</option>
                  <option value="moto">Xe côn</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="wd-date" className="text-ink">
                  Ngày chi
                </Label>
                <Input
                  id="wd-date"
                  type="date"
                  value={wdDate}
                  onChange={(e) => setWdDate(e.target.value)}
                  className="bg-bg border-border text-ink font-mono tabular-nums h-10"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="wd-note" className="text-ink">
                Ghi chú (tùy chọn)
              </Label>
              <Input
                id="wd-note"
                value={wdNote}
                onChange={(e) => setWdNote(e.target.value)}
                maxLength={200}
                placeholder="VD: Đặt cọc phòng trọ Sài Gòn, vé xe…"
                className="bg-bg border-border text-ink"
              />
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setWithdrawOpen(false)}
                disabled={putTrackerDoc.isPending}
              >
                Huỷ
              </Button>
              <Button type="submit" disabled={putTrackerDoc.isPending || parsedWdPreview <= 0}>
                {putTrackerDoc.isPending ? 'Đang lưu…' : 'Xác nhận trừ quỹ'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
