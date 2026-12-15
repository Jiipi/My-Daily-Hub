import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { toast } from 'sonner';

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
  startFocus: (opts: { label: string; minutes?: number; targetId?: string | null }) => void;
  togglePause: () => void;
  stopFocus: () => void;
  addMinutes: (deltaMin: number) => void;
  toggleMute: () => void;
}

const LS_KEY = 'nhip:focus-timer:v1';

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

function loadInitialSession(): FocusSessionState {
  if (typeof window === 'undefined') return DEFAULT_SESSION;
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return DEFAULT_SESSION;
    const parsed = JSON.parse(raw) as Partial<FocusSessionState>;
    if (!parsed.active) {
      return { ...DEFAULT_SESSION, muted: Boolean(parsed.muted) };
    }
    if (parsed.running && typeof parsed.endAtMs === 'number') {
      const left = Math.max(0, Math.round((parsed.endAtMs - Date.now()) / 1000));
      if (left <= 0) {
        return { ...DEFAULT_SESSION, muted: Boolean(parsed.muted) };
      }
      return {
        active: true,
        running: true,
        label: parsed.label ?? 'Tập trung sâu',
        targetId: parsed.targetId ?? null,
        totalSec: Math.max(60, Number(parsed.totalSec) || 1500),
        remainingSec: left,
        endAtMs: parsed.endAtMs,
        muted: Boolean(parsed.muted)
      };
    }
    return {
      active: Boolean(parsed.active),
      running: false,
      label: parsed.label ?? 'Tập trung sâu',
      targetId: parsed.targetId ?? null,
      totalSec: Math.max(60, Number(parsed.totalSec) || 1500),
      remainingSec: Math.max(0, Number(parsed.remainingSec) || 0),
      endAtMs: null,
      muted: Boolean(parsed.muted)
    };
  } catch {
    return DEFAULT_SESSION;
  }
}

const FocusTimerContext = createContext<FocusTimerContextValue | null>(null);

export function FocusTimerProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<FocusSessionState>(loadInitialSession);
  const completedRef = useRef(false);

  useEffect(() => {
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(session));
    } catch {
      // ignore storage errors
    }
  }, [session]);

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
            toast.success(`Hoàn tất phiên tập trung: ${prev.label}`, { duration: 6000 });
          }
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
  }, [session.active, session.running, session.endAtMs]);

  const startFocus = useCallback(
    ({ label, minutes = 25, targetId = null }: { label: string; minutes?: number; targetId?: string | null }) => {
      const totalSec = Math.max(60, Math.round(minutes * 60));
      const endAtMs = Date.now() + totalSec * 1000;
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
    setSession((prev) => ({ ...DEFAULT_SESSION, muted: prev.muted }));
  }, []);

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
    () => ({ session, startFocus, togglePause, stopFocus, addMinutes, toggleMute }),
    [session, startFocus, togglePause, stopFocus, addMinutes, toggleMute]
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
