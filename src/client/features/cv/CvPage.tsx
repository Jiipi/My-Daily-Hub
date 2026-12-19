import { useEffect, useMemo, useRef, useState } from 'react';
import { useOutletContext } from 'react-router';
import NumberFlow from '@number-flow/react';
import {
  AlertTriangle,
  Award,
  CalendarPlus,
  Clock,
  ExternalLink,
  FileText,
  MailCheck,
  MoreHorizontal,
  Pencil,
  Plus,
  Search,
  Send,
  Trash2,
  Trophy,
  X,
  XCircle
} from 'lucide-react';
import { toast } from 'sonner';
import type { QuickCapturePrefill, QuickCaptureTab } from '@/app/shell/QuickCaptureSheet';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PageHeader } from '@/components/ui/page-header';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/state-blocks';
import { StatTile, type StatTileTone } from '@/components/ui/stat-tile';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { TrackerLoadGuard } from '@/features/tracker/TrackerLoadGuard';
import { usePutTrackerDoc, useTrackerDocs } from '@/features/tracker/queries';
import {
  TRACKER_APP_STATUSES,
  TRACKER_GOOD_STATUSES,
  TRACKER_TRACKS
} from '../../../shared/roadmap/plan';
import {
  formatVnShortDate,
  getCvTargetForPlanWeek,
  getRoadmapStartVn,
  isDayKey,
  isInPlan,
  thisWeekDays,
  weekOfPlanDay
} from '../../../shared/roadmap/logic';
import { sanitizeHttpUrl } from '../../../shared/url-safety';
import type {
  TrackerAppItem,
  TrackerAppStatus,
  TrackerAppTrack
} from '../../../shared/types';

const TRACK_KEYS: TrackerAppTrack[] = ['web', 'devops', 'data', 'ai'];
const STATUS_KEYS: TrackerAppStatus[] = ['sent', 'reply', 'interview', 'offer', 'reject'];
const CV_NOTES_STORAGE_KEY = 'nhip.cv.notes.v1';

function createAppId(): string {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
}

