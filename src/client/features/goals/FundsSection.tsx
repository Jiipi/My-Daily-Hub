import { useEffect, useMemo, useState } from 'react';
import NumberFlow from '@number-flow/react';
import {
  AlertTriangle,
  ArrowDownRight,
  ChevronDown,
  PiggyBank,
  Plus,
  Save,
  SlidersHorizontal,
  Trash2,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { usePutTrackerDoc } from '@/features/tracker/queries';
import { addDaysVn } from '../../../shared/date-vn';
import {
  computeFundsState,
  formatMoneyShort,
  formatVnShortDate,
  isDayKey,
  type TrackerState
} from '../../../shared/roadmap/logic';
import type {
  TrackerDayDoc,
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

  // Recent 4-week average savings rate (VNĐ / week) to estimate weeks to target
  const recentWeeklySavingsVnd = useMemo(() => {
    const startWindow = addDaysVn(todayVn, -27);
    let sum28 = 0;
    for (const [k, doc] of Object.entries(state.days)) {
      if (k >= startWindow && k <= todayVn) {
        sum28 += Number(doc.money) || 0;
      }
    }
    return sum28 > 0 ? Math.round(sum28 / 4) : 0;
  }, [state.days, todayVn]);

  const hasAnyTarget = funds.some((f) => f.tg > 0);
  const [userToggledEditor, setUserToggledEditor] = useState(false);
  const [editorOpen, setEditorOpen] = useState(!hasAnyTarget);
  const [historyOpen, setHistoryOpen] = useState(false);

  // Deposit (+ Góp quỹ) dialog state
  const [depositOpen, setDepositOpen] = useState(false);
  const [depAmountRaw, setDepAmountRaw] = useState('');
  const [depDate, setDepDate] = useState(todayVn);
  const [depError, setDepError] = useState('');

  // Withdraw dialog state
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

  const openDepositDialog = () => {
    setDepAmountRaw('');
    setDepDate(todayVn);
    setDepError('');
    setDepositOpen(true);
  };

  const openWithdrawDialog = () => {
    setWdAmountRaw('');
    setWdFundId('');
    setWdDate(todayVn);
    setWdNote('');
    setWdError('');
    setWithdrawOpen(true);
  };

  const handleRecordDeposit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong.');
      return;
    }
    const amount = parseDirectVnd(depAmountRaw);
    if (amount <= 0) {
      setDepError('Nhập số tiền lớn hơn 0.');
      return;
    }
    const chosenDate = isDayKey(depDate) ? depDate : todayVn;
    const prevDoc: TrackerDayDoc = state.days[chosenDate] ? { ...state.days[chosenDate] } : {};
    const prevMoney = Number(prevDoc.money) || 0;
    const prevFundCredit = Number(prevDoc.fundCredit) || 0;
    const nextDoc: TrackerDayDoc = {
      ...prevDoc,
      money: Math.min(10_000_000_000, prevMoney + amount),
      fundCredit: Math.min(10_000_000_000, prevFundCredit + amount)
    };

    putTrackerDoc.mutate(
      { id: `d-${chosenDate}`, data: nextDoc },
      {
        onSuccess: () => {
          setDepositOpen(false);
          toast.success(
            `Đã góp ${formatMoneyShort(amount)} vào quỹ (${formatVnShortDate(chosenDate)})`,
            {
              duration: 6000,
              action: {
                label: 'Hoàn tác',
                onClick: () =>
                  putTrackerDoc.mutate(
                    {
                      id: `d-${chosenDate}`,
                      data: { ...prevDoc, money: prevMoney, fundCredit: prevFundCredit }
                    },
                    { onSuccess: () => toast.success('Đã hoàn tác khoản góp quỹ') }
                  )
              }
            }
          );
        }
      }
    );
  };

  const persistWithdrawals = (
    nextList: TrackerFundWithdrawal[],
    successMessage: string,
    undoList?: TrackerFundWithdrawal[]
  ) => {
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
      toast.error('Dữ liệu Lộ trình chưa tải xong.');
      return;
    }
    const amount = parseDirectVnd(wdAmountRaw);
    if (amount <= 0) {
      setWdError('Nhập số tiền lớn hơn 0.');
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
      toast.error('Dữ liệu Lộ trình chưa tải xong.');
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
      toast.error('Dữ liệu Lộ trình chưa tải xong.');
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
          setUserToggledEditor(true);
          setEditorOpen(false);
          toast.success('Đã lưu mục tiêu 3 quỹ');
        }
      }
    );
  };

  const summarySentence = current
    ? current.tg > 0
      ? `Đang dồn ${current.name} · thiếu ${formatMoneyShort(Math.max(0, current.tg - current.got - current.spent))}`
      : `Chưa đặt mục tiêu cho ${current.name}`
    : `Đủ cả 3 quỹ${leftover > 0 ? ` · dư ${formatMoneyShort(leftover)}` : ''}`;

  const parsedDepPreview = parseDirectVnd(depAmountRaw);
  const parsedWdPreview = parseDirectVnd(wdAmountRaw);
  const isWithdrawOverdraw = parsedWdPreview > total;

  // Precompute cumulative shortfall per fund for ETA estimation
  const fundRows = useMemo(() => {
    let cumRemaining = 0;
    return funds.map((f, idx) => {
      const achieved = f.got + f.spent;
      const need = f.tg > 0 ? Math.max(0, f.tg - achieved) : 0;
      cumRemaining += need;
      const estWeeks =
        need > 0 && recentWeeklySavingsVnd > 0
          ? Math.max(1, Math.ceil(cumRemaining / recentWeeklySavingsVnd))
          : null;
      return { f, priorityNum: idx + 1, achieved, need, estWeeks };
    });
  }, [funds, recentWeeklySavingsVnd]);

  const existingDepDayMoney = isDayKey(depDate) ? Number(state.days[depDate]?.money) || 0 : 0;

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
        <div className="space-y-1 min-w-0">
          <CardTitle>
            <h2
              id="goals-funds-heading"
              className="flex items-center gap-2 font-display text-xl font-normal text-ink"
            >
              <PiggyBank className="size-5 text-accent shrink-0" aria-hidden="true" />
              <span>3 Quỹ tiết kiệm</span>
            </h2>
          </CardTitle>
          <CardDescription className="text-ink-secondary">{summarySentence}</CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <div className="rounded-[var(--radius-md)] border border-border bg-bg px-3.5 py-2">
            <div className="text-xs font-mono text-ink-muted">Còn trong quỹ</div>
            <NumberFlow
              value={Math.round(total)}
              locales="vi-VN"
              suffix=" đ"
              className="font-display text-2xl font-normal tabular-nums text-ink"
            />
            {withdrawn > 0 && (
              <div className="text-xs font-mono tabular-nums text-ink-muted">
                Đã rút {formatMoneyShort(withdrawn)}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              onClick={openDepositDialog}
              disabled={!isReady}
              className="min-h-10 sm:min-h-9"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Góp quỹ</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={openWithdrawDialog}
              disabled={!isReady}
              className="min-h-10 sm:min-h-9 bg-surface"
            >
              <ArrowDownRight className="size-4 text-status-warning-fg" aria-hidden="true" />
              <span>Rút / Đã chi</span>
            </Button>
            <Button
              type="button"
              variant={editorOpen ? 'secondary' : 'outline'}
              size="sm"
              onClick={handleToggleEditor}
              aria-expanded={editorOpen}
              aria-controls="funds-targets-editor"
              className="min-h-10 sm:min-h-9 bg-surface"
            >
              <SlidersHorizontal className="size-3.5 text-ink-muted" aria-hidden="true" />
              <span>Chỉnh mục tiêu</span>
            </Button>
          </div>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Targets editor (collapsed by default unless all 3 targets are 0) */}
        {editorOpen && (
          <form
            id="funds-targets-editor"
            onSubmit={handleSavePrefs}
            className="space-y-4 rounded-[var(--radius-md)] border border-accent/35 bg-bg p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-sm font-semibold text-ink">Mục tiêu &amp; số dư ban đầu</p>
                <p className="text-xs text-ink-muted">Đơn vị: triệu đồng. Tiền dồn lần lượt từ #1 → #3.</p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                onClick={handleToggleEditor}
                aria-label="Đóng khung chỉnh mục tiêu"
              >
                <X className="size-4" />
              </Button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="fund-tg-sg" className="text-ink text-xs">
                  #1 Quỹ xuống Sài Gòn (triệu)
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
                  placeholder="15"
                  className="bg-surface font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="fund-tg-pc" className="text-ink text-xs">
                  #2 PC mới (triệu)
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
                  placeholder="25"
                  className="bg-surface font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="fund-tg-moto" className="text-ink text-xs">
                  #3 Xe côn (triệu)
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
                  placeholder="45"
                  className="bg-surface font-mono tabular-nums"
                />
              </div>

              <div className="space-y-1.5 min-w-0">
                <Label htmlFor="fund-start" className="text-ink text-xs">
                  Số dư ban đầu (triệu)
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
                  placeholder="3.5"
                  className="bg-surface font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleToggleEditor}
                disabled={putTrackerDoc.isPending}
              >
                Đóng
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={putTrackerDoc.isPending}
                className="min-h-10 sm:min-h-9"
              >
                <Save className="size-4" aria-hidden="true" />
                <span>{putTrackerDoc.isPending ? 'Đang lưu…' : 'Lưu mục tiêu'}</span>
              </Button>
            </div>
          </form>
        )}

        <div className="space-y-3">
          {fundRows.map(({ f, priorityNum, achieved, estWeeks }) => {
            const isActive = Boolean(current && current.id === f.id);
            const isDone = f.tg > 0 && achieved >= f.tg;
            const pct = f.tg > 0 ? Math.min(100, (achieved / f.tg) * 100) : 0;

            return (
              <div
                key={f.id}
                className={cn(
                  'rounded-[var(--radius-md)] border p-3.5 space-y-2.5 transition-colors duration-120 min-w-0',
                  isActive ? 'border-accent/50 bg-accent-soft/35' : 'border-border bg-bg/60'
                )}
              >
                <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-ink-muted">
                        #{priorityNum}
                      </span>
                      <span className="font-semibold text-sm text-ink">{f.name}</span>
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
                    {f.note && <p className="text-xs text-ink-muted">{f.note}</p>}
                  </div>

                  <div className="sm:text-right shrink-0 space-y-0.5">
                    <span className="font-mono text-xs tabular-nums font-medium text-ink block">
                      {f.tg > 0
                        ? f.spent > 0
                          ? f.got > 0
                            ? `Còn ${formatMoneyShort(f.got)} · Chi ${formatMoneyShort(f.spent)} / ${formatMoneyShort(f.tg)}`
                            : `Chi ${formatMoneyShort(f.spent)} / ${formatMoneyShort(f.tg)}`
                          : `${formatMoneyShort(f.got)} / ${formatMoneyShort(f.tg)}`
                        : f.spent > 0
                          ? `Chi ${formatMoneyShort(f.spent)}`
                          : 'Chưa đặt mục tiêu'}
                    </span>
                    {estWeeks !== null && (
                      <span className="font-mono text-xs tabular-nums text-ink-muted block">
                        ~{estWeeks} tuần nữa đạt (TB {formatMoneyShort(recentWeeklySavingsVnd)}/tuần)
                      </span>
                    )}
                  </div>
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
                      'h-full rounded-full',
                      isDone ? 'bg-status-success' : 'bg-accent'
                    )}
                    style={{ width: `${pct.toFixed(1)}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>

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
                Lịch sử rút / chi ({withdrawals.length} · {formatMoneyShort(withdrawn)})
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
              <div
                id="funds-withdrawal-history"
                className="border-t border-border divide-y divide-border"
              >
                {withdrawals.map((item) => (
                  <div
                    key={item.id}
                    className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs min-w-0"
                  >
                    <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                      <span className="font-mono tabular-nums text-ink-muted">
                        {isDayKey(item.date) ? formatVnShortDate(item.date) : item.date}
                      </span>
                      {item.fundId && (
                        <Badge variant="outline" className="text-xs h-5 px-1.5">
                          {FUND_LABELS[item.fundId]}
                        </Badge>
                      )}
                      <span className="font-medium text-ink break-words">
                        {item.note || 'Khoản rút / chi'}
                      </span>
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
      </CardContent>

      {/* Deposit (+ Góp quỹ) Dialog */}
      <Dialog open={depositOpen} onOpenChange={setDepositOpen}>
        <DialogContent className="sm:max-w-md bg-surface text-ink border border-border">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-normal text-ink">
              Góp thêm vào quỹ tiết kiệm
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleRecordDeposit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="dep-amount" className="text-ink">
                  Số tiền góp thêm (VNĐ)
                </Label>
                {parsedDepPreview > 0 && (
                  <span className="font-mono text-xs font-semibold tabular-nums text-accent">
                    + {parsedDepPreview.toLocaleString('vi-VN')} đ
                  </span>
                )}
              </div>
              <Input
                id="dep-amount"
                type="text"
                inputMode="numeric"
                value={depAmountRaw}
                onChange={(e) => {
                  setDepAmountRaw(e.target.value);
                  if (depError) setDepError('');
                }}
                placeholder="500000"
                autoFocus
                aria-invalid={Boolean(depError)}
                className="bg-bg border-border text-ink font-mono tabular-nums"
              />
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {(
                  [
                    [100_000, '100k'],
                    [200_000, '200k'],
                    [500_000, '500k'],
                    [1_000_000, '1 triệu'],
                    [2_000_000, '2 triệu']
                  ] as const
                ).map(([preset, lbl]) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      setDepAmountRaw(String(preset));
                      if (depError) setDepError('');
                    }}
                    className="rounded-md border border-border bg-bg px-2.5 h-8 text-xs font-mono text-ink-secondary hover:bg-surface-2 hover:text-ink cursor-pointer"
                  >
                    {lbl}
                  </button>
                ))}
              </div>
              {depError && (
                <p role="alert" className="text-xs font-medium text-status-danger-fg">
                  {depError}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="dep-date" className="text-ink">
                Ghi vào ngày
              </Label>
              <Input
                id="dep-date"
                type="date"
                value={depDate}
                onChange={(e) => setDepDate(e.target.value)}
                className="bg-bg border-border text-ink font-mono tabular-nums h-10"
              />
              <p className="text-xs text-ink-muted font-mono tabular-nums">
                {existingDepDayMoney > 0
                  ? `Ngày này đã ghi ${formatMoneyShort(existingDepDayMoney)} → sau khi cộng sẽ là ${formatMoneyShort(existingDepDayMoney + parsedDepPreview)}.`
                  : 'Cộng trực tiếp vào sổ tiết kiệm trong ngày để đồng bộ với trang Hôm nay.'}
              </p>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDepositOpen(false)}
                disabled={putTrackerDoc.isPending}
              >
                Huỷ
              </Button>
              <Button type="submit" disabled={putTrackerDoc.isPending || parsedDepPreview <= 0}>
                {putTrackerDoc.isPending ? 'Đang lưu…' : 'Cộng vào quỹ'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Withdraw / Spent Dialog */}
      <Dialog open={withdrawOpen} onOpenChange={setWithdrawOpen}>
        <DialogContent className="sm:max-w-md bg-surface text-ink border border-border">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-normal text-ink">
              Ghi khoản rút / đã chi
            </DialogTitle>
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
                placeholder="5000000"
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
              {isWithdrawOverdraw && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-md border border-status-warning/40 bg-status-warning-soft/60 px-2.5 py-2 text-xs text-status-warning-fg"
                >
                  <AlertTriangle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Khoản rút ({formatMoneyShort(parsedWdPreview)}) vượt số dư hiện có (
                    {formatMoneyShort(total)}). Số dư hiển thị sẽ về 0 đ.
                  </span>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="wd-fund" className="text-ink">
                  Chi từ quỹ
                </Label>
                <Select
                  id="wd-fund"
                  value={wdFundId}
                  onChange={(e) => setWdFundId(e.target.value as '' | TrackerFundId)}
                >
                  <option value="">Quỹ chung</option>
                  <option value="sg">Quỹ xuống Sài Gòn</option>
                  <option value="pc">PC mới</option>
                  <option value="moto">Xe côn</option>
                </Select>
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
                Ghi chú (tuỳ chọn)
              </Label>
              <Input
                id="wd-note"
                value={wdNote}
                onChange={(e) => setWdNote(e.target.value)}
                maxLength={200}
                placeholder="VD: Cọc phòng trọ…"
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
                {putTrackerDoc.isPending ? 'Đang lưu…' : 'Trừ quỹ'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
