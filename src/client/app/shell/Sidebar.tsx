import { startTransition, useMemo, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun
} from 'lucide-react';
import { NAV_GROUPS, NAV_ITEMS, type NavGroupId, type NavItemConfig } from '@/app/nav-config';
import { useAuth } from '@/app/providers/AuthProvider';
import { useTheme } from '@/app/providers/ThemeProvider';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';
import { getCmdShortcutLabel } from '@/lib/platform';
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
  onToggleCollapse,
  onOpenCommand
}: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const todayVn = useTodayVn();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { authenticated, logout } = useAuth();
  const cmdShortcut = getCmdShortcutLabel();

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

  const renderItem = (item: NavItemConfig, iconOnly: boolean) => {
    const Icon = item.icon;
    const isActive =
      item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path);
    const badge = badges[item.id];

    const dotClass =
      badge?.dotTone === 'success'
        ? 'bg-status-success'
        : badge?.dotTone === 'danger'
          ? 'bg-status-danger'
          : 'bg-status-warning';

    const btn = (
      <button
        key={item.id}
        type="button"
        onClick={() => handleNav(item.path)}
        aria-current={isActive ? 'page' : undefined}
        aria-label={iconOnly ? item.label : undefined}
        title={item.shortcut ? `${item.label} (${item.shortcut})` : item.label}
        className={cn(
          'group relative w-full flex items-center gap-2.5 rounded-lg px-2.5 h-8 text-sm font-medium transition-colors duration-120 cursor-pointer',
          iconOnly && 'justify-center px-0',
          isActive
            ? 'bg-accent-soft text-accent-soft-fg font-semibold'
            : 'text-ink-secondary hover:bg-surface-2 hover:text-ink'
        )}
      >
        {isActive && !iconOnly && (
          <span
            aria-hidden="true"
            className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-full bg-accent"
          />
        )}
        <span className="relative inline-flex shrink-0">
          <Icon className={cn('size-4', isActive ? 'text-accent' : 'text-ink-muted group-hover:text-ink-secondary')} />
          {iconOnly && badge && (
            <span
              aria-hidden="true"
              className={cn('absolute -top-0.5 -right-0.5 size-1.5 rounded-full', dotClass)}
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
              <span aria-hidden="true" className={cn('size-1.5 rounded-full shrink-0', dotClass)} />
            ) : item.shortcut ? (
              <kbd
                aria-hidden="true"
                className="font-mono text-[10px] text-ink-muted opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-120 leading-none select-none"
              >
                {item.shortcut}
              </kbd>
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
        'hidden md:flex flex-col shrink-0 relative z-10 border-r border-border h-dvh sticky top-0 transition-[width] duration-260 ease-[var(--ease-out-quart)]',
        translucent ? 'bg-surface/90 backdrop-blur-xs' : 'bg-surface',
        'md:w-[68px]',
        collapsed ? 'lg:w-[68px]' : 'lg:w-[240px]'
      )}
    >
      {/* Top brand row */}
      <div className="h-14 px-3 flex items-center justify-between gap-2 border-b border-border shrink-0">
        <button
          type="button"
          onClick={() => handleNav('/')}
          className={cn(
            'flex items-center gap-2.5 min-w-0 cursor-pointer rounded-md py-1 px-1 hover:bg-surface-2 transition-colors',
            collapsed && 'lg:mx-auto'
          )}
          aria-label="Về trang Hôm nay"
        >
          <span className="size-2.5 rounded-full bg-accent shrink-0" aria-hidden="true" />
          <span
            className={cn(
              'font-display text-xl font-semibold tracking-tight text-ink truncate hidden',
              !collapsed && 'lg:inline'
            )}
          >
            Nhịp
          </span>
        </button>

        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label={collapsed ? 'Mở rộng thanh bên' : 'Thu gọn thanh bên'}
                className="hidden lg:inline-flex size-8 items-center justify-center rounded-md text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer"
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

      {/* Quick Command trigger */}
      <div className="p-2.5 shrink-0">
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                onClick={onOpenCommand}
                aria-label={`Mở bảng lệnh nhanh (${cmdShortcut})`}
                className={cn(
                  'w-full h-9 rounded-lg border border-border bg-bg hover:bg-surface-2 text-ink-muted hover:text-ink flex items-center gap-2 px-2.5 text-xs transition-colors cursor-pointer',
                  'justify-center',
                  !collapsed && 'lg:justify-between'
                )}
              >
                <span className="inline-flex items-center gap-2 min-w-0">
                  <Search className="size-3.5 shrink-0" />
                  <span className={cn('truncate hidden', !collapsed && 'lg:inline')}>
                    Tìm nhanh…
                  </span>
                </span>
                <kbd
                  className={cn(
                    'font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface-2 border border-border text-ink-muted hidden',
                    !collapsed && 'lg:inline'
                  )}
                >
                  {cmdShortcut}
                </kbd>
              </button>
            }
          />
          <TooltipContent side="right">Tìm nhanh ({cmdShortcut})</TooltipContent>
        </Tooltip>
      </div>

      {/* Scrollable Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-1 space-y-3">
        {NAV_GROUPS.map((group) => {
          const items = NAV_ITEMS.filter((i) => i.group === group.id && !i.hiddenInNav);
          if (items.length === 0) return null;
          const isCollapsible = group.id === ('vault' as NavGroupId);
          const groupHasActive = items.some((i) => location.pathname.startsWith(i.path));
          const isHiddenDesktop = isCollapsible && vaultCollapsed && !groupHasActive;

          return (
            <div key={group.id} className="space-y-0.5">
              {isCollapsible ? (
                <button
                  type="button"
                  onClick={toggleVaultGroup}
                  aria-expanded={!isHiddenDesktop}
                  className={cn(
                    'w-full px-2.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted hover:text-ink items-center justify-between cursor-pointer hidden',
                    !collapsed && 'lg:flex'
                  )}
                >
                  <span>{group.label}</span>
                  <ChevronDown
                    aria-hidden="true"
                    className={cn(
                      'size-3 transition-transform duration-180',
                      isHiddenDesktop && '-rotate-90'
                    )}
                  />
                </button>
              ) : (
                <div
                  className={cn(
                    'px-2.5 pb-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted hidden',
                    !collapsed && 'lg:block'
                  )}
                >
                  {group.label}
                </div>
              )}
              <div className="space-y-0.5 lg:hidden">
                {items.map((item) => renderItem(item, true))}
              </div>
              {!isHiddenDesktop && (
                <div className="hidden lg:block space-y-0.5">
                  {items.map((item) => renderItem(item, collapsed))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer actions */}
      <div className="border-t border-border p-2.5 shrink-0">
        <div
          className={cn(
            'flex items-center gap-1',
            collapsed ? 'flex-col' : 'flex-col lg:flex-row lg:justify-between'
          )}
        >
          <button
            type="button"
            onClick={toggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
            className={cn(
              'h-9 rounded-lg px-2.5 flex items-center gap-2 text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors cursor-pointer',
              collapsed ? 'w-full justify-center' : 'w-full justify-center lg:w-auto lg:flex-1 lg:justify-start'
            )}
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="size-4 shrink-0" />
            ) : (
              <Moon className="size-4 shrink-0" />
            )}
            <span className={cn('hidden truncate', !collapsed && 'lg:inline')}>
              {resolvedTheme === 'dark' ? 'Sáng' : 'Tối'}
            </span>
          </button>

          {authenticated && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={() => void logout()}
                    aria-label="Khóa phiên (Đăng xuất)"
                    className="size-9 rounded-lg flex items-center justify-center text-ink-muted hover:text-status-danger hover:bg-status-danger-soft transition-colors cursor-pointer shrink-0"
                  >
                    <LogOut className="size-4" />
                  </button>
                }
              />
              <TooltipContent side="right">Khóa phiên</TooltipContent>
            </Tooltip>
          )}
        </div>
      </div>
    </aside>
  );
}
