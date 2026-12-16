import React, { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CheckCircle2,
  KeyRound,
  Laptop,
  Loader2,
  LogOut,
  ShieldCheck,
  Smartphone,
  Trash2,
  UserCheck
} from 'lucide-react';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { useAuth } from '@/app/providers/AuthProvider';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { ErrorState } from '@/components/ui/state-blocks';

const AUTH_SESSIONS_KEY = ['auth', 'sessions'] as const;

function parseDeviceLabel(ua: string): { label: string; isMobile: boolean } {
  const lower = ua.toLowerCase();
  const isMobile = /iphone|ipad|android|mobile/.test(lower);

  let os = 'Thiết bị';
  if (/iphone|ipad/.test(lower)) os = 'iOS';
  else if (/android/.test(lower)) os = 'Android';
  else if (/windows/.test(lower)) os = 'Windows';
  else if (/mac os x|macintosh/.test(lower)) os = 'macOS';
  else if (/linux/.test(lower)) os = 'Linux';

  let browser = 'Trình duyệt';
  if (/edg\//.test(lower)) browser = 'Edge';
  else if (/chrome\//.test(lower) && !/edg\//.test(lower)) browser = 'Chrome';
  else if (/firefox\//.test(lower)) browser = 'Firefox';
  else if (/safari\//.test(lower) && !/chrome\//.test(lower)) browser = 'Safari';
  else if (/curl|playwright|node/.test(lower)) browser = 'Tự động / CLI';

  return { label: `${browser} · ${os}`, isMobile };
}

function formatShortVnTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return iso;
  try {
    return new Intl.DateTimeFormat('vi-VN', {
      timeZone: 'Asia/Ho_Chi_Minh',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit'
    }).format(new Date(ms));
  } catch {
    return iso.slice(0, 16).replace('T', ' ');
  }
}

export function AccountSecuritySection() {
  const queryClient = useQueryClient();
  const { user, updateCurrentUser, logout } = useAuth();
  const [avatarFailed, setAvatarFailed] = useState(false);

  const [displayNameDraft, setDisplayNameDraft] = useState(user?.displayName ?? '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  useEffect(() => {
    setDisplayNameDraft(user?.displayName ?? '');
    setAvatarFailed(false);
  }, [user?.displayName, user?.avatarUrl]);

  const sessionsQuery = useQuery({
    queryKey: AUTH_SESSIONS_KEY,
    queryFn: () => api.getAuthSessions()
  });

  const updateProfileMutation = useMutation({
    mutationFn: (displayName: string) => api.updateAccountProfile({ displayName }),
    onSuccess: (res) => {
      updateCurrentUser(res.user);
      toast.success('Đã cập nhật tên hiển thị');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không thể cập nhật tên hiển thị');
    }
  });

  const updatePasswordMutation = useMutation({
    mutationFn: (payload: { currentPassword?: string; newPassword: string }) =>
      api.updateAccountPassword(payload),
    onSuccess: (res) => {
      updateCurrentUser(res.user);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      toast.success(
        user?.hasPassword ? 'Đã đổi mật khẩu tài khoản' : 'Đã tạo mật khẩu dự phòng thành công'
      );
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không thể cập nhật mật khẩu');
    }
  });

  const revokeOneMutation = useMutation({
    mutationFn: (sessionId: string) => api.revokeAuthSession(sessionId),
    onSuccess: (res) => {
      if (res.revokedCurrent) {
        void logout();
        return;
      }
      void queryClient.invalidateQueries({ queryKey: AUTH_SESSIONS_KEY });
      toast.success('Đã đăng xuất thiết bị đó');
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không thể thu hồi phiên');
    }
  });

  const revokeOthersMutation = useMutation({
    mutationFn: () => api.revokeOtherAuthSessions(),
    onSuccess: (res) => {
      void queryClient.invalidateQueries({ queryKey: AUTH_SESSIONS_KEY });
      toast.success(
        res.revokedCount > 0
          ? `Đã đăng xuất ${res.revokedCount} thiết bị khác`
          : 'Không có thiết bị khác đang đăng nhập'
      );
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : 'Không thể đăng xuất thiết bị khác');
    }
  });

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = displayNameDraft.trim();
    if (!clean || clean === user?.displayName) return;
    updateProfileMutation.mutate(clean);
  };

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword.length < 8) {
      toast.error('Mật khẩu mới cần tối thiểu 8 ký tự.');
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error('Mật khẩu xác nhận chưa khớp.');
      return;
    }
    if (user?.hasPassword && !currentPassword) {
      toast.error('Vui lòng nhập mật khẩu hiện tại.');
      return;
    }
    updatePasswordMutation.mutate({
      ...(user?.hasPassword ? { currentPassword } : {}),
      newPassword
    });
  };

  const sessions = sessionsQuery.data?.sessions ?? [];
  const otherSessionsCount = sessions.filter((s) => !s.isCurrent).length;
  const initials = (user?.displayName || user?.email || 'N').trim().slice(0, 1).toUpperCase();

  return (
    <div id="account" className="grid gap-5 lg:grid-cols-2 items-start">
      {/* Card 1: Tài khoản & Mật khẩu dự phòng */}
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <ShieldCheck className="size-4 text-accent" aria-hidden="true" />
            <span>Tài khoản &amp; Mật khẩu dự phòng</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Identity Banner */}
          <div className="flex items-center gap-3 rounded-xl border border-border/80 bg-surface-2/50 p-3">
            {user?.avatarUrl && !avatarFailed ? (
              <img
                src={user.avatarUrl}
                alt={user.displayName}
                referrerPolicy="no-referrer"
                onError={() => setAvatarFailed(true)}
                className="size-11 rounded-full object-cover border border-border shrink-0"
              />
            ) : (
              <span
                aria-hidden="true"
                className="size-11 rounded-full bg-accent text-accent-fg font-display text-base font-bold inline-flex items-center justify-center shrink-0"
              >
                {initials}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-ink truncate">
                {user?.displayName ?? 'Chủ sở hữu'}
              </p>
              <p className="text-xs text-ink-muted truncate">{user?.email ?? '—'}</p>
              <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                {user?.googleLinked && (
                  <Badge className="bg-status-success-soft text-status-success-fg border border-status-success/30 text-[10px]">
                    <CheckCircle2 className="size-3 mr-1" aria-hidden="true" />
                    Đã liên kết Google
                  </Badge>
                )}
                <Badge
                  className={
                    user?.hasPassword
                      ? 'bg-accent-soft text-accent-soft-fg border border-accent/25 text-[10px]'
                      : 'bg-surface-2 text-ink-muted border border-border text-[10px]'
                  }
                >
                  {user?.hasPassword ? 'Đã bật mật khẩu dự phòng' : 'Chưa đặt mật khẩu dự phòng'}
                </Badge>
              </div>
            </div>
          </div>

          {/* Display Name Edit */}
          <form onSubmit={handleProfileSubmit} className="space-y-2">
            <Label htmlFor="acct-display-name" className="text-xs">
              Tên hiển thị
            </Label>
            <div className="flex items-center gap-2">
              <Input
                id="acct-display-name"
                value={displayNameDraft}
                onChange={(e) => setDisplayNameDraft(e.target.value)}
                maxLength={80}
                className="h-10 sm:h-9 text-xs bg-bg"
                placeholder="Tên của bạn"
              />
              <Button
                type="submit"
                size="sm"
                variant="outline"
                disabled={
                  updateProfileMutation.isPending ||
                  !displayNameDraft.trim() ||
                  displayNameDraft.trim() === user?.displayName
                }
                className="min-h-10 sm:min-h-9 shrink-0"
              >
                {updateProfileMutation.isPending ? (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <UserCheck className="size-3.5" aria-hidden="true" />
                )}
                <span>Lưu tên</span>
              </Button>
            </div>
          </form>

          {/* Backup Password Form */}
          <form
            onSubmit={handlePasswordSubmit}
            className="space-y-3 pt-3 border-t border-border/80"
          >
            <div className="space-y-0.5">
              <p className="text-xs font-semibold text-ink flex items-center gap-1.5">
                <KeyRound className="size-3.5 text-accent" aria-hidden="true" />
                <span>
                  {user?.hasPassword ? 'Đổi mật khẩu tài khoản' : 'Tạo mật khẩu dự phòng'}
                </span>
              </p>
              <p className="text-[11px] text-ink-muted leading-relaxed">
                Dùng mật khẩu này khi mở Nhịp ở tiệm net hoặc máy tính công cộng mà không cần đăng
                nhập Gmail cá nhân.
              </p>
            </div>

            {user?.hasPassword && (
              <div className="space-y-1">
                <Label htmlFor="acct-pw-current" className="text-xs">
                  Mật khẩu hiện tại
                </Label>
                <Input
                  id="acct-pw-current"
                  type="password"
                  autoComplete="current-password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  className="h-10 sm:h-9 text-xs bg-bg"
                />
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <Label htmlFor="acct-pw-new" className="text-xs">
                  Mật khẩu mới (≥ 8 ký tự)
                </Label>
                <Input
                  id="acct-pw-new"
                  type="password"
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-10 sm:h-9 text-xs bg-bg"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="acct-pw-confirm" className="text-xs">
                  Xác nhận mật khẩu
                </Label>
                <Input
                  id="acct-pw-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="h-10 sm:h-9 text-xs bg-bg"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void logout()}
                className="min-h-10 sm:min-h-9 text-status-danger-fg hover:bg-status-danger-soft hover:text-status-danger-fg"
              >
                <LogOut className="size-3.5" aria-hidden="true" />
                <span>Đăng xuất thiết bị này</span>
              </Button>

              <Button
                type="submit"
                size="sm"
                disabled={
                  updatePasswordMutation.isPending ||
                  newPassword.length < 8 ||
                  confirmPassword.length < 8
                }
                className="min-h-10 sm:min-h-9"
              >
                {updatePasswordMutation.isPending && (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                )}
                <span>{user?.hasPassword ? 'Cập nhật mật khẩu' : 'Lưu mật khẩu dự phòng'}</span>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Card 2: Thiết bị đang đăng nhập */}
      <Card id="security" className="min-w-0">
        <CardHeader className="flex flex-row items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base">
            <Laptop className="size-4 text-accent" aria-hidden="true" />
            <span>Thiết bị đang đăng nhập</span>
          </CardTitle>
          {otherSessionsCount > 0 && (
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={revokeOthersMutation.isPending}
              onClick={() => revokeOthersMutation.mutate()}
              className="text-status-danger-fg hover:bg-status-danger-soft"
            >
              {revokeOthersMutation.isPending ? (
                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
              ) : (
                <LogOut className="size-3" aria-hidden="true" />
              )}
              <span>Đăng xuất {otherSessionsCount} thiết bị khác</span>
            </Button>
          )}
        </CardHeader>
        <CardContent className="space-y-3">
          <p className="text-xs text-ink-muted">
            Quản lý các trình duyệt đang giữ phiên đăng nhập Nhịp. Khi vừa dùng xong ở tiệm net, bạn
            có thể đăng xuất từ xa ngay tại đây.
          </p>

          {sessionsQuery.isLoading ? (
            <div className="space-y-2">
              <Skeleton className="h-14 w-full rounded-xl" />
              <Skeleton className="h-14 w-full rounded-xl" />
            </div>
          ) : sessionsQuery.isError ? (
            <ErrorState
              compact
              title="Không tải được danh sách phiên đăng nhập"
              description={
                sessionsQuery.error instanceof Error
                  ? sessionsQuery.error.message
                  : 'Kết nối tạm gián đoạn.'
              }
              onRetry={() => void sessionsQuery.refetch()}
            />
          ) : sessions.length === 0 ? (
            <p className="text-xs text-ink-muted py-4 text-center">
              Không có phiên hoạt động nào.
            </p>
          ) : (
            <div className="space-y-2">
              {sessions.map((sess) => {
                const parsed = parseDeviceLabel(sess.userAgent);
                const DeviceIcon = parsed.isMobile ? Smartphone : Laptop;
                return (
                  <div
                    key={sess.id}
                    className="rounded-xl border border-border/80 bg-bg px-3 py-2.5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="size-9 rounded-lg bg-surface-2 text-ink-secondary inline-flex items-center justify-center shrink-0">
                        <DeviceIcon className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-semibold text-ink truncate">
                            {parsed.label}
                          </span>
                          {sess.isCurrent && (
                            <Badge className="bg-status-success-soft text-status-success-fg border border-status-success/30 text-[10px]">
                              Thiết bị này
                            </Badge>
                          )}
                          <Badge className="bg-surface-2 text-ink-secondary border border-border text-[10px]">
                            {sess.loginMethod === 'google' ? 'Google' : 'Mật khẩu'}
                          </Badge>
                        </div>
                        <p className="text-[11px] text-ink-muted font-mono truncate mt-0.5">
                          IP {sess.ipHint} · Hoạt động {formatShortVnTime(sess.lastSeenAt)}
                        </p>
                      </div>
                    </div>

                    {!sess.isCurrent && (
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={revokeOneMutation.isPending}
                        onClick={() => revokeOneMutation.mutate(sess.id)}
                        aria-label={`Đăng xuất phiên ${parsed.label}`}
                        className="shrink-0 text-status-danger-fg hover:bg-status-danger-soft"
                      >
                        <Trash2 className="size-3" aria-hidden="true" />
                        <span>Đăng xuất</span>
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
