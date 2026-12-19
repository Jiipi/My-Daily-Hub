import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { Route, Routes, useLocation } from 'react-router';
import { Toaster } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';
import { NotFoundPage } from './pages/NotFoundPage';
import { useAuth } from './providers/AuthProvider';
import { useTheme } from './providers/ThemeProvider';
import { AppShell } from './shell/AppShell';

const LoginPage = lazy(() =>
  import('./shell/LoginPage').then((m) => ({ default: m.LoginPage }))
);
import {
  clearCachedPreferences,
  usePreferences,
  useUpdatePreferences
} from '@/features/preferences/queries';
import { recordCommandHabit } from './route-prefetch';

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
const SocialsPage = lazy(() =>
  import('@/features/socials/SocialsPage').then((m) => ({ default: m.SocialsPage }))
);
const StreamPage = lazy(() =>
  import('@/features/stream/StreamPage').then((m) => ({ default: m.StreamPage }))
);
const MoviesPage = lazy(() =>
  import('@/features/movies/MoviesPage').then((m) => ({ default: m.MoviesPage }))
);
const GenshinPage = lazy(() =>
  import('@/features/genshin/GenshinPage').then((m) => ({ default: m.GenshinPage }))
);
const GoogleDrivePage = lazy(() =>
  import('@/features/gdrive/GoogleDrivePage').then((m) => ({ default: m.GoogleDrivePage }))
);
const SavedLinksPage = lazy(() =>
  import('@/features/saved/SavedLinksPage').then((m) => ({ default: m.SavedLinksPage }))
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

function PreferencesSyncBridge() {
  const { authenticated } = useAuth();
  const {
    theme,
    accent,
    customAccentHex,
    density,
    reducedMotion,
    setTheme,
    setAccent,
    setCustomAccentHex,
    setDensity,
    setReducedMotion
  } = useTheme();
  const { data, isFetched } = usePreferences();
  const updatePreferences = useUpdatePreferences();
  const syncedRef = useRef(false);
  const lastPersistedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!authenticated || !data || !isFetched || syncedRef.current) return;
    syncedRef.current = true;
    const serverHex = data.customAccentHex || '#cc785c';
    const serverDensity = data.density || 'comfortable';
    try {
      if (!localStorage.getItem('nhip:theme')) setTheme(data.theme);
      if (!localStorage.getItem('nhip:accent')) setAccent(data.accent);
      if (!localStorage.getItem('nhip:custom-accent') && data.customAccentHex) {
        setCustomAccentHex(serverHex);
      }
      if (!localStorage.getItem('nhip:density') && data.density) {
        setDensity(serverDensity);
      }
      if (!localStorage.getItem('nhip:reduced-motion')) setReducedMotion(data.reducedMotion);
    } catch {
      setTheme(data.theme);
      setAccent(data.accent);
      if (data.customAccentHex) setCustomAccentHex(serverHex);
      if (data.density) setDensity(serverDensity);
      setReducedMotion(data.reducedMotion);
    }
    lastPersistedKeyRef.current = `${data.theme}:${data.accent}:${serverHex}:${serverDensity}:${data.reducedMotion}`;
  }, [
    authenticated,
    data,
    isFetched,
    setTheme,
    setAccent,
    setCustomAccentHex,
    setDensity,
    setReducedMotion
  ]);

  useEffect(() => {
    if (!authenticated || !data || !isFetched || !syncedRef.current) return;
    const nextKey = `${theme}:${accent}:${customAccentHex}:${density}:${reducedMotion}`;
    if (lastPersistedKeyRef.current === nextKey) return;
    const serverHex = data.customAccentHex || '#cc785c';
    const serverDensity = data.density || 'comfortable';
    if (
      data.theme === theme &&
      data.accent === accent &&
      serverHex === customAccentHex &&
      serverDensity === density &&
      data.reducedMotion === reducedMotion
    ) {
      lastPersistedKeyRef.current = nextKey;
      return;
    }
    lastPersistedKeyRef.current = nextKey;
    const timer = window.setTimeout(() => {
      updatePreferences.mutate({ theme, accent, customAccentHex, density, reducedMotion });
    }, 320);
    return () => window.clearTimeout(timer);
  }, [
    authenticated,
    data,
    isFetched,
    theme,
    accent,
    customAccentHex,
    density,
    reducedMotion,
    updatePreferences
  ]);

  return null;
}

function AuthCacheHygieneBridge({ authenticated }: { authenticated: boolean }) {
  const queryClient = useQueryClient();
  const wasAuthenticatedRef = useRef(authenticated);

  useEffect(() => {
    if (wasAuthenticatedRef.current && !authenticated) {
      clearCachedPreferences();
      queryClient.clear();
    }
    wasAuthenticatedRef.current = authenticated;
  }, [authenticated, queryClient]);

  return null;
}

function useIsMobileViewport(): boolean {
  const [isMobile, setIsMobile] = useState(() =>
    typeof window !== 'undefined' ? window.matchMedia('(max-width: 767px)').matches : false
  );

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 767px)');
    const onChange = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    setIsMobile(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  return isMobile;
}

export function NhipApp() {
  const {
    authChecked,
    authenticated,
    googleEnabled,
    passwordEnabled,
    needsInitialSetup,
    localDevDemoAccount,
    markAuthenticated
  } = useAuth();
  const { resolvedTheme } = useTheme();
  const location = useLocation();
  const isMobile = useIsMobileViewport();

  useEffect(() => {
    if (authenticated) {
      recordCommandHabit('route', location.pathname);
    }
  }, [authenticated, location.pathname]);

  const isPublicStyleguide = location.pathname === '/styleguide';

  return (
    <>
      <Toaster
        theme={resolvedTheme}
        position={isMobile ? 'top-center' : 'bottom-right'}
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

      <AuthCacheHygieneBridge authenticated={authenticated} />
      {authenticated && <PreferencesSyncBridge />}

      {!authChecked && !isPublicStyleguide ? (
        <div className="min-h-dvh bg-bg text-ink-muted flex items-center justify-center text-sm font-sans">
          Đang khởi động Nhịp…
        </div>
      ) : !authenticated && !isPublicStyleguide ? (
        <Suspense
          fallback={
            <div className="min-h-dvh bg-bg text-ink-muted flex items-center justify-center text-sm font-sans">
              Đang tải trang đăng nhập…
            </div>
          }
        >
          <LoginPage
            googleEnabled={googleEnabled}
            passwordEnabled={passwordEnabled}
            needsInitialSetup={needsInitialSetup}
            localDevDemoAccount={localDevDemoAccount}
            onAuthenticated={markAuthenticated}
          />
        </Suspense>
      ) : (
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
            <Route path="/socials" element={<SocialsPage />} />
            <Route path="/stream" element={<StreamPage />} />
            <Route path="/movies" element={<MoviesPage />} />
            <Route path="/genshin" element={<GenshinPage />} />
            <Route path="/drive" element={<GoogleDrivePage />} />
            <Route path="/saved" element={<SavedLinksPage />} />
            <Route path="/wealth" element={<WealthPage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/styleguide" element={<StyleguidePage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      )}
    </>
  );
}
