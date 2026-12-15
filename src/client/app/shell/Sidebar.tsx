import { startTransition, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Sun
} from 'lucide-react';
import { NAV_GROUPS, NAV_ITEMS, type NavGroupId, type NavItemConfig } from '@/app/nav-config';
import { useAuth } from '@/app/providers/AuthProvider';
import { ACCENT_PRESETS, useTheme } from '@/app/providers/ThemeProvider';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import type { PlannerTask, TodayBriefingResponse } from '../../../shared/types';

const LS_VAULT_COLLAPSED = 'nhip:sidebar-vault-collapsed';

interface SidebarProps {
  collapsed: boolean;
  translucent?: boolean;
  onToggleCollapse: () => void;
  onOpenCommand: () => void;
}

export function Sidebar({
  collapsed,
  translucent = false,
  onToggleCollapse
}: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const todayVn = useTodayVn();
  const { resolvedTheme, toggleTheme, accent, setAccent } = useTheme();
  const { authenticated, user, logout } = useAuth();
  const [avatarBroken, setAvatarBroken] = useState(false);

  const [vaultCollapsed, setVaultCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LS_VAULT_COLLAPSED) === '1';
    } catch {
      return false;
    }
  });

  const toggleVaultGroup = () => {
    setVaultCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(LS_VAULT_COLLAPSED, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  // Non-blocking passive badges from cached queries (no extra network fan-out)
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
    if (overdueCount > 0) {
      out.tasks = { count: overdueCount, dotTone: 'danger' };
    }

    const briefing = queryClient.getQueryData<TodayBriefingResponse>(['briefing', 'today', todayVn]);
    if (briefing?.conditionalCards?.length) {
      const hasDeal = briefing.conditionalCards.some((c) => c.type === 'game_deal');
      const hasWealthAlert = briefing.conditionalCards.some(
        (c) => c.type === 'cooling_expired' || c.type === 'maintenance_due'
      );
      if (hasDeal) out.wealth = { dotTone: 'success' };
      else if (hasWealthAlert) out.wealth = { dotTone: 'warning' };
    }
    return out;
  }, [queryClient, todayVn, location.pathname]);

  const handleNav = (path: string) => {
    if (location.pathname === path) return;
    startTransition(() => {
      navigate(path);
    });
  };

  const coreItems = NAV_ITEMS.filter((i) => i.group === 'core' && !i.hiddenInNav);
  const secondaryGroups = NAV_GROUPS.filter((g) => g.id !== 'core');

  const getDotClass = (tone?: 'success' | 'warning' | 'danger') =>
    tone === 'success'
      ? 'bg-status-success'
      : tone === 'danger'
        ? 'bg-status-danger'
        : 'bg-status-warning';

  const renderBentoCoreTile = (item: NavItemConfig) => {
    const Icon = item.icon;
    const isActive =
      item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path);
    const badge = badges[item.id];

    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleNav(item.path)}
        aria-current={isActive ? 'page' : undefined}
        title={item.shortcut ? `${item.label} (Phím ${item.shortcut})` : item.label}
        className={cn(
          'group relative flex flex-col justify-between gap-1.5 rounded-2xl border p-2 text-left transition-all duration-150 cursor-pointer min-h-[58px]',
          isActive
            ? 'border-accent/45 bg-gradient-to-br from-accent-soft via-accent-soft/70 to-surface/90 text-accent-soft-fg shadow-[0_6px_18px_-8px_var(--accent),inset_0_1px_0_oklch(1_0_0/0.6)] dark:shadow-[0_6px_18px_-8px_var(--accent),inset_0_1px_0_oklch(1_0_0/0.12)]'
            : 'border-border/75 bg-surface/65 dark:bg-surface-2/45 text-ink-secondary hover:bg-surface hover:border-border-strong hover:text-ink'
        )}
      >
        <div className="flex items-center justify-between gap-1">
          <span
            className={cn(
              'size-7 rounded-xl inline-flex items-center justify-center transition-colors',
              isActive
                ? 'bg-accent text-accent-fg shadow-[0_4px_10px_-3px_var(--accent)]'
                : 'bg-surface-2/90 text-ink-muted group-hover:text-ink'
            )}
          >
            <Icon className="size-3.5" aria-hidden="true" />
          </span>
          {badge?.count ? (
            <span className="font-mono text-[10px] tabular-nums px-1.5 py-0.5 rounded-full bg-status-danger-soft text-status-danger-fg font-semibold leading-none">
              {badge.count}
            </span>
          ) : item.shortcut ? (
            <kbd className="font-mono text-[10px] text-ink-muted/80 leading-none select-none">
              {item.shortcut}
            </kbd>
          ) : null}
        </div>
        <span className={cn('text-xs truncate', isActive ? 'font-semibold text-ink' : 'font-medium')}>
          {item.shortLabel}
        </span>
      </button>
    );
  };

  const renderRowItem = (item: NavItemConfig, iconOnly: boolean) => {
    const Icon = item.icon;
    const isActive =
      item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path);
    const badge = badges[item.id];
    const dotClass = getDotClass(badge?.dotTone);

    const btn = (
      <button
        key={item.id}
        type="button"
        onClick={() => handleNav(item.path)}
        aria-current={isActive ? 'page' : undefined}
        aria-label={iconOnly ? item.label : undefined}
        title={item.shortcut ? `${item.label} (${item.shortcut})` : item.label}
        className={cn(
          'group relative w-full flex items-center gap-2.5 rounded-xl px-2.5 h-8 text-[13px] font-medium transition-all duration-150 cursor-pointer',
          iconOnly && 'justify-center px-0 h-9',
          isActive
            ? 'bg-accent-soft/95 text-accent-soft-fg font-semibold shadow-[inset_0_1px_0_oklch(1_0_0/0.45)] ring-1 ring-accent/25 dark:shadow-[inset_0_1px_0_oklch(1_0_0/0.08)]'
            : 'text-ink-secondary hover:bg-surface-2/85 hover:text-ink'
        )}
      >
        <span className="relative inline-flex shrink-0">
          <span
            className={cn(
              'size-6 rounded-lg inline-flex items-center justify-center transition-colors',
              isActive
                ? 'bg-accent text-accent-fg'
                : 'text-ink-muted group-hover:text-ink'
            )}
          >
            <Icon className="size-3.5" aria-hidden="true" />
          </span>
          {iconOnly && badge && (
            <span
              aria-hidden="true"
              className={cn('absolute -top-0.5 -right-0.5 size-2 rounded-full ring-2 ring-surface', dotClass)}
            />
          )}
        </span>
        {!iconOnly && (
          <>
            <span className="truncate flex-1 text-left">{item.label}</span>
            {badge?.count ? (
              <span className="font-mono text-[10px] tabular-nums px-1.5 py-0.5 rounded-full bg-status-danger-soft text-status-danger-fg font-semibold leading-none">
                {badge.count}
              </span>
            ) : badge?.dotTone ? (
              <span aria-hidden="true" className={cn('size-2 rounded-full shrink-0', dotClass)} />
            ) : null}
          </>
        )}
      </button>
    );

    if (!iconOnly) return btn;

    return (
      <Tooltip key={item.id}>
        <TooltipTrigger render={btn} />
        <TooltipContent side="right">
          <span>{item.label}</span>
          {item.shortcut && (
            <kbd className="ml-1 font-mono text-[10px] opacity-80">{item.shortcut}</kbd>
          )}
        </TooltipContent>
      </Tooltip>
    );
  };

  return (
    <aside
      aria-label="Điều hướng chính"
      className={cn(
        'hidden md:flex flex-col shrink-0 relative z-20 m-3 mr-0 rounded-[24px] h-[calc(100dvh-1.5rem)] sticky top-3 glass-panel transition-[width] duration-260 ease-[var(--ease-out-quart)] overflow-hidden',
        translucent && 'bg-surface/75',
        'md:w-[72px]',
        collapsed ? 'lg:w-[72px]' : 'lg:w-[254px]'
      )}
    >
      {/* Top brand header */}
      <div className="h-14 px-3 flex items-center justify-between gap-2 border-b border-border/75 shrink-0">
        <button
          type="button"
          onClick={() => handleNav('/')}
          className={cn(
            'flex items-center gap-2.5 min-w-0 cursor-pointer rounded-xl py-1 px-1 hover:bg-surface-2/80 transition-colors',
            collapsed && 'lg:mx-auto'
          )}
          aria-label="Về trang Hôm nay"
        >
          <span
            aria-hidden="true"
            className="size-8 rounded-xl bg-gradient-to-br from-accent to-accent-hover text-accent-fg shadow-[0_6px_14px_-4px_var(--accent)] inline-flex items-center justify-center font-display text-sm font-bold shrink-0"
          >
            N
          </span>
          <div className={cn('min-w-0 text-left hidden', !collapsed && 'lg:block')}>
            <span className="block font-display text-lg font-semibold tracking-tight text-ink leading-none">
              Nhịp
            </span>
            <span className="block text-[10px] font-medium text-ink-muted mt-0.5">
              Trạm cá nhân
            </span>
          </div>
        </button>

        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
                className="hidden lg:inline-flex size-8 items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-2/90 transition-colors cursor-pointer"
              >
                {collapsed ? (
                  <PanelLeftOpen className="size-4" />
                ) : (
                  <PanelLeftClose className="size-4" />
                )}
              </button>
            }
          />
          <TooltipContent side="right">
            {collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
          </TooltipContent>
        </Tooltip>
      </div>

      {/* Scrollable Navigation */}
      <nav
        aria-label="Danh mục trang"
        className="flex-1 overflow-y-auto scrollbar-none px-2.5 py-2 space-y-2.5"
      >
        {/* Core 4 Bento Grid (Expanded Desktop) / Icon Stack (Compact) */}
        <div className="space-y-1.5">
          {!collapsed && (
            <p className="hidden lg:block px-1.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted">
              Hằng ngày
            </p>
          )}
          <div className={cn('space-y-1', !collapsed && 'lg:hidden')}>
            {coreItems.map((item) => renderRowItem(item, true))}
          </div>
          {!collapsed && (
            <div className="hidden lg:grid grid-cols-2 gap-2">
              {coreItems.map((item) => renderBentoCoreTile(item))}
            </div>
          )}
        </div>

        {/* Secondary Groups */}
        {secondaryGroups.map((group) => {
          const items = NAV_ITEMS.filter((i) => i.group === group.id && !i.hiddenInNav);
          if (items.length === 0) return null;
          const isCollapsible = group.id === ('vault' as NavGroupId);
          const groupHasActive = items.some((i) => location.pathname.startsWith(i.path));
          const isHiddenDesktop = isCollapsible && vaultCollapsed && !groupHasActive;

          return (
            <div key={group.id} className="space-y-1">
              {isCollapsible ? (
                <button
                  type="button"
                  onClick={toggleVaultGroup}
                  aria-expanded={!isHiddenDesktop}
                  className={cn(
                    'w-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted hover:text-ink items-center justify-between cursor-pointer hidden',
                    !collapsed && 'lg:flex'
                  )}
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={cn(
                      'size-3.5 transition-transform duration-180',
                      isHiddenDesktop && '-rotate-90'
                    )}
                  />
                </button>
              ) : (
                <div
                  className={cn(
                    'px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-ink-muted hidden',
                    !collapsed && 'lg:block'
                  )}
                >
                  {group.label}
                </div>
              )}

              <div className="space-y-0.5 lg:hidden">
                {items.map((item) => renderRowItem(item, true))}
              </div>
              {!isHiddenDesktop && (
                <div className="hidden lg:block space-y-0.5">
                  {items.map((item) => renderRowItem(item, collapsed))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer Utility Deck: User Identity + Instant Accent Picker + Theme + Logout */}
      <div className="border-t border-border/75 p-2.5 space-y-2 shrink-0 bg-surface-2/35 dark:bg-surface-2/25">
        {authenticated && user && (
          <button
            type="button"
            onClick={() => handleNav('/settings#account')}
            title={`${user.displayName} (${user.email}) — Cài đặt tài khoản`}
            aria-label={`Tài khoản ${user.displayName}`}
            className={cn(
              'w-full rounded-xl border border-border/70 bg-surface/75 dark:bg-surface-2/60 hover:bg-surface hover:border-border-strong transition-all cursor-pointer flex items-center gap-2.5',
              collapsed ? 'justify-center p-1.5' : 'justify-center lg:justify-start p-1.5 lg:px-2'
            )}
          >
            {user.avatarUrl && !avatarBroken ? (
              <img
                src={user.avatarUrl}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setAvatarBroken(true)}
                className="size-7 rounded-full object-cover border border-border shrink-0"
              />
            ) : (
              <span
                aria-hidden="true"
                className="size-7 rounded-full bg-accent text-accent-fg font-display text-xs font-bold inline-flex items-center justify-center shrink-0"
              >
                {(user.displayName || user.email || 'N').trim().slice(0, 1).toUpperCase()}
              </span>
            )}
            <div className={cn('min-w-0 text-left hidden', !collapsed && 'lg:block')}>
              <span className="block text-xs font-semibold text-ink truncate leading-tight">
                {user.displayName}
              </span>
              <span className="block text-[10px] text-ink-muted truncate leading-tight mt-0.5">
                {user.email}
              </span>
            </div>
          </button>
        )}

        {!collapsed && (
          <div
            role="group"
            aria-label="Đổi nhanh màu điểm nhấn"
            className="hidden lg:flex items-center justify-between gap-1 rounded-xl bg-surface/75 dark:bg-surface-2/60 border border-border/70 px-2.5 py-1.5"
          >
            <span className="text-[10px] font-medium text-ink-muted">Màu</span>
            <div className="flex items-center gap-1.5">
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
                    title={preset.label}
                    className={cn(
                      'size-4 rounded-full transition-transform cursor-pointer',
                      selected
                        ? 'scale-115 ring-2 ring-offset-2 ring-offset-surface ring-ink/70'
                        : 'opacity-80 hover:opacity-100 hover:scale-110'
                    )}
                    style={{ backgroundColor: swatchColor }}
                  />
                );
              })}
            </div>
          </div>
        )}

        <div
          className={cn(
            'flex items-center gap-1.5',
            collapsed ? 'flex-col' : 'flex-col lg:flex-row lg:justify-between'
          )}
        >
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            className={cn(
              'h-9 rounded-xl px-2.5 flex items-center gap-2 text-xs font-medium text-ink-secondary hover:text-ink bg-surface/75 dark:bg-surface-2/60 hover:bg-surface border border-border/70 transition-all cursor-pointer',
              collapsed ? 'w-full justify-center' : 'w-full justify-center lg:w-auto lg:flex-1 lg:justify-start'
            )}
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="size-4 text-status-warning shrink-0" />
            ) : (
              <Moon className="size-4 text-accent shrink-0" />
            )}
            <span className={cn('hidden truncate', !collapsed && 'lg:inline')}>
              {resolvedTheme === 'dark' ? 'Chế độ Sáng' : 'Chế độ Tối'}
            </span>
          </button>

          {authenticated && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={() => void logout()}
                    aria-label="Đăng xuất"
                    className="size-9 rounded-xl flex items-center justify-center text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft border border-transparent hover:border-status-danger/25 transition-all cursor-pointer shrink-0"
                  >
                    <LogOut className="size-4" />
                  </button>
                }
              />
              <TooltipContent side="right">Đăng xuất</TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>
    </aside>
  );
}
