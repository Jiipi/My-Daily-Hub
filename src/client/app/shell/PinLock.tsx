import React, { useState } from 'react';
import { ArrowRight, Lock, Moon, Sparkles, Sun } from 'lucide-react';
import { api } from '@/lib/api';
import { useTheme } from '@/app/providers/ThemeProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

interface PinLockProps {
  localDevHintPin: string | null;
  onUnlocked: () => void;
}

export function PinLock({ localDevHintPin, onUnlocked }: PinLockProps) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const [pin, setPin] = useState(localDevHintPin ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pin.trim().length < 4) return;
    setLoading(true);
    setError(null);
    try {
      await api.login(pin.trim());
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể mở khóa bằng mã PIN này.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-bg text-ink flex flex-col">
      <header className="h-14 border-b border-border px-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="size-2.5 rounded-full bg-accent" aria-hidden="true" />
          <span className="font-display text-lg font-semibold tracking-tight">Nhịp</span>
        </div>
        <div className="flex items-center gap-2">
          <a
            href="/classic"
            className="text-xs font-medium text-ink-muted hover:text-ink px-2.5 py-1.5 rounded-md transition-colors"
          >
            Bản cũ
          </a>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={toggleTheme}
            aria-label={resolvedTheme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
          >
            {resolvedTheme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
          </Button>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <Card className="w-full max-w-sm rounded-[var(--radius-xl)] shadow-[var(--shadow-md)]">
          <CardContent className="p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="size-11 rounded-xl bg-accent-soft text-accent-soft-fg flex items-center justify-center shrink-0">
                <Lock className="size-5" />
              </div>
              <div>
                <h1 className="font-display text-2xl font-semibold leading-tight text-ink">
                  Mở khóa Nhịp
                </h1>
                <p className="text-xs text-ink-muted mt-0.5">
                  Lịch · Việc · Thói quen · Lộ trình 90 ngày
                </p>
              </div>
            </div>

            <p className="text-sm text-ink-secondary leading-relaxed">
              Nhập mã PIN cá nhân để truy cập không gian làm việc và dữ liệu SQLite riêng trên VPS.
            </p>

            {localDevHintPin && (
              <div className="rounded-lg border border-border bg-surface-2 px-3 py-2.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs text-ink-secondary">
                  <Sparkles className="size-3.5 text-accent shrink-0" />
                  <span>
                    Chế độ cục bộ · PIN mẫu:{' '}
                    <strong className="font-mono text-ink">{localDevHintPin}</strong>
                  </span>
                </div>
                {pin !== localDevHintPin && (
                  <button
                    type="button"
                    onClick={() => setPin(localDevHintPin)}
                    className="text-xs font-semibold text-accent hover:underline cursor-pointer"
                  >
                    Điền
                  </button>
                )}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="nhip-pin-input">Mã PIN</Label>
                <Input
                  id="nhip-pin-input"
                  type="password"
                  inputMode="numeric"
                  autoComplete="current-password"
                  autoFocus
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                  placeholder="••••"
                  aria-invalid={Boolean(error)}
                  className="h-11 text-center font-mono text-lg tracking-[0.28em]"
                />
              </div>

              {error && (
                <p
                  role="alert"
                  className="text-xs font-medium text-status-danger-fg bg-status-danger-soft border border-status-danger/25 rounded-lg px-3 py-2"
                >
                  {error}
                </p>
              )}

              <Button
                type="submit"
                disabled={loading || pin.trim().length < 4}
                className="w-full h-11 text-sm font-semibold"
              >
                <span>{loading ? 'Đang xác thực…' : 'Vào không gian Nhịp'}</span>
                <ArrowRight className="size-4" />
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
