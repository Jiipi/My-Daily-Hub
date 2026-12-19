import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api } from '@/lib/api';
import { ambientSoundEngine, type AmbientSoundMode } from '@/lib/ambient-audio';

export interface FocusSessionState {
  active: boolean;
  running: boolean;
  label: string;
  targetId: string | null;
  totalSec: number;
  remainingSec: number;
  endAtMs: number | null;
  muted: boolean;
}

interface FocusTimerContextValue {
  session: FocusSessionState;
  zenOpen: boolean;
  setZenOpen: (open: boolean) => void;
  ambientSound: AmbientSoundMode;
  setAmbientSound: (mode: AmbientSoundMode) => void;
  ambientVolume: number;
  setAmbientVolume: (vol: number) => void;
  startFocus: (opts: {
    label: string;
    minutes?: number;
    targetId?: string | null;
    openZen?: boolean;
  }) => void;
  togglePause: () => void;
  stopFocus: () => void;
  finishSessionAndLog: (opts?: { markTaskDone?: boolean }) => Promise<void>;
  addMinutes: (deltaMin: number) => void;
  toggleMute: () => void;
}

const LS_KEY = 'nhip:focus-timer:v1';
const LS_AMBIENT_MODE = 'nhip:focus-ambient-mode:v1';
const LS_AMBIENT_VOL = 'nhip:focus-ambient-vol:v1';

const DEFAULT_SESSION: FocusSessionState = {
  active: false,
  running: false,
  label: '',
  targetId: null,
  totalSec: 25 * 60,
  remainingSec: 25 * 60,
  endAtMs: null,
  muted: false
};

interface ExpiredBootInfo {
  label: string;
  targetId: string | null;
  durationMin: number;
  muted: boolean;
}

function readStoredAmbientMode(): AmbientSoundMode {
  if (typeof window === 'undefined') return 'off';
  try {
    const val = localStorage.getItem(LS_AMBIENT_MODE);
    if (val === 'rain' || val === 'brown' || val === 'off') return val;
  } catch {
    // ignore
  }
  return 'off';
}

function readStoredAmbientVol(): number {
  if (typeof window === 'undefined') return 0.28;
  try {
    const raw = Number(localStorage.getItem(LS_AMBIENT_VOL));
    if (Number.isFinite(raw) && raw >= 0.05 && raw <= 0.8) return raw;
  } catch {
    // ignore
  }
  return 0.28;
}

function playSoftWoodenChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    const notes = [528, 660];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.18);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.18 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.18 + 0.55);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.18);
      osc.stop(now + idx * 0.18 + 0.6);
    });
    window.setTimeout(() => {
      void ctx.close().catch(() => {});
    }, 1200);
  } catch {
    // Web Audio unavailable or blocked
  }
}

function sendBrowserFocusNotification(label: string) {
  try {
    if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'granted') {
      new Notification('Hoàn tất phiên tập trung', { body: label });
    }
  } catch {
    // Notification blocked or unsupported
  }
}

