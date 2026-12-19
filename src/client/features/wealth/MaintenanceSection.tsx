import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  Wrench,
  X
} from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';
import { useTodayVn } from '@/lib/use-today-vn';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { EmptyState } from '@/components/ui/state-blocks';
import { formatDdMmYyyyVn, formatSmartDateVn } from '../../../shared/date-vn';
import type { MaintenanceAsset, MaintenanceCategory } from '../../../shared/types';
import {
  useCreateMaintenanceAsset,
  useDeleteMaintenanceAsset,
  useMarkMaintenanceServiced,
  useUpdateMaintenanceAsset
} from './queries';

interface MaintenanceSectionProps {
  maintenance: MaintenanceAsset[];
  isLoading: boolean;
  formOpen?: boolean;
  onFormOpenChange?: (open: boolean) => void;
  prefillName?: string | null;
  onConsumePrefill?: () => void;
}

const CATEGORY_LABELS: Record<MaintenanceCategory, string> = {
  hvac_air: 'Điều hòa / Hút ẩm',
  motorbike_car: 'Xe máy / Ô tô',
  tech: 'Laptop / Công nghệ',
  home: 'Gia dụng'
};

const DANANG_PRESETS: Array<{
  label: string;
  name: string;
  category: MaintenanceCategory;
  intervalDays: string;
  notes: string;
}> = [
  {
    label: 'Vệ sinh điều hoà · 90d',
    name: 'Vệ sinh điều hoà',
    category: 'hvac_air',
    intervalDays: '90',
    notes: 'Rửa lưới lọc, xịt dàn lạnh chống ẩm mốc'
  },
  {
    label: 'Thay nhớt xe máy · 60d',
    name: 'Thay nhớt xe máy',
    category: 'motorbike_car',
    intervalDays: '60',
    notes: 'Kiểm tra thắng, lốp và xích sau mùa mưa'
  },
  {
    label: 'Màng lọc hút ẩm · 30d',
    name: 'Vệ sinh màng lọc hút ẩm',
    category: 'hvac_air',
    intervalDays: '30',
    notes: 'Hút bụi lưới lọc, xả khay nước mùa nồm'
  },
  {
    label: 'Vệ sinh PC/Laptop · 180d',
    name: 'Vệ sinh PC / Laptop',
    category: 'tech',
    intervalDays: '180',
    notes: 'Thổi bụi quạt tản nhiệt, kiểm tra keo tản nhiệt'
  }
];

