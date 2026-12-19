import { startTransition } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { ArrowLeft, CalendarDays, Compass } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

export function NotFoundPage() {
  const location = useLocation();
  const navigate = useNavigate();

  return (
    <div className="py-12 flex items-center justify-center">
      <Card className="w-full max-w-lg">
        <CardContent className="p-8 space-y-5 text-center">
          <div className="mx-auto size-11 rounded-full bg-surface-2 text-ink border border-border flex items-center justify-center">
            <Compass className="size-5" aria-hidden="true" />
          </div>

          <div className="space-y-1.5">
            <p className="font-mono text-xs uppercase tracking-widest text-accent font-medium">
              404 · Không tìm thấy trang
            </p>
            <h1 className="font-display text-[28px] font-normal tracking-tight text-ink">
              Đường dẫn này không tồn tại trong Nhịp
            </h1>
            <p className="text-sm text-ink-secondary">
              Không có mục nào khớp với{' '}
              <code className="font-mono text-xs rounded bg-surface-2 border border-border px-1.5 py-0.5 text-ink">
                {location.pathname}
              </code>
              .
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
            <Button
              type="button"
              onClick={() => startTransition(() => navigate('/'))}
            >
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Về trang Hôm nay</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => startTransition(() => navigate('/calendar'))}
            >
              <CalendarDays className="size-4" aria-hidden="true" />
              <span>Mở Lịch</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
