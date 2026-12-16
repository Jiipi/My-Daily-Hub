import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ArrowRight,
  Eye,
  EyeOff,
  KeyRound,
  Mail,
  Moon,
  ShieldCheck,
  Sun,
  UserPlus
} from 'lucide-react';
import { api } from '@/lib/api';
import { useTheme } from '@/app/providers/ThemeProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { getVnDateParts } from '../../../shared/date-vn';
import { dayOfWeekVn } from '../../../shared/roadmap/logic';
import { WD_FULL } from '../../../shared/roadmap/plan';
import type { AuthUserView } from '../../../shared/types';

interface LoginPageProps {
  googleEnabled: boolean;
  passwordEnabled: boolean;
  needsInitialSetup: boolean;
  localDevDemoAccount: { email: string; password: string } | null;
  onAuthenticated: (user: AuthUserView) => void;
}

const GOOGLE_ERROR_MESSAGES: Record<string, string> = {
  email_not_allowed:
    'Tài khoản Google này không nằm trong danh sách chủ sở hữu được phép truy cập.',
  email_unverified: 'Email Google chưa được xác minh nên không thể đăng nhập.',
  oauth_state_invalid: 'Phiên xác thực Google đã hết hạn. Vui lòng bấm đăng nhập lại.',
  oauth_denied: 'Bạn đã huỷ bước xác thực với Google.',
  google_not_configured: 'Máy chủ chưa cấu hình Google OAuth Client.',
  owner_allowlist_required: 'Máy chủ chưa cấu hình OWNER_GOOGLE_EMAILS.',
  oauth_failed:
    'Không thể xác thực với Google lúc này. Hãy thử lại hoặc dùng mật khẩu dự phòng.'
};

function getVnGreeting(hour: number): string {
  if (hour < 5) return 'Đêm muộn yên tĩnh';
  if (hour < 11) return 'Chào buổi sáng';
  if (hour < 14) return 'Buổi trưa nhẹ nhàng';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Buổi tối thư thả';
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 24 24" className="size-4.5 shrink-0" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.49 12.27c0-.79-.07-1.55-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.14-4.06 1.14-3.12 0-5.77-2.11-6.71-4.95H1.3v3.09A12 12 0 0 0 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.29 14.28A7.18 7.18 0 0 1 4.91 12c0-.79.14-1.56.38-2.28V6.63H1.3A12 12 0 0 0 0 12c0 1.94.46 3.77 1.3 5.37l3.99-3.09Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.77c1.76 0 3.34.61 4.59 1.79l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.3 6.63l3.99 3.09C6.23 6.88 8.88 4.77 12 4.77Z"
      />
    </svg>
  );
}

