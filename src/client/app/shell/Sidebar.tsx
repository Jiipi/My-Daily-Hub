import { startTransition, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Pin,
  PinOff,
  Settings,
  Sun,
  Timer
} from 'lucide-react';
import { NAV_GROUPS, NAV_ITEMS, type NavGroupId, type NavItemConfig } from '@/app/nav-config';
import { prefetchRouteIntent } from '@/app/route-prefetch';
import { useAuth } from '@/app/providers/AuthProvider';
import { useTheme } from '@/app/providers/ThemeProvider';
import { usePreferences, useUpdatePreferences } from '@/features/preferences/queries';
import { useFocusSessions, useTasks } from '@/features/tasks/queries';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { usePassiveNavBadges } from './use-passive-nav-badges';

const LS_VAULT_COLLAPSED = 'nhip:sidebar-vault-collapsed';
const LS_PINNED_NAV = 'nhip:pinned-nav';
const DEFAULT_SECONDARY_PINS = ['wardrobe', 'wealth'];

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
  const { resolvedTheme, toggleTheme } = useTheme();
  const { authenticated, user, logout } = useAuth();
  const { preferences } = usePreferences({ enabled: authenticated });
  const updatePreferences = useUpdatePreferences();
  const tasksQuery = useTasks();
  const focusQuery = useFocusSessions({ enabled: authenticated });
  const [avatarBroken, setAvatarBroken] = useState(false);
  const hoverPrefetchTimerRef = useRef<number | null>(null);

  const [localPins, setLocalPins] = useState<string[] | null>(() => {
    try {
      const raw = localStorage.getItem(LS_PINNED_NAV);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : null;
    } catch {
      return null;
    }
  });

  const pinnedIds =
    localPins ??
    (Array.isArray(preferences.pinnedNavIds)
      ? preferences.pinnedNavIds.filter((id) => !['today', 'calendar', 'tasks', 'habits'].includes(id))
      : DEFAULT_SECONDARY_PINS);

  const togglePinNavItem = (itemId: string) => {
    const exists = pinnedIds.includes(itemId);
    const nextSecondary = exists
      ? pinnedIds.filter((id) => id !== itemId)
      : [...pinnedIds, itemId].slice(0, 6);
    setLocalPins(nextSecondary);
    try {
      localStorage.setItem(LS_PINNED_NAV, JSON.stringify(nextSecondary));
    } catch {
      // ignore
    }
    if (authenticated) {
      updatePreferences.mutate({
        pinnedNavIds: ['today', 'calendar', 'tasks', 'habits', ...nextSecondary]
      });
    }
  };

  const scheduleIntentPrefetch = (path: string) => {
    if (hoverPrefetchTimerRef.current !== null) {
      window.clearTimeout(hoverPrefetchTimerRef.current);
    }
    hoverPrefetchTimerRef.current = window.setTimeout(() => {
      hoverPrefetchTimerRef.current = null;
      prefetchRouteIntent(path, queryClient, authenticated);
    }, 150);
  };

  const cancelIntentPrefetch = () => {
    if (hoverPrefetchTimerRef.current !== null) {
      window.clearTimeout(hoverPrefetchTimerRef.current);
      hoverPrefetchTimerRef.current = null;
    }
  };

  // Mặc định thu gọn nhóm "Kho & Tiện ích" để giảm nhiễu thị giác (tự mở nếu đang đứng trong trang thuộc nhóm).
  const [vaultCollapsed, setVaultCollapsed] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(LS_VAULT_COLLAPSED);
      if (saved === '0') return false;
      if (saved === '1') return true;
      return true;
    } catch {
      return true;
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

  // Non-blocking passive badges subscribed reactively to cached queries (no extra network fan-out)
  const badges = usePassiveNavBadges(todayVn);

  const handleNav = (path: string) => {
    if (location.pathname === path) return;
    startTransition(() => {
      navigate(path);
    });
  };

  const coreItems = NAV_ITEMS.filter((i) => i.group === 'core' && !i.hiddenInNav);
  const pinnedSecondaryItems = pinnedIds
    .map((id) => NAV_ITEMS.find((i) => i.id === id && i.group !== 'core' && i.group !== 'system' && !i.hiddenInNav))
    .filter((i): i is NavItemConfig => Boolean(i));
  const pinnedSecondarySet = new Set(pinnedSecondaryItems.map((i) => i.id));
  // "Hệ thống" (Cài đặt) được ghim ở chân thanh bên nên không bao giờ bị cuộn khuất.
  const secondaryGroups = NAV_GROUPS.filter((g) => g.id !== 'core' && g.id !== 'system');
  const settingsActive = location.pathname.startsWith('/settings');

  // Mini Daily Pulse đọc từ cache (không gây thêm fan-out mạng ngoài trang chủ)
  const todayTasks = (tasksQuery.data?.tasks ?? []).filter(
    (t) =>
      t.status !== 'archived' &&
      (t.dueDateVn === todayVn || t.scheduledStart?.startsWith(todayVn) || t.mitSlot != null)
  );
  const todayTasksDone = todayTasks.filter((t) => t.status === 'done').length;
  const todayPulsePct =
    todayTasks.length > 0 ? Math.min(100, Math.round((todayTasksDone / todayTasks.length) * 100)) : 0;
  const todayFocusMin = focusQuery.data?.todayMinutes ?? 0;

  const getDotClass = (tone?: 'success' | 'warning' | 'danger') =>
    tone === 'success'
      ? 'bg-status-success'
      : tone === 'danger'
        ? 'bg-status-danger'
        : 'bg-status-warning';

  const renderRowItem = (item: NavItemConfig, iconOnly: boolean, allowPinToggle = false) => {
    const Icon = item.icon;
    const isActive =
      item.path === '/' ? location.pathname === '/' : location.pathname.startsWith(item.path);
    const badge = badges[item.id];
    const dotClass = getDotClass(badge?.dotTone);
    const isPinned = pinnedSecondarySet.has(item.id);

    const btn = (
      <div key={item.id} className="group/row relative flex items-center">
        <button
          type="button"
          onClick={() => handleNav(item.path)}
          onPointerEnter={() => scheduleIntentPrefetch(item.path)}
          onPointerLeave={cancelIntentPrefetch}
          onFocus={() => prefetchRouteIntent(item.path, queryClient, authenticated)}
          aria-current={isActive ? 'page' : undefined}
          aria-label={iconOnly ? item.label : undefined}
          title={item.shortcut ? `${item.label} (${item.shortcut})` : item.label}
          className={cn(
            'group relative w-full flex items-center gap-2.5 rounded-md px-2.5 h-8 text-[13px] transition-colors duration-120 cursor-pointer',
            iconOnly && 'justify-center px-0 h-8.5',
            !iconOnly && allowPinToggle && 'pr-7',
            isActive
              ? 'bg-surface dark:bg-white/[0.08] text-ink font-medium shadow-2xs ring-1 ring-border'
              : 'text-ink-secondary font-normal hover:bg-surface-2/80 dark:hover:bg-white/[0.045] hover:text-ink'
          )}
        >
          {isActive && !iconOnly && (
            <span
              aria-hidden="true"
              className="absolute left-0 top-1.5 bottom-1.5 w-[2.5px] rounded-full bg-accent"
            />
          )}
          <span className="relative inline-flex shrink-0 items-center justify-center">
            <Icon
              className={cn(
                'size-4 shrink-0 transition-colors',
                isActive ? 'text-accent' : 'text-ink-muted group-hover:text-ink-secondary'
              )}
              aria-hidden="true"
            />
            {iconOnly && badge && (
              <span
                aria-hidden="true"
                className={cn('absolute -top-1 -right-1 size-2 rounded-full ring-2 ring-bg', dotClass)}
              />
            )}
          </span>
          {!iconOnly && (
            <>
              <span className="truncate flex-1 text-left">{item.label}</span>
              {badge?.count ? (
                <span className="font-mono text-xs tabular-nums px-1.5 py-0.5 rounded-full bg-status-danger-soft text-status-danger-fg font-semibold leading-none">
                  {badge.count}
                </span>
              ) : badge?.dotTone ? (
                <span aria-hidden="true" className={cn('size-1.5 rounded-full shrink-0', dotClass)} />
              ) : item.shortcut ? (
                <kbd className="font-mono text-xs text-ink-muted opacity-0 group-hover:opacity-100 transition-opacity leading-none select-none">
                  {item.shortcut}
                </kbd>
              ) : null}
            </>
          )}
        </button>
        {!iconOnly && allowPinToggle && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              togglePinNavItem(item.id);
            }}
            aria-label={isPinned ? `Bỏ ghim trang ${item.label}` : `Ghim trang ${item.label}`}
            title={isPinned ? 'Bỏ ghim khỏi đầu thanh bên' : 'Ghim lên đầu thanh bên'}
            className={cn(
              'absolute right-1 size-6 rounded inline-flex items-center justify-center text-ink-muted hover:text-accent hover:bg-surface-2 transition-opacity cursor-pointer',
              isPinned
                ? 'opacity-70 hover:opacity-100 text-accent'
                : 'opacity-0 group-hover/row:opacity-100 focus-visible:opacity-100'
            )}
          >
            {isPinned ? (
              <PinOff className="size-3" aria-hidden="true" />
            ) : (
              <Pin className="size-3" aria-hidden="true" />
            )}
          </button>
        )}
      </div>
    );

    if (!iconOnly) return btn;

    return (
      <Tooltip key={item.id}>
        <TooltipTrigger render={btn} />
        <TooltipContent side="right">
          <span>{item.label}</span>
          {item.shortcut && (
            <kbd className="ml-1 font-mono text-xs opacity-80">{item.shortcut}</kbd>
          )}
        </TooltipContent>
      </Tooltip>
    );
  };

  return (
    <aside
      aria-label="Điều hướng chính"
      className={cn(
        'hidden md:flex flex-col shrink-0 relative z-20 h-dvh sticky top-0 border-r border-border bg-surface-2/70 dark:bg-surface transition-[width] duration-200 ease-[var(--ease-spring-out)] overflow-hidden',
        translucent && 'bg-surface/82 dark:bg-bg/85 backdrop-blur-sm',
        'md:w-[60px]',
        collapsed ? 'lg:w-[60px]' : 'lg:w-[224px]'
      )}
    >
      {/* Top brand header — pixel-locked 48px matching workspace topbar */}
      <div className="h-12 px-3 flex items-center justify-between gap-2 border-b border-border shrink-0">
        <button
          type="button"
          onClick={() => handleNav('/')}
          className={cn(
            'flex items-center gap-2 min-w-0 cursor-pointer rounded-md py-1 px-1 [@media(hover:hover)]:hover:bg-surface-2/80 transition-colors',
            collapsed && 'lg:mx-auto'
          )}
          aria-label="Về trang Hôm nay"
        >
          <span
            aria-hidden="true"
            className="size-6 rounded-md bg-accent text-accent-fg inline-flex items-center justify-center text-xs font-bold tracking-tight shrink-0"
          >
            N
          </span>
          <span
            className={cn(
              'text-sm font-semibold tracking-tight text-ink truncate hidden',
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
                className="hidden lg:inline-flex size-7 items-center justify-center rounded-lg text-ink-muted hover:text-ink hover:bg-surface-2/90 transition-colors cursor-pointer"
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
        className="flex-1 overflow-y-auto scrollbar-none px-2 py-2 space-y-2.5"
      >
        {/* Core Daily Items (Unified clean row style) */}
        <div className="space-y-0.5">
          {!collapsed && (
            <p className="hidden lg:block px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted">
              Hằng ngày
            </p>
          )}
          <div className="space-y-0.5 lg:hidden">
            {coreItems.map((item) => renderRowItem(item, true))}
          </div>
          <div className="hidden lg:block space-y-0.5">
            {coreItems.map((item) => renderRowItem(item, collapsed))}
          </div>
        </div>

        {/* Pinned Quick Favorites */}
        {!collapsed && pinnedSecondaryItems.length > 0 && (
          <div className="hidden lg:block space-y-0.5">
            <p className="px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted">
              Đã ghim
            </p>
            <div className="space-y-0.5">
              {pinnedSecondaryItems.map((item) => renderRowItem(item, false, true))}
            </div>
          </div>
        )}

        {/* Secondary Groups */}
        {secondaryGroups.map((group) => {
          const items = NAV_ITEMS.filter((i) => i.group === group.id && !i.hiddenInNav);
          const desktopItems = !collapsed
            ? items.filter((i) => !pinnedSecondarySet.has(i.id))
            : items;
          if (items.length === 0) return null;
          const isCollapsible = group.id === ('vault' as NavGroupId);
          const groupHasActive = desktopItems.some((i) => location.pathname.startsWith(i.path));
          const isHiddenDesktop = isCollapsible && vaultCollapsed && !groupHasActive;

          return (
            <div key={group.id} className="space-y-1">
              <div
                aria-hidden="true"
                className={cn('mx-2 border-t border-border/60 lg:hidden', collapsed && 'lg:block')}
              />
              {desktopItems.length > 0 &&
                (isCollapsible ? (
                  <button
                    type="button"
                    onClick={toggleVaultGroup}
                    aria-expanded={!isHiddenDesktop}
                    className={cn(
                      'w-full px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted hover:text-ink items-center justify-between cursor-pointer hidden',
                      !collapsed && 'lg:flex'
                    )}
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <span>{group.label}</span>
                      {isHiddenDesktop && (
                        <span className="font-mono text-xs text-ink-muted">
                          ({desktopItems.length})
                        </span>
                      )}
                    </span>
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
                      'px-2 py-0.5 text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted hidden',
                      !collapsed && 'lg:block'
                    )}
                  >
                    {group.label}
                  </div>
                ))}

              <div className="space-y-0.5 lg:hidden">
                {items.map((item) => renderRowItem(item, true, false))}
              </div>
              {!isHiddenDesktop && desktopItems.length > 0 && (
                <div className="hidden lg:block space-y-0.5">
                  {desktopItems.map((item) => renderRowItem(item, collapsed, !collapsed))}
                </div>
              )}
            </div>
          );
        })}
      </nav>

      {/* Footer Utility Deck: Mini Daily Pulse + User & Controls */}
      <div className="border-t border-border p-2 space-y-1.5 shrink-0">
        {authenticated && !collapsed && (todayTasks.length > 0 || todayFocusMin > 0) && (
          <button
            type="button"
            onClick={() => handleNav('/')}
            className="hidden lg:block w-full rounded-md border border-border bg-surface/80 px-2.5 py-2 text-left hover:border-border-strong transition-colors cursor-pointer space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-medium text-ink-secondary">Nhịp hôm nay</span>
              <span className="font-mono tabular-nums font-semibold text-ink">
                {todayTasksDone}/{todayTasks.length}
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-surface-3 overflow-hidden">
              <div
                className="h-full rounded-full bg-accent transition-[width] duration-300"
                style={{ width: `${todayPulsePct}%` }}
              />
            </div>
            {todayFocusMin > 0 && (
              <div className="flex items-center gap-1 text-xs font-mono tabular-nums text-accent-soft-fg">
                <Timer className="size-3 text-accent shrink-0" aria-hidden="true" />
                <span>{todayFocusMin} phút tập trung sâu</span>
              </div>
            )}
          </button>
        )}

        {authenticated && user && (
          <button
            type="button"
            onClick={() => handleNav('/settings#account')}
            title={`${user.displayName} (${user.email}) — Cài đặt tài khoản`}
            aria-label={`Tài khoản ${user.displayName}`}
            className={cn(
              'w-full rounded-md [@media(hover:hover)]:hover:bg-surface-2/80 dark:[@media(hover:hover)]:hover:bg-white/[0.06] transition-colors cursor-pointer flex items-center gap-2',
              collapsed ? 'justify-center p-1.5' : 'justify-center lg:justify-start px-2 py-1.5'
            )}
          >
            {user.avatarUrl && !avatarBroken ? (
              <img
                src={user.avatarUrl}
                alt=""
                referrerPolicy="no-referrer"
                onError={() => setAvatarBroken(true)}
                className="size-6 rounded-full object-cover ring-1 ring-border shrink-0"
              />
            ) : (
              <span
                aria-hidden="true"
                className="size-6 rounded-full bg-accent text-accent-fg text-xs font-semibold inline-flex items-center justify-center shrink-0"
              >
                {(user.displayName || user.email || 'N').trim().slice(0, 1).toUpperCase()}
              </span>
            )}
            <div className={cn('min-w-0 text-left hidden flex-1', !collapsed && 'lg:block')}>
              <span className="block text-xs font-medium text-ink truncate leading-tight">
                {user.displayName}
              </span>
              <span className="block text-xs text-ink-muted truncate leading-tight">
                {user.email}
              </span>
            </div>
          </button>
        )}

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
              'h-7.5 rounded-md px-2 flex items-center gap-1.5 text-xs text-ink-secondary [@media(hover:hover)]:hover:text-ink [@media(hover:hover)]:hover:bg-surface-2/80 dark:[@media(hover:hover)]:hover:bg-white/[0.06] transition-colors cursor-pointer',
              collapsed ? 'w-full justify-center' : 'w-full justify-center lg:w-auto lg:flex-1 lg:justify-start'
            )}
          >
            {resolvedTheme === 'dark' ? (
              <Sun className="size-3.5 text-status-warning shrink-0" />
            ) : (
              <Moon className="size-3.5 text-ink-muted shrink-0" />
            )}
            <span className={cn('hidden truncate', !collapsed && 'lg:inline')}>
              {resolvedTheme === 'dark' ? 'Giao diện Sáng' : 'Giao diện Tối'}
            </span>
          </button>

          <Tooltip>
            <TooltipTrigger
              render={
                <button
                  type="button"
                  onClick={() => handleNav('/settings')}
                  onPointerEnter={() => scheduleIntentPrefetch('/settings')}
                  onPointerLeave={cancelIntentPrefetch}
                  onFocus={() => prefetchRouteIntent('/settings', queryClient, authenticated)}
                  aria-label="Cài đặt"
                  aria-current={settingsActive ? 'page' : undefined}
                  className={cn(
                    'size-7.5 rounded-md flex items-center justify-center transition-colors cursor-pointer shrink-0',
                    settingsActive
                      ? 'bg-surface dark:bg-white/[0.1] text-ink ring-1 ring-border'
                      : 'text-ink-muted [@media(hover:hover)]:hover:text-ink [@media(hover:hover)]:hover:bg-surface-2/80 dark:[@media(hover:hover)]:hover:bg-white/[0.06]'
                  )}
                >
                  <Settings className="size-3.5" />
                </button>
              }
            />
            <TooltipContent side="right">Cài đặt</TooltipContent>
          </Tooltip>

          {authenticated && (
            <Tooltip>
              <TooltipTrigger
                render={
                  <button
                    type="button"
                    onClick={() => void logout()}
                    aria-label="Đăng xuất"
                    className="size-7.5 rounded-md flex items-center justify-center text-ink-muted [@media(hover:hover)]:hover:text-status-danger-fg [@media(hover:hover)]:hover:bg-status-danger-soft transition-colors cursor-pointer shrink-0"
                  >
                    <LogOut className="size-3.5" />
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