function loadInitialSession(): { session: FocusSessionState; expiredOnBoot: ExpiredBootInfo | null } {
  if (typeof window === 'undefined') return { session: DEFAULT_SESSION, expiredOnBoot: null };
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return { session: DEFAULT_SESSION, expiredOnBoot: null };
    const parsed = JSON.parse(raw) as Partial<FocusSessionState>;
    if (!parsed.active) {
      return { session: { ...DEFAULT_SESSION, muted: Boolean(parsed.muted) }, expiredOnBoot: null };
    }
    const totalSec = Math.max(60, Number(parsed.totalSec) || 1500);
    if (parsed.running && typeof parsed.endAtMs === 'number') {
      const left = Math.max(0, Math.round((parsed.endAtMs - Date.now()) / 1000));
      if (left <= 0) {
        return {
          session: { ...DEFAULT_SESSION, muted: Boolean(parsed.muted) },
          expiredOnBoot: {
            label: parsed.label ?? 'Tập trung sâu',
            targetId: parsed.targetId ?? null,
            durationMin: Math.max(1, Math.round(totalSec / 60)),
            muted: Boolean(parsed.muted)
          }
        };
      }
      return {
        session: {
          active: true,
          running: true,
          label: parsed.label ?? 'Tập trung sâu',
          targetId: parsed.targetId ?? null,
          totalSec,
          remainingSec: left,
          endAtMs: parsed.endAtMs,
          muted: Boolean(parsed.muted)
        },
        expiredOnBoot: null
      };
    }
    return {
      session: {
        active: Boolean(parsed.active),
        running: false,
        label: parsed.label ?? 'Tập trung sâu',
        targetId: parsed.targetId ?? null,
        totalSec,
        remainingSec: Math.max(0, Number(parsed.remainingSec) || 0),
        endAtMs: null,
        muted: Boolean(parsed.muted)
      },
      expiredOnBoot: null
    };
  } catch {
    return { session: DEFAULT_SESSION, expiredOnBoot: null };
  }
}

const FocusTimerContext = createContext<FocusTimerContextValue | null>(null);

