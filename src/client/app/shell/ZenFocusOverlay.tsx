import React, { useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  Check,
  CheckCircle2,
  CloudRain,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  Square,
  Timer,
  Volume2,
  VolumeX,
  Waves
} from 'lucide-react';
import { formatFocusClock, useFocusTimer } from '@/app/providers/FocusTimerProvider';
import { useUpdateTask } from '@/features/tasks/queries';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/cn';
import type { AmbientSoundMode } from '@/lib/ambient-audio';
import type { PlannerTask } from '../../../shared/types';

const AMBIENT_OPTIONS: Array<{
  mode: AmbientSoundMode;
  label: string;
  icon: typeof VolumeX;
}> = [
  { mode: 'off', label: 'Tắt âm', icon: VolumeX },
  { mode: 'rain', label: 'Mưa nhẹ', icon: CloudRain },
  { mode: 'brown', label: 'Trầm sâu', icon: Waves }
];

export function ZenFocusOverlay() {
  const queryClient = useQueryClient();
  const {
    session,
    zenOpen,
    setZenOpen,
    ambientSound,
    setAmbientSound,
    ambientVolume,
    setAmbientVolume,
    togglePause,
    stopFocus,
    finishSessionAndLog,
    addMinutes,
    startFocus
  } = useFocusTimer();
  const updateTask = useUpdateTask();
  const [newSubtask, setNewSubtask] = useState('');

  // Esc thu nhỏ Zen Mode mà không tắt đồng hồ đang chạy
  useEffect(() => {
    if (!zenOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setZenOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [zenOpen, setZenOpen]);

  const linkedTask = useMemo<PlannerTask | null>(() => {
    if (!session.targetId || !session.targetId.startsWith('task-')) return null;
    const allCaches = queryClient.getQueriesData<{ tasks: PlannerTask[] }>({
      queryKey: ['tasks']
    });
    for (const [, data] of allCaches) {
      const found = data?.tasks?.find((t) => t.id === session.targetId);
      if (found) return found;
    }
    return null;
  }, [queryClient, session.targetId, zenOpen, updateTask.submittedAt]);

  if (!session.active) return null;

  const progressPct =
    session.totalSec > 0
      ? Math.min(100, Math.max(0, Math.round(((session.totalSec - session.remainingSec) / session.totalSec) * 100)))
      : 0;

  const handleToggleSubtask = (subtaskId: string) => {
    if (!linkedTask) return;
    const next = (linkedTask.subtasks ?? []).map((s) =>
      s.id === subtaskId ? { ...s, done: !s.done } : s
    );
    updateTask.mutate({ id: linkedTask.id, payload: { subtasks: next } });
  };

  const handleAddSubtask = (e: React.FormEvent) => {
    e.preventDefault();
    const title = newSubtask.trim();
    if (!linkedTask || !title) return;
    const next = [
      ...(linkedTask.subtasks ?? []),
      { id: `st-${Date.now().toString(36)}`, title, done: false }
    ];
    updateTask.mutate(
      { id: linkedTask.id, payload: { subtasks: next } },
      { onSuccess: () => setNewSubtask('') }
    );
  };

  // 1. Floating Warm-Dark Focus Dock (khi đang chạy phiên nhưng thu nhỏ)
  if (!zenOpen) {
    return (
      <div
        role="region"
        aria-label="Thanh đồng hồ tập trung nổi"
        className="fixed bottom-[calc(5.25rem+env(safe-area-inset-bottom))] md:bottom-5 left-3 md:left-auto md:right-5 z-30 max-w-[calc(100vw-5rem)] md:max-w-sm rounded-xl border border-[#33302b] bg-[#181715] text-[#faf9f5] shadow-[var(--shadow-floating)] px-3 py-2 flex items-center gap-2.5"
      >
        <span
          aria-hidden="true"
          className={cn(
            'size-2 rounded-full shrink-0 bg-[#d98266]',
            session.running ? 'animate-pulse' : 'opacity-45'
          )}
        />
        <button
          type="button"
          onClick={() => setZenOpen(true)}
          className="min-w-0 flex-1 text-left cursor-pointer group"
          aria-label="Mở không gian tập trung Zen"
        >
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-semibold tabular-nums text-[#faf9f5]">
              {formatFocusClock(session.remainingSec)}
            </span>
            {ambientSound !== 'off' && session.running && (
              <span className="inline-flex items-center gap-1 text-xs text-[#d98266]">
                <Volume2 className="size-3" aria-hidden="true" />
                <span>{ambientSound === 'rain' ? 'Mưa' : 'Trầm'}</span>
              </span>
            )}
          </div>
          <p className="text-xs text-[#a09d96] truncate group-hover:text-[#faf9f5] transition-colors">
            {session.label}
          </p>
        </button>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={togglePause}
            aria-label={session.running ? 'Tạm dừng phiên tập trung' : 'Tiếp tục phiên tập trung'}
            className="size-8 rounded-lg bg-[#252320] hover:bg-[#33302b] text-[#faf9f5] inline-flex items-center justify-center cursor-pointer transition-colors"
          >
            {session.running ? (
              <Pause className="size-3.5" aria-hidden="true" />
            ) : (
              <Play className="size-3.5" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setZenOpen(true)}
            aria-label="Mở toàn màn hình Zen Mode"
            title="Mở không gian Zen"
            className="size-8 rounded-lg bg-[#d98266] hover:bg-[#e39379] text-[#141413] inline-flex items-center justify-center cursor-pointer transition-colors"
          >
            <Maximize2 className="size-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    );
  }

  // 2. Full-Screen Warm Dark Zen Focus Mode (Signature Claude Dark Surface #181715)
  const subtasks = linkedTask?.subtasks ?? [];
  const subtasksDone = subtasks.filter((s) => s.done).length;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="zen-focus-heading"
      className="fixed inset-0 z-50 bg-[#181715] text-[#faf9f5] flex flex-col overflow-y-auto"
    >
      {/* Top minimal chrome */}
      <header className="w-full max-w-4xl mx-auto px-4 sm:px-6 h-14 flex items-center justify-between border-b border-[#2e2c28] shrink-0">
        <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-[0.1em] text-[#d98266]">
          <Timer className="size-3.5" aria-hidden="true" />
          <span>{session.running ? 'Đang Tập Trung Sâu' : 'Đang Tạm Dừng'}</span>
        </div>
        <button
          type="button"
          onClick={() => setZenOpen(false)}
          aria-label="Thu nhỏ không gian Zen"
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-[#33302b] bg-[#252320] hover:bg-[#2f2c28] text-xs font-medium text-[#faf9f5] cursor-pointer transition-colors"
        >
          <Minimize2 className="size-3.5" aria-hidden="true" />
          <span>Thu nhỏ</span>
          <kbd className="hidden sm:inline font-mono text-xs text-[#a09d96] ml-1">Esc</kbd>
        </button>
      </header>

      {/* Main Zen Stage */}
      <div className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-12 flex flex-col items-center justify-center gap-7">
        <div className="text-center space-y-2 max-w-xl">
          <h2
            id="zen-focus-heading"
            className="font-display text-2xl sm:text-3xl font-normal tracking-tight text-[#faf9f5] text-balance"
          >
            {session.label}
          </h2>
          <p className="text-xs font-mono tabular-nums text-[#a09d96]">
            Tiến độ phiên {progressPct}% · Tổng {Math.round(session.totalSec / 60)} phút
          </p>
        </div>

        {/* Display Clock + Hairline Progress Track */}
        <div className="w-full max-w-md rounded-xl border border-[#2e2c28] bg-[#1f1e1b] p-6 sm:p-8 flex flex-col items-center gap-5">
          <div className="font-display text-6xl sm:text-7xl font-normal tabular-nums tracking-tight text-[#faf9f5] leading-none">
            {formatFocusClock(session.remainingSec)}
          </div>

          <div className="w-full h-1.5 rounded-full bg-[#2e2c28] overflow-hidden">
            <div
              className="h-full rounded-full bg-[#d98266] transition-[width] duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 w-full">
            <button
              type="button"
              onClick={togglePause}
              className="min-h-11 px-5 rounded-lg bg-[#d98266] hover:bg-[#e39379] text-[#141413] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              {session.running ? (
                <>
                  <Pause className="size-4" aria-hidden="true" />
                  <span>Tạm dừng</span>
                </>
              ) : (
                <>
                  <Play className="size-4" aria-hidden="true" />
                  <span>Tiếp tục</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => addMinutes(5)}
              className="min-h-11 px-3.5 rounded-lg border border-[#33302b] bg-[#252320] hover:bg-[#2f2c28] text-sm font-medium text-[#faf9f5] cursor-pointer transition-colors"
            >
              +5 phút
            </button>

            <button
              type="button"
              onClick={() =>
                startFocus({
                  label: 'Nghỉ giải lao 5 phút',
                  minutes: 5,
                  targetId: null,
                  openZen: true
                })
              }
              className="min-h-11 px-3.5 rounded-lg border border-[#33302b] bg-[#252320] hover:bg-[#2f2c28] text-sm font-medium text-[#a09d96] hover:text-[#faf9f5] cursor-pointer transition-colors"
            >
              Nghỉ 5p
            </button>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2 pt-2 border-t border-[#2e2c28] w-full">
            {linkedTask ? (
              <button
                type="button"
                onClick={() => void finishSessionAndLog({ markTaskDone: true })}
                className="min-h-10 px-4 rounded-lg bg-[#1d2e22] border border-[#5db872]/40 hover:bg-[#243b2a] text-[#9ce0ab] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <CheckCircle2 className="size-4" aria-hidden="true" />
                <span>Xong việc &amp; Lưu phiên</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void finishSessionAndLog()}
                className="min-h-10 px-4 rounded-lg bg-[#252320] border border-[#33302b] hover:bg-[#2f2c28] text-[#faf9f5] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
              >
                <Check className="size-3.5 text-[#5db872]" aria-hidden="true" />
                <span>Lưu phiên hiện tại</span>
              </button>
            )}
            <button
              type="button"
              onClick={stopFocus}
              className="min-h-10 px-3.5 rounded-lg border border-[#e06c6c]/35 bg-[#301d1d] hover:bg-[#3d2424] text-[#f7b0b0] text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors"
            >
              <Square className="size-3.5" aria-hidden="true" />
              <span>Hủy phiên</span>
            </button>
          </div>
        </div>

        {/* Web Audio Ambient Sound Bar */}
        <div className="w-full max-w-md rounded-xl border border-[#2e2c28] bg-[#1f1e1b] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-[#d4d1c9]">Âm thanh tập trung (Offline)</span>
            <div role="group" aria-label="Chọn âm thanh nền" className="inline-flex gap-1">
              {AMBIENT_OPTIONS.map((opt) => {
                const Icon = opt.icon;
                const active = ambientSound === opt.mode;
                return (
                  <button
                    key={opt.mode}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setAmbientSound(opt.mode)}
                    className={cn(
                      'min-h-9 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors',
                      active
                        ? 'bg-[#d98266] text-[#141413] font-semibold'
                        : 'bg-[#252320] text-[#a09d96] hover:text-[#faf9f5]'
                    )}
                  >
                    <Icon className="size-3.5" aria-hidden="true" />
                    <span>{opt.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {ambientSound !== 'off' && (
            <div className="flex items-center gap-3">
              <Volume2 className="size-3.5 text-[#a09d96] shrink-0" aria-hidden="true" />
              <input
                type="range"
                min={0.05}
                max={0.8}
                step={0.05}
                value={ambientVolume}
                onChange={(e) => setAmbientVolume(Number(e.target.value))}
                aria-label="Âm lượng âm thanh tập trung"
                className="flex-1 accent-[#d98266] cursor-pointer"
              />
              <span className="font-mono text-xs tabular-nums text-[#a09d96] w-9 text-right">
                {Math.round(ambientVolume * 100)}%
              </span>
            </div>
          )}
        </div>

        {/* Interactive Task Subtasks inside Zen Mode */}
        {linkedTask && (
          <div className="w-full max-w-md rounded-xl border border-[#2e2c28] bg-[#1f1e1b] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#d4d1c9]">
                Các bước nhỏ trong việc này
              </span>
              <span className="font-mono text-xs tabular-nums text-[#a09d96]">
                {subtasksDone}/{subtasks.length}
              </span>
            </div>

            {subtasks.length > 0 && (
              <div className="divide-y divide-[#2e2c28]">
                {subtasks.map((st) => (
                  <div key={st.id} className="py-2 flex items-center gap-2.5">
                    <Checkbox
                      aria-label={`Bước con: ${st.title}`}
                      checked={st.done}
                      onCheckedChange={() => handleToggleSubtask(st.id)}
                    />
                    <span
                      className={cn(
                        'text-sm flex-1 min-w-0 break-words',
                        st.done ? 'line-through text-[#a09d96]' : 'text-[#faf9f5]'
                      )}
                    >
                      {st.title}
                    </span>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddSubtask} className="flex items-center gap-2 pt-1">
              <input
                type="text"
                value={newSubtask}
                onChange={(e) => setNewSubtask(e.target.value)}
                aria-label="Thêm bước nhỏ mới"
                placeholder="Gõ thêm bước nhỏ rồi nhấn Enter…"
                className="flex-1 min-w-0 h-9 px-3 rounded-lg bg-[#252320] border border-[#33302b] text-sm text-[#faf9f5] placeholder:text-[#a09d96] outline-none focus:border-[#d98266]"
              />
              <Button
                type="submit"
                size="sm"
                disabled={!newSubtask.trim() || updateTask.isPending}
                className="min-h-9 bg-[#d98266] hover:bg-[#e39379] text-[#141413]"
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>Thêm</span>
              </Button>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
