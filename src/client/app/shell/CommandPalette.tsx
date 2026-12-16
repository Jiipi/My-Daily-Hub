import { startTransition, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Command } from 'cmdk';
import {
  Bookmark,
  BookmarkPlus,
  CalendarPlus,
  CheckSquare,
  Clapperboard,
  Moon,
  Palette,
  PiggyBank,
  Search,
  Share2,
  Sun,
  Timer
} from 'lucide-react';
import { NAV_ITEMS } from '@/app/nav-config';
import { useFocusTimer } from '@/app/providers/FocusTimerProvider';
import { ACCENT_PRESETS, useTheme } from '@/app/providers/ThemeProvider';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { SAVED_MOVIE_KEYS } from '@/features/movies/queries';
import { SAVED_LINK_KEYS } from '@/features/saved/queries';
import { SOCIAL_KEYS } from '@/features/socials/queries';
import { api } from '@/lib/api';
import { normalizeVietnameseSearch } from '@/lib/platform';
import { useTodayVn } from '@/lib/use-today-vn';
import type { PlannerTask } from '../../../shared/types';
import type { QuickCaptureTab } from './QuickCaptureSheet';

function accentInsensitiveFilter(value: string, search: string, keywords?: string[]): number {
  const normSearch = normalizeVietnameseSearch(search);
  if (!normSearch) return 1;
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
  onOpenQuickCapture: (tab?: QuickCaptureTab) => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  onOpenQuickCapture
}: CommandPaletteProps) {
  const navigate = useNavigate();
  const todayVn = useTodayVn();
  const { resolvedTheme, toggleTheme, accent, setAccent } = useTheme();
  const { startFocus } = useFocusTimer();
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (!open) setSearch('');
  }, [open]);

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

  const run = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };

  const go = (to: string) => {
    run(() => {
      startTransition(() => {
        navigate(to);
      });
    });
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
              placeholder="Đi tới trang, tìm việc, phim, link, kênh…"
              className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted outline-none"
            />
            <kbd className="font-mono text-[10px] text-ink-muted bg-surface-2 border border-border rounded px-1.5 py-0.5 shrink-0">
              Esc
            </kbd>
          </div>

          <Command.List className="max-h-[380px] overflow-y-auto p-2 space-y-2">
            <Command.Empty className="py-8 text-center text-sm text-ink-muted">
              Không tìm thấy kết quả.
            </Command.Empty>

            <Command.Group heading="Tạo nhanh & Tập trung">
              <Command.Item
                value="tao viec moi them task"
                onSelect={() => run(() => onOpenQuickCapture('task'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <CheckSquare className="size-4 text-accent" />
                <span className="flex-1">Tạo việc mới</span>
                <kbd className="font-mono text-[11px] text-ink-muted">N</kbd>
              </Command.Item>
              <Command.Item
                value="tao su kien moi lich event"
                onSelect={() => run(() => onOpenQuickCapture('event'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <CalendarPlus className="size-4 text-accent" />
                <span className="flex-1">Tạo sự kiện lịch</span>
              </Command.Item>
              <Command.Item
                value="bat dau tap trung pomodoro 25 phut focus timer"
                onSelect={() => run(() => startFocus({ label: 'Phiên tập trung 25 phút', minutes: 25 }))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <Timer className="size-4 text-accent" />
                <span className="flex-1">Bắt đầu tập trung 25 phút</span>
              </Command.Item>
              <Command.Item
                value="cho mua kho lam nguoi them mon mua sam cooling"
                onSelect={() => run(() => onOpenQuickCapture('cooling'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <PiggyBank className="size-4 text-accent" />
                <span className="flex-1">Thêm món chờ mua</span>
              </Command.Item>
              <Command.Item
                value="luu link youtube facebook tiktok nhac video da luu bookmark"
                onSelect={() => run(() => onOpenQuickCapture('link'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <BookmarkPlus className="size-4 text-accent" />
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
                    className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                  >
                    <CheckSquare className="size-3.5 text-ink-muted shrink-0" />
                    <span className="flex-1 truncate">{t.title}</span>
                    <span className="text-[10px] font-mono text-ink-muted">Việc</span>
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
                    <span className="text-[10px] font-mono text-ink-muted">Phim</span>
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
                    <span className="text-[10px] font-mono text-ink-muted">Đã lưu</span>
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
                    <span className="text-[10px] font-mono text-ink-muted uppercase">{s.platform}</span>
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
                    className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                  >
                    <Icon className="size-4 text-ink-muted" />
                    <span className="flex-1">{item.label}</span>
                    {item.shortcut && (
                      <kbd className="font-mono text-[11px] text-ink-muted">{item.shortcut}</kbd>
                    )}
                  </Command.Item>
                );
              })}
            </Command.Group>

            <Command.Group heading="Giao diện & Màu điểm nhấn">
              <Command.Item
                value="doi theme sang toi light dark"
                onSelect={() => run(toggleTheme)}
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
                  onSelect={() => run(() => setAccent(preset.key))}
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
                    <span className="font-mono text-[10px] text-accent">Đang dùng</span>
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
