import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Plus,
  Trash2,
  Wrench,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { useTodayVn } from '@/lib/use-today-vn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { formatDdMmYyyyVn, formatSmartDateVn } from '../../../shared/date-vn';
import type { MaintenanceAsset, MaintenanceCategory } from '../../../shared/types';
import {
  useCreateMaintenanceAsset,
  useDeleteMaintenanceAsset,
  useMarkMaintenanceServiced
} from './queries';

interface MaintenanceSectionProps {
  maintenance: MaintenanceAsset[];
  isLoading: boolean;
  prefillName?: string | null;
  onConsumePrefill?: () => void;
}

const CATEGORY_LABELS: Record<MaintenanceCategory, string> = {
  hvac_air: 'Điều hòa / Hút ẩm',
  motorbike_car: 'Xe máy / Ô tô',
  tech: 'Laptop / Công nghệ',
  home: 'Gia dụng'
};

const SELECT_CLS =
  'h-9 w-full min-w-0 rounded-md border border-input bg-surface px-2.5 text-sm text-ink transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50';

export function MaintenanceSection({
  maintenance,
  isLoading,
  prefillName,
  onConsumePrefill
}: MaintenanceSectionProps) {
  const todayVn = useTodayVn();
  const createMutation = useCreateMaintenanceAsset();
  const servicedMutation = useMarkMaintenanceServiced();
  const deleteMutation = useDeleteMaintenanceAsset();

  const [formOpen, setFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<MaintenanceCategory>('hvac_air');
  const [intervalDays, setIntervalDays] = useState('90');
  const [lastServicedDateVn, setLastServicedDateVn] = useState(todayVn);
  const [warrantyUntilDateVn, setWarrantyUntilDateVn] = useState('');
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (prefillName) {
      setFormOpen(true);
      setName(prefillName);
      setCategory('tech');
      onConsumePrefill?.();
      window.setTimeout(() => {
        nameInputRef.current?.focus();
      }, 60);
    }
  }, [prefillName, onConsumePrefill]);

  const atLimit = maintenance.length >= 25;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    const parsedDays = Number(intervalDays);
    if (!trimmed) {
      toast.error('Nhập tên thiết bị.');
      return;
    }
    if (!Number.isInteger(parsedDays) || parsedDays < 7 || parsedDays > 1095) {
      toast.error('Chu kỳ phải từ 7 đến 1095 ngày.');
      return;
    }

    createMutation.mutate(
      {
        name: trimmed,
        category,
        intervalDays: parsedDays,
        lastServicedDateVn: lastServicedDateVn || todayVn,
        warrantyUntilDateVn: warrantyUntilDateVn || null
      },
      {
        onSuccess: () => {
          setName('');
          setLastServicedDateVn(todayVn);
          setWarrantyUntilDateVn('');
          setFormOpen(false);
        }
      }
    );
  };

  return (
    <section aria-labelledby="maintenance-heading" className="min-w-0">
      <Card>
        <CardHeader className="flex flex-wrap flex-row items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Wrench className="size-4 text-accent shrink-0" aria-hidden="true" />
            <CardTitle>
              <h2 id="maintenance-heading" className="font-display text-xl font-semibold text-ink">
                Bảo dưỡng
              </h2>
            </CardTitle>
            <span className="font-mono text-xs tabular-nums text-ink-muted">
              {maintenance.length}/25
            </span>
          </div>

          <Button
            type="button"
            size="sm"
            variant={formOpen ? 'outline' : 'default'}
            disabled={atLimit && !formOpen}
            onClick={() => setFormOpen((o) => !o)}
            className="min-h-9 shrink-0"
          >
            {formOpen ? <X className="size-4" aria-hidden="true" /> : <Plus className="size-4" aria-hidden="true" />}
            <span>{formOpen ? 'Đóng' : 'Thêm thiết bị'}</span>
          </Button>
        </CardHeader>

        <CardContent className="space-y-4">
          {formOpen && (
            <form
              onSubmit={handleSubmit}
              className="rounded-[var(--radius-lg)] border border-border bg-surface-2/50 p-4 space-y-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-5 space-y-1.5 min-w-0">
                  <Label htmlFor="maint-asset-name">Tên thiết bị</Label>
                  <Input
                    ref={nameInputRef}
                    id="maint-asset-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    maxLength={120}
                    disabled={atLimit}
                    placeholder="VD: Vệ sinh điều hòa, thay nhớt xe…"
                    className="bg-surface"
                  />
                </div>

                <div className="sm:col-span-4 space-y-1.5 min-w-0">
                  <Label htmlFor="maint-asset-cat">Nhóm</Label>
                  <select
                    id="maint-asset-cat"
                    value={category}
                    disabled={atLimit}
                    onChange={(e) => setCategory(e.target.value as MaintenanceCategory)}
                    className={SELECT_CLS}
                  >
                    <option value="hvac_air">Điều hòa / Hút ẩm</option>
                    <option value="motorbike_car">Xe máy / Ô tô</option>
                    <option value="tech">Laptop / Công nghệ</option>
                    <option value="home">Gia dụng</option>
                  </select>
                </div>

                <div className="sm:col-span-3 space-y-1.5 min-w-0">
                  <Label htmlFor="maint-interval-days">Chu kỳ (ngày)</Label>
                  <Input
                    id="maint-interval-days"
                    type="number"
                    min={7}
                    max={1095}
                    disabled={atLimit}
                    value={intervalDays}
                    onChange={(e) => setIntervalDays(e.target.value)}
                    className="bg-surface font-mono tabular-nums"
                  />
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 max-w-md">
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="maint-last-serviced">Lần gần nhất</Label>
                    <Input
                      id="maint-last-serviced"
                      type="date"
                      disabled={atLimit}
                      value={lastServicedDateVn}
                      onChange={(e) => setLastServicedDateVn(e.target.value)}
                      className="bg-surface font-mono"
                    />
                  </div>
                  <div className="space-y-1.5 min-w-0">
                    <Label htmlFor="maint-warranty-date">Hạn bảo hành</Label>
                    <Input
                      id="maint-warranty-date"
                      type="date"
                      disabled={atLimit}
                      value={warrantyUntilDateVn}
                      onChange={(e) => setWarrantyUntilDateVn(e.target.value)}
                      className="bg-surface font-mono"
                    />
                  </div>
                </div>

                <Button
                  type="submit"
                  disabled={atLimit || createMutation.isPending || !name.trim()}
                  className="min-h-10 shrink-0"
                >
                  {createMutation.isPending ? (
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="size-4" aria-hidden="true" />
                  )}
                  <span>{atLimit ? 'Đã đủ 25/25' : 'Lưu thiết bị'}</span>
                </Button>
              </div>
            </form>
          )}

          {isLoading ? (
            <div className="space-y-2.5">
              <Skeleton className="h-20 w-full rounded-lg" />
              <Skeleton className="h-20 w-full rounded-lg" />
            </div>
          ) : maintenance.length === 0 ? (
            <div className="rounded-[var(--radius-lg)] border border-dashed border-border bg-surface-2/50 p-6 text-center space-y-2.5">
              <p className="text-sm font-medium text-ink">Chưa có lịch bảo dưỡng nào.</p>
              {!formOpen && (
                <Button type="button" size="sm" variant="outline" onClick={() => setFormOpen(true)}>
                  <Plus className="size-4" aria-hidden="true" />
                  <span>Thêm thiết bị đầu tiên</span>
                </Button>
              )}
            </div>
          ) : (
            <div className="space-y-2.5">
              {maintenance.map((asset) => {
                const isOverdue = asset.daysUntilDue <= 0;
                const isDueSoon = !isOverdue && asset.isDueSoonOrOverdue;

                return (
                  <article
                    key={asset.id}
                    className={`rounded-[var(--radius-lg)] border px-4 py-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 min-w-0 ${
                      isOverdue
                        ? 'border-status-danger/40 bg-status-danger-soft/35'
                        : isDueSoon
                          ? 'border-status-warning/40 bg-status-warning-soft/35'
                          : 'border-border bg-bg'
                    }`}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-semibold text-ink break-words">
                          {asset.name}
                        </h3>
                        {isOverdue ? (
                          <Badge className="bg-status-danger-soft text-status-danger-fg border border-status-danger/30 text-[11px] font-mono tabular-nums">
                            Quá hạn {Math.abs(asset.daysUntilDue)} ngày
                          </Badge>
                        ) : isDueSoon ? (
                          <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-[11px] font-mono tabular-nums">
                            Còn {asset.daysUntilDue} ngày
                          </Badge>
                        ) : (
                          <Badge className="bg-status-success-soft text-status-success-fg border border-status-success/25 text-[11px] font-mono tabular-nums">
                            Còn {asset.daysUntilDue} ngày
                          </Badge>
                        )}
                      </div>

                      <p className="text-xs text-ink-secondary flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>{CATEGORY_LABELS[asset.category]}</span>
                        <span className="text-ink-muted">·</span>
                        <span className="font-mono tabular-nums">{asset.intervalDays} ngày/lần</span>
                        <span className="text-ink-muted">·</span>
                        <span className="font-mono tabular-nums">
                          Hạn: <strong className="text-ink">{formatSmartDateVn(asset.nextDueDateVn, todayVn)}</strong>
                        </span>
                        {asset.warrantyUntilDateVn && (
                          <>
                            <span className="text-ink-muted">·</span>
                            <span className="font-mono tabular-nums text-ink-muted">
                              BH {formatDdMmYyyyVn(asset.warrantyUntilDateVn)}
                            </span>
                          </>
                        )}
                      </p>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant={isOverdue || isDueSoon ? 'default' : 'outline'}
                        disabled={servicedMutation.isPending}
                        onClick={() =>
                          servicedMutation.mutate({ id: asset.id, name: asset.name })
                        }
                        className="min-h-9"
                      >
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        <span>Đã làm hôm nay</span>
                      </Button>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Xoá ${asset.name}`}
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(asset.id)}
                        className="min-h-9 min-w-9 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft"
                      >
                        <Trash2 className="size-3.5" aria-hidden="true" />
                      </Button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  );
}
