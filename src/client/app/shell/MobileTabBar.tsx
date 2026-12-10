import { startTransition, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { Archive, LogOut, Menu, Moon, Plus, Sun } from 'lucide-react';
import { MOBILE_PRIMARY_NAV_IDS, NAV_ITEMS } from '@/app/nav-config';
import { useAuth } from '@/app/providers/AuthProvider';
import { useTheme } from '@/app/providers/ThemeProvider';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle
} from '@/components/ui/sheet';
import { cn } from '@/lib/cn';

interface MobileTabBarProps {
  onOpenQuickCapture: () => void;
}

export function MobileTabBar({ onOpenQuickCapture }: MobileTabBarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { resolvedTheme, toggleTheme } = useTheme();
  const { authenticated, logout } = useAuth();
  const [moreOpen, setMoreOpen] = useState(false);

  const primaryItems = MOBILE_PRIMARY_NAV_IDS.map(
    (id) => NAV_ITEMS.find((item) => item.id === id)!
  );
  const secondaryItems = NAV_ITEMS.filter(
    (item) => !item.hiddenInNav && !(MOBILE_PRIMARY_NAV_IDS as readonly string[]).includes(item.id)
  );

  const isSecondaryActive = secondaryItems.some((item) =>
    location.pathname.startsWith(item.path)
  );

  const go = (path: string) => {
    setMoreOpen(false);
    if (location.pathname === path) return;
    startTransition(() => {
      navigate(path);
    });
  };

  return (
    <>
      {/* Mobile Quick Add FAB */}
      <button
        type="button"
        onClick={onOpenQuickCapture}
        aria-label="Thêm nhanh"
        className="md:hidden fixed right-4 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 size-12 rounded-full bg-accent text-accent-fg shadow-[var(--shadow-md)] flex items-center justify-center active:scale-95 transition-transform duration-120 cursor-pointer"
      >
        <Plus className="size-5" />
      </button>

      {/* Bottom Tab Bar */}
      <nav
        aria-label="Thanh điều hướng di động"
        className="md:hidden fixed inset-x-0 bottom-0 z-30 border-t border-border bg-surface/95 backdrop-blur-sm pb-[env(safe-area-inset-bottom)]"
      >
        <div className="grid grid-cols-5 h-16">
          {primaryItems.map((item) => {
            const Icon = item.icon;
            const active =
              item.path === '/'
                ? location.pathname === '/'
                : location.pathname.startsWith(item.path);
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => go(item.path)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex flex-col items-center justify-center gap-1 min-h-11 text-[11px] font-medium transition-colors cursor-pointer',
                  active ? 'text-accent font-semibold' : 'text-ink-muted'
                )}
              >
                <Icon className="size-5" />
                <span>{item.shortLabel}</span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            aria-expanded={moreOpen}
            className={cn(
              'flex flex-col items-center justify-center gap-1 min-h-11 text-[11px] font-medium transition-colors cursor-pointer',
              isSecondaryActive ? 'text-accent font-semibold' : 'text-ink-muted'
            )}
          >
            <Menu className="size-5" />
            <span>Khác</span>
          </button>
        </div>
      </nav>

      {/* More Sheet */}
      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetContent side="bottom" className="rounded-t-[var(--radius-xl)] max-h-[82dvh] overflow-y-auto pb-8">
          <SheetHeader className="text-left">
            <SheetTitle className="font-display text-xl">Tất cả không gian</SheetTitle>
            <SheetDescription>Lộ trình 90 ngày, Tủ đồ, Nội dung, Ví &amp; Cài đặt</SheetDescription>
          </SheetHeader>

          <div className="px-4 grid grid-cols-2 gap-2">
            {secondaryItems.map((item) => {
              const Icon = item.icon;
              const active = location.pathname.startsWith(item.path);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => go(item.path)}
                  className={cn(
                    'flex items-center gap-2.5 rounded-xl border p-3 text-left min-h-12 transition-colors cursor-pointer',
                    active
                      ? 'border-accent bg-accent-soft text-accent-soft-fg'
                      : 'border-border bg-surface text-ink hover:bg-surface-2'
                  )}
                >
                  <Icon className="size-4 shrink-0" />
                  <span className="text-sm font-medium truncate">{item.label}</span>
                </button>
              );
            })}
          </div>

          <div className="px-4 pt-3 mt-3 border-t border-border flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={toggleTheme}
              className="flex-1 min-h-11 rounded-lg border border-border bg-surface-2 px-3 text-xs font-medium text-ink inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {resolvedTheme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
              <span>{resolvedTheme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối'}</span>
            </button>

            <a
              href="/classic"
              className="min-h-11 rounded-lg border border-border bg-surface-2 px-3 text-xs font-medium text-ink inline-flex items-center justify-center gap-1.5"
            >
              <Archive className="size-4" />
              <span>Bản cũ</span>
            </a>

            {authenticated && (
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  void logout();
                }}
                className="min-h-11 rounded-lg border border-status-danger/30 bg-status-danger-soft px-3 text-xs font-medium text-status-danger-fg inline-flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <LogOut className="size-4" />
                <span>Khóa</span>
              </button>
            )}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
