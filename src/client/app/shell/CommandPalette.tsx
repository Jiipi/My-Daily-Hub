import { startTransition, useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Command } from 'cmdk';
import {
  Bookmark,
  BookmarkPlus,
  CalendarPlus,
  Check,
  CheckSquare,
  Clapperboard,
  History,
  Link2,
  Moon,
  Palette,
  PiggyBank,
  Plus,
  Search,
  Share2,
  Shirt,
  Sparkles,
  Sun,
  Timer,
  Video
} from 'lucide-react';
import { toast } from 'sonner';
import { NAV_ITEMS } from '@/app/nav-config';
import {
  getTopCommandHabits,
  prefetchRouteIntent,
  recordCommandHabit
} from '@/app/route-prefetch';
import { useFocusTimer } from '@/app/providers/FocusTimerProvider';
import { ACCENT_PRESETS, useTheme } from '@/app/providers/ThemeProvider';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { SAVED_MOVIE_KEYS } from '@/features/movies/queries';
import { SAVED_LINK_KEYS } from '@/features/saved/queries';
import { SOCIAL_KEYS } from '@/features/socials/queries';
import { api } from '@/lib/api';
import { normalizeVietnameseSearch } from '@/lib/platform';
import { useTodayVn } from '@/lib/use-today-vn';
import { formatDdMmVn } from '../../../shared/date-vn';
import { extractFirstUrl, parseSocialLink } from '../../../shared/link-parse';
import { formatTaskPriorityLabel, parseVietnameseQuickAdd } from '../../../shared/nl-parse';
import type { PlannerTask } from '../../../shared/types';
import type { QuickCapturePrefill, QuickCaptureTab } from './QuickCaptureSheet';

function accentInsensitiveFilter(value: string, search: string, keywords?: string[]): number {
  const normSearch = normalizeVietnameseSearch(search);
  if (!normSearch) return 1;

  // Luôn giữ các mục hành động tức thì Omnibar hiển thị, nhưng nhường thứ hạng #1 cho tên trang khớp chính xác
  if (value.startsWith('__omnibar_url_')) {
    return 0.99;
  }
  if (value.startsWith('__omnibar_nl_strong_')) {
    return 0.97;
  }
  if (value.startsWith('__omnibar_nl_plain_')) {
    return 0.32;
  }

  const normValue = normalizeVietnameseSearch(value);
  if (normValue === normSearch) return 1;
  if (normValue.startsWith(normSearch)) return 0.95;
  if (normValue.includes(normSearch)) return 0.85;
  const normKeywords = normalizeVietnameseSearch((keywords ?? []).join(' '));
  if (normKeywords.includes(normSearch)) return 0.6;
  const haystack = `${normValue} ${normKeywords}`.trim();
  const tokens = normSearch.split(/\s+/).filter(Boolean);
  if (tokens.length > 0 && tokens.every((t) => haystack.includes(t))) {
    return tokens.every((t) => normValue.includes(t)) ? 0.75 : 0.45;
  }
  return 0;
}

