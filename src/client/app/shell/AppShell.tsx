import { startTransition, Suspense, useCallback, useEffect, useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router';
import { Plus } from 'lucide-react';
import { useAuth } from '@/app/providers/AuthProvider';
import { Skeleton } from '@/components/ui/skeleton';
import { usePreferences } from '@/features/preferences/queries';
import { parseSocialLink } from '../../../shared/link-parse';
import { AmbientBackdrop } from './AmbientBackdrop';
import { CommandPalette } from './CommandPalette';
import { Header } from './Header';
import { MobileTabBar } from './MobileTabBar';
import {
  QuickCaptureSheet,
  type QuickCapturePrefill,
  type QuickCaptureTab
} from './QuickCaptureSheet';
import { Sidebar } from './Sidebar';
import { useMobileFabSuppressed } from './mobile-fab';
import { ViewTransitionBoundary } from './ViewTransitionBoundary';
import { ZenFocusOverlay } from './ZenFocusOverlay';

// Trang không có hành động tạo mới theo ngữ cảnh → ẩn FAB để không che thanh lưu / nút tải.
const FAB_HIDDEN_PATHS = ['/settings', '/stream', '/styleguide', '/drive', '/genshin'];

// Nhãn đọc màn hình đúng với hành động mà FAB thực sự mở trên từng trang.
function mobileFabLabelForPath(pathname: string): string {
  if (pathname.startsWith('/calendar')) return 'Tạo sự kiện mới';
  if (pathname.startsWith('/habits')) return 'Tạo thói quen mới';
  if (pathname.startsWith('/cv')) return 'Ghi CV mới';
  if (pathname.startsWith('/content')) return 'Tạo dàn ý mới';
  if (pathname.startsWith('/movies')) return 'Thêm phim';
  if (pathname.startsWith('/wardrobe')) return 'Thêm món đồ';
  if (pathname.startsWith('/wealth')) return 'Thêm món chờ mua';
  if (pathname.startsWith('/socials')) return 'Thêm tài khoản mạng xã hội';
  if (pathname.startsWith('/saved')) return 'Lưu link mới';
  return 'Thêm nhanh: việc, lịch, chờ mua, link';
}

function defaultQuickCaptureTabForPath(pathname: string): QuickCaptureTab {
  if (pathname.startsWith('/calendar')) return 'event';
  if (pathname.startsWith('/wealth')) return 'cooling';
  if (pathname.startsWith('/saved')) return 'link';
  return 'task';
}

function RouteLoadingFallback() {
  return (
    <div role="status" className="space-y-5" aria-busy="true" aria-label="Đang tải trang">
      <Skeleton className="h-[74px] w-full rounded-xl" />
      <div className="grid gap-4 lg:grid-cols-12">
        <Skeleton className="h-64 lg:col-span-7 rounded-xl" />
        <Skeleton className="h-64 lg:col-span-5 rounded-xl" />
      </div>
    </div>
  );
}

const LS_SIDEBAR = 'nhip:sidebar-collapsed';

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest('[contenteditable="true"]'));
}

function extractSharePrefill(search: string): QuickCapturePrefill | null {
  const params = new URLSearchParams(search);
  const sTitle = params.get('share_title') || '';
  const sText = params.get('share_text') || '';
  const sUrl = params.get('share_url') || '';
  if (!sTitle && !sText && !sUrl) return null;
  const urlMatch = (sUrl || sText).match(/https?:\/\/[^\s]+/);
  const cleanUrl = urlMatch ? urlMatch[0] : '';
  const cleanTitle = [sTitle, sText.replace(cleanUrl, '').trim()].filter(Boolean).join(' · ');
  return { title: cleanTitle, url: cleanUrl, shareTitle: sTitle || undefined };
}

