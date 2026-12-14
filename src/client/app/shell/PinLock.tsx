import React, { useState } from 'react';
import { ArrowRight, Lock, Moon, Sun } from 'lucide-react';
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
      setError(err instanceof Error ? err.message : 'Mã PIN không đúng.');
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
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={toggleTheme}
          aria-label={resolvedTheme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
        >
          {resolvedTheme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-10">
        <Card className="w-full max-w-sm rounded-[var(--radius-xl)] shadow-[var(--shadow-md)]">
          <CardContent className="p-6 space-y-5">
            <div className="flex items-center gap-3">
              <div className="size-10 rounded-xl bg-accent-soft text-accent-soft-fg flex items-center justify-center shrink-0">
                <Lock className="size-5" />
              </div>
              <h1 className="font-display text-2xl font-semibold leading-tight text-ink">
                Mở khóa Nhịp
              </h1>
            </div>

            {localDevHintPin && (
              <div className="rounded-lg border border-border bg-surface-2 px-3 py-2 flex items-center justify-between gap-2 text-xs text-ink-secondary">
                <span>
                  PIN dev: <strong className="font-mono text-ink">{localDevHintPin}</strong>
                </span>
                {pin !== localDevHintPin && (
                  <button
                    type="button"
                    onClick={() => setPin(localDevHintPin)}
                    className="font-semibold text-accent hover:underline cursor-pointer"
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
                <span>{loading ? 'Đang mở khóa…' : 'Mở khóa'}</span>
                <ArrowRight className="size-4" />
              </Button>
            </form>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