function resolveTaskTab(task: PlannerTask, todayVn: string): 'today' | 'inbox' | 'upcoming' {
  if (!task.dueDateVn && !task.projectId && !task.scheduledStart) return 'inbox';
  const effectiveDate = task.dueDateVn ?? (task.scheduledStart ? task.scheduledStart.slice(0, 10) : null);
  if (effectiveDate && effectiveDate > todayVn) return 'upcoming';
  return 'today';
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenQuickCapture: (tab?: QuickCaptureTab, prefill?: QuickCapturePrefill) => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  onOpenQuickCapture
}: CommandPaletteProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const todayVn = useTodayVn();
  const { resolvedTheme, toggleTheme, accent, setAccent } = useTheme();
  const { startFocus } = useFocusTimer();
  const [search, setSearch] = useState('');
  const [executing, setExecuting] = useState(false);

  useEffect(() => {
    if (!open) {
      setSearch('');
      setExecuting(false);
    }
  }, [open]);

  const recentHabits = useMemo(
    () => (open ? getTopCommandHabits(5, location.pathname) : []),
    [open, location.pathname]
  );

  const tasksQuery = useQuery({
    queryKey: ['tasks', {}],
    queryFn: () => api.getTasks({}),
    enabled: open,
    staleTime: 30_000
  });
  const moviesQuery = useQuery({
    queryKey: SAVED_MOVIE_KEYS.all,
    queryFn: () => api.getSavedMovies(),
    enabled: open,
    staleTime: 30_000
  });
  const linksQuery = useQuery({
    queryKey: SAVED_LINK_KEYS.all,
    queryFn: () => api.getSavedLinks(),
    enabled: open,
    staleTime: 30_000
  });
  const socialsQuery = useQuery({
    queryKey: SOCIAL_KEYS.overview(),
    queryFn: () => api.getSocialsOverview(),
    enabled: open,
    staleTime: 60_000
  });

  const detectedUrl = useMemo(() => extractFirstUrl(search), [search]);
  const detectedSocial = useMemo(
    () => (detectedUrl ? parseSocialLink(detectedUrl) : null),
    [detectedUrl]
  );

  const nlPreview = useMemo(() => {
    const trimmed = search.trim();
    if (trimmed.length < 2 || detectedUrl) return null;
    const parsed = parseVietnameseQuickAdd(trimmed, todayVn);
    if (!parsed.title) return null;
    const hasStrongSignal = Boolean(
      parsed.hasExplicitTime || parsed.dueDateVn || parsed.priority > 0
    );
    return { parsed, hasStrongSignal };
  }, [search, todayVn, detectedUrl]);

  const liveData = useMemo(() => {
    const isSearching = search.trim().length > 0;
    const allTodoTasks = (tasksQuery.data?.tasks ?? []).filter((t) => t.status === 'todo');
    const allMovies = moviesQuery.data?.movies ?? [];
    const allLinks = linksQuery.data?.links ?? [];
    const allSocials = socialsQuery.data?.accounts ?? [];

    return {
      tasks: isSearching ? allTodoTasks.slice(0, 40) : allTodoTasks.slice(0, 4),
      movies: isSearching ? allMovies.slice(0, 40) : allMovies.slice(0, 3),
      links: isSearching ? allLinks.slice(0, 40) : allLinks.slice(0, 3),
      socials: isSearching ? allSocials.slice(0, 20) : allSocials.slice(0, 4)
    };
  }, [
    search,
    tasksQuery.data?.tasks,
    moviesQuery.data?.movies,
    linksQuery.data?.links,
    socialsQuery.data?.accounts
  ]);

  const runAction = (actionKey: string, fn: () => void) => {
    recordCommandHabit('action', actionKey);
    onOpenChange(false);
    fn();
  };

  const go = (to: string) => {
    recordCommandHabit('route', to);
    onOpenChange(false);
    startTransition(() => {
      navigate(to);
    });
  };

  const handleInstantCreateTask = async () => {
    if (!nlPreview || executing) return;
    setExecuting(true);
    try {
      const { parsed } = nlPreview;
      await api.createTask({
        title: parsed.title,
        dueDateVn: parsed.dueDateVn ?? todayVn,
        scheduledStart: parsed.scheduledStart,
        scheduledEnd: parsed.scheduledEnd,
        priority: parsed.priority
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['calendar'] }),
        queryClient.invalidateQueries({ queryKey: ['briefing'] })
      ]);
      toast.success(`Đã tạo nhanh việc: "${parsed.title}"`);
      recordCommandHabit('action', 'quick:task');
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tạo việc nhanh');
    } finally {
      setExecuting(false);
    }
  };

  const handleInstantCreateEvent = async () => {
    if (!nlPreview?.parsed.scheduledStart || !nlPreview.parsed.scheduledEnd || executing) return;
    setExecuting(true);
    try {
      const { parsed } = nlPreview;
      await api.createEvent({
        title: parsed.title,
        startAt: parsed.scheduledStart!,
        endAt: parsed.scheduledEnd!,
        allDay: false,
        color: 'cobalt',
        locationMode: 'indoor',
        formality: 'casual',
        category: 'general'
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['calendar'] }),
        queryClient.invalidateQueries({ queryKey: ['briefing'] })
      ]);
      toast.success(`Đã thêm sự kiện: "${parsed.title}"`);
      recordCommandHabit('action', 'quick:event');
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể tạo sự kiện lịch');
    } finally {
      setExecuting(false);
    }
  };

  const handleInstantSaveUrl = async () => {
    if (!detectedUrl || executing) return;
    setExecuting(true);
    try {
      await api.createSavedLink({ url: detectedUrl });
      await queryClient.invalidateQueries({ queryKey: SAVED_LINK_KEYS.all });
      toast.success('Đã lưu đường dẫn vào Đã lưu');
      recordCommandHabit('action', 'quick:link');
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Không thể lưu đường dẫn');
    } finally {
      setExecuting(false);
    }
  };

  const handleQuickCompleteTask = async (task: PlannerTask) => {
    try {
      await api.updateTask(task.id, { status: 'done' });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['tasks'] }),
        queryClient.invalidateQueries({ queryKey: ['mits'] }),
        queryClient.invalidateQueries({ queryKey: ['briefing'] }),
        queryClient.invalidateQueries({ queryKey: ['calendar'] })
      ]);
      toast.success(`Đã xong "${task.title}"`);
    } catch {
      toast.error('Không thể hoàn thành việc này.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="p-0 overflow-hidden sm:max-w-lg border border-border bg-surface shadow-[var(--shadow-md)] rounded-[var(--radius-xl)]"
      >
        <DialogTitle className="sr-only">Bảng lệnh nhanh Nhịp</DialogTitle>
        <Command label="Bảng lệnh nhanh" filter={accentInsensitiveFilter} className="flex flex-col">
          <div className="flex items-center gap-2 border-b border-border px-3.5 h-12">
            <Search className="size-4 text-ink-muted shrink-0" />
            <Command.Input
              value={search}
              onValueChange={setSearch}
              placeholder="Đi tới trang, gõ việc nhanh (mai 9h…), dán link…"
              className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted outline-none"
            />
            <kbd className="font-mono text-xs text-ink-muted bg-surface-2 border border-border rounded px-1.5 py-0.5 shrink-0">
              Esc
            </kbd>
          </div>

          <Command.List className="max-h-[400px] overflow-y-auto p-2 space-y-2">
            <Command.Empty className="py-8 text-center text-sm text-ink-muted">
              Không tìm thấy kết quả.
            </Command.Empty>

            {/* Smart URL Omnibar Router */}
            {detectedUrl && (
              <Command.Group heading="Xử lý nhanh đường dẫn">
                <Command.Item
                  value="__omnibar_url_save__"
                  onSelect={() => void handleInstantSaveUrl()}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                >
                  <BookmarkPlus className="size-4 text-accent shrink-0" />
                  <div className="min-w-0 flex-1">
                    <span className="block font-medium truncate">
                      Lưu ngay vào Đã lưu
                      {detectedSocial && detectedSocial.platform !== 'other'
                        ? ` (${detectedSocial.platform})`
                        : ''}
                    </span>
                    <span className="block text-xs text-ink-muted truncate font-mono">
                      {detectedUrl}
                    </span>
                  </div>
                </Command.Item>

                <Command.Item
                  value="__omnibar_url_cooling__"
                  onSelect={() =>
                    runAction('quick:cooling', () =>
                      onOpenQuickCapture('cooling', { url: detectedUrl })
                    )
                  }
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                >
                  <PiggyBank className="size-4 text-accent shrink-0" />
                  <span className="flex-1 truncate">Đưa vào Kho chờ mua (hạ nhiệt 30 ngày)</span>
                </Command.Item>

                <Command.Item
                  value="__omnibar_url_wardrobe__"
                  onSelect={() => go(`/wardrobe?importUrl=${encodeURIComponent(detectedUrl)}`)}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                >
                  <Shirt className="size-4 text-accent shrink-0" />
                  <span className="flex-1 truncate">Tách món đồ vào Tủ đồ</span>
                </Command.Item>

                {detectedSocial?.platform === 'youtube' && (
                  <Command.Item
                    value="__omnibar_url_youtube__"
                    onSelect={() =>
                      go(`/content?tab=youtube&analyzeUrl=${encodeURIComponent(detectedUrl)}`)
                    }
                    className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                  >
                    <Video className="size-4 text-accent shrink-0" />
                    <span className="flex-1 truncate">Phân tích Hook Video tại Nội dung</span>
                  </Command.Item>
                )}
              </Command.Group>
            )}

            {/* Instant Natural-Language Task & Event Execution (only at top when explicit date/time/priority signal is present) */}
            {nlPreview && nlPreview.hasStrongSignal && (
              <Command.Group heading="Thực thi tức thì">
                <Command.Item
                  value="__omnibar_nl_strong_task__"
                  onSelect={() => void handleInstantCreateTask()}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                >
                  <Plus className="size-4 text-accent shrink-0" />
                  <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                    <span className="font-medium truncate">
                      Tạo việc ngay: &ldquo;{nlPreview.parsed.title}&rdquo;
                    </span>
                    <Badge variant="outline" className="text-xs font-mono tabular-nums h-5 px-1.5">
                      {formatDdMmVn(nlPreview.parsed.dueDateVn ?? todayVn)}
                    </Badge>
                    {nlPreview.parsed.scheduledStart && nlPreview.parsed.scheduledEnd && (
                      <Badge
                        variant="outline"
                        className="text-xs font-mono tabular-nums text-accent h-5 px-1.5"
                      >
                        {nlPreview.parsed.scheduledStart.slice(11, 16)}–
                        {nlPreview.parsed.scheduledEnd.slice(11, 16)}
                      </Badge>
                    )}
                    {nlPreview.parsed.priority > 0 && (
                      <Badge variant="secondary" className="text-xs h-5 px-1.5">
                        {formatTaskPriorityLabel(nlPreview.parsed.priority)}
                      </Badge>
                    )}
                  </div>
                </Command.Item>

                {nlPreview.parsed.scheduledStart && nlPreview.parsed.scheduledEnd && (
                  <Command.Item
                    value="__omnibar_nl_strong_event__"
                    onSelect={() => void handleInstantCreateEvent()}
                    className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                  >
                    <CalendarPlus className="size-4 text-accent shrink-0" />
                    <span className="flex-1 truncate">
                      Tạo sự kiện lịch: &ldquo;{nlPreview.parsed.title}&rdquo; (
                      {nlPreview.parsed.scheduledStart.slice(11, 16)}–
                      {nlPreview.parsed.scheduledEnd.slice(11, 16)})
                    </span>
                  </Command.Item>
                )}
              </Command.Group>
            )}

            {!search.trim() && recentHabits.length > 0 && (
              <Command.Group heading="Gần đây cho bạn">
                {recentHabits.map((habit) => {
                  if (habit.kind === 'route') {
                    const navItem = NAV_ITEMS.find((i) => i.path === habit.target);
                    if (!navItem) return null;
                    const Icon = navItem.icon;
                    return (
                      <Command.Item
                        key={`rec-${habit.id}`}
                        value={`gan day ${navItem.label} ${navItem.path}`}
                        onSelect={() => go(navItem.path)}
                        onPointerEnter={() => prefetchRouteIntent(navItem.path, queryClient, true)}
                        className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                      >
                        <Icon className="size-4 text-accent shrink-0" />
                        <span className="flex-1 truncate">{navItem.label}</span>
                        <span className="inline-flex items-center gap-1 text-xs font-mono text-ink-muted">
                          <History className="size-3" aria-hidden="true" />
                          <span>Gần đây</span>
                        </span>
                      </Command.Item>
                    );
                  }

                  const actionMeta: Record<
                    string,
                    { label: string; icon: typeof CheckSquare; exec: () => void }
                  > = {
                    'quick:task': {
                      label: 'Tạo việc mới',
                      icon: CheckSquare,
                      exec: () => onOpenQuickCapture('task')
                    },
                    'quick:event': {
                      label: 'Tạo sự kiện lịch',
                      icon: CalendarPlus,
                      exec: () => onOpenQuickCapture('event')
                    },
                    'focus:25': {
                      label: 'Bắt đầu Zen Focus 25 phút',
                      icon: Timer,
                      exec: () =>
                        startFocus({
                          label: 'Phiên tập trung 25 phút',
                          minutes: 25,
                          openZen: true
                        })
                    },
                    'quick:cooling': {
                      label: 'Thêm món chờ mua',
                      icon: PiggyBank,
                      exec: () => onOpenQuickCapture('cooling')
                    },
                    'quick:link': {
                      label: 'Lưu link',
                      icon: BookmarkPlus,
                      exec: () => onOpenQuickCapture('link')
                    }
                  };
                  const meta = actionMeta[habit.target];
                  if (!meta) return null;
                  const ActionIcon = meta.icon;
                  return (
                    <Command.Item
                      key={`rec-${habit.id}`}
                      value={`gan day ${meta.label} ${habit.target}`}
                      onSelect={() => runAction(habit.target, meta.exec)}
                      className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                    >
                      <ActionIcon className="size-4 text-accent shrink-0" />
                      <span className="flex-1 truncate">{meta.label}</span>
                      <span className="inline-flex items-center gap-1 text-xs font-mono text-ink-muted">
                        <History className="size-3" aria-hidden="true" />
                        <span>Thường dùng</span>
                      </span>
                    </Command.Item>
                  );
                })}
              </Command.Group>
            )}

            <Command.Group heading="Tạo nhanh & Tập trung">
              <Command.Item
                value="tao viec moi them task"
                onSelect={() => runAction('quick:task', () => onOpenQuickCapture('task'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <CheckSquare className="size-4 text-accent" />
                <span className="flex-1">Tạo việc mới</span>
                <kbd className="font-mono text-xs text-ink-muted">N</kbd>
              </Command.Item>
              <Command.Item
                value="tao su kien moi lich event"
                onSelect={() => runAction('quick:event', () => onOpenQuickCapture('event'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <CalendarPlus className="size-4 text-accent" />
                <span className="flex-1">Tạo sự kiện lịch</span>
              </Command.Item>
              <Command.Item
                value="bat dau tap trung zen pomodoro 25 phut focus timer"
                onSelect={() =>
                  runAction('focus:25', () =>
                    startFocus({
                      label: 'Phiên tập trung 25 phút',
                      minutes: 25,
                      openZen: true
                    })
                  )
                }
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <Sparkles className="size-4 text-accent" />
                <span className="flex-1">Bắt đầu Zen Focus 25 phút</span>
              </Command.Item>
              <Command.Item
                value="cho mua kho lam nguoi them mon mua sam cooling"
                onSelect={() => runAction('quick:cooling', () => onOpenQuickCapture('cooling'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <PiggyBank className="size-4 text-accent" />
                <span className="flex-1">Thêm món chờ mua</span>
              </Command.Item>
              <Command.Item
                value="luu link youtube facebook tiktok nhac video da luu bookmark"
                onSelect={() => runAction('quick:link', () => onOpenQuickCapture('link'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <Link2 className="size-4 text-accent" />
                <span className="flex-1">Lưu link</span>
              </Command.Item>
            </Command.Group>

            {(liveData.tasks.length > 0 ||
              liveData.movies.length > 0 ||
              liveData.links.length > 0 ||
              liveData.socials.length > 0) && (
              <Command.Group heading={search.trim() ? 'Kết quả dữ liệu' : 'Dữ liệu gần đây'}>
                {liveData.tasks.map((t) => (
                  <Command.Item
                    key={`t-${t.id}`}
                    value={`${t.title} ${t.id}`}
                    keywords={['viec', 'task', t.notes]}
                    onSelect={() => {
                      const targetTab = resolveTaskTab(t, todayVn);
                      go(`/tasks?tab=${targetTab}&q=${encodeURIComponent(t.title)}`);
                    }}
                    className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                  >
                    <CheckSquare className="size-3.5 text-ink-muted shrink-0" />
                    <span className="flex-1 truncate">{t.title}</span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenChange(false);
                          startFocus({ label: t.title, minutes: 25, targetId: t.id, openZen: true });
                        }}
                        aria-label={`Tập trung 25 phút cho ${t.title}`}
                        title="Vào Zen Focus 25p"
                        className="size-6 rounded bg-surface-2 hover:bg-accent-soft text-ink-secondary hover:text-accent inline-flex items-center justify-center cursor-pointer"
                      >
                        <Timer className="size-3" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleQuickCompleteTask(t);
                        }}
                        aria-label={`Đánh dấu xong ${t.title}`}
                        title="Đánh dấu hoàn thành"
                        className="size-6 rounded bg-surface-2 hover:bg-status-success-soft text-ink-secondary hover:text-status-success-fg inline-flex items-center justify-center cursor-pointer"
                      >
                        <Check className="size-3" aria-hidden="true" />
                      </button>
                    </div>
                  </Command.Item>
                ))}
                {liveData.movies.map((m) => (
                  <Command.Item
                    key={`m-${m.id}`}
                    value={`${m.title} ${m.id}`}
                    keywords={[m.originalTitle ?? '', m.network, 'phim']}
                    onSelect={() => go(`/movies?highlight=${encodeURIComponent(m.id)}`)}
                    className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                  >
                    <Clapperboard className="size-3.5 text-ink-muted shrink-0" />
                    <span className="flex-1 truncate">{m.title}</span>
                    <span className="text-xs font-mono text-ink-muted">Phim</span>
                  </Command.Item>
                ))}
                {liveData.links.map((l) => (
                  <Command.Item
                    key={`l-${l.id}`}
                    value={`${l.title} ${l.id}`}
                    keywords={[l.platform, l.authorName ?? '', l.note ?? '', 'link']}
                    onSelect={() => go(`/saved?highlight=${encodeURIComponent(l.id)}`)}
                    className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                  >
                    <Bookmark className="size-3.5 text-ink-muted shrink-0" />
                    <span className="flex-1 truncate">{l.title}</span>
                    <span className="text-xs font-mono text-ink-muted">Đã lưu</span>
                  </Command.Item>
                ))}
                {liveData.socials.map((s) => (
                  <Command.Item
                    key={`soc-${s.id}`}
                    value={`${s.displayName} ${s.handle} ${s.id}`}
                    keywords={[s.platform, 'mang xa hoi', 'social', 'kenh']}
                    onSelect={() => go(`/socials?account=${encodeURIComponent(s.id)}`)}
                    className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                  >
                    <Share2 className="size-3.5 text-ink-muted shrink-0" />
                    <span className="flex-1 truncate">{s.displayName}</span>
                    <span className="text-xs font-mono text-ink-muted uppercase">{s.platform}</span>
                  </Command.Item>
                ))}
              </Command.Group>
            )}

            <Command.Group heading="Trang">
              {NAV_ITEMS.filter((i) => !i.hiddenInNav).map((item) => {
                const Icon = item.icon;
                return (
                  <Command.Item
                    key={item.id}
                    value={item.label}
                    keywords={[item.path, item.description]}
                    onSelect={() => go(item.path)}
                    onPointerEnter={() => prefetchRouteIntent(item.path, queryClient, true)}
                    className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                  >
                    <Icon className="size-4 text-ink-muted" />
                    <span className="flex-1">{item.label}</span>
                    {item.shortcut && (
                      <kbd className="font-mono text-xs text-ink-muted">{item.shortcut}</kbd>
                    )}
                  </Command.Item>
                );
              })}
            </Command.Group>

            {/* Plain-text instant task fallback — rendered AFTER Trang so exact route matches always win Enter */}
            {nlPreview && !nlPreview.hasStrongSignal && (
              <Command.Group heading="Tạo nhanh từ Omnibar">
                <Command.Item
                  value="__omnibar_nl_plain_task__"
                  onSelect={() => void handleInstantCreateTask()}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                >
                  <Plus className="size-4 text-accent shrink-0" />
                  <div className="min-w-0 flex-1 flex flex-wrap items-center gap-1.5">
                    <span className="font-medium truncate">
                      Tạo việc ngay: &ldquo;{nlPreview.parsed.title}&rdquo;
                    </span>
                    <Badge variant="outline" className="text-xs font-mono tabular-nums h-5 px-1.5">
                      {formatDdMmVn(nlPreview.parsed.dueDateVn ?? todayVn)}
                    </Badge>
                  </div>
                </Command.Item>
              </Command.Group>
            )}

            <Command.Group heading="Giao diện & Màu điểm nhấn">
              <Command.Item
                value="doi theme sang toi light dark"
                onSelect={() => runAction('theme:toggle', toggleTheme)}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                {resolvedTheme === 'dark' ? (
                  <Sun className="size-4 text-ink-muted" />
                ) : (
                  <Moon className="size-4 text-ink-muted" />
                )}
                <span>
                  {resolvedTheme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối'}
                </span>
              </Command.Item>
              {ACCENT_PRESETS.map((preset) => (
                <Command.Item
                  key={preset.key}
                  value={`mau diem nhan ${preset.label} ${preset.key}`}
                  onSelect={() => runAction(`accent:${preset.key}`, () => setAccent(preset.key))}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                >
                  <Palette className="size-3.5 text-ink-muted shrink-0" />
                  <span
                    className="size-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: resolvedTheme === 'dark' ? preset.swatchDark : preset.swatch }}
                    aria-hidden="true"
                  />
                  <span className="flex-1">Màu {preset.label}</span>
                  {accent === preset.key && (
                    <span className="font-mono text-xs text-accent">Đang dùng</span>
                  )}
                </Command.Item>
              ))}
            </Command.Group>
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