export function MaintenanceSection({
  maintenance,
  isLoading,
  formOpen: controlledOpen,
  onFormOpenChange,
  prefillName,
  onConsumePrefill
}: MaintenanceSectionProps) {
  const todayVn = useTodayVn();
  const createMutation = useCreateMaintenanceAsset();
  const updateMutation = useUpdateMaintenanceAsset();
  const servicedMutation = useMarkMaintenanceServiced();
  const deleteMutation = useDeleteMaintenanceAsset();

  const [internalOpen, setInternalOpen] = useState(false);
  const formOpen = controlledOpen ?? internalOpen;
  const setFormOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === 'function' ? next(formOpen) : next;
    if (onFormOpenChange) onFormOpenChange(resolved);
    else setInternalOpen(resolved);
  };

  const [name, setName] = useState('');
  const [category, setCategory] = useState<MaintenanceCategory>('hvac_air');
  const [intervalDays, setIntervalDays] = useState('90');
  const [lastServicedDateVn, setLastServicedDateVn] = useState(todayVn);
  const [warrantyUntilDateVn, setWarrantyUntilDateVn] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  const [editingAsset, setEditingAsset] = useState<MaintenanceAsset | null>(null);
  const [editDraft, setEditDraft] = useState<{
    name: string;
    category: MaintenanceCategory;
    intervalDays: string;
    lastServicedDateVn: string;
    warrantyUntilDateVn: string;
    notes: string;
  }>({
    name: '',
    category: 'hvac_air',
    intervalDays: '90',
    lastServicedDateVn: todayVn,
    warrantyUntilDateVn: '',
    notes: ''
  });

  const openEditAsset = (asset: MaintenanceAsset) => {
    setEditingAsset(asset);
    setEditDraft({
      name: asset.name,
      category: asset.category,
      intervalDays: String(asset.intervalDays),
      lastServicedDateVn: asset.lastServicedDateVn,
      warrantyUntilDateVn: asset.warrantyUntilDateVn ?? '',
      notes: asset.notes
    });
  };

  const handleEditAssetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAsset) return;
    const trimmed = editDraft.name.trim();
    const parsedDays = Number(editDraft.intervalDays);
    if (!trimmed) {
      toast.error('Nhập tên thiết bị.');
      return;
    }
    if (!Number.isInteger(parsedDays) || parsedDays < 7 || parsedDays > 1095) {
      toast.error('Chu kỳ phải từ 7 đến 1095 ngày.');
      return;
    }
    updateMutation.mutate(
      {
        id: editingAsset.id,
        payload: {
          name: trimmed,
          category: editDraft.category,
          intervalDays: parsedDays,
          lastServicedDateVn: editDraft.lastServicedDateVn || todayVn,
          warrantyUntilDateVn: editDraft.warrantyUntilDateVn || null,
          notes: editDraft.notes.trim()
        }
      },
      {
        onSuccess: () => setEditingAsset(null)
      }
    );
  };

  useEffect(() => {
    if (!confirmDeleteId) return;
    const timer = window.setTimeout(() => setConfirmDeleteId(null), 4500);
    return () => window.clearTimeout(timer);
  }, [confirmDeleteId]);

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefillName, onConsumePrefill]);

  const atLimit = maintenance.length >= 25;

  const applyPreset = (preset: (typeof DANANG_PRESETS)[number]) => {
    setName(preset.name);
    setCategory(preset.category);
    setIntervalDays(preset.intervalDays);
    setNotes(preset.notes);
    nameInputRef.current?.focus();
  };

  const handleTwoStepDelete = (id: string) => {
    if (confirmDeleteId === id) {
      setConfirmDeleteId(null);
      deleteMutation.mutate(id);
    } else {
      setConfirmDeleteId(id);
    }
  };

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
        warrantyUntilDateVn: warrantyUntilDateVn || null,
        notes: notes.trim()
      },
      {
        onSuccess: () => {
          setName('');
          setNotes('');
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
              <h2 id="maintenance-heading" className="font-display text-xl font-normal text-ink">
                Bảo dưỡng
              </h2>
            </CardTitle>
            <span className="font-mono text-xs tabular-nums text-ink-muted">
              {maintenance.length}/25
            </span>
          </div>

          {formOpen && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setFormOpen(false)}
              className="min-h-10 sm:min-h-8 shrink-0"
            >
              <X className="size-4" aria-hidden="true" />
              <span>Đóng</span>
            </Button>
          )}
        </CardHeader>

        <CardContent className="space-y-4">
          {formOpen && (
            <form
              onSubmit={handleSubmit}
              className="rounded-[var(--radius-lg)] border border-border bg-surface-2/50 p-4 space-y-3.5"
            >
              {/* 1-tap Da Nang Maintenance Presets */}
              <div className="space-y-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-secondary">
                  <Sparkles className="size-3.5 text-accent" aria-hidden="true" />
                  <span>Mẫu nhanh Đà Nẵng</span>
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {DANANG_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      disabled={atLimit}
                      onClick={() => applyPreset(preset)}
                      className="min-h-9 sm:min-h-7 px-2.5 rounded-md border border-border bg-surface text-xs font-medium text-ink-secondary hover:border-accent hover:bg-accent-soft hover:text-accent-soft-fg transition-colors cursor-pointer disabled:opacity-50"
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>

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
                  <Select
                    id="maint-asset-cat"
                    value={category}
                    disabled={atLimit}
                    onChange={(e) => setCategory(e.target.value as MaintenanceCategory)}
                  >
                    <option value="hvac_air">Điều hòa / Hút ẩm</option>
                    <option value="motorbike_car">Xe máy / Ô tô</option>
                    <option value="tech">Laptop / Công nghệ</option>
                    <option value="home">Gia dụng</option>
                  </Select>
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

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                <div className="sm:col-span-3 space-y-1.5 min-w-0">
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
                <div className="sm:col-span-3 space-y-1.5 min-w-0">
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
                <div className="sm:col-span-6 space-y-1.5 min-w-0">
                  <Label htmlFor="maint-notes">Ghi chú (tuỳ chọn)</Label>
                  <Input
                    id="maint-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    maxLength={240}
                    disabled={atLimit}
                    placeholder="VD: Loại nhớt, số thợ quen, vị trí lưới lọc…"
                    className="bg-surface"
                  />
                </div>
              </div>

              <div className="flex justify-end">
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
              <Skeleton className="h-24 w-full rounded-lg" />
              <Skeleton className="h-24 w-full rounded-lg" />
            </div>
          ) : maintenance.length === 0 ? (
            <EmptyState
              compact
              icon={<Wrench className="size-5" />}
              title="Chưa có lịch bảo dưỡng nào"
              description="Theo dõi lịch vệ sinh điều hoà, hút ẩm, xe máy và máy tính theo chu kỳ."
              action={
                !formOpen ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setFormOpen(true)}
                    className="min-h-10 sm:min-h-8"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    <span>Thêm thiết bị đầu tiên</span>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="divide-y divide-border/70 border-t border-border/70">
              {maintenance.map((asset) => {
                const isOverdue = asset.daysUntilDue <= 0;
                const isDueSoon = !isOverdue && asset.isDueSoonOrOverdue;
                const elapsedDays = Math.max(0, asset.intervalDays - asset.daysUntilDue);
                const cyclePct = Math.min(
                  100,
                  Math.max(4, Math.round((elapsedDays / Math.max(1, asset.intervalDays)) * 100))
                );
                const isConfirmingDelete = confirmDeleteId === asset.id;

                return (
                  <article
                    key={asset.id}
                    className={cn(
                      'py-3.5 first:pt-3.5 last:pb-1 space-y-2.5 min-w-0',
                      isOverdue
                        ? 'rounded-lg bg-status-danger-soft/25 px-3 my-2 border-l-2 border-l-status-danger'
                        : isDueSoon
                          ? 'rounded-lg bg-status-warning-soft/25 px-3 my-2 border-l-2 border-l-status-warning'
                          : ''
                    )}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="text-sm font-semibold text-ink break-words">
                            {asset.name}
                          </h3>
                          {isOverdue ? (
                            <Badge className="bg-status-danger-soft text-status-danger-fg border border-status-danger/30 text-xs font-mono tabular-nums">
                              {asset.daysUntilDue === 0
                                ? 'Đến hạn hôm nay'
                                : `Quá hạn ${Math.abs(asset.daysUntilDue)} ngày`}
                            </Badge>
                          ) : isDueSoon ? (
                            <Badge className="bg-status-warning-soft text-status-warning-fg border border-status-warning/30 text-xs font-mono tabular-nums">
                              Còn {asset.daysUntilDue} ngày
                            </Badge>
                          ) : (
                            <Badge className="bg-status-success-soft text-status-success-fg border border-status-success/25 text-xs font-mono tabular-nums">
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
                            Hạn:{' '}
                            <strong className="text-ink">
                              {formatSmartDateVn(asset.nextDueDateVn, todayVn)}
                            </strong>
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

                        {asset.notes && (
                          <p className="text-xs text-ink-secondary break-words">{asset.notes}</p>
                        )}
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
                          className={cn(
                            'min-h-10 sm:min-h-8',
                            !(isOverdue || isDueSoon) && 'bg-surface'
                          )}
                        >
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                          <span>Đã làm hôm nay</span>
                        </Button>

                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          aria-label={`Sửa ${asset.name}`}
                          onClick={() => openEditAsset(asset)}
                          className="min-h-10 min-w-10 sm:min-h-8 sm:min-w-8 text-ink-muted hover:text-ink hover:bg-surface-2"
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                        </Button>

                        <Button
                          type="button"
                          variant={isConfirmingDelete ? 'destructive' : 'ghost'}
                          size={isConfirmingDelete ? 'xs' : 'icon-sm'}
                          aria-label={
                            isConfirmingDelete
                              ? `Xác nhận xoá ${asset.name}`
                              : `Xoá ${asset.name}`
                          }
                          disabled={deleteMutation.isPending}
                          onClick={() => handleTwoStepDelete(asset.id)}
                          className={cn(
                            'min-h-10 sm:min-h-8 shrink-0',
                            isConfirmingDelete
                              ? 'px-2.5 bg-status-danger-soft text-status-danger-fg border border-status-danger/40'
                              : 'min-w-10 sm:min-w-8 text-ink-muted hover:text-status-danger-fg hover:bg-status-danger-soft'
                          )}
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                          {isConfirmingDelete && <span>Xoá thật?</span>}
                        </Button>
                      </div>
                    </div>

                    {/* Subtle elapsed-cycle progress bar */}
                    <div
                      role="progressbar"
                      aria-label={`Chu kỳ bảo dưỡng ${asset.name}`}
                      aria-valuenow={cyclePct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      className="h-1 w-full rounded-full bg-surface-2 overflow-hidden"
                    >
                      <div
                        style={{ width: `${cyclePct}%` }}
                        className={cn(
                          'h-full rounded-full transition-[width] duration-260 ease-[var(--ease-spring-out)]',
                          isOverdue
                            ? 'bg-status-danger'
                            : isDueSoon
                              ? 'bg-status-warning'
                              : 'bg-status-success'
                        )}
                      />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Edit Maintenance Asset Dialog */}
      <Dialog
        open={editingAsset !== null}
        onOpenChange={(open) => {
          if (!open) setEditingAsset(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-display text-xl">Sửa thiết bị bảo dưỡng</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleEditAssetSubmit} className="space-y-3.5">
            <div className="space-y-1.5">
              <Label htmlFor="edit-maint-name">Tên thiết bị</Label>
              <Input
                id="edit-maint-name"
                value={editDraft.name}
                maxLength={120}
                onChange={(e) => setEditDraft((prev) => ({ ...prev, name: e.target.value }))}
                autoFocus
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-maint-cat">Nhóm</Label>
                <Select
                  id="edit-maint-cat"
                  value={editDraft.category}
                  onChange={(e) =>
                    setEditDraft((prev) => ({
                      ...prev,
                      category: e.target.value as MaintenanceCategory
                    }))
                  }
                >
                  <option value="hvac_air">Điều hòa / Hút ẩm</option>
                  <option value="motorbike_car">Xe máy / Ô tô</option>
                  <option value="tech">Laptop / Công nghệ</option>
                  <option value="home">Gia dụng</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-maint-interval">Chu kỳ (ngày)</Label>
                <Input
                  id="edit-maint-interval"
                  type="number"
                  min={7}
                  max={1095}
                  value={editDraft.intervalDays}
                  onChange={(e) =>
                    setEditDraft((prev) => ({ ...prev, intervalDays: e.target.value }))
                  }
                  className="font-mono tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-maint-last">Lần bảo dưỡng gần nhất</Label>
                <Input
                  id="edit-maint-last"
                  type="date"
                  value={editDraft.lastServicedDateVn}
                  onChange={(e) =>
                    setEditDraft((prev) => ({ ...prev, lastServicedDateVn: e.target.value }))
                  }
                  className="font-mono"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="edit-maint-warranty">Hạn bảo hành</Label>
                <Input
                  id="edit-maint-warranty"
                  type="date"
                  value={editDraft.warrantyUntilDateVn}
                  onChange={(e) =>
                    setEditDraft((prev) => ({ ...prev, warrantyUntilDateVn: e.target.value }))
                  }
                  className="font-mono"
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="edit-maint-notes">Ghi chú (tuỳ chọn)</Label>
              <Input
                id="edit-maint-notes"
                value={editDraft.notes}
                maxLength={240}
                placeholder="VD: Loại nhớt, số thợ quen, vị trí lưới lọc…"
                onChange={(e) => setEditDraft((prev) => ({ ...prev, notes: e.target.value }))}
              />
            </div>

            <DialogFooter className="gap-2 pt-1">
              <Button type="button" variant="outline" onClick={() => setEditingAsset(null)}>
                Huỷ
              </Button>
              <Button type="submit" disabled={updateMutation.isPending || !editDraft.name.trim()}>
                {updateMutation.isPending ? 'Đang lưu…' : 'Lưu thay đổi'}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
