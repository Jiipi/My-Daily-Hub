import { useEffect, useState } from 'react';
import NumberFlow from '@number-flow/react';
import { ChevronDown, PiggyBank, Save } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Separator } from '@/components/ui/separator';
import { cn } from '@/lib/cn';
import { usePutTrackerDoc } from '@/features/tracker/queries';
import {
  computeFundsState,
  formatMoneyShort,
  type TrackerState
} from '../../../shared/roadmap/logic';
import type { TrackerPrefsDoc } from '../../../shared/types';

interface FundsSectionProps {
  state: TrackerState;
  isReady?: boolean;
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

export function FundsSection({ state, isReady = true }: FundsSectionProps) {
  const putTrackerDoc = usePutTrackerDoc();
  const { funds, current, leftover, total } = computeFundsState(state);

  const hasAnyTarget = funds.some((f) => f.tg > 0);
  const [userToggledEditor, setUserToggledEditor] = useState(false);
  const [editorOpen, setEditorOpen] = useState(!hasAnyTarget);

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

  const handleSavePrefs = (e: React.FormEvent) => {
    e.preventDefault();
    if (!isReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong — đã chặn lưu để bảo vệ cài đặt quỹ cũ.');
      return;
    }
    const nextPrefs: TrackerPrefsDoc = {
      grab: state.prefs.grab,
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
      ? `Đang dồn cho ${current.name}, còn thiếu ${formatMoneyShort(current.tg - current.got)}.`
      : `Nhập mục tiêu cho ${current.name} để tiền đổ tiếp vào quỹ này.`
    : `Cả 3 quỹ đã đủ${leftover > 0 ? `, dư ${formatMoneyShort(leftover)}` : ''}.`;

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

        <div className="rounded-[var(--radius-md)] border border-border bg-bg px-3.5 py-2 shrink-0">
          <div className="text-[11px] font-mono text-ink-muted">Tổng đã để dành</div>
          <NumberFlow
            value={Math.round(total)}
            locales="vi-VN"
            suffix=" đ"
            className="font-display text-2xl font-semibold tabular-nums text-ink"
          />
        </div>
      </CardHeader>

      <CardContent className="space-y-5">
        {/* 3 Fund Progress Bars */}
        <div className="space-y-4">
          {funds.map((f) => {
            const isActive = Boolean(current && current.id === f.id);
            const isDone = f.tg > 0 && f.got >= f.tg;
            const pct = f.tg > 0 ? Math.min(100, (f.got / f.tg) * 100) : 0;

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
                        Đã đủ
                      </Badge>
                    ) : isActive && f.tg > 0 ? (
                      <Badge className="bg-accent-soft text-accent-soft-fg border-transparent">
                        Đang dồn
                      </Badge>
                    ) : null}
                  </div>
                  <span className="font-mono text-xs tabular-nums font-medium text-ink shrink-0">
                    {f.tg > 0
                      ? `${formatMoneyShort(f.got)} / ${formatMoneyShort(f.tg)}`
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
    </Card>
  );
}
