import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Link2, Plus, Sparkles, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { cn } from '@/lib/cn';
import type { DailyMit, PlannerTask, ProjectWip } from '../../../shared/types';
import { useDeleteMit, useToggleMit, useUpsertMit } from './queries';

export interface RoadmapMitSuggestion {
  id: string;
  tag: string;
  text: string;
}

interface MitBlockProps {
  mits: DailyMit[];
  tasks: PlannerTask[];
  activeProjects: ProjectWip[];
  dateVn?: string;
  isToday?: boolean;
  yesterdayNextStep?: string;
  roadmapSuggestions?: RoadmapMitSuggestion[];
  compact?: boolean;
}

const AUTO_CREATE_TASK_OPTION = '__auto__';

export function MitBlock({
  mits,
  tasks,
  activeProjects,
  dateVn,
  isToday = true,
  yesterdayNextStep,
  roadmapSuggestions = [],
  compact = false
}: MitBlockProps) {
  const upsertMit = useUpsertMit();
  const toggleMit = useToggleMit();
  const deleteMit = useDeleteMit();

  const [editingSlot, setEditingSlot] = useState<1 | 2 | 3 | null>(null);
  const [title, setTitle] = useState('');
  const [linkedTaskId, setLinkedTaskId] = useState<string>(AUTO_CREATE_TASK_OPTION);
  const [projectId, setProjectId] = useState<string>('');

  // Reset form khi đổi ngày xem để không ghi đè nhầm bản nháp ngày cũ sang ngày mới
  useEffect(() => {
    setEditingSlot(null);
    setTitle('');
    setLinkedTaskId(AUTO_CREATE_TASK_OPTION);
    setProjectId('');
  }, [dateVn]);

  const bySlot = new Map<1 | 2 | 3, DailyMit>();
  for (const m of mits) bySlot.set(m.slot, m);

  const doneCount = mits.filter((m) => m.status === 'done').length;

  const startEdit = (slot: 1 | 2 | 3) => {
    const existing = bySlot.get(slot);
    setEditingSlot(slot);
    setTitle(existing?.title ?? '');
    setLinkedTaskId(existing ? (existing.taskId ?? '') : AUTO_CREATE_TASK_OPTION);
    setProjectId(existing?.projectId ?? '');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingSlot || !title.trim()) return;
    const isExistingSlot = bySlot.has(editingSlot);
    const isAutoCreate = linkedTaskId === AUTO_CREATE_TASK_OPTION;
    upsertMit.mutate(
      {
        slot: editingSlot,
        title: title.trim(),
        dateVn,
        projectId: projectId || null,
        taskId: isAutoCreate ? null : linkedTaskId || null,
        preserveStatus: isExistingSlot,
        autoCreateTask: isAutoCreate
      },
      {
        onSuccess: () => {
          setEditingSlot(null);
          setTitle('');
          setLinkedTaskId(AUTO_CREATE_TASK_OPTION);
          setProjectId('');
        }
      }
    );
  };

  const handleSelectTask = (tid: string) => {
    setLinkedTaskId(tid);
    const found = tasks.find((t) => t.id === tid);
    if (found) {
      if (!title.trim()) setTitle(found.title);
      if (found.projectId) setProjectId(found.projectId);
    }
  };

  const handleUseYesterdayPlan = () => {
    const clean = yesterdayNextStep?.trim();
    if (!clean) return;
    upsertMit.mutate({
      slot: 1,
      title: clean.slice(0, 160),
      dateVn,
      projectId: null,
      taskId: null,
      autoCreateTask: true
    });
  };

  const showYesterdayPrompt =
    isToday &&
    !bySlot.has(1) &&
    Boolean(yesterdayNextStep && yesterdayNextStep.trim().length >= 2);

  return (
    <Card className="min-w-0">
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div className="min-w-0">
          <CardTitle className="flex items-center gap-2 flex-wrap">
            <span>1–3 Việc Quan Trọng Nhất (MITs)</span>
            {!isToday && dateVn && (
              <Badge variant="outline" className="font-mono text-[10px]">
                Ngày {dateVn}
              </Badge>
            )}
          </CardTitle>
          <CardDescription>
            {mits.length === 0
              ? isToday
                ? 'Chốt tối đa 3 việc tạo tác động thật hôm nay (tự đồng bộ sang Việc & Lịch)'
                : `Chưa có MIT nào được ghi cho ngày ${dateVn ?? ''}`
              : `Hoàn thành ${doneCount}/${mits.length} MIT · Rào chắn WIP ${activeProjects.length}/3 dự án`}
          </CardDescription>
        </div>
        <Badge
          variant={doneCount === mits.length && mits.length > 0 ? 'default' : 'outline'}
          className="font-mono"
        >
          {doneCount}/{mits.length || 3}
        </Badge>
      </CardHeader>

      <CardContent className="space-y-2">
        {/* Kế thừa tự động từ ô "Sáng mai làm gì đầu tiên" (r3) tối qua */}
        {showYesterdayPrompt && (
          <div className="rounded-lg border border-accent/35 bg-accent-soft/40 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <p className="text-[11px] font-semibold text-accent-soft-fg flex items-center gap-1">
                <Sparkles className="size-3 shrink-0" aria-hidden="true" />
                <span>Tối qua bạn đã dặn sáng nay làm đầu tiên:</span>
              </p>
              <p className="text-xs font-medium text-ink break-words">{yesterdayNextStep}</p>
            </div>
            <Button
              type="button"
              size="xs"
              disabled={upsertMit.isPending}
              onClick={handleUseYesterdayPlan}
              className="shrink-0 self-start sm:self-center"
            >
              <ArrowUpRight className="size-3" aria-hidden="true" />
              <span>Chốt làm MIT #1</span>
            </Button>
          </div>
        )}

        {([1, 2, 3] as const).map((slot) => {
          const mit = bySlot.get(slot);
          if (editingSlot === slot) {
            return (
              <form
                key={slot}
                onSubmit={handleSave}
                className="rounded-lg border border-accent/45 bg-surface-2/60 p-3 space-y-2.5"
              >
                <div className="space-y-1">
                  <Label htmlFor={`mit-title-${slot}`} className="text-xs">
                    MIT #{slot}
                  </Label>
                  <Input
                    id={`mit-title-${slot}`}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Việc trọng tâm hôm nay..."
                    autoFocus
                  />
                </div>

                {roadmapSuggestions.length > 0 && !title.trim() && (
                  <div className="space-y-1">
                    <span className="text-[11px] text-ink-muted">
                      Hoặc chọn nhanh từ Việc Lộ trình tuần này:
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {roadmapSuggestions.slice(0, 4).map((sug) => (
                        <button
                          key={sug.id}
                          type="button"
                          onClick={() => setTitle(`[${sug.tag}] ${sug.text}`.slice(0, 160))}
                          className="rounded border border-border bg-surface hover:bg-accent-soft hover:border-accent/40 px-2 py-1 text-[11px] text-ink-secondary hover:text-ink transition-colors cursor-pointer text-left"
                        >
                          <span className="font-mono text-accent mr-1">{sug.tag}</span>
                          {sug.text.length > 48 ? `${sug.text.slice(0, 48)}…` : sug.text}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor={`mit-task-${slot}`} className="text-xs text-ink-muted">
                      Liên kết với việc có sẵn (tùy chọn)
                    </Label>
                    <select
                      id={`mit-task-${slot}`}
                      value={linkedTaskId}
                      onChange={(e) => handleSelectTask(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
                    >
                      <option value={AUTO_CREATE_TASK_OPTION}>Tự tạo &amp; đồng bộ Việc mới</option>
                      <option value="">Không liên kết / Gỡ liên kết Việc</option>
                      {tasks
                        .filter((t) => t.status !== 'archived')
                        .map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.title}
                          </option>
                        ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor={`mit-proj-${slot}`} className="text-xs text-ink-muted">
                      Dự án WIP (tùy chọn)
                    </Label>
                    <select
                      id={`mit-proj-${slot}`}
                      value={projectId}
                      onChange={(e) => setProjectId(e.target.value)}
                      className="h-9 w-full rounded-md border border-input bg-surface px-2 text-xs text-ink"
                    >
                      <option value="">Không gắn dự án</option>
                      {activeProjects.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.title}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <div className="flex items-center justify-end gap-2">
                  <Button type="button" size="xs" variant="ghost" onClick={() => setEditingSlot(null)}>
                    Hủy
                  </Button>
                  <Button type="submit" size="xs" disabled={upsertMit.isPending || !title.trim()}>
                    Lưu MIT #{slot}
                  </Button>
                </div>
              </form>
            );
          }

          if (!mit) {
            return (
              <button
                key={slot}
                type="button"
                onClick={() => startEdit(slot)}
                className="w-full rounded-lg border border-dashed border-border hover:border-accent/60 hover:bg-surface-2/50 px-3 py-2 text-left text-xs text-ink-muted flex items-center gap-2 transition-colors cursor-pointer"
              >
                <Plus className="size-3.5" />
                <span>Chọn việc trọng tâm MIT #{slot}…</span>
              </button>
            );
          }

          const isDone = mit.status === 'done';
          return (
            <div
              key={mit.id}
              data-testid={`mit-slot-${slot}`}
              className={cn(
                'rounded-lg border border-border bg-bg px-3 py-2.5 flex items-center gap-2.5 transition-colors',
                isDone && 'bg-surface-2/50'
              )}
            >
              <Checkbox
                aria-label={`Đánh dấu MIT #${slot}: ${mit.title}`}
                checked={isDone}
                onCheckedChange={(v) =>
                  toggleMit.mutate({ id: mit.id, status: v ? 'done' : 'todo' })
                }
              />
              <button
                type="button"
                onClick={() => startEdit(slot)}
                className="flex-1 min-w-0 text-left cursor-pointer"
              >
                <span
                  className={cn(
                    'text-sm font-medium block truncate transition-colors',
                    isDone ? 'line-through text-ink-muted' : 'text-ink'
                  )}
                >
                  {mit.title}
                </span>
                {!compact && (mit.projectTitle || mit.taskId) && (
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted mt-0.5">
                    {mit.projectTitle && <span>{mit.projectTitle}</span>}
                    {mit.taskId && (
                      <span className="inline-flex items-center gap-0.5 text-accent">
                        <Link2 className="size-3" />
                        Đồng bộ Việc &amp; Lịch
                      </span>
                    )}
                  </span>
                )}
              </button>
              <span className="font-mono text-[11px] text-ink-muted shrink-0">#{slot}</span>
              <button
                type="button"
                onClick={() => deleteMit.mutate(mit.id)}
                aria-label={`Xóa MIT #${slot}`}
                className="size-7 rounded-md flex items-center justify-center text-ink-muted hover:text-status-danger hover:bg-status-danger-soft cursor-pointer shrink-0"
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          );
        })}
      </CardContent>
    </Card>
  );
}
