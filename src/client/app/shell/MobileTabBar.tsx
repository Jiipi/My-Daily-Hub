import { startTransition, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { LogOut, Menu, Minimize2, Moon, PictureInPicture2, Server, Sun } from 'lucide-react';
import { MOBILE_PRIMARY_NAV_IDS, NAV_ITEMS } from '@/app/nav-config';
import { prefetchRouteIntent } from '@/app/route-prefetch';
import { useAuth } from '@/app/providers/AuthProvider';
import { ACCENT_PRESETS, useTheme } from '@/app/providers/ThemeProvider';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import {
  enterAndroidPipMode,
  isNhipAndroidApp,
  minimizeToFloatingBubble,
  openAndroidNativeSettings
} from '@/lib/android-bridge';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { usePassiveNavBadges } from './use-passive-nav-badges';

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
  const quickAccessIds = ['saved', 'goals', 'movies', 'wealth'] as const;
  const quickAccessItems = quickAccessIds
    .map((id) => secondaryItems.find((item) => item.id === id))
    .filter((item): item is NonNullable<typeof item> => Boolean(item));
  const otherSecondaryItems = secondaryItems.filter(
    (item) => !(quickAccessIds as readonly string[]).includes(item.id)
  );
  const secondaryGroups = [
    { id: 'quick', label: 'Truy cập nhanh', items: quickAccessItems },
    { id: 'tools', label: 'Công cụ & Cá nhân', items: otherSecondaryItems }
  ].filter((g) => g.items.length > 0);

  const isSecondaryActive = secondaryItems.some((item) =>
    location.pathname.startsWith(item.path)
  );

  // Passive live badges subscribed reactively to cached TanStack queries
  const badges = usePassiveNavBadges(todayVn);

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
      {/* Floating Mobile Bottom Dock */}
      <nav
        aria-label="Thanh điều hướng di động"
        className="md:hidden fixed inset-x-3 bottom-[max(0.65rem,env(safe-area-inset-bottom))] z-30 rounded-xl border border-border bg-surface shadow-[var(--shadow-floating)] px-1.5 py-1.5"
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
                onPointerDown={() => prefetchRouteIntent(item.path, queryClient, authenticated)}
                onFocus={() => prefetchRouteIntent(item.path, queryClient, authenticated)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'relative flex flex-col items-center justify-center gap-0.5 min-h-12 rounded-xl text-xs font-medium transition-colors cursor-pointer',
                  active
                    ? 'bg-accent-soft text-accent-soft-fg font-semibold'
                    : 'text-ink-muted hover:text-ink'
                )}
              >
                <span className="relative inline-flex">
                  <Icon className="size-4.5" />
                  {badge?.count && (
                    <span
                      aria-hidden="true"
                      className="absolute -top-1 -right-2 min-w-3.5 h-3.5 px-1 rounded-full bg-status-danger-soft text-status-danger-fg ring-1 ring-status-danger/45 font-mono text-xs font-bold inline-flex items-center justify-center leading-none"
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
              'relative flex flex-col items-center justify-center gap-0.5 min-h-12 rounded-2xl text-xs font-medium transition-[transform,background-color,color] duration-150 active:scale-[0.97] cursor-pointer',
              isSecondaryActive
                ? 'bg-accent-soft text-accent-soft-fg font-semibold'
                : 'text-ink-muted hover:text-ink'
            )}
          >
            <span className="relative inline-flex">
              <Menu className="size-4.5" />
              {hasSecondaryAlert && (
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute -top-0.5 -right-1 size-2 rounded-full ring-2 ring-surface',
                    badges.wealth?.dotTone === 'warning'
                      ? 'bg-status-warning'
                      : badges.wealth?.dotTone === 'danger'
                        ? 'bg-status-danger'
                        : 'bg-status-success'
                  )}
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
          className="rounded-t-2xl max-h-[84dvh] overflow-y-auto pb-8 bg-surface"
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
                    className="size-10 rounded-full bg-accent text-accent-fg font-display text-sm font-normal inline-flex items-center justify-center shrink-0"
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
                <span className="text-xs font-medium text-accent shrink-0">Tài khoản</span>
              </button>
            )}

            {/* Quick Theme & Accent Dock */}
            <div className="rounded-2xl border border-border/80 bg-surface-2/60 p-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-semibold text-ink-muted uppercase tracking-wider">
                  Màu
                </span>
                <div className="flex items-center gap-2 flex-wrap">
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
                          'size-9 rounded-full inline-flex items-center justify-center transition-transform cursor-pointer',
                          selected
                            ? 'ring-2 ring-offset-2 ring-offset-surface ring-ink/75'
                            : 'opacity-90'
                        )}
                      >
                        <span
                          aria-hidden="true"
                          className="size-6 rounded-full block"
                          style={{ backgroundColor: swatchColor }}
                        />
                      </button>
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

            {isNhipAndroidApp() && (
              <div className="rounded-2xl border border-border/80 bg-surface-2/60 p-3 space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted">
                  Điều khiển App Điện thoại
                </p>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      minimizeToFloatingBubble();
                    }}
                    className="min-h-11 rounded-xl border border-border bg-surface px-2 py-2 flex flex-col items-center justify-center gap-1 text-xs font-medium text-ink hover:border-accent cursor-pointer"
                  >
                    <Minimize2 className="size-4 text-accent" aria-hidden="true" />
                    <span>Bong bóng</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      enterAndroidPipMode();
                    }}
                    className="min-h-11 rounded-xl border border-border bg-surface px-2 py-2 flex flex-col items-center justify-center gap-1 text-xs font-medium text-ink hover:border-accent cursor-pointer"
                  >
                    <PictureInPicture2 className="size-4 text-accent" aria-hidden="true" />
                    <span>Cửa sổ PiP</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMoreOpen(false);
                      openAndroidNativeSettings();
                    }}
                    className="min-h-11 rounded-xl border border-border bg-surface px-2 py-2 flex flex-col items-center justify-center gap-1 text-xs font-medium text-ink hover:border-accent cursor-pointer"
                  >
                    <Server className="size-4 text-ink-secondary" aria-hidden="true" />
                    <span>Máy chủ APK</span>
                  </button>
                </div>
              </div>
            )}

            {secondaryGroups.map((group) => (
              <div key={group.id} className="space-y-2">
                <p className="text-xs font-semibold uppercase tracking-wider text-ink-muted px-0.5">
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
                        onPointerDown={() => prefetchRouteIntent(item.path, queryClient, authenticated)}
                        onFocus={() => prefetchRouteIntent(item.path, queryClient, authenticated)}
                        className={cn(
                          'relative flex items-start gap-2.5 rounded-2xl border p-3 text-left min-h-[60px] transition-[transform,background-color,border-color,color] duration-150 active:scale-[0.98] cursor-pointer',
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
                          <span className="block text-xs text-ink-muted line-clamp-1 mt-0.5">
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
