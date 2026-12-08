import { lazy, Suspense, useEffect, useRef } from 'react';
import { Navigate, Route, Routes, useLocation } from 'react-router';
import { Toaster } from 'sonner';
import { useAuth } from './providers/AuthProvider';
import { useTheme } from './providers/ThemeProvider';
import { AppShell } from './shell/AppShell';
import { PinLock } from './shell/PinLock';
import { Skeleton } from '@/components/ui/skeleton';
import { usePreferences } from '@/features/preferences/queries';

const TodayPage = lazy(() =>
  import('@/features/today/TodayPage').then((m) => ({ default: m.TodayPage }))
);
const CalendarPage = lazy(() =>
  import('@/features/calendar/CalendarPage').then((m) => ({ default: m.CalendarPage }))
);
const TasksPage = lazy(() =>
  import('@/features/tasks/TasksPage').then((m) => ({ default: m.TasksPage }))
);
const HabitsPage = lazy(() =>
  import('@/features/habits/HabitsPage').then((m) => ({ default: m.HabitsPage }))
);
const GoalsPage = lazy(() =>
  import('@/features/goals/GoalsPage').then((m) => ({ default: m.GoalsPage }))
);
const CvPage = lazy(() =>
  import('@/features/cv/CvPage').then((m) => ({ default: m.CvPage }))
);
const WardrobePage = lazy(() =>
  import('@/features/wardrobe/WardrobePage').then((m) => ({ default: m.WardrobePage }))
);
const ContentPage = lazy(() =>
  import('@/features/content/ContentPage').then((m) => ({ default: m.ContentPage }))
);
const WealthPage = lazy(() =>
  import('@/features/wealth/WealthPage').then((m) => ({ default: m.WealthPage }))
);
const SettingsPage = lazy(() =>
  import('@/features/settings/SettingsPage').then((m) => ({ default: m.SettingsPage }))
);
const StyleguidePage = lazy(() =>
  import('@/features/styleguide/StyleguidePage').then((m) => ({ default: m.StyleguidePage }))
);

function PageLoadingFallback() {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Đang tải trang">
      <div className="space-y-2">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-9 w-72" />
      </div>
      <div className="grid gap-4 lg:grid-cols-12">
        <Skeleton className="h-64 lg:col-span-7 rounded-[var(--radius-lg)]" />
        <Skeleton className="h-64 lg:col-span-5 rounded-[var(--radius-lg)]" />
      </div>
    </div>
  );
}

function PreferencesSyncBridge() {
  const { authenticated } = useAuth();
  const { setTheme, setAccent, setReducedMotion } = useTheme();
  const { data } = usePreferences();
  const syncedRef = useRef(false);

  useEffect(() => {
    if (!authenticated || !data || syncedRef.current) return;
    syncedRef.current = true;
    // Only apply server prefs if localStorage did not explicitly override in current browser
    try {
      if (!localStorage.getItem('nhip:theme')) setTheme(data.theme);
      if (!localStorage.getItem('nhip:accent')) setAccent(data.accent);
      if (!localStorage.getItem('nhip:reduced-motion')) setReducedMotion(data.reducedMotion);
    } catch {
      setTheme(data.theme);
      setAccent(data.accent);
      setReducedMotion(data.reducedMotion);
    }
  }, [authenticated, data, setTheme, setAccent, setReducedMotion]);

  return null;
}

export function NhipApp() {
  const { authChecked, authenticated, localDevHintPin, markAuthenticated } = useAuth();
  const { resolvedTheme } = useTheme();
  const location = useLocation();

  const isPublicStyleguide = location.pathname === '/styleguide';

  return (
    <>
      <Toaster
        theme={resolvedTheme}
        position="bottom-right"
        richColors={false}
        toastOptions={{
          classNames: {
            toast:
              'bg-surface text-ink border border-border shadow-[var(--shadow-md)] rounded-[var(--radius-lg)] font-sans text-sm',
            description: 'text-ink-muted text-xs',
            actionButton: 'bg-accent text-accent-fg rounded-md px-2.5 py-1 text-xs font-medium'
          }
        }}
      />

      {authenticated && <PreferencesSyncBridge />}

      {!authChecked && !isPublicStyleguide ? (
        <div className="min-h-dvh bg-bg text-ink-muted flex items-center justify-center text-sm font-sans">
          Đang khởi động Nhịp…
        </div>
      ) : !authenticated && !isPublicStyleguide ? (
        <PinLock localDevHintPin={localDevHintPin} onUnlocked={markAuthenticated} />
      ) : (
        <Suspense fallback={<PageLoadingFallback />}>
          <Routes>
            <Route element={<AppShell />}>
              <Route index element={<TodayPage />} />
              <Route path="/hub/*" element={<TodayPage />} />
              <Route path="/capture" element={<TodayPage />} />
              <Route path="/calendar" element={<CalendarPage />} />
              <Route path="/tasks" element={<TasksPage />} />
              <Route path="/habits" element={<HabitsPage />} />
              <Route path="/goals" element={<GoalsPage />} />
              <Route path="/cv" element={<CvPage />} />
              <Route path="/wardrobe" element={<WardrobePage />} />
              <Route path="/content" element={<ContentPage />} />
              <Route path="/wealth" element={<WealthPage />} />
              <Route path="/settings" element={<SettingsPage />} />
              <Route path="/styleguide" element={<StyleguidePage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      )}
    </>
  );
}
