import { startTransition, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { LogOut, Menu, Moon, Sun } from 'lucide-react';
import { MOBILE_PRIMARY_NAV_IDS, NAV_GROUPS, NAV_ITEMS } from '@/app/nav-config';
import { useAuth } from '@/app/providers/AuthProvider';
import { ACCENT_PRESETS, useTheme } from '@/app/providers/ThemeProvider';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import type { PlannerTask, TodayBriefingResponse } from '../../../shared/types';

export function MobileTabBar() {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const todayVn = useTodayVn();
  const { resolvedTheme, toggleTheme, accent, setAccent } = useTheme();
  const { authenticated, user, logout } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);

  const primaryItems = MOBILE_PRIMARY_NAV_IDS.map(
    (id) => NAV_ITEMS.find((item) => item.id === id)!
  );
  const secondaryItems = NAV_ITEMS.filter(
    (item) => !item.hiddenInNav && !(MOBILE_PRIMARY_NAV_IDS as readonly string[]).includes(item.id)
  );
  const secondaryGroups = NAV_GROUPS.map((group) => ({
    ...group,
    items: secondaryItems.filter((item) => item.group === group.id)
  })).filter((g) => g.items.length > 0);

  const isSecondaryActive = secondaryItems.some((item) =>
    location.pathname.startsWith(item.path)
  );

  // Passive live badges from cached TanStack queries
  const badges = useMemo(() => {
    const out: Record<string, { count?: number; dotTone?: 'success' | 'warning' | 'danger' }> = {};
    const taskCache = queryClient.getQueriesData<{ tasks: PlannerTask[] }>({ queryKey: ['tasks'] });
    const allTasks = taskCache.find(([, d]) => Array.isArray(d?.tasks))?.[1]?.tasks ?? [];
    const overdueCount = allTasks.filter(
      (t) =>
        t.status === 'todo' &&
        ((t.dueDateVn && t.dueDateVn < todayVn) ||
          (t.scheduledStart && t.scheduledStart.slice(0, 10) < todayVn))
    ).length;
    if (overdueCount > 0) out.tasks = { count: overdueCount, dotTone: 'danger' };

    const briefing = queryClient.getQueryData<TodayBriefingResponse>(['briefing', 'today', todayVn]);
    if (briefing?.conditionalCards?.length) {
      if (briefing.conditionalCards.some((c) => c.type === 'game_deal')) {
        out.wealth = { dotTone: 'success' };
      } else if (
        briefing.conditionalCards.some(
          (c) => c.type === 'cooling_expired' || c.type === 'maintenance_due'
        )
      ) {
        out.wealth = { dotTone: 'warning' };
      }
    }
    return out;
  }, [queryClient, todayVn, location.pathname]);

  const hasSecondaryAlert = Boolean(badges.wealth);

  const go = (path: string) => {
    setMoreOpen(false);
    if (location.pathname === path) return;
    startTransition(() => {
      navigate(path);
    });
  };

  return (
    <>
      {/* Floating Glass Bottom Dock */}
      <nav
        aria-label="Thanh điều hướng di động"
        className="md:hidden fixed inset-x-3 bottom-[max(0.65rem,env(safe-area-inset-bottom))] z-30 rounded-[22px] glass-panel px-1.5 py-1.5"
      >
        <div className="grid grid-cols-5 gap-1">
          {primaryItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.path === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.path);
            const badge = badges[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.path)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex flex-col items-center justify-center gap-0.5 min-h-12 rounded-2xl text-[11px] font-medium transition-all cursor-pointer',
                  active
                    ? 'bg-accent-soft text-accent-soft-fg font-semibold shadow-xs'
                    : 'text-ink-muted hover:text-ink'
                )}
              >
                <span className="relative inline-flex">
                  <Icon className="size-4.5" />
                  {badge?.count && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-1 -right-2 min-w-3.5 h-3.5 px-1 rounded-full bg-status-danger text-white font-mono text-[9px] font-bold inline-flex items-center justify-center leading-none"
                    >
                      {badge.count > 9 ? '9+' : badge.count}
                    </span>
                  )}
                </span>
                <span className="truncate max-w-full px-0.5">{item.shortLabel}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-expanded={moreOpen}
            className={cn(
              'relative flex flex-col items-center justify-center gap-0.5 min-h-12 rounded-2xl text-[11px] font-medium transition-all cursor-pointer',
              isSecondaryActive
                ? 'bg-accent-soft text-accent-soft-fg font-semibold shadow-xs'
                : 'text-ink-muted hover:text-ink'
            )}
          >
            <span className="relative inline-flex">
              <Menu className="size-4.5" />
              {hasSecondaryAlert && (
                <span
                  aria-hidden="true"
                  className="absolute -top-0.5 -right-1 size-2 rounded-full bg-status-success ring-2 ring-surface"
                />
              )}
            </span>
            <span>Khác</span>
          </button>
        </div>
      </nav>

      {/* Rich Bento More Sheet */}
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent
          side="bottom"
          className="rounded-t-[26px] max-h-[84dvh] overflow-y-auto pb-8 bg-surface/96 dark:bg-surface/94 backdrop-blur-xl"
        >
          <SheetHeader className="text-left pb-1">
            <SheetTitle className="font-display text-xl">Không gian Nhịp</SheetTitle>
          </SheetHeader>

          <div className="px-4 space-y-5">
            {authenticated && user && (
              <button
                type="button"
                onClick={() => go('/settings#account')}
                className="w-full rounded-2xl border border-border/80 bg-surface/85 hover:bg-surface-2 p-3 flex items-center gap-3 text-left cursor-pointer transition-colors"
              >
                {user.avatarUrl && !avatarBroken ? (
                  <img
                    src={user.avatarUrl}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={() => setAvatarBroken(true)}
                    className="size-10 rounded-full object-cover border border-border shrink-0"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="size-10 rounded-full bg-accent text-accent-fg font-display text-sm font-bold inline-flex items-center justify-center shrink-0"
                  >
                    {(user.displayName || user.email || 'N').trim().slice(0, 1).toUpperCase()}
                  </span>
                )}
                <div className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-ink truncate">
                    {user.displayName}
                  </span>
                  <span className="block text-xs text-ink-muted truncate">{user.email}</span>
                </div>
                <span className="text-[11px] font-medium text-accent shrink-0">Tài khoản</span>
              </button>
            )}

            {/* Quick Theme & Accent Dock */}
            <div className="rounded-2xl border border-border/80 bg-surface-2/60 p-3 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-ink-muted uppercase tracking-wider">
                  Màu
                </span>
                <div className="flex items-center gap-2">
                  {ACCENT_PRESETS.map((preset) => {
                    const selected = accent === preset.key;
                    const swatchColor =
                      resolvedTheme === 'dark' ? preset.swatchDark : preset.swatch;
                    return (
                      <button
                        key={preset.key}
                        type="button"
                        onClick={() => setAccent(preset.key)}
                        aria-label={`Đổi màu ${preset.label}`}
                        aria-pressed={selected}
                        className={cn(
                          'size-6 rounded-full transition-transform cursor-pointer',
                          selected
                            ? 'scale-110 ring-2 ring-offset-2 ring-offset-surface ring-ink/70'
                            : 'opacity-85'
                        )}
                        style={{ backgroundColor: swatchColor }}
                      />
                    );
                  })}
                </div>
              </div>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={resolvedTheme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
                className="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-xl border border-border bg-surface text-xs font-medium text-ink cursor-pointer"
              >
                {resolvedTheme === 'dark' ? (
                  <Sun className="size-4 text-status-warning" />
                ) : (
                  <Moon className="size-4 text-accent" />
                )}
                <span>{resolvedTheme === 'dark' ? 'Sáng' : 'Tối'}</span>
              </button>
            </div>

            {secondaryGroups.map((group) => (
              <div key={group.id} className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted px-0.5">
                  {group.label}
                </p>
                <div className="grid grid-cols-2 gap-2.5">
                  {group.items.map((item) => {
                    const Icon = item.icon;
                    const active = location.pathname.startsWith(item.path);
                    const badge = badges[item.id];
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => go(item.path)}
                        className={cn(
                          'relative flex items-start gap-2.5 rounded-2xl border p-3 text-left min-h-[60px] transition-all cursor-pointer',
                          active
                            ? 'border-accent/55 bg-accent-soft text-accent-soft-fg shadow-xs'
                            : 'border-border/85 bg-surface/85 text-ink hover:bg-surface-2'
                        )}
                      >
                        <span
                          className={cn(
                            'size-8 rounded-xl inline-flex items-center justify-center shrink-0',
                            active
                              ? 'bg-accent text-accent-fg'
                              : 'bg-surface-2 text-ink-secondary'
                          )}
                        >
                          <Icon className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold truncate">{item.label}</span>
                            {badge?.dotTone && (
                              <span
                                aria-hidden="true"
                                className={cn(
                                  'size-2 rounded-full shrink-0',
                                  badge.dotTone === 'success'
                                    ? 'bg-status-success'
                                    : 'bg-status-warning'
                                )}
                              />
                            )}
                          </span>
                          <span className="block text-[11px] text-ink-muted line-clamp-1 mt-0.5">
                            {item.description}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {authenticated && (
              <div className="pt-2 border-t border-border/80">
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    void logout();
                  }}
                  className="w-full min-h-11 rounded-2xl border border-status-danger/30 bg-status-danger-soft text-status-danger-fg text-sm font-medium inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <LogOut className="size-4" />
                  <span>Đăng xuất</span>
                </button>
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