export function AppShell() {
  const location = useLocation();
  const navigate = useNavigate();
  const { authenticated } = useAuth();
  const { preferences } = usePreferences({ enabled: authenticated });
  const showWallpaper = Boolean(preferences.wallpaperEnabled && preferences.wallpaperUrl);
  const fabSuppressed = useMobileFabSuppressed();
  const showMobileFab =
    authenticated &&
    !fabSuppressed &&
    !FAB_HIDDEN_PATHS.some((p) => location.pathname.startsWith(p));

  const [collapsed, setCollapsed] = useState<boolean>(() => {
    try {
      return localStorage.getItem(LS_SIDEBAR) === '1';
    } catch {
      return false;
    }
  });
  const [commandOpen, setCommandOpen] = useState(false);
  const [captureOpen, setCaptureOpen] = useState(false);
  const [captureTab, setCaptureTab] = useState<QuickCaptureTab>('task');
  const [sharePrefill, setSharePrefill] = useState<QuickCapturePrefill | undefined>(undefined);

  const toggleCollapse = useCallback(() => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(LS_SIDEBAR, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  }, []);

  const openQuickCapture = useCallback(
    (tab?: QuickCaptureTab, prefill?: QuickCapturePrefill) => {
      const resolvedTab = tab ?? defaultQuickCaptureTabForPath(location.pathname);
      setCaptureTab(resolvedTab);
      setSharePrefill(prefill);
      setCaptureOpen(true);
    },
    [location.pathname]
  );

  // Legacy URL & PWA Share Target redirects
  useEffect(() => {
    const { pathname, hash, search } = location;
    const share = extractSharePrefill(search);

    if (pathname === '/capture' || (pathname.startsWith('/hub') && share)) {
      const social = share?.url ? parseSocialLink(share.url) : null;
      if (share?.url && social && new URLSearchParams(search).get('auto') === '1') {
        navigate('/saved', {
          replace: true,
          state: { autoSaveLink: { url: share.url, titleHint: share.shareTitle } }
        });
        return;
      }
      const shareTab: QuickCaptureTab = social && social.platform !== 'other' ? 'link' : 'cooling';
      openQuickCapture(share ? shareTab : 'task', share ?? undefined);
      navigate('/', { replace: true });
      return;
    }

    if (pathname === '/hub' || pathname === '/hub/') {
      const h = hash.replace(/^#/, '').toLowerCase();
      if (h === 'content') {
        navigate('/content', { replace: true });
      } else if (h === 'wealth') {
        navigate('/wealth', { replace: true });
      } else {
        navigate('/', { replace: true });
      }
      return;
    }

    if (pathname === '/' && hash) {
      const h = hash.replace(/^#/, '').toLowerCase();
      if (h === 'tuan') navigate('/habits', { replace: true });
      else if (h === 'muc-tieu' || h === 'lo-trinh') navigate('/goals', { replace: true });
      else if (h === 'cv') navigate('/cv', { replace: true });
      else if (h === 'khac') navigate('/settings', { replace: true });
    }
  }, [location, navigate, openQuickCapture]);

  // Global keyboard shortcuts: ⌘K/Ctrl+K, N, T, 1-4, Esc
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandOpen((o) => !o);
        return;
      }

      if (e.key === 'Escape') {
        if (commandOpen) setCommandOpen(false);
        else if (captureOpen) setCaptureOpen(false);
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (commandOpen || captureOpen) return;
      if (isEditableElement(e.target)) return;

      const key = e.key.toLowerCase();
      if (key === 'n') {
        e.preventDefault();
        openQuickCapture();
      } else if (key === 't' || key === '1') {
        e.preventDefault();
        startTransition(() => navigate('/'));
      } else if (key === '2') {
        e.preventDefault();
        startTransition(() => navigate('/calendar'));
      } else if (key === '3') {
        e.preventDefault();
        startTransition(() => navigate('/tasks'));
      } else if (key === '4') {
        e.preventDefault();
        startTransition(() => navigate('/habits'));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [commandOpen, captureOpen, navigate, openQuickCapture]);

  return (
    <div className="min-h-dvh flex bg-bg text-ink relative isolate">
      <AmbientBackdrop
        showWallpaper={showWallpaper}
        wallpaperUrl={preferences.wallpaperUrl}
        wallpaperOpacity={preferences.wallpaperOpacity}
      />

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus:rounded-lg focus:bg-accent focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-accent-fg"
      >
        Bỏ qua tới nội dung chính
      </a>

      <Sidebar
        collapsed={collapsed}
        translucent={showWallpaper}
        onToggleCollapse={toggleCollapse}
        onOpenCommand={() => setCommandOpen(true)}
      />

      <div className="relative z-10 flex-1 min-w-0 flex flex-col">
        <Header
          onOpenCommand={() => setCommandOpen(true)}
          onOpenQuickCapture={() => openQuickCapture()}
        />

        <main
          id="main-content"
          className="flex-1 w-full max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 pt-5 sm:pt-6 pb-28 md:pb-12"
        >
          <ViewTransitionBoundary>
            <Suspense fallback={<RouteLoadingFallback />}>
              <Outlet context={{ openQuickCapture }} />
            </Suspense>
          </ViewTransitionBoundary>
        </main>
      </div>

      {/* Mobile Thumb-Zone Contextual Glass FAB */}
      {showMobileFab && (
        <button
          type="button"
          onClick={() => {
            const ev = new CustomEvent('nhip:mobile-fab', {
              cancelable: true,
              detail: { pathname: location.pathname }
            });
            const handled = !window.dispatchEvent(ev);
            if (!handled) openQuickCapture();
          }}
          aria-label={mobileFabLabelForPath(location.pathname)}
          className="md:hidden fixed right-4 bottom-[calc(5.25rem+env(safe-area-inset-bottom))] z-30 size-12 rounded-xl bg-accent hover:bg-accent-hover text-accent-fg shadow-[var(--shadow-md)] inline-flex items-center justify-center active:scale-95 transition-transform duration-150 cursor-pointer"
        >
          <Plus className="size-5 stroke-[2.25]" aria-hidden="true" />
        </button>
      )}

      <MobileTabBar />

      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        onOpenQuickCapture={openQuickCapture}
      />

      <QuickCaptureSheet
        open={captureOpen}
        onOpenChange={(nextOpen) => {
          setCaptureOpen(nextOpen);
          if (!nextOpen) setSharePrefill(undefined);
        }}
        defaultTab={captureTab}
        sharePrefill={sharePrefill}
      />

      {authenticated && <ZenFocusOverlay />}
    </div>
  );
}