export function LoginPage({
  googleEnabled,
  passwordEnabled,
  needsInitialSetup,
  localDevDemoAccount,
  onAuthenticated
}: LoginPageProps) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const [nowParts, setNowParts] = useState(() => getVnDateParts());

  // Login form state
  const [email, setEmail] = useState(localDevDemoAccount?.email ?? '');
  const [password, setPassword] = useState(localDevDemoAccount?.password ?? '');
  const [showPassword, setShowPassword] = useState(false);
  // Khi có Google OAuth, form mật khẩu dự phòng được thu gọn để nút Google là lựa chọn chính.
  const [passwordFormOpen, setPasswordFormOpen] = useState(false);

  // First-time setup state (only when !googleEnabled && needsInitialSetup)
  const [displayName, setDisplayName] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeTick, setShakeTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setNowParts(getVnDateParts()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  // Đọc lỗi OAuth callback (nếu có) và dọn query string sạch đẹp
  useEffect(() => {
    try {
      const url = new URL(window.location.href);
      const authError = url.searchParams.get('authError');
      if (authError) {
        setError(
          GOOGLE_ERROR_MESSAGES[authError] ??
            'Đăng nhập Google chưa hoàn tất. Vui lòng thử lại.'
        );
        url.searchParams.delete('authError');
        const cleaned = `${url.pathname}${url.search}${url.hash}`;
        window.history.replaceState({}, '', cleaned || '/');
      }
    } catch {
      // ignore
    }
  }, []);

  const isSetupMode = needsInitialSetup && !googleEnabled;

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || password.length < 6) return;
    setLoading(true);
    setError(null);
    try {
      const res = await api.loginAccount({
        email: email.trim(),
        password
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Email hoặc mật khẩu chưa đúng.');
      setShakeTick((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  const handleSetupSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim() || !email.trim() || password.length < 8) return;
    if (password !== confirmPassword) {
      setError('Mật khẩu xác nhận không khớp.');
      setShakeTick((n) => n + 1);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api.setupOwnerAccount({
        displayName: displayName.trim(),
        email: email.trim(),
        password
      });
      onAuthenticated(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thiết lập tài khoản.');
      setShakeTick((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  const dow = dayOfWeekVn(nowParts.dateVn);
  const hhmm = `${String(nowParts.hour).padStart(2, '0')}:${String(nowParts.minute).padStart(2, '0')}`;
  const dateText = `${WD_FULL[dow]}, ${Number(nowParts.dateVn.slice(8, 10))} tháng ${Number(nowParts.dateVn.slice(5, 7))}`;
  const greeting = getVnGreeting(nowParts.hour);

  // Form mật khẩu: luôn hiện khi không có Google; có Google thì chỉ hiện khi máy chủ bật mật khẩu dự phòng
  // (hoặc có tài khoản demo DEV) và người dùng chủ động mở ra.
  const passwordLoginAvailable = !googleEnabled || passwordEnabled || Boolean(localDevDemoAccount);
  const showPasswordForm =
    !googleEnabled || (passwordLoginAvailable && (passwordFormOpen || Boolean(localDevDemoAccount)));
  const loginHint = !email.trim()
    ? 'Nhập email để tiếp tục.'
    : password.length > 0 && password.length < 6
      ? 'Mật khẩu cần ít nhất 6 ký tự.'
      : null;
  const setupHint =
    password.length > 0 && password.length < 8
      ? 'Mật khẩu cần ít nhất 8 ký tự.'
      : confirmPassword.length > 0 && confirmPassword !== password
        ? 'Hai mật khẩu chưa khớp nhau.'
        : null;

  return (
    <div className="min-h-dvh bg-bg text-ink flex flex-col relative isolate overflow-hidden">
      <div
        aria-hidden="true"
        className="bento-ambient-mesh fixed inset-0 z-0 pointer-events-none select-none"
      />
      <div
        aria-hidden="true"
        className="paper-grain fixed inset-0 z-0 pointer-events-none opacity-[0.02] dark:opacity-[0.03]"
      />
      <div
        aria-hidden="true"
        className="fixed left-1/2 -translate-x-1/2 -top-36 w-[36rem] h-80 rounded-full blur-3xl z-0 pointer-events-none opacity-45 dark:opacity-35"
        style={{
          background: 'radial-gradient(circle, var(--accent) 0%, transparent 72%)'
        }}
      />

      <header className="relative z-10 mx-3 sm:mx-6 mt-3 h-14 rounded-[20px] glass-panel px-4 sm:px-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span
            aria-hidden="true"
            className="size-7 rounded-xl bg-gradient-to-br from-accent to-accent-hover text-accent-fg shadow-[0_4px_12px_-3px_var(--accent)] inline-flex items-center justify-center font-display text-sm font-bold"
          >
            N
          </span>
          <span className="font-display text-lg font-semibold tracking-tight">Nhịp</span>
          <span className="hidden sm:inline text-xs text-ink-muted">
            · Không gian điều phối cá nhân
          </span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={toggleTheme}
          aria-label={
            resolvedTheme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'
          }
          className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 rounded-xl"
        >
          {resolvedTheme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>
      </header>

      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-8 sm:py-10">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-md space-y-6"
        >
          {/* Serene Clock & Greeting */}
          <div className="text-center space-y-1">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-ink-muted">
              {dateText}
            </p>
            <p className="font-display text-5xl sm:text-6xl font-semibold tracking-tight tabular-nums text-ink leading-none">
              {hhmm}
            </p>
            <p className="text-sm text-ink-secondary pt-1">{greeting}</p>
          </div>

          <motion.div
            key={shakeTick}
            animate={shakeTick > 0 ? { x: [0, -6, 6, -4, 4, 0] } : undefined}
            transition={{ duration: 0.28 }}
          >
            <Card variant="glass" className="w-full">
              <CardContent className="p-6 space-y-5">
                <div className="flex items-center gap-3">
                  <div className="size-10 rounded-xl bg-accent-soft text-accent-soft-fg flex items-center justify-center shrink-0">
                    {isSetupMode ? (
                      <UserPlus className="size-4.5" aria-hidden="true" />
                    ) : (
                      <KeyRound className="size-4.5" aria-hidden="true" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <h1 className="font-display text-xl font-semibold leading-tight text-ink">
                      {isSetupMode ? 'Khởi tạo tài khoản chủ sở hữu' : 'Đăng nhập Nhịp'}
                    </h1>
                    <p className="text-xs text-ink-muted">
                      {isSetupMode
                        ? 'Thiết lập tài khoản riêng tư cho lần mở đầu tiên'
                        : 'Xác thực tài khoản cá nhân để vào trạm điều phối'}
                    </p>
                  </div>
                </div>

                {error && (
                  <p
                    role="alert"
                    className="text-xs font-medium text-status-danger-fg bg-status-danger-soft border border-status-danger/25 rounded-xl px-3.5 py-2.5 leading-relaxed"
                  >
                    {error}
                  </p>
                )}

                {isSetupMode ? (
                  <form onSubmit={handleSetupSubmit} className="space-y-3.5">
                    <div className="space-y-1.5">
                      <Label htmlFor="nhip-setup-name">Tên hiển thị</Label>
                      <Input
                        id="nhip-setup-name"
                        type="text"
                        autoFocus
                        value={displayName}
                        onChange={(e) => {
                          setDisplayName(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="VD: Hưng"
                        className="h-11 bg-bg"
                        required
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="nhip-setup-email">Email</Label>
                      <Input
                        id="nhip-setup-email"
                        type="email"
                        autoComplete="username"
                        value={email}
                        onChange={(e) => {
                          setEmail(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="you@gmail.com"
                        className="h-11 bg-bg"
                        required
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="nhip-setup-password">Mật khẩu (tối thiểu 8 ký tự)</Label>
                      <div className="relative">
                        <Input
                          id="nhip-setup-password"
                          type={showPassword ? 'text' : 'password'}
                          autoComplete="new-password"
                          value={password}
                          onChange={(e) => {
                            setPassword(e.target.value);
                            if (error) setError(null);
                          }}
                          placeholder="••••••••"
                          className="h-11 pr-12 bg-bg"
                          required
                        />
                        <button
                          type="button"
                          onClick={() => setShowPassword((prev) => !prev)}
                          aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                          className="absolute right-1 top-1/2 -translate-y-1/2 size-10 rounded-lg inline-flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                        >
                          {showPassword ? (
                            <EyeOff className="size-4" aria-hidden="true" />
                          ) : (
                            <Eye className="size-4" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="nhip-setup-confirm">Nhập lại mật khẩu</Label>
                      <Input
                        id="nhip-setup-confirm"
                        type={showPassword ? 'text' : 'password'}
                        autoComplete="new-password"
                        value={confirmPassword}
                        onChange={(e) => {
                          setConfirmPassword(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="••••••••"
                        className="h-11 bg-bg"
                        required
                      />
                    </div>

                    {setupHint && (
                      <p className="text-xs text-status-warning-fg" role="status">
                        {setupHint}
                      </p>
                    )}

                    <Button
                      type="submit"
                      disabled={
                        loading ||
                        !displayName.trim() ||
                        !email.trim() ||
                        password.length < 8 ||
                        confirmPassword.length < 8
                      }
                      className="w-full h-11 text-sm font-semibold"
                    >
                      <span>{loading ? 'Đang khởi tạo…' : 'Tạo tài khoản & Vào Nhịp'}</span>
                      <ArrowRight className="size-4" />
                    </Button>
                  </form>
                ) : (
                  <div className="space-y-4">
                    {/* Primary Google OAuth CTA */}
                    {googleEnabled && (
                      <>
                        <a
                          href="/api/auth/google/start"
                          className="w-full min-h-12 px-4 rounded-xl border border-accent/45 bg-surface hover:bg-accent-soft/60 text-ink shadow-[var(--shadow-md)] ring-1 ring-accent/15 transition-all flex items-center justify-center gap-2.5 text-sm font-semibold"
                        >
                          <GoogleMark />
                          <span>Tiếp tục với Google</span>
                        </a>

                        {passwordLoginAvailable && !showPasswordForm && (
                          <button
                            type="button"
                            onClick={() => setPasswordFormOpen(true)}
                            className="w-full min-h-11 rounded-xl text-xs font-medium text-ink-secondary hover:text-ink hover:bg-surface-2/70 transition-colors cursor-pointer"
                          >
                            Đăng nhập bằng mật khẩu dự phòng
                          </button>
                        )}

                        {!passwordLoginAvailable && (
                          <p className="text-[11px] text-ink-muted leading-relaxed text-center">
                            Sau khi vào bằng Google, bạn có thể đặt thêm mật khẩu dự phòng trong Cài đặt
                            để đăng nhập tiện ở tiệm net / máy lạ.
                          </p>
                        )}

                        {showPasswordForm && (
                          <div className="relative flex items-center py-0.5">
                            <div className="flex-1 border-t border-border/80" />
                            <span className="px-3 text-[11px] font-medium text-ink-muted">
                              hoặc dùng mật khẩu dự phòng
                            </span>
                            <div className="flex-1 border-t border-border/80" />
                          </div>
                        )}
                      </>
                    )}

                    {showPasswordForm && localDevDemoAccount && (
                      <div className="rounded-xl border border-border bg-surface-2/80 px-3 py-2 flex items-center justify-between gap-2 text-xs text-ink-secondary">
                        <span className="truncate">
                          Dev:{' '}
                          <strong className="font-mono text-ink">
                            {localDevDemoAccount.email}
                          </strong>
                        </span>
                        {(email !== localDevDemoAccount.email ||
                          password !== localDevDemoAccount.password) && (
                          <button
                            type="button"
                            onClick={() => {
                              setEmail(localDevDemoAccount.email);
                              setPassword(localDevDemoAccount.password);
                              setError(null);
                            }}
                            className="font-semibold text-accent hover:underline cursor-pointer shrink-0"
                          >
                            Điền nhanh
                          </button>
                        )}
                      </div>
                    )}

                    {showPasswordForm && (
                    <form onSubmit={handleLoginSubmit} className="space-y-3.5">
                      <div className="space-y-1.5">
                        <Label htmlFor="nhip-login-email">Email</Label>
                        <div className="relative">
                          <Mail
                            className="size-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 z-10 pointer-events-none"
                            aria-hidden="true"
                          />
                          <Input
                            id="nhip-login-email"
                            type="email"
                            autoComplete="username"
                            autoFocus={!googleEnabled}
                            value={email}
                            onChange={(e) => {
                              setEmail(e.target.value);
                              if (error) setError(null);
                            }}
                            placeholder="you@gmail.com"
                            aria-invalid={Boolean(error)}
                            className="h-11 pl-10 bg-bg"
                          />
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        <Label htmlFor="nhip-login-password">Mật khẩu</Label>
                        <div className="relative">
                          <Input
                            id="nhip-login-password"
                            type={showPassword ? 'text' : 'password'}
                            autoComplete="current-password"
                            value={password}
                            onChange={(e) => {
                              setPassword(e.target.value);
                              if (error) setError(null);
                            }}
                            placeholder="Nhập mật khẩu tài khoản"
                            aria-invalid={Boolean(error)}
                            className="h-11 pr-12 bg-bg"
                          />
                          <button
                            type="button"
                            onClick={() => setShowPassword((prev) => !prev)}
                            aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                            className="absolute right-1 top-1/2 -translate-y-1/2 size-10 rounded-lg inline-flex items-center justify-center text-ink-muted hover:text-ink cursor-pointer"
                          >
                            {showPassword ? (
                              <EyeOff className="size-4" aria-hidden="true" />
                            ) : (
                              <Eye className="size-4" aria-hidden="true" />
                            )}
                          </button>
                        </div>
                      </div>

                      {loginHint && password.length > 0 && (
                        <p className="text-xs text-status-warning-fg" role="status">
                          {loginHint}
                        </p>
                      )}

                      <Button
                        type="submit"
                        disabled={loading || !email.trim() || password.length < 6}
                        className="w-full h-11 text-sm font-semibold"
                      >
                        <span>{loading ? 'Đang đăng nhập…' : 'Đăng nhập'}</span>
                        <ArrowRight className="size-4" />
                      </Button>
                    </form>
                    )}
                  </div>
                )}

                <div className="pt-2 border-t border-border/70 flex items-center justify-center gap-1.5 text-[11px] text-ink-muted">
                  <ShieldCheck
                    className="size-3.5 text-status-success shrink-0"
                    aria-hidden="true"
                  />
                  <span>Đăng nhập riêng tư · Chỉ dành cho chủ tài khoản</span>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        </motion.div>
      </main>
    </div>
  );
}