function readLocalCvNotes(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(CV_NOTES_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) {
        out[k] = v.slice(0, 300);
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeLocalCvNotes(notes: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(CV_NOTES_STORAGE_KEY, JSON.stringify(notes));
  } catch {
    // Ignore storage quota or private-mode errors safely
  }
}

function daysBetweenVn(fromDateVn: string, toDateVn: string): number {
  if (!isDayKey(fromDateVn) || !isDayKey(toDateVn)) return 0;
  const [fy, fm, fd] = fromDateVn.split('-').map(Number);
  const [ty, tm, td] = toDateVn.split('-').map(Number);
  const diffMs = Date.UTC(ty, tm - 1, td) - Date.UTC(fy, fm - 1, fd);
  return Math.floor(diffMs / 86_400_000);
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

function trackBarColorVar(track: TrackerAppTrack): string {
  switch (track) {
    case 'web':
      return 'var(--ev-cobalt-fg)';
    case 'devops':
      return 'var(--ev-sage-fg)';
    case 'data':
      return 'var(--ev-amber-fg)';
    case 'ai':
      return 'var(--ev-plum-fg)';
  }
}

function statusSelectClass(status: TrackerAppStatus): string {
  switch (status) {
    case 'offer':
    case 'interview':
      return 'bg-status-success-soft text-status-success-fg border-status-success/35 dark:bg-status-success-soft/75';
    case 'reply':
      return 'bg-accent-soft text-accent-soft-fg border-accent/35 dark:bg-accent-soft/75';
    case 'reject':
      return 'bg-status-danger-soft text-status-danger-fg border-status-danger/35 dark:bg-status-danger-soft/75';
    case 'sent':
    default:
      return 'bg-bg text-ink border-border';
  }
}

const FUNNEL_META: Record<
  TrackerAppStatus,
  { tone: StatTileTone; icon: React.ReactNode }
> = {
  sent: { tone: 'default', icon: <Send className="size-3.5" /> },
  reply: { tone: 'accent', icon: <MailCheck className="size-3.5" /> },
  interview: { tone: 'warning', icon: <CalendarPlus className="size-3.5" /> },
  offer: { tone: 'success', icon: <Award className="size-3.5" /> },
  reject: { tone: 'danger', icon: <XCircle className="size-3.5" /> }
};

interface CvRowActionsMenuProps {
  app: TrackerAppItem;
  isArmed: boolean;
  onEdit: () => void;
  onDeleteClick: () => void;
}

function CvRowActionsMenu({ app, isArmed, onEdit, onDeleteClick }: CvRowActionsMenuProps) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Tuỳ chọn CV ${app.co}`}
            className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-ink"
          >
            <MoreHorizontal className="size-4" aria-hidden="true" />
          </Button>
        }
      />
      <PopoverContent align="end" className="w-44 p-1.5 space-y-1">
        <button
          type="button"
          onClick={() => {
            setOpen(false);
            onEdit();
          }}
          className="w-full min-h-9 sm:min-h-8 px-2.5 rounded-md flex items-center gap-2 text-xs font-medium text-ink hover:bg-surface-2 cursor-pointer text-left"
        >
          <Pencil className="size-3.5 text-ink-muted shrink-0" aria-hidden="true" />
          <span>Sửa thông tin</span>
        </button>
        <button
          type="button"
          onClick={() => {
            if (isArmed) {
              setOpen(false);
            }
            onDeleteClick();
          }}
          aria-label={isArmed ? `Xác nhận xoá CV ${app.co}` : `Xoá CV ${app.co}`}
          className={cn(
            'w-full min-h-9 sm:min-h-8 px-2.5 rounded-md flex items-center gap-2 text-xs font-medium cursor-pointer text-left transition-colors',
            isArmed
              ? 'bg-status-danger-soft text-status-danger-fg font-semibold'
              : 'text-status-danger-fg hover:bg-status-danger-soft/70'
          )}
        >
          <Trash2 className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{isArmed ? 'Xoá thật?' : 'Xoá CV'}</span>
        </button>
      </PopoverContent>
    </Popover>
  );
}

interface ShellOutletContext {
  openQuickCapture?: (tab?: QuickCaptureTab, prefill?: QuickCapturePrefill) => void;
}

type CvDialogMode = null | { kind: 'create' } | { kind: 'edit'; app: TrackerAppItem };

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

  // Optional local notes/JD links (kept in localStorage so TrackerAppItem stays strictly schema-compliant)
  const [notesById, setNotesById] = useState<Record<string, string>>(() => readLocalCvNotes());

  const saveLocalNote = (id: string, rawNote: string) => {
    const trimmed = rawNote.trim().slice(0, 300);
    setNotesById((prev) => {
      const next = { ...prev };
      if (trimmed) next[id] = trimmed;
      else delete next[id];
      writeLocalCvNotes(next);
      return next;
    });
  };

  const removeLocalNote = (id: string) => {
    setNotesById((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      writeLocalCvNotes(next);
      return next;
    });
  };

  // Unified Add / Edit CV Dialog state
  const [dialogMode, setDialogMode] = useState<CvDialogMode>(null);
  const [formCo, setFormCo] = useState('');
  const [formRole, setFormRole] = useState('');
  const [formTrack, setFormTrack] = useState<TrackerAppTrack>('web');
  const [formDate, setFormDate] = useState(todayVn);
  const [formStatus, setFormStatus] = useState<TrackerAppStatus>('sent');
  const [formNote, setFormNote] = useState('');
  const [formError, setFormError] = useState('');
  const companyInputRef = useRef<HTMLInputElement | null>(null);

  // Filters
  const [trackFilter, setTrackFilter] = useState<'all' | TrackerAppTrack>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | TrackerAppStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Two-step safe delete arm state (3s timeout)
  const [armedDeleteId, setArmedDeleteId] = useState<string | null>(null);
  const deleteTimerRef = useRef<number | null>(null);
  const openCreateDialogRef = useRef<() => void>(() => {});

  useEffect(() => {
    const onMobileFab = (e: Event) => {
      e.preventDefault();
      openCreateDialogRef.current();
    };
    window.addEventListener('nhip:mobile-fab', onMobileFab);
    return () => {
      window.removeEventListener('nhip:mobile-fab', onMobileFab);
      if (deleteTimerRef.current !== null) {
        window.clearTimeout(deleteTimerRef.current);
      }
    };
  }, []);

  const allApps = tracker.state.apps.list;

  const getAppNote = (app: TrackerAppItem): string => app.note ?? notesById[app.id] ?? '';

  const openCreateDialog = () => {
    setFormCo('');
    setFormRole('');
    setFormTrack(trackFilter !== 'all' ? trackFilter : 'web');
    setFormDate(todayVn);
    setFormStatus('sent');
    setFormNote('');
    setFormError('');
    setDialogMode({ kind: 'create' });
  };
  openCreateDialogRef.current = openCreateDialog;

  const openEditDialog = (app: TrackerAppItem) => {
    setFormCo(app.co);
    setFormRole(app.role);
    setFormTrack(app.track);
    setFormDate(isDayKey(app.date) ? app.date : todayVn);
    setFormStatus(app.status);
    setFormNote(getAppNote(app));
    setFormError('');
    setDialogMode({ kind: 'edit', app });
  };

  // Weekly CV Quota indicator
  const weeklyQuota = useMemo(() => {
    const startVn = getRoadmapStartVn(tracker.state);
    const weekKeys = thisWeekDays(todayVn, startVn);
    const sent = allApps.filter((a) => weekKeys.includes(a.date)).length;
    const target = isInPlan(todayVn, startVn)
      ? getCvTargetForPlanWeek(weekOfPlanDay(todayVn, startVn))
      : 0;
    return { sent, target };
  }, [allApps, tracker.state, todayVn]);

  // Duplicate company soft warning inside form dialog
  const duplicateCompanyMatches = useMemo(() => {
    const normalized = formCo.trim().toLowerCase();
    if (!normalized) return [];
    const currentEditId = dialogMode?.kind === 'edit' ? dialogMode.app.id : null;
    return allApps.filter(
      (a) => a.id !== currentEditId && a.co.trim().toLowerCase() === normalized
    );
  }, [allApps, formCo, dialogMode]);

  // Pipeline counts across all apps
  const funnelCounts = useMemo(() => {
    const counts: Record<TrackerAppStatus, number> = {
      sent: 0,
      reply: 0,
      interview: 0,
      offer: 0,
      reject: 0
    };
    for (const a of allApps) {
      if (a.status in counts) {
        counts[a.status]++;
      }
    }
    return counts;
  }, [allApps]);

  const normalizedSearch = searchQuery.trim().toLowerCase();
  const hasAnyFilter =
    trackFilter !== 'all' || statusFilter !== 'all' || normalizedSearch.length > 0;

  const sortedApps = useMemo(() => {
    const filtered = allApps.filter((a) => {
      if (trackFilter !== 'all' && a.track !== trackFilter) return false;
      if (statusFilter !== 'all' && a.status !== statusFilter) return false;
      if (normalizedSearch) {
        const note = (a.note ?? notesById[a.id] ?? '').toLowerCase();
        const hit =
          a.co.toLowerCase().includes(normalizedSearch) ||
          a.role.toLowerCase().includes(normalizedSearch) ||
          note.includes(normalizedSearch);
        if (!hit) return false;
      }
      return true;
    });
    return filtered.slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }, [allApps, trackFilter, statusFilter, normalizedSearch, notesById]);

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

  const handleDialogSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dialogMode) return;
    if (!tracker.isReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong.');
      return;
    }
    const trimmedCo = formCo.trim();
    if (!trimmedCo) {
      setFormError('Nhập tên công ty.');
      companyInputRef.current?.focus();
      return;
    }

    if (dialogMode.kind === 'create') {
      const chosenDate = isDayKey(formDate) ? formDate : todayVn;
      const newId = createAppId();
      const trimmedNote = formNote.trim().slice(0, 300);
      const nextItem: TrackerAppItem = {
        id: newId,
        co: trimmedCo.slice(0, 160),
        role: formRole.trim().slice(0, 160),
        track: formTrack,
        date: chosenDate,
        status: 'sent',
        ...(trimmedNote ? { note: trimmedNote } : {})
      };
      const nextList = [...allApps, nextItem];
      putTrackerDoc.mutate(
        { id: 'apps', data: { list: nextList } },
        {
          onSuccess: () => {
            saveLocalNote(newId, trimmedNote);
            toast.success(`Đã lưu CV ${nextItem.co}`);
            setDialogMode(null);
          }
        }
      );
      return;
    }

    const editingApp = dialogMode.app;
    const chosenDate = isDayKey(formDate) ? formDate : editingApp.date;
    const trimmedNote = formNote.trim().slice(0, 300);
    const updatedItem: TrackerAppItem = {
      id: editingApp.id,
      co: trimmedCo.slice(0, 160),
      role: formRole.trim().slice(0, 160),
      track: formTrack,
      date: chosenDate,
      status: formStatus,
      ...(trimmedNote ? { note: trimmedNote } : {})
    };
    const becameInterview = editingApp.status !== 'interview' && formStatus === 'interview';
    const nextList = allApps.map((item) => (item.id === editingApp.id ? updatedItem : item));

    putTrackerDoc.mutate(
      { id: 'apps', data: { list: nextList } },
      {
        onSuccess: () => {
          saveLocalNote(editingApp.id, formNote);
          setDialogMode(null);
          if (becameInterview) {
            toast.success(`Đã cập nhật CV ${updatedItem.co}`, {
              duration: 7000,
              action: {
                label: 'Tạo lịch phỏng vấn',
                onClick: () => openInterviewEvent(updatedItem)
              }
            });
          } else {
            toast.success(`Đã cập nhật CV ${updatedItem.co}`);
          }
        }
      }
    );
  };

  const handleStatusChange = (id: string, nextStatus: TrackerAppStatus) => {
    if (!tracker.isReady) {
      toast.error('Dữ liệu Lộ trình chưa tải xong.');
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
            toast.success(`${targetApp.co} mời phỏng vấn!`, {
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
      toast.error('Dữ liệu Lộ trình chưa tải xong.');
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
            removeLocalNote(item.id);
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

  const resetAllFilters = () => {
    setTrackFilter('all');
    setStatusFilter('all');
    setSearchQuery('');
  };

  const renderNoteDisplay = (note: string | undefined) => {
    if (!note) return null;
    const safeHref = sanitizeHttpUrl(note);
    if (safeHref) {
      return (
        <a
          href={safeHref}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs text-accent hover:underline mt-0.5 max-w-full truncate"
        >
          <ExternalLink className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">Link JD</span>
        </a>
      );
    }
    return <p className="text-xs text-ink-muted line-clamp-1 mt-0.5">{note}</p>;
  };

  const isEditDialog = dialogMode?.kind === 'edit';

  return (
    <div className="space-y-5">
      <TrackerLoadGuard
        isError={tracker.isError}
        error={tracker.error}
        isFetching={tracker.isFetching}
        onRetry={() => void tracker.refetch()}
      />

      <PageHeader
        title="Nhật ký ứng tuyển"
        meta={
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-mono tabular-nums text-ink-secondary">
            <span>
              <strong className="text-ink">
                <NumberFlow value={allApps.length} locales="vi-VN" />
              </strong>{' '}
              CV đã gửi
            </span>
            <span className="text-ink-muted" aria-hidden="true">
              ·
            </span>
            <span
              className={cn(
                stats.interviewOrOfferCount >= 3 && 'text-status-success-fg font-semibold'
              )}
            >
              <strong className="text-ink">
                <NumberFlow value={stats.interviewOrOfferCount} locales="vi-VN" />
              </strong>{' '}
              mời phỏng vấn
            </span>
            <span
              className={cn(
                'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium',
                weeklyQuota.target > 0 && weeklyQuota.sent >= weeklyQuota.target
                  ? 'bg-status-success-soft text-status-success-fg border-status-success/35'
                  : 'bg-surface-2 text-ink-secondary border-border'
              )}
            >
              Tuần này:{' '}
              {weeklyQuota.target > 0
                ? `${weeklyQuota.sent}/${weeklyQuota.target} CV`
                : `${weeklyQuota.sent} CV`}
            </span>
          </div>
        }
        actions={
          <Button
            type="button"
            size="sm"
            onClick={openCreateDialog}
            disabled={!tracker.isReady}
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Ghi CV</span>
          </Button>
        }
      />

      {tracker.isLoading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
            {Array.from({ length: 5 }).map((_, i) => (
              <Skeleton key={i} className="h-22 rounded-xl" />
            ))}
          </div>
          <Skeleton className="h-32 w-full rounded-xl" />
          <Skeleton className="h-44 w-full rounded-xl" />
        </div>
      ) : tracker.isError ? null : (
        <>
          {/* Clickable 5-Step Pipeline Funnel */}
          <section aria-label="Phễu trạng thái ứng tuyển">
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
              {STATUS_KEYS.map((st) => {
                const count = funnelCounts[st];
                const pct = allApps.length > 0 ? Math.round((count / allApps.length) * 100) : 0;
                const active = statusFilter === st;
                const meta = FUNNEL_META[st];
                return (
                  <StatTile
                    key={st}
                    label={TRACKER_APP_STATUSES[st]}
                    value={<NumberFlow value={count} locales="vi-VN" />}
                    hint={allApps.length > 0 ? `${pct}% tổng CV` : 'Chưa có'}
                    icon={meta.icon}
                    tone={meta.tone}
                    active={active}
                    onClick={() => setStatusFilter((prev) => (prev === st ? 'all' : st))}
                  />
                );
              })}
            </div>
          </section>

          {/* Compact Full-Width Response Rate Card with Colored Track Progress Bars */}
          <Card className="min-w-0">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
              <CardTitle className="font-display text-lg font-normal text-ink">
                Tỷ lệ phản hồi theo hướng
              </CardTitle>
              {stats.best ? (
                <Badge className="bg-accent-soft text-accent-soft-fg border-transparent">
                  <Trophy className="size-3" aria-hidden="true" />
                  <span>
                    Dẫn đầu: {TRACKER_TRACKS[stats.best.track]} ({Math.round(stats.best.rate * 100)}
                    %)
                  </span>
                </Badge>
              ) : (
                <span className="text-xs text-ink-muted">Cần ≥ 5 CV/hướng để so sánh</span>
              )}
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
                {stats.rows.map((row) => {
                  const pct = row.rate * 100;
                  const barVar = trackBarColorVar(row.track);

                  return (
                    <div key={row.track} className="space-y-1.5 min-w-0">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={cn(
                            'inline-flex items-center rounded-md border px-2 py-0.5 font-medium',
                            trackBadgeClass(row.track)
                          )}
                        >
                          {row.label}
                        </span>
                        <span className="font-mono tabular-nums text-ink shrink-0">
                          <strong>{row.good}</strong>/{row.total}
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
                          className="h-full rounded-full transition-[width] duration-200 ease-[var(--ease-spring-out)]"
                          style={{
                            width: `${pct.toFixed(1)}%`,
                            backgroundColor: barVar
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* APPLICATION LIST */}
          <section aria-labelledby="cv-list-heading" className="space-y-3">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="cv-list-heading"
                  className="font-display text-xl font-normal text-ink flex flex-wrap items-baseline gap-2"
                >
                  <span>Danh sách CV</span>
                  <span className="font-mono text-sm font-normal text-ink-muted tabular-nums">
                    ({hasAnyFilter ? `${sortedApps.length}/${allApps.length}` : allApps.length})
                  </span>
                </h2>
                {statusFilter !== 'all' && (
                  <Badge variant="secondary" className="gap-1 text-xs">
                    <span>Trạng thái: {TRACKER_APP_STATUSES[statusFilter]}</span>
                    <button
                      type="button"
                      onClick={() => setStatusFilter('all')}
                      aria-label="Bỏ lọc trạng thái"
                      className="ml-0.5 rounded hover:text-ink cursor-pointer"
                    >
                      <X className="size-3" />
                    </button>
                  </Badge>
                )}
              </div>

              {allApps.length > 0 && (
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                  <div className="relative w-full sm:w-56">
                    <Search
                      className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 size-3.5 text-ink-muted"
                      aria-hidden="true"
                    />
                    <Input
                      aria-label="Tìm công ty hoặc vị trí"
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      placeholder="Tìm công ty, vị trí…"
                      className="pl-8 pr-8 min-h-10 sm:h-8 bg-surface text-base sm:text-xs"
                    />
                    {searchQuery && (
                      <button
                        type="button"
                        onClick={() => setSearchQuery('')}
                        aria-label="Xoá từ khoá tìm kiếm CV"
                        className="absolute right-2 top-1/2 -translate-y-1/2 size-6 rounded flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                      >
                        <X className="size-3.5" />
                      </button>
                    )}
                  </div>

                  <div
                    role="group"
                    aria-label="Lọc danh sách CV theo hướng"
                    className="flex flex-wrap items-center gap-1"
                  >
                    <button
                      type="button"
                      aria-pressed={trackFilter === 'all'}
                      onClick={() => setTrackFilter('all')}
                      className={cn(
                        'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors duration-120 cursor-pointer min-h-8',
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
                            'rounded-full border px-2.5 py-1 text-xs font-medium transition-colors duration-120 cursor-pointer min-h-8',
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
                </div>
              )}
            </div>

            {allApps.length === 0 ? (
              <EmptyState
                icon={<FileText className="size-5" />}
                title="Chưa có CV nào được ghi"
                description="Ghi lại mỗi CV đã gửi để theo dõi phễu phản hồi và tìm ra hướng IT hiệu quả nhất."
                action={
                  <Button type="button" onClick={openCreateDialog}>
                    <Plus className="size-4" aria-hidden="true" />
                    <span>Ghi CV đầu tiên</span>
                  </Button>
                }
              />
            ) : sortedApps.length === 0 ? (
              <EmptyState
                compact
                icon={<Search className="size-4" />}
                title="Không có CV nào khớp bộ lọc"
                description="Thử xoá bộ lọc trạng thái, hướng hoặc từ khoá tìm kiếm."
                action={
                  <Button variant="outline" size="sm" onClick={resetAllFilters}>
                    Xem tất cả
                  </Button>
                }
              />
            ) : (
              <>
                {/* Desktop Table (>= lg) */}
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
                          const elapsedDays = daysBetweenVn(app.date, todayVn);
                          const isStale = app.status === 'sent' && elapsedDays > 10;
                          const savedNote = getAppNote(app);

                          return (
                            <tr
                              key={app.id}
                              className="hover:bg-surface-2/40 transition-colors duration-120"
                            >
                              <td className="py-3 pl-4 pr-3 font-mono text-xs tabular-nums text-ink-muted whitespace-nowrap align-top">
                                <div>{displayDate}</div>
                                {isStale && (
                                  <Badge
                                    variant="outline"
                                    title={`Đã gửi ${elapsedDays} ngày chưa có phản hồi`}
                                    className="mt-1 text-xs h-5 px-1.5 gap-1 bg-status-warning-soft text-status-warning-fg border-status-warning/35"
                                  >
                                    <Clock className="size-2.5" aria-hidden="true" />
                                    <span>Quá 10 ngày</span>
                                  </Badge>
                                )}
                              </td>
                              <td className="py-3 px-3 font-medium text-ink max-w-[220px] break-words align-top">
                                {app.co}
                              </td>
                              <td className="py-3 px-3 text-ink-secondary max-w-[240px] break-words align-top">
                                <div>
                                  {app.role || (
                                    <span className="text-ink-muted italic text-xs">—</span>
                                  )}
                                </div>
                                {renderNoteDisplay(savedNote)}
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap align-top">
                                <span
                                  className={cn(
                                    'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium',
                                    trackBadgeClass(app.track)
                                  )}
                                >
                                  {TRACKER_TRACKS[app.track] ?? app.track}
                                </span>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap align-top">
                                <Select
                                  selectSize="sm"
                                  wrapperClassName="w-36"
                                  value={app.status}
                                  aria-label={`Trạng thái CV ${app.co}`}
                                  onChange={(e) =>
                                    handleStatusChange(app.id, e.target.value as TrackerAppStatus)
                                  }
                                  className={statusSelectClass(app.status)}
                                >
                                  {STATUS_KEYS.map((s) => (
                                    <option key={s} value={s} className="bg-surface text-ink">
                                      {TRACKER_APP_STATUSES[s]}
                                    </option>
                                  ))}
                                </Select>
                              </td>
                              <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap align-top">
                                <div className="inline-flex items-center gap-1.5">
                                  {app.status === 'interview' && (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() => openInterviewEvent(app)}
                                      className="min-h-8 bg-surface"
                                    >
                                      <CalendarPlus
                                        className="size-3.5 text-accent"
                                        aria-hidden="true"
                                      />
                                      <span>Xếp lịch PV</span>
                                    </Button>
                                  )}
                                  <CvRowActionsMenu
                                    app={app}
                                    isArmed={isArmed}
                                    onEdit={() => openEditDialog(app)}
                                    onDeleteClick={() => handleDeleteClick(app)}
                                  />
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </Card>

                {/* Mobile & Tablet Cards (< lg) */}
                <div className="lg:hidden space-y-2.5">
                  {sortedApps.map((app) => {
                    const isArmed = armedDeleteId === app.id;
                    const displayDate = isDayKey(app.date)
                      ? formatVnShortDate(app.date)
                      : app.date;
                    const elapsedDays = daysBetweenVn(app.date, todayVn);
                    const isStale = app.status === 'sent' && elapsedDays > 10;
                    const savedNote = getAppNote(app);

                    return (
                      <Card key={app.id} size="sm" className="min-w-0">
                        <CardContent className="space-y-3">
                          <div className="flex items-start justify-between gap-2 min-w-0">
                            <div className="min-w-0 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <p className="font-semibold text-sm text-ink break-words">
                                  {app.co}
                                </p>
                                {isStale && (
                                  <Badge
                                    variant="outline"
                                    title={`Đã gửi ${elapsedDays} ngày chưa có phản hồi`}
                                    className="text-xs h-5 px-1.5 gap-1 bg-status-warning-soft text-status-warning-fg border-status-warning/35"
                                  >
                                    <Clock className="size-2.5" aria-hidden="true" />
                                    <span>Quá 10 ngày</span>
                                  </Badge>
                                )}
                              </div>
                              <p className="text-xs text-ink-secondary break-words">
                                {app.role || <span className="text-ink-muted italic">—</span>}
                              </p>
                              {renderNoteDisplay(savedNote)}
                            </div>
                            <div className="flex flex-col items-end gap-1 shrink-0">
                              <span
                                className={cn(
                                  'inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium',
                                  trackBadgeClass(app.track)
                                )}
                              >
                                {TRACKER_TRACKS[app.track] ?? app.track}
                              </span>
                              <span className="font-mono text-xs tabular-nums text-ink-muted">
                                {displayDate}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 pt-2 border-t border-border">
                            <Select
                              selectSize="sm"
                              wrapperClassName="flex-1 min-w-0"
                              value={app.status}
                              aria-label={`Trạng thái CV ${app.co}`}
                              onChange={(e) =>
                                handleStatusChange(app.id, e.target.value as TrackerAppStatus)
                              }
                              className={cn('min-h-10', statusSelectClass(app.status))}
                            >
                              {STATUS_KEYS.map((s) => (
                                <option key={s} value={s} className="bg-surface text-ink">
                                  {TRACKER_APP_STATUSES[s]}
                                </option>
                              ))}
                            </Select>

                            {app.status === 'interview' && (
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => openInterviewEvent(app)}
                                aria-label={`Xếp lịch phỏng vấn ${app.co}`}
                                className="min-h-10 shrink-0 px-2.5 bg-surface"
                              >
                                <CalendarPlus
                                  className="size-3.5 text-accent"
                                  aria-hidden="true"
                                />
                                <span>Xếp lịch PV</span>
                              </Button>
                            )}

                            <CvRowActionsMenu
                              app={app}
                              isArmed={isArmed}
                              onEdit={() => openEditDialog(app)}
                              onDeleteClick={() => handleDeleteClick(app)}
                            />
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

      {/* Single Unified Add / Edit CV Dialog */}
      <Dialog
        open={Boolean(dialogMode)}
        onOpenChange={(open) => {
          if (!open) {
            setDialogMode(null);
            setFormError('');
          }
        }}
      >
        <DialogContent className="sm:max-w-md bg-surface text-ink border border-border">
          <DialogHeader>
            <DialogTitle className="font-display text-lg font-normal text-ink">
              {isEditDialog ? 'Sửa thông tin CV' : 'Ghi CV vừa gửi'}
            </DialogTitle>
          </DialogHeader>

          <form onSubmit={handleDialogSubmit} noValidate className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="cv-co" className="text-ink">
                Công ty
              </Label>
              <Input
                ref={companyInputRef}
                id="cv-co"
                value={formCo}
                onChange={(e) => {
                  setFormCo(e.target.value);
                  if (formError) setFormError('');
                }}
                maxLength={160}
                autoComplete="off"
                placeholder="VD: VNG, Zalo, MoMo…"
                aria-invalid={Boolean(formError)}
                className="bg-bg border-border text-ink min-h-10"
                autoFocus
              />
              {formError && (
                <p role="alert" className="text-xs font-medium text-status-danger-fg">
                  {formError}
                </p>
              )}
              {duplicateCompanyMatches.length > 0 && (
                <div
                  role="status"
                  className="flex items-start gap-2 rounded-md border border-status-warning/40 bg-status-warning-soft/55 px-2.5 py-1.5 text-xs text-status-warning-fg"
                >
                  <AlertTriangle className="size-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                  <span>
                    Đã từng gửi {duplicateCompanyMatches.length} CV tới công ty này (
                    {duplicateCompanyMatches
                      .slice(0, 2)
                      .map((m) => (isDayKey(m.date) ? formatVnShortDate(m.date) : m.date))
                      .join(', ')}
                    ).
                  </span>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cv-role" className="text-ink">
                Vị trí
              </Label>
              <Input
                id="cv-role"
                value={formRole}
                onChange={(e) => setFormRole(e.target.value)}
                maxLength={160}
                autoComplete="off"
                placeholder="VD: Backend Intern"
                className="bg-bg border-border text-ink min-h-10"
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="cv-track" className="text-ink">
                  Hướng
                </Label>
                <Select
                  id="cv-track"
                  value={formTrack}
                  onChange={(e) => setFormTrack(e.target.value as TrackerAppTrack)}
                >
                  {TRACK_KEYS.map((key) => (
                    <option key={key} value={key}>
                      {TRACKER_TRACKS[key]}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="cv-date" className="text-ink">
                  Ngày gửi
                </Label>
                <Input
                  id="cv-date"
                  type="date"
                  value={formDate}
                  onChange={(e) => setFormDate(e.target.value)}
                  className="bg-bg border-border text-ink font-mono tabular-nums min-h-10"
                />
              </div>
            </div>

            {isEditDialog && (
              <div className="space-y-1.5">
                <Label htmlFor="cv-status" className="text-ink">
                  Trạng thái
                </Label>
                <Select
                  id="cv-status"
                  value={formStatus}
                  onChange={(e) => setFormStatus(e.target.value as TrackerAppStatus)}
                >
                  {STATUS_KEYS.map((s) => (
                    <option key={s} value={s}>
                      {TRACKER_APP_STATUSES[s]}
                    </option>
                  ))}
                </Select>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="cv-note" className="text-ink">
                Ghi chú / Link JD (tuỳ chọn)
              </Label>
              <Input
                id="cv-note"
                value={formNote}
                onChange={(e) => setFormNote(e.target.value)}
                maxLength={300}
                autoComplete="off"
                placeholder="https://… hoặc tên HR, mức lương dự kiến"
                aria-describedby="cv-note-local-hint"
                className="bg-bg border-border text-ink min-h-10"
              />
              <p id="cv-note-local-hint" className="text-xs text-ink-muted">
                Chỉ lưu cục bộ trên trình duyệt của thiết bị này.
              </p>
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setDialogMode(null)}
                disabled={putTrackerDoc.isPending}
              >
                Huỷ
              </Button>
              <Button type="submit" disabled={putTrackerDoc.isPending || !formCo.trim()}>
                {putTrackerDoc.isPending
                  ? 'Đang lưu…'
                  : isEditDialog
                    ? 'Lưu thay đổi'
                    : 'Lưu CV'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