export function FocusTimerProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [bootState] = useState(() => loadInitialSession());
  const [session, setSession] = useState<FocusSessionState>(() => bootState.session);
  const [zenOpen, setZenOpen] = useState(false);
  const [ambientSound, setAmbientSoundState] = useState<AmbientSoundMode>(() => readStoredAmbientMode());
  const [ambientVolume, setAmbientVolumeState] = useState<number>(() => readStoredAmbientVol());
  const expiredHandledRef = useRef(false);
  const completedRef = useRef(false);
  const baseTitleRef = useRef<string | null>(null);

  const persistFocusMinutes = useCallback(
    (label: string, durationMin: number, targetId: string | null) => {
      if (durationMin < 1) return;
      const safeTaskId = targetId && targetId.startsWith('task-') ? targetId : null;
      void api
        .recordFocusSession({
          label: label.trim() || 'Tập trung sâu',
          durationMin: Math.min(480, Math.max(1, Math.round(durationMin))),
          taskId: safeTaskId
        })
        .then(() => {
          void queryClient.invalidateQueries({ queryKey: ['focus-sessions'] });
        })
        .catch(() => {
          // Ignore silently if unauthenticated or offline
        });
    },
    [queryClient]
  );

  const announceFocusCompleted = useCallback(
    (label: string, targetId: string | null, durationMin: number, expiredWhileClosed = false) => {
      persistFocusMinutes(label, durationMin, targetId);
      const isTaskTarget = Boolean(targetId && targetId.startsWith('task-'));
      toast.success(
        expiredWhileClosed
          ? `Phiên tập trung đã kết thúc khi bạn đóng tab: ${label}`
          : `Hoàn tất ${durationMin} phút tập trung: ${label}`,
        {
          duration: 8000,
          action: isTaskTarget
            ? {
                label: 'Hoàn thành việc',
                onClick: () => {
                  void api
                    .updateTask(targetId!, { status: 'done' })
                    .then(() => {
                      toast.success('Đã đánh dấu hoàn thành việc!');
                      void queryClient.invalidateQueries({ queryKey: ['tasks'] });
                      void queryClient.invalidateQueries({ queryKey: ['mits'] });
                      void queryClient.invalidateQueries({ queryKey: ['briefing'] });
                      void queryClient.invalidateQueries({ queryKey: ['calendar'] });
                    })
                    .catch(() => {
                      toast.error('Không thể cập nhật trạng thái việc.');
                    });
                }
              }
            : undefined
        }
      );
    },
    [persistFocusMinutes, queryClient]
  );

  // Thông báo nếu phiên tập trung đã hết giờ trong lúc tab đóng
  useEffect(() => {
    if (expiredHandledRef.current || !bootState.expiredOnBoot) return;
    expiredHandledRef.current = true;
    const expired = bootState.expiredOnBoot;
    if (!expired.muted) playSoftWoodenChime();
    announceFocusCompleted(expired.label, expired.targetId, expired.durationMin, true);
  }, [bootState.expiredOnBoot, announceFocusCompleted]);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(session));
    } catch {
      // ignore storage errors
    }
  }, [session]);

  // Đồng bộ âm thanh tập trung Web Audio với trạng thái timer
  useEffect(() => {
    if (session.active && session.running && ambientSound !== 'off') {
      ambientSoundEngine.start(ambientSound, ambientVolume);
    } else {
      ambientSoundEngine.stop();
    }
  }, [session.active, session.running, ambientSound, ambientVolume]);

  useEffect(() => {
    return () => {
      ambientSoundEngine.stop();
    };
  }, []);

  // Đồng bộ đồng hồ lên document.title khi đang tập trung
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (session.active && session.running) {
      if (baseTitleRef.current === null) {
        baseTitleRef.current = document.title;
      }
      document.title = `⏱ ${formatFocusClock(session.remainingSec)} · ${session.label} — Nhịp`;
    } else if (baseTitleRef.current !== null) {
      document.title = baseTitleRef.current;
      baseTitleRef.current = null;
    }
  }, [session.active, session.running, session.remainingSec, session.label]);

  useEffect(() => {
    return () => {
      if (typeof document !== 'undefined' && baseTitleRef.current !== null) {
        document.title = baseTitleRef.current;
        baseTitleRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (!session.active || !session.running || !session.endAtMs) return;
    completedRef.current = false;
    const tick = () => {
      setSession((prev) => {
        if (!prev.active || !prev.running || !prev.endAtMs) return prev;
        const left = Math.max(0, Math.round((prev.endAtMs - Date.now()) / 1000));
        if (left === prev.remainingSec) return prev;
        if (left <= 0) {
          if (!completedRef.current) {
            completedRef.current = true;
            if (!prev.muted) playSoftWoodenChime();
            sendBrowserFocusNotification(prev.label);
            const mins = Math.max(1, Math.round(prev.totalSec / 60));
            announceFocusCompleted(prev.label, prev.targetId, mins, false);
          }
          setZenOpen(false);
          return {
            ...DEFAULT_SESSION,
            muted: prev.muted
          };
        }
        return { ...prev, remainingSec: left };
      });
    };
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [session.active, session.running, session.endAtMs, announceFocusCompleted]);

  const setAmbientSound = useCallback((mode: AmbientSoundMode) => {
    setAmbientSoundState(mode);
    try {
      localStorage.setItem(LS_AMBIENT_MODE, mode);
    } catch {
      // ignore
    }
  }, []);

  const setAmbientVolume = useCallback((vol: number) => {
    const clamped = Math.max(0.05, Math.min(0.8, vol));
    setAmbientVolumeState(clamped);
    ambientSoundEngine.setVolume(clamped);
    try {
      localStorage.setItem(LS_AMBIENT_VOL, String(clamped));
    } catch {
      // ignore
    }
  }, []);

  const startFocus = useCallback(
    ({
      label,
      minutes = 25,
      targetId = null,
      openZen = false
    }: {
      label: string;
      minutes?: number;
      targetId?: string | null;
      openZen?: boolean;
    }) => {
      const totalSec = Math.max(60, Math.round(minutes * 60));
      const endAtMs = Date.now() + totalSec * 1000;
      if (typeof window !== 'undefined' && 'Notification' in window && Notification.permission === 'default') {
        void Notification.requestPermission().catch(() => {});
      }
      setSession((prev) => ({
        active: true,
        running: true,
        label: label.trim() || 'Tập trung sâu',
        targetId,
        totalSec,
        remainingSec: totalSec,
        endAtMs,
        muted: prev.muted
      }));
      if (openZen) {
        setZenOpen(true);
      }
      toast.success(`Bắt đầu ${minutes} phút tập trung`, {
        description: label.trim() || 'Tập trung sâu'
      });
    },
    []
  );

  const togglePause = useCallback(() => {
    setSession((prev) => {
      if (!prev.active) return prev;
      if (prev.running) {
        const left = prev.endAtMs
          ? Math.max(1, Math.round((prev.endAtMs - Date.now()) / 1000))
          : prev.remainingSec;
        return { ...prev, running: false, remainingSec: left, endAtMs: null };
      }
      return {
        ...prev,
        running: true,
        endAtMs: Date.now() + prev.remainingSec * 1000
      };
    });
  }, []);

  const stopFocus = useCallback(() => {
    ambientSoundEngine.stop();
    setZenOpen(false);
    setSession((prev) => ({ ...DEFAULT_SESSION, muted: prev.muted }));
  }, []);

  const finishSessionAndLog = useCallback(
    async (opts?: { markTaskDone?: boolean }) => {
      const elapsedSec = Math.max(0, session.totalSec - session.remainingSec);
      const elapsedMin = Math.max(1, Math.round(elapsedSec / 60));
      const { label, targetId, muted } = session;
      ambientSoundEngine.stop();
      setZenOpen(false);
      setSession((prev) => ({ ...DEFAULT_SESSION, muted: prev.muted }));
      if (!muted) playSoftWoodenChime();

      if (elapsedSec >= 30) {
        persistFocusMinutes(label, elapsedMin, targetId);
      }

      if (opts?.markTaskDone && targetId && targetId.startsWith('task-')) {
        try {
          await api.updateTask(targetId, { status: 'done' });
          void queryClient.invalidateQueries({ queryKey: ['tasks'] });
          void queryClient.invalidateQueries({ queryKey: ['mits'] });
          void queryClient.invalidateQueries({ queryKey: ['briefing'] });
          void queryClient.invalidateQueries({ queryKey: ['calendar'] });
          toast.success(`Đã hoàn thành việc & ghi nhận ${elapsedMin} phút tập trung!`);
          return;
        } catch {
          toast.error('Đã kết thúc phiên nhưng chưa cập nhật được trạng thái việc.');
          return;
        }
      }

      toast.success(
        elapsedSec >= 30
          ? `Đã lưu phiên tập trung (${elapsedMin} phút)`
          : 'Đã kết thúc phiên tập trung'
      );
    },
    [session, persistFocusMinutes, queryClient]
  );

  const addMinutes = useCallback((deltaMin: number) => {
    setSession((prev) => {
      if (!prev.active) return prev;
      const deltaSec = Math.round(deltaMin * 60);
      const nextRem = Math.max(60, prev.remainingSec + deltaSec);
      const nextTotal = Math.max(prev.totalSec, nextRem);
      return {
        ...prev,
        totalSec: nextTotal,
        remainingSec: nextRem,
        endAtMs: prev.running ? Date.now() + nextRem * 1000 : null
      };
    });
  }, []);

  const toggleMute = useCallback(() => {
    setSession((prev) => ({ ...prev, muted: !prev.muted }));
  }, []);

  const value = useMemo<FocusTimerContextValue>(
    () => ({
      session,
      zenOpen,
      setZenOpen,
      ambientSound,
      setAmbientSound,
      ambientVolume,
      setAmbientVolume,
      startFocus,
      togglePause,
      stopFocus,
      finishSessionAndLog,
      addMinutes,
      toggleMute
    }),
    [
      session,
      zenOpen,
      ambientSound,
      setAmbientSound,
      ambientVolume,
      setAmbientVolume,
      startFocus,
      togglePause,
      stopFocus,
      finishSessionAndLog,
      addMinutes,
      toggleMute
    ]
  );

  return <FocusTimerContext.Provider value={value}>{children}</FocusTimerContext.Provider>;
}

export function useFocusTimer(): FocusTimerContextValue {
  const ctx = useContext(FocusTimerContext);
  if (!ctx) throw new Error('useFocusTimer must be used inside FocusTimerProvider');
  return ctx;
}

export function formatFocusClock(totalSeconds: number): string {
  const sec = Math.max(0, Math.floor(totalSeconds));
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}
