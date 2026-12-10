import { startTransition } from 'react';
import { useLocation, useNavigate } from 'react-router';
import {
  Archive,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sun
} from 'lucide-react';
import { NAV_GROUPS, NAV_ITEMS, type NavItemConfig } from '@/app/nav-config';
import { useAuth } from '@/app/providers/AuthProvider';
import { useTheme } from '@/app/providers/ThemeProvider';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/cn';
import { getCmdShortcutLabel } from '@/lib/platform';

interface SidebarProps {
  collapsed: boolean;
  onToggleCollapse: () => void;
  onOpenCommand: () => void;
}

export function Sidebar({ collapsed, onToggleCollapse, onOpenCommand }: SidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { authenticated, logout } = useAuth();
  const cmdShortcut = getCmdShortcutLabel();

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

    const btn = (
      <button
        key={item.id}
        type="button"
        onClick={() => handleNav(item.path)}
        aria-current={isActive ? 'page' : undefined}
        aria-label={iconOnly ? item.label : undefined}
        title={item.shortcut ? `${item.label} (Phím tắt ${item.shortcut})` : item.label}
        className={cn(
          'group w-full flex items-center gap-2.5 rounded-lg px-2.5 h-9 text-sm font-medium transition-colors duration-120 cursor-pointer',
          iconOnly && 'justify-center px-0',
          isActive
            ? 'bg-accent-soft text-accent-soft-fg font-semibold'
            : 'text-ink-secondary hover:bg-surface-2 hover:text-ink'
        )}
      >
        <Icon className={cn('size-4 shrink-0', isActive ? 'text-accent' : 'text-ink-muted')} />
        {!iconOnly && (
          <>
            <span className="truncate flex-1 text-left">{item.label}</span>
            {item.shortcut && (
              <kbd
                aria-hidden="true"
                className="font-mono text-[10px] text-ink-muted opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100 transition-opacity duration-120 leading-none select-none"
              >
                Phím {item.shortcut}
              </kbd>
            )}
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
        'hidden md:flex flex-col shrink-0 border-r border-border bg-surface h-dvh sticky top-0 transition-[width] duration-260 ease-[var(--ease-out-quart)]',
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
                    Tìm nhanh, tạo việc…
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
          <TooltipContent side="right">Bảng lệnh nhanh ({cmdShortcut})</TooltipContent>
        </Tooltip>
      </div>

      {/* Scrollable Navigation Groups */}
      <nav className="flex-1 overflow-y-auto px-2.5 py-1 space-y-4">
        {NAV_GROUPS.map((group) => {
          const items = NAV_ITEMS.filter((i) => i.group === group.id && !i.hiddenInNav);
          if (items.length === 0) return null;
          return (
            <div key={group.id} className="space-y-0.5">
              <div
                className={cn(
                  'px-2.5 pb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-muted hidden',
                  !collapsed && 'lg:block'
                )}
              >
                {group.label}
              </div>
              {/* Tablet icon-only rail */}
              <div className="space-y-0.5 lg:hidden">
                {items.map((item) => renderItem(item, true))}
              </div>
              {/* Desktop expanded/collapsed */}
              <div className="hidden lg:block space-y-0.5">
                {items.map((item) => renderItem(item, collapsed))}
              </div>
            </div>
          );
        })}
      </nav>

      {/* Footer actions */}
      <div className="border-t border-border p-2.5 space-y-1 shrink-0">
        <a
          href="/classic"
          title="Mở bản Lộ trình cũ"
          className={cn(
            'w-full h-9 rounded-lg px-2.5 flex items-center gap-2.5 text-xs font-medium text-ink-muted hover:text-ink hover:bg-surface-2 transition-colors',
            'justify-center',
            !collapsed && 'lg:justify-start'
          )}
        >
          <Archive className="size-4 shrink-0" />
          <span className={cn('hidden truncate', !collapsed && 'lg:inline')}>
            Bản Lộ trình cũ
          </span>
        </a>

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
              {resolvedTheme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối'}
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
