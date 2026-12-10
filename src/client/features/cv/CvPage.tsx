import { useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router';
import NumberFlow from '@number-flow/react';
import {
  AlertCircle,
  Briefcase,
  CalendarPlus,
  CheckCircle2,
  FileText,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Trophy
} from 'lucide-react';
import { toast } from 'sonner';
import type { QuickCapturePrefill, QuickCaptureTab } from '@/app/shell/QuickCaptureSheet';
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
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { TrackerLoadGuard } from '@/features/tracker/TrackerLoadGuard';
import { usePutTrackerDoc, useTrackerDocs } from '@/features/tracker/queries';
import {
  TRACKER_APP_STATUSES,
  TRACKER_GOOD_STATUSES,
  TRACKER_TRACKS
} from '../../../shared/roadmap/plan';
import { formatVnShortDate, isDayKey } from '../../../shared/roadmap/logic';
import type {
  TrackerAppItem,
  TrackerAppStatus,
  TrackerAppTrack
} from '../../../shared/types';

const TRACK_KEYS: TrackerAppTrack[] = ['web', 'devops', 'data', 'ai'];
const STATUS_KEYS: TrackerAppStatus[] = ['sent', 'reply', 'interview', 'offer', 'reject'];

function createAppId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function trackBadgeClass(track: TrackerAppTrack): string {
  switch (track) {
    case 'web':
      return 'bg-ev-cobalt-bg text-ev-cobalt-fg border-ev-cobalt-border';
    case 'devops':
      return 'bg-ev-sage-bg text-ev-sage-fg border-ev-sage-border';
    case 'data':
      return 'bg-ev-amber-bg text-ev-amber-fg border-ev-amber-border';
    case 'ai':
      return 'bg-ev-plum-bg text-ev-plum-fg border-ev-plum-border';
  }
}

function statusSelectClass(status: TrackerAppStatus): string {
  switch (status) {
    case 'offer':
    case 'interview':
      return 'bg-status-success-soft text-status-success-fg border-status-success/35';
    case 'reply':
      return 'bg-accent-soft text-accent-soft-fg border-accent/35';
    case 'reject':
      return 'bg-status-danger-soft text-status-danger-fg border-status-danger/35';
    case 'sent':
    default:
      return 'bg-bg text-ink border-border';
  }
}

interface ShellOutletContext {
  openQuickCapture?: (tab?: QuickCaptureTab, prefill?: QuickCapturePrefill) => void;
}

export function CvPage() {
  const outletCtx = useOutletContext<ShellOutletContext | null>();
  const todayVn = useTodayVn();
  const tracker = useTrackerDocs();
  const putTrackerDoc = usePutTrackerDoc();

  const openInterviewEvent = (app: TrackerAppItem) => {
    outletCtx?.openQuickCapture?.('event', {
      title: `Phỏng vấn ${app.co}${app.role ? ` — ${app.role}` : ''}`.slice(0, 160),
      eventCategory: 'work_meeting',
      locationMode: 'outdoor',
      formality: 'formal'
    });
  };

  // Form state
  const [company, setCompany] = useState('');
  const [role, setRole] = useState('');
  const [track, setTrack] = useState<TrackerAppTrack>('web');
  const [date, setDate] = useState(todayVn);
  const [formError, setFormError] = useState('');
  const companyInputRef = useRef<HTMLInputElement | null>(null);

  // Filter state
  const [trackFilter, setTrackFilter] = useState<'all' | TrackerAppTrack>('all');

  // Edit dialog state
  const [editingApp, setEditingApp] = useState<TrackerAppItem | null>(null);
  const [editCo, setEditCo] = useState('');
  const [editRole, setEditRole] = useState('');
  const [editTrack, setEditTrack] = useState<TrackerAppTrack>('web');
  const [editDate, setEditDate] = useState('');
  const [editStatus, setEditStatus] = useState<TrackerAppStatus>('sent');
  const [editError, setEditError] = useState('');

  const openEditDialog = (app: TrackerAppItem) => {
    setEditingApp(app);
    setEditCo(app.co);
    setEditRole(app.role);
    setEditTrack(app.track);
    setEditDate(isDayKey(app.date) ? app.date : todayVn);
    setEditStatus(app.status);
    setEditError('');
  };

  const handleSaveEdit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingApp) return;
    if (!tracker.isReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong — chưa thể sửa CV.');
      return;
    }
    const trimmedCo = editCo.trim();
    if (!trimmedCo) {
      setEditError('Nhập tên công ty để lưu thay đổi.');
      return;
    }
    const chosenDate = isDayKey(editDate) ? editDate : editingApp.date;
    const updatedItem: TrackerAppItem = {
      ...editingApp,
      co: trimmedCo.slice(0, 160),
      role: editRole.trim().slice(0, 160),
      track: editTrack,
      date: chosenDate,
      status: editStatus
    };
    const becameInterview = editingApp.status !== 'interview' && editStatus === 'interview';
    const nextList = allApps.map((item) => (item.id === editingApp.id ? updatedItem : item));

    putTrackerDoc.mutate(
      { id: 'apps', data: { list: nextList } },
      {
        onSuccess: () => {
          setEditingApp(null);
          if (becameInterview) {
            toast.success(
              `Đã cập nhật CV ${updatedItem.co} — tạo lịch phỏng vấn để chuẩn bị trang phục?`,
              {
                duration: 7000,
                action: {
                  label: 'Tạo lịch phỏng vấn',
                  onClick: () => openInterviewEvent(updatedItem)
                }
              }
            );
          } else {
            toast.success(`Đã cập nhật CV ${updatedItem.co}`);
          }
        }
      }
    );
  };

  // Two-step safe delete arm state (3s timeout)
  const [armedDeleteId, setArmedDeleteId] = useState<string | null>(null);
  const deleteTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (deleteTimerRef.current !== null) {
        window.clearTimeout(deleteTimerRef.current);
      }
    };
  }, []);

  const allApps = tracker.state.apps.list;

  const sortedApps = useMemo(() => {
    const filtered =
      trackFilter === 'all' ? allApps : allApps.filter((a) => a.track === trackFilter);
    return filtered.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [allApps, trackFilter]);

  const stats = useMemo(() => {
    let best: { track: TrackerAppTrack; rate: number } | null = null;
    const rows = TRACK_KEYS.map((t) => {
      const listForTrack = allApps.filter((a) => a.track === t);
      const goodCount = listForTrack.filter((a) =>
        (TRACKER_GOOD_STATUSES as readonly string[]).includes(a.status)
      ).length;
      const rate = listForTrack.length > 0 ? goodCount / listForTrack.length : 0;

      if (listForTrack.length >= 5 && (!best || rate > best.rate)) {
        best = { track: t, rate };
      }

      return {
        track: t,
        label: TRACKER_TRACKS[t],
        total: listForTrack.length,
        good: goodCount,
        rate
      };
    });

    const interviewOrOfferCount = allApps.filter(
      (a) => a.status === 'interview' || a.status === 'offer'
    ).length;

    return {
      rows,
      best: best as { track: TrackerAppTrack; rate: number } | null,
      interviewOrOfferCount
    };
  }, [allApps]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!tracker.isReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong — đã khóa lưu CV để bảo vệ danh sách cũ.');
      return;
    }
    const trimmedCo = company.trim();
    if (!trimmedCo) {
      setFormError('Nhập tên công ty để lưu CV này.');
      companyInputRef.current?.focus();
      return;
    }

    const chosenDate = isDayKey(date) ? date : todayVn;
    const nextItem: TrackerAppItem = {
      id: createAppId(),
      co: trimmedCo.slice(0, 160),
      role: role.trim().slice(0, 160),
      track,
      date: chosenDate,
      status: 'sent'
    };

    const nextList = [...allApps, nextItem];
    putTrackerDoc.mutate(
      { id: 'apps', data: { list: nextList } },
      {
        onSuccess: () => {
          toast.success(`Đã lưu CV ${nextItem.co}`);
          setCompany('');
          setRole('');
          setFormError('');
        }
      }
    );
  };

  const handleStatusChange = (id: string, nextStatus: TrackerAppStatus) => {
    if (!tracker.isReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong — chưa thể đổi trạng thái CV.');
      return;
    }
    const targetApp = allApps.find((item) => item.id === id);
    const nextList = allApps.map((item) =>
      item.id === id ? { ...item, status: nextStatus } : item
    );
    putTrackerDoc.mutate(
      { id: 'apps', data: { list: nextList } },
      {
        onSuccess: () => {
          if (nextStatus === 'interview' && targetApp) {
            toast.success(`Chúc mừng! ${targetApp.co} mời phỏng vấn — tạo lịch chuẩn bị trang phục & mưa?`, {
              duration: 7000,
              action: {
                label: 'Tạo lịch phỏng vấn',
                onClick: () => openInterviewEvent(targetApp)
              }
            });
          }
        }
      }
    );
  };

  const handleDeleteClick = (item: TrackerAppItem) => {
    if (!tracker.isReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong — chưa thể xoá CV.');
      return;
    }
    if (armedDeleteId === item.id) {
      if (deleteTimerRef.current !== null) {
        window.clearTimeout(deleteTimerRef.current);
        deleteTimerRef.current = null;
      }
      setArmedDeleteId(null);
      const nextList = allApps.filter((a) => a.id !== item.id);
      putTrackerDoc.mutate(
        { id: 'apps', data: { list: nextList } },
        {
          onSuccess: () => {
            toast.success(`Đã xoá CV ${item.co}`);
          }
        }
      );
      return;
    }

    if (deleteTimerRef.current !== null) {
      window.clearTimeout(deleteTimerRef.current);
    }
    setArmedDeleteId(item.id);
    deleteTimerRef.current = window.setTimeout(() => {
      setArmedDeleteId(null);
      deleteTimerRef.current = null;
    }, 3000);
  };

  return (
    <div className="space-y-8">
      <TrackerLoadGuard
        isError={tracker.isError}
        error={tracker.error}
        isFetching={tracker.isFetching}
        onRetry={() => void tracker.refetch()}
      />

      {/* Page Masthead */}
      <section className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1.5 min-w-0 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-ink-muted">
            <span>Lộ trình 90 ngày</span>
            <span aria-hidden="true">·</span>
            <span>Ứng tuyển IT</span>
          </div>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
            Nhật ký ứng tuyển
          </h1>
          <p className="text-sm text-ink-secondary">
            Gửi CV nào ghi ngay CV đó, gắn đúng hướng. Cuối tuần 8 xem hướng nào phản hồi tốt nhất để dồn sức.
          </p>
        </div>

        {/* Summary KPI pill */}
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="flex items-center gap-2.5 rounded-[var(--radius-lg)] border border-border bg-surface px-3.5 py-2">
            <Briefcase className="size-4 text-accent shrink-0" aria-hidden="true" />
            <div className="leading-tight">
              <div className="font-display text-xl font-semibold tabular-nums text-ink">
                <NumberFlow value={allApps.length} locales="vi-VN" />
              </div>
              <div className="text-[11px] font-mono text-ink-muted">CV đã gửi</div>
            </div>
          </div>

          <div
            className={cn(
              'flex items-center gap-2.5 rounded-[var(--radius-lg)] border px-3.5 py-2',
              stats.interviewOrOfferCount >= 3
                ? 'border-status-success/40 bg-status-success-soft text-status-success-fg'
                : 'border-border bg-surface text-ink'
            )}
          >
            <CheckCircle2
              className={cn(
                'size-4 shrink-0',
                stats.interviewOrOfferCount >= 3 ? 'text-status-success-fg' : 'text-accent'
              )}
              aria-hidden="true"
            />
            <div className="leading-tight">
              <div className="font-display text-xl font-semibold tabular-nums">
                <NumberFlow value={stats.interviewOrOfferCount} locales="vi-VN" />
                <span className="text-sm font-mono text-ink-muted">/3</span>
              </div>
              <div className="text-[11px] font-mono text-ink-secondary">Mời phỏng vấn</div>
            </div>
          </div>
        </div>
      </section>

      {tracker.isLoading ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
          <Card className="lg:col-span-7">
            <CardContent className="py-6 space-y-3">
              <Skeleton className="h-6 w-48" />
              <div className="grid gap-3 sm:grid-cols-2">
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
                <Skeleton className="h-10 w-full" />
              </div>
              <Skeleton className="h-10 w-36" />
            </CardContent>
          </Card>
          <Card className="lg:col-span-5">
            <CardContent className="py-6 space-y-3">
              <Skeleton className="h-6 w-56" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
              <Skeleton className="h-8 w-full" />
            </CardContent>
          </Card>
        </div>
      ) : tracker.isError ? (
        <Card className="border-status-danger/40">
          <CardContent className="py-6 flex flex-col items-center text-center gap-3">
            <div className="size-10 rounded-xl bg-status-danger-soft text-status-danger-fg flex items-center justify-center">
              <AlertCircle className="size-5" aria-hidden="true" />
            </div>
            <div className="space-y-1">
              <p className="text-sm font-semibold text-ink">Không tải được nhật ký CV</p>
              <p className="text-xs text-ink-muted">Hãy thử lại để đồng bộ danh sách ứng tuyển.</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => void tracker.refetch()}>
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>Thử lại</span>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* TOP GRID: Form (left) + Stats Card (right) */}
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-start">
            {/* Form: Ghi một CV vừa gửi */}
            <Card className="min-w-0 lg:col-span-7">
              <CardHeader>
                <CardTitle>
                  <h2 className="font-display text-xl font-semibold text-ink">
                    Ghi một CV vừa gửi
                  </h2>
                </CardTitle>
                <CardDescription className="text-ink-secondary">
                  Ghi nhanh trong 10 giây — tự động cộng vào chỉ tiêu CV tuần này và ngày đã chọn.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSubmit} noValidate className="space-y-4">
                  <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="cv-co" className="text-ink">
                        Công ty
                      </Label>
                      <Input
                        ref={companyInputRef}
                        id="cv-co"
                        value={company}
                        onChange={(e) => {
                          setCompany(e.target.value);
                          if (formError) setFormError('');
                        }}
                        maxLength={160}
                        autoComplete="off"
                        placeholder="Ví dụ: VNG, Zalo, MoMo…"
                        aria-invalid={Boolean(formError)}
                        className="bg-bg border-border text-ink min-h-10"
                      />
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="cv-role" className="text-ink">
                        Vị trí
                      </Label>
                      <Input
                        id="cv-role"
                        value={role}
                        onChange={(e) => setRole(e.target.value)}
                        maxLength={160}
                        autoComplete="off"
                        placeholder="Ví dụ: Backend Intern"
                        className="bg-bg border-border text-ink min-h-10"
                      />
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="cv-track" className="text-ink">
                        Hướng
                      </Label>
                      <select
                        id="cv-track"
                        value={track}
                        onChange={(e) => setTrack(e.target.value as TrackerAppTrack)}
                        className="h-10 w-full min-w-0 rounded-md border border-border bg-bg px-3 py-1.5 text-sm text-ink transition-colors outline-none focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/30 cursor-pointer"
                      >
                        {TRACK_KEYS.map((key) => (
                          <option key={key} value={key}>
                            {TRACKER_TRACKS[key]}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="space-y-1.5 min-w-0">
                      <Label htmlFor="cv-date" className="text-ink">
                        Ngày gửi
                      </Label>
                      <Input
                        id="cv-date"
                        type="date"
                        value={date}
                        onChange={(e) => setDate(e.target.value)}
                        className="bg-bg border-border text-ink font-mono tabular-nums min-h-10"
                      />
                    </div>
                  </div>

                  {formError && (
                    <p role="alert" className="text-xs font-medium text-status-danger-fg">
                      {formError}
                    </p>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <p className="text-xs text-ink-muted">
                      Mặc định trạng thái: <strong className="text-ink-secondary">Đã gửi</strong>
                    </p>
                    <Button
                      type="submit"
                      disabled={putTrackerDoc.isPending}
                      className="w-full sm:w-auto min-h-11 sm:min-h-10"
                    >
                      <Plus className="size-4" aria-hidden="true" />
                      <span>Lưu CV</span>
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>

            {/* Stats Card: Hướng nào đang được phản hồi */}
            <Card className="min-w-0 lg:col-span-5">
              <CardHeader>
                <CardTitle>
                  <h2 className="font-display text-xl font-semibold text-ink">
                    Hướng nào đang được phản hồi
                  </h2>
                </CardTitle>
                <CardDescription className="text-ink-secondary">
                  So sánh tỷ lệ phản hồi tốt (phản hồi, phỏng vấn, offer) theo từng hướng IT.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="space-y-3.5">
                  {stats.rows.map((row) => {
                    const isLeading = stats.best?.track === row.track;
                    const pct = row.rate * 100;

                    return (
                      <div key={row.track} className="space-y-1.5 min-w-0">
                        <div className="flex items-center justify-between gap-2 text-sm">
                          <div className="flex items-center gap-2 min-w-0">
                            <span
                              className={cn(
                                'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium',
                                trackBadgeClass(row.track)
                              )}
                            >
                              {row.label}
                            </span>
                            {isLeading && (
                              <Badge className="bg-accent-soft text-accent-soft-fg border-transparent">
                                <Trophy className="size-3" aria-hidden="true" />
                                <span>Dẫn đầu</span>
                              </Badge>
                            )}
                          </div>
                          <span className="font-mono text-xs tabular-nums text-ink shrink-0">
                            <strong>{row.good}</strong> / {row.total} CV
                            {row.total > 0 && (
                              <span className="text-ink-muted"> ({Math.round(pct)}%)</span>
                            )}
                          </span>
                        </div>

                        <div
                          className="h-2 w-full rounded-full bg-surface-2 overflow-hidden"
                          role="progressbar"
                          aria-label={`Tỷ lệ phản hồi hướng ${row.label}`}
                          aria-valuenow={Math.round(pct)}
                          aria-valuemin={0}
                          aria-valuemax={100}
                        >
                          <div
                            className={cn(
                              'h-full rounded-full transition-[width] duration-180',
                              isLeading ? 'bg-accent' : 'bg-ink-secondary/60'
                            )}
                            style={{ width: `${pct.toFixed(1)}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Classic summary hint + milestone */}
                <div className="rounded-lg border border-border bg-surface-2/60 p-3 text-xs text-ink-secondary leading-relaxed space-y-1">
                  <p>
                    Số đầu là CV có phản hồi tốt (phản hồi, phỏng vấn, offer).{' '}
                    {stats.best ? (
                      <>
                        Đang dẫn đầu:{' '}
                        <strong className="text-ink">
                          {TRACKER_TRACKS[stats.best.track]} ({Math.round(stats.best.rate * 100)}%)
                        </strong>
                        .
                      </>
                    ) : (
                      'Mỗi hướng cần từ 5 CV mới so sánh được.'
                    )}
                  </p>
                  <p className="font-mono tabular-nums text-ink">
                    Công ty mời phỏng vấn / Offer:{' '}
                    <strong>{stats.interviewOrOfferCount}/3</strong>
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>

          {/* APPLICATION LIST */}
          <section aria-labelledby="cv-list-heading" className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
              <div className="space-y-0.5 min-w-0">
                <h2
                  id="cv-list-heading"
                  className="font-display text-2xl font-semibold text-ink flex flex-wrap items-baseline gap-2"
                >
                  <span>Đã gửi</span>
                  <span className="font-mono text-sm font-normal text-ink-muted tabular-nums">
                    ({allApps.length} CV)
                  </span>
                </h2>
                <p className="text-sm text-ink-secondary">
                  Có tin trả lời thì đổi trạng thái ngay trong danh sách.
                </p>
              </div>

              {allApps.length > 0 && (
                <div
                  role="group"
                  aria-label="Lọc danh sách CV theo hướng"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  <button
                    type="button"
                    aria-pressed={trackFilter === 'all'}
                    onClick={() => setTrackFilter('all')}
                    className={cn(
                      'rounded-full border px-3 py-1 text-xs font-medium transition-colors duration-120 cursor-pointer min-h-8',
                      trackFilter === 'all'
                        ? 'border-accent bg-accent text-accent-fg'
                        : 'border-border bg-surface text-ink-secondary hover:bg-surface-2 hover:text-ink'
                    )}
                  >
                    Tất cả
                  </button>
                  {TRACK_KEYS.map((t) => {
                    const active = trackFilter === t;
                    return (
                      <button
                        key={t}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setTrackFilter(t)}
                        className={cn(
                          'rounded-full border px-3 py-1 text-xs font-medium transition-colors duration-120 cursor-pointer min-h-8',
                          active
                            ? 'border-accent bg-accent text-accent-fg'
                            : 'border-border bg-surface text-ink-secondary hover:bg-surface-2 hover:text-ink'
                        )}
                      >
                        {TRACKER_TRACKS[t]}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {allApps.length === 0 ? (
              <Card>
                <CardContent className="py-10 flex flex-col items-center text-center gap-3">
                  <div className="size-11 rounded-xl bg-surface-2 border border-border flex items-center justify-center text-ink-muted">
                    <FileText className="size-5" aria-hidden="true" />
                  </div>
                  <div className="space-y-1 max-w-md">
                    <p className="text-sm font-semibold text-ink">Chưa có CV nào được ghi nhận</p>
                    <p className="text-xs text-ink-secondary">
                      Gửi CV nào thì ghi ngay ở khung &ldquo;Ghi một CV vừa gửi&rdquo; phía trên để theo dõi tỷ lệ phản hồi theo từng hướng.
                    </p>
                  </div>
                </CardContent>
              </Card>
            ) : sortedApps.length === 0 ? (
              <Card>
                <CardContent className="py-8 text-center space-y-2">
                  <p className="text-sm font-medium text-ink">
                    Chưa có CV nào ở hướng {trackFilter !== 'all' ? TRACKER_TRACKS[trackFilter] : ''}.
                  </p>
                  <Button variant="outline" size="sm" onClick={() => setTrackFilter('all')}>
                    Xem tất cả CV
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <>
                {/* Desktop table (lg+) */}
                <Card className="hidden lg:block min-w-0 py-0 overflow-hidden">
                  <div className="overflow-x-auto w-full">
                    <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr className="border-b border-border bg-surface-2/60 text-left text-xs font-mono uppercase tracking-wider text-ink-muted">
                        <th className="py-3 pl-4 pr-3 font-medium">Ngày</th>
                        <th className="py-3 px-3 font-medium">Công ty</th>
                        <th className="py-3 px-3 font-medium">Vị trí</th>
                        <th className="py-3 px-3 font-medium">Hướng</th>
                        <th className="py-3 px-3 font-medium">Trạng thái</th>
                        <th className="py-3 pl-3 pr-4 text-right font-medium">
                          <span className="sr-only">Thao tác</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {sortedApps.map((app) => {
                        const isArmed = armedDeleteId === app.id;
                        const displayDate = isDayKey(app.date)
                          ? formatVnShortDate(app.date)
                          : app.date;

                        return (
                          <tr
                            key={app.id}
                            className="hover:bg-surface-2/40 transition-colors duration-120"
                          >
                            <td className="py-3 pl-4 pr-3 font-mono text-xs tabular-nums text-ink-muted whitespace-nowrap">
                              {displayDate}
                            </td>
                            <td className="py-3 px-3 font-medium text-ink max-w-[220px] break-words">
                              {app.co}
                            </td>
                            <td className="py-3 px-3 text-ink-secondary max-w-[220px] break-words">
                              {app.role || (
                                <span className="text-ink-muted italic text-xs">Chưa ghi vị trí</span>
                              )}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <span
                                className={cn(
                                  'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium',
                                  trackBadgeClass(app.track)
                                )}
                              >
                                {TRACKER_TRACKS[app.track] ?? app.track}
                              </span>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <select
                                value={app.status}
                                aria-label={`Trạng thái CV ${app.co}`}
                                onChange={(e) =>
                                  handleStatusChange(app.id, e.target.value as TrackerAppStatus)
                                }
                                className={cn(
                                  'h-9 rounded-md border px-2.5 text-xs font-medium transition-colors outline-none focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/30 cursor-pointer',
                                  statusSelectClass(app.status)
                                )}
                              >
                                {STATUS_KEYS.map((s) => (
                                  <option key={s} value={s} className="bg-surface text-ink">
                                    {TRACKER_APP_STATUSES[s]}
                                  </option>
                                ))}
                              </select>
                            </td>
                            <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1">
                                {app.status === 'interview' && (
                                  <Button
                                    type="button"
                                    variant="outline"
                                    size="sm"
                                    onClick={() => openInterviewEvent(app)}
                                    title="Tạo lịch phỏng vấn (tự đặt Lịch sự + Ngoài trời)"
                                    className="min-h-9"
                                  >
                                    <CalendarPlus className="size-3.5 text-accent" aria-hidden="true" />
                                    <span>Xếp lịch</span>
                                  </Button>
                                )}
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => openEditDialog(app)}
                                  aria-label={`Sửa CV ${app.co}`}
                                  className="min-h-9 text-ink-muted hover:text-ink"
                                >
                                  <Pencil className="size-3.5" aria-hidden="true" />
                                  <span>Sửa</span>
                                </Button>
                                <Button
                                  type="button"
                                  variant={isArmed ? 'destructive' : 'ghost'}
                                  size="sm"
                                  onClick={() => handleDeleteClick(app)}
                                  aria-label={
                                    isArmed
                                      ? `Xác nhận xoá CV ${app.co}`
                                      : `Xoá CV ${app.co}`
                                  }
                                  className={cn(
                                    'min-h-9',
                                    !isArmed && 'text-ink-muted hover:text-status-danger-fg'
                                  )}
                                >
                                  <Trash2 className="size-3.5" aria-hidden="true" />
                                  <span>{isArmed ? 'Xoá thật?' : 'Xoá'}</span>
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    </table>
                  </div>
                </Card>

                {/* Mobile & tablet stacked cards (< lg, zero horizontal overflow at 375px & 768px) */}
                <div className="lg:hidden space-y-2.5">
                  {sortedApps.map((app) => {
                    const isArmed = armedDeleteId === app.id;
                    const displayDate = isDayKey(app.date)
                      ? formatVnShortDate(app.date)
                      : app.date;

                    return (
                      <Card key={app.id} size="sm" className="min-w-0">
                        <CardContent className="space-y-3">
                          <div className="flex items-start justify-between gap-2 min-w-0">
                            <div className="min-w-0 space-y-0.5">
                              <p className="font-semibold text-sm text-ink break-words">
                                {app.co}
                              </p>
                              <p className="text-xs text-ink-secondary break-words">
                                {app.role || (
                                  <span className="text-ink-muted italic">Chưa ghi vị trí</span>
                                )}
                              </p>
                            </div>
                            <div className="flex flex-col items-end gap-1 shrink-0">
                              <span
                                className={cn(
                                  'inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-medium',
                                  trackBadgeClass(app.track)
                                )}
                              >
                                {TRACKER_TRACKS[app.track] ?? app.track}
                              </span>
                              <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                                {displayDate}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 pt-1 border-t border-border">
                            <select
                              value={app.status}
                              aria-label={`Trạng thái CV ${app.co}`}
                              onChange={(e) =>
                                handleStatusChange(app.id, e.target.value as TrackerAppStatus)
                              }
                              className={cn(
                                'h-11 flex-1 min-w-0 rounded-md border px-3 text-sm font-medium transition-colors outline-none focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/30 cursor-pointer',
                                statusSelectClass(app.status)
                              )}
                            >
                              {STATUS_KEYS.map((s) => (
                                <option key={s} value={s} className="bg-surface text-ink">
                                  {TRACKER_APP_STATUSES[s]}
                                </option>
                              ))}
                            </select>

                            {app.status === 'interview' && (
                              <Button
                                type="button"
                                variant="outline"
                                onClick={() => openInterviewEvent(app)}
                                aria-label={`Xếp lịch phỏng vấn ${app.co}`}
                                className="min-h-11 shrink-0 px-3"
                              >
                                <CalendarPlus className="size-4 text-accent" aria-hidden="true" />
                              </Button>
                            )}

                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => openEditDialog(app)}
                              aria-label={`Sửa CV ${app.co}`}
                              className="min-h-11 shrink-0 px-3 text-ink-secondary hover:text-ink"
                            >
                              <Pencil className="size-4" aria-hidden="true" />
                              <span className="sr-only">Sửa</span>
                            </Button>

                            <Button
                              type="button"
                              variant={isArmed ? 'destructive' : 'outline'}
                              onClick={() => handleDeleteClick(app)}
                              aria-label={
                                isArmed
                                  ? `Xác nhận xoá CV ${app.co}`
                                  : `Xoá CV ${app.co}`
                              }
                              className={cn(
                                'min-h-11 shrink-0 px-3',
                                !isArmed && 'text-ink-secondary hover:text-status-danger-fg'
                              )}
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                              <span>{isArmed ? 'Xoá thật?' : 'Xoá'}</span>
                            </Button>
                          </div>
                        </CardContent>
                      </Card>
                    );
                  })}
                </div>
              </>
            )}
          </section>
        </>
      )}

      {/* Edit CV Dialog */}
      <Dialog
        open={Boolean(editingApp)}
        onOpenChange={(open) => {
          if (!open) {
            setEditingApp(null);
            setEditError('');
          }
        }}
      >
        <DialogContent className="sm:max-w-md bg-surface text-ink border border-border">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-semibold text-ink">
              Sửa thông tin CV
            </DialogTitle>
            <DialogDescription className="text-ink-secondary">
              Cập nhật công ty, vị trí, hướng ứng tuyển, ngày gửi hoặc trạng thái.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveEdit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cv-edit-co" className="text-ink">
                Công ty
              </Label>
              <Input
                id="cv-edit-co"
                value={editCo}
                onChange={(e) => {
                  setEditCo(e.target.value);
                  if (editError) setEditError('');
                }}
                maxLength={160}
                autoComplete="off"
                aria-invalid={Boolean(editError)}
                className="bg-bg border-border text-ink"
              />
              {editError && (
                <p role="alert" className="text-xs font-medium text-status-danger-fg">
                  {editError}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cv-edit-role" className="text-ink">
                Vị trí
              </Label>
              <Input
                id="cv-edit-role"
                value={editRole}
                onChange={(e) => setEditRole(e.target.value)}
                maxLength={160}
                autoComplete="off"
                placeholder="Ví dụ: Backend Intern"
                className="bg-bg border-border text-ink"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cv-edit-track" className="text-ink">
                  Hướng
                </Label>
                <select
                  id="cv-edit-track"
                  value={editTrack}
                  onChange={(e) => setEditTrack(e.target.value as TrackerAppTrack)}
                  className="h-10 w-full rounded-md border border-border bg-bg px-3 py-1.5 text-sm text-ink transition-colors outline-none focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/30 cursor-pointer"
                >
                  {TRACK_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {TRACKER_TRACKS[key]}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cv-edit-date" className="text-ink">
                  Ngày gửi
                </Label>
                <Input
                  id="cv-edit-date"
                  type="date"
                  value={editDate}
                  onChange={(e) => setEditDate(e.target.value)}
                  className="bg-bg border-border text-ink font-mono tabular-nums h-10"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cv-edit-status" className="text-ink">
                Trạng thái
              </Label>
              <select
                id="cv-edit-status"
                value={editStatus}
                onChange={(e) => setEditStatus(e.target.value as TrackerAppStatus)}
                className="h-10 w-full rounded-md border border-border bg-bg px-3 py-1.5 text-sm text-ink transition-colors outline-none focus-visible:border-accent focus-visible:ring-3 focus-visible:ring-accent/30 cursor-pointer"
              >
                {STATUS_KEYS.map((s) => (
                  <option key={s} value={s}>
                    {TRACKER_APP_STATUSES[s]}
                  </option>
                ))}
              </select>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setEditingApp(null)}
                disabled={putTrackerDoc.isPending}
              >
                Huỷ
              </Button>
              <Button type="submit" disabled={putTrackerDoc.isPending || !editCo.trim()}>
                {putTrackerDoc.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
