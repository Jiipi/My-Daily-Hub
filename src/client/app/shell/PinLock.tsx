import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { ArrowRight, Lock, Moon, ShieldCheck, Sun } from 'lucide-react';
import { api } from '@/lib/api';
import { useTheme } from '@/app/providers/ThemeProvider';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/cn';
import { getVnDateParts } from '../../../shared/date-vn';
import { dayOfWeekVn } from '../../../shared/roadmap/logic';
import { WD_FULL } from '../../../shared/roadmap/plan';

interface PinLockProps {
  localDevHintPin: string | null;
  onUnlocked: () => void;
}

function getVnGreeting(hour: number): string {
  if (hour < 5) return 'Đêm muộn yên tĩnh';
  if (hour < 11) return 'Chào buổi sáng';
  if (hour < 14) return 'Buổi trưa nhẹ nhàng';
  if (hour < 18) return 'Chào buổi chiều';
  return 'Buổi tối thư thả';
}

export function PinLock({ localDevHintPin, onUnlocked }: PinLockProps) {
  const { resolvedTheme, toggleTheme } = useTheme();
  const [pin, setPin] = useState(localDevHintPin ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [shakeTick, setShakeTick] = useState(0);
  const [nowParts, setNowParts] = useState(() => getVnDateParts());

  useEffect(() => {
    const id = window.setInterval(() => setNowParts(getVnDateParts()), 30_000);
    return () => window.clearInterval(id);
  }, []);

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
      setShakeTick((n) => n + 1);
    } finally {
      setLoading(false);
    }
  };

  const dow = dayOfWeekVn(nowParts.dateVn);
  const hhmm = `${String(nowParts.hour).padStart(2, '0')}:${String(nowParts.minute).padStart(2, '0')}`;
  const dateText = `${WD_FULL[dow]}, ${Number(nowParts.dateVn.slice(8, 10))} tháng ${Number(nowParts.dateVn.slice(5, 7))}`;
  const greeting = getVnGreeting(nowParts.hour);
  const slotCount = Math.max(4, Math.min(6, pin.length || 4));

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
          <span className="hidden sm:inline text-xs text-ink-muted">· Không gian điều phối cá nhân</span>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          onClick={toggleTheme}
          aria-label={resolvedTheme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}
          className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 rounded-xl"
        >
          {resolvedTheme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
        </Button>
      </header>

      <main className="relative z-10 flex-1 flex flex-col items-center justify-center px-4 py-8 sm:py-12">
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="w-full max-w-sm space-y-6"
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
                    <Lock className="size-4" />
                  </div>
                  <div className="min-w-0">
                    <h1 className="font-display text-xl font-semibold leading-tight text-ink">
                      Mở khóa Nhịp
                    </h1>
                    <p className="text-xs text-ink-muted">
                      Nhập mã PIN cá nhân để vào trạm điều phối
                    </p>
                  </div>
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
                        Điền nhanh
                      </button>
                    )}
                  </div>
                )}

                <form onSubmit={handleSubmit} className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="nhip-pin-input">Mã PIN</Label>
                    <Input
                      id="nhip-pin-input"
                      type="password"
                      inputMode="numeric"
                      autoComplete="current-password"
                      autoFocus
                      value={pin}
                      onChange={(e) => {
                        setPin(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="••••"
                      aria-invalid={Boolean(error)}
                      className="h-12 text-center font-mono text-xl tracking-[0.35em] bg-bg"
                    />

                    {/* Tactile PIN dot visualizer */}
                    <div aria-hidden="true" className="flex items-center justify-center gap-2 pt-0.5">
                      {Array.from({ length: slotCount }).map((_, idx) => {
                        const filled = idx < pin.length;
                        return (
                          <span
                            key={idx}
                            className={cn(
                              'h-1.5 rounded-full transition-all duration-120',
                              filled ? 'w-5 bg-accent' : 'w-2 bg-surface-3'
                            )}
                          />
                        );
                      })}
                    </div>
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

                <div className="pt-1 border-t border-border/70 flex items-center justify-center gap-1.5 text-[11px] text-ink-muted">
                  <ShieldCheck className="size-3.5 text-status-success shrink-0" aria-hidden="true" />
                  <span>Phiên bảo mật riêng tư · Tự lưu cục bộ</span>
                </div>
              </CardContent>
            </Card>
          </motion.div>
        </motion.div>
      </main>
    </div>
  );
}
