import { startTransition } from 'react';
import { useNavigate } from 'react-router';
import { ArrowLeft, Palette } from 'lucide-react';
import type { NavItemConfig } from '@/app/nav-config';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';

interface DomainPlaceholderPageProps {
  nav: NavItemConfig;
  phaseNote: string;
}

export function DomainPlaceholderPage({ nav, phaseNote }: DomainPlaceholderPageProps) {
  const navigate = useNavigate();
  const Icon = nav.icon;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="text-xs font-mono text-accent uppercase tracking-wider">{phaseNote}</div>
        <h1 className="font-display text-3xl font-semibold tracking-tight text-ink flex items-center gap-3">
          <Icon className="size-6 text-accent shrink-0" />
          <span>{nav.label}</span>
        </h1>
        <p className="text-sm text-ink-secondary max-w-2xl">{nav.description}</p>
      </div>

      <Card>
        <CardContent className="py-10 flex flex-col items-center text-center gap-4">
          <div className="size-12 rounded-2xl bg-accent-soft text-accent-soft-fg flex items-center justify-center">
            <Icon className="size-6" />
          </div>
          <div className="space-y-1 max-w-md">
            <p className="text-base font-semibold text-ink">Khung không gian {nav.label} đã sẵn sàng</p>
            <p className="text-sm text-ink-muted">
              Đang chờ bạn duyệt giao diện tại Điểm dừng A trước khi lắp đầy đủ tương tác chi tiết theo {phaseNote}.
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => startTransition(() => navigate('/'))}
            >
              <ArrowLeft className="size-4" />
              <span>Về Hôm nay</span>
            </Button>
            <Button
              size="sm"
              onClick={() => startTransition(() => navigate('/styleguide'))}
            >
              <Palette className="size-4" />
              <span>Xem Styleguide</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
