import { Navigate, Route, Routes, useLocation } from 'react-router';
import { Toaster } from 'sonner';
import { NAV_ITEMS } from './nav-config';
import { useAuth } from './providers/AuthProvider';
import { useTheme } from './providers/ThemeProvider';
import { AppShell } from './shell/AppShell';
import { PinLock } from './shell/PinLock';
import { DomainPlaceholderPage } from './pages/DomainPlaceholderPage';
import { TodayShellPreview } from './pages/TodayShellPreview';
import { StyleguidePage } from '@/features/styleguide/StyleguidePage';

const PHASE_NOTES: Record<string, string> = {
  calendar: 'Giai đoạn 4 · Lịch',
  tasks: 'Giai đoạn 5 · Việc & MITs',
  habits: 'Giai đoạn 7 · Thói quen & Tuần',
  goals: 'Giai đoạn 7 · Mục tiêu 90 ngày',
  cv: 'Giai đoạn 7 · Nhật ký CV',
  wardrobe: 'Giai đoạn 8 · Tủ đồ Đà Nẵng',
  content: 'Giai đoạn 8 · Nội dung & Hook',
  wealth: 'Giai đoạn 8 · Ví & Deal',
  settings: 'Giai đoạn 9 · Cài đặt & Nhập dữ liệu'
};

function navOf(id: string) {
  return NAV_ITEMS.find((i) => i.id === id)!;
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

      {!authChecked && !isPublicStyleguide ? (
        <div className="min-h-dvh bg-bg text-ink-muted flex items-center justify-center text-sm font-sans">
          Đang khởi động Nhịp…
        </div>
      ) : !authenticated && !isPublicStyleguide ? (
        <PinLock localDevHintPin={localDevHintPin} onUnlocked={markAuthenticated} />
      ) : (
        <Routes>
          <Route element={<AppShell />}>
            <Route index element={<TodayShellPreview />} />
            <Route path="/hub/*" element={<TodayShellPreview />} />
            <Route path="/capture" element={<TodayShellPreview />} />
            <Route
              path="/calendar"
              element={<DomainPlaceholderPage nav={navOf('calendar')} phaseNote={PHASE_NOTES.calendar} />}
            />
            <Route
              path="/tasks"
              element={<DomainPlaceholderPage nav={navOf('tasks')} phaseNote={PHASE_NOTES.tasks} />}
            />
            <Route
              path="/habits"
              element={<DomainPlaceholderPage nav={navOf('habits')} phaseNote={PHASE_NOTES.habits} />}
            />
            <Route
              path="/goals"
              element={<DomainPlaceholderPage nav={navOf('goals')} phaseNote={PHASE_NOTES.goals} />}
            />
            <Route
              path="/cv"
              element={<DomainPlaceholderPage nav={navOf('cv')} phaseNote={PHASE_NOTES.cv} />}
            />
            <Route
              path="/wardrobe"
              element={<DomainPlaceholderPage nav={navOf('wardrobe')} phaseNote={PHASE_NOTES.wardrobe} />}
            />
            <Route
              path="/content"
              element={<DomainPlaceholderPage nav={navOf('content')} phaseNote={PHASE_NOTES.content} />}
            />
            <Route
              path="/wealth"
              element={<DomainPlaceholderPage nav={navOf('wealth')} phaseNote={PHASE_NOTES.wealth} />}
            />
            <Route
              path="/settings"
              element={<DomainPlaceholderPage nav={navOf('settings')} phaseNote={PHASE_NOTES.settings} />}
            />
            <Route path="/styleguide" element={<StyleguidePage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      )}
    </>
  );
}
