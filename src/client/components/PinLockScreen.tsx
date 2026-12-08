import React, { useState } from 'react';
import { Lock, Sparkles, ArrowRight } from 'lucide-react';
import { api } from '../lib/api';

interface PinLockScreenProps {
  localDevHintPin: string | null;
  onUnlocked: () => void;
}

export function PinLockScreen({ localDevHintPin, onUnlocked }: PinLockScreenProps) {
  const [pin, setPin] = useState(localDevHintPin ?? '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pin.trim()) return;
    setLoading(true);
    setError(null);
    try {
      await api.login(pin.trim());
      onUnlocked();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể mở khóa');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh flex flex-col bg-gradient-to-b from-stone-100 to-stone-200/70">
      <div className="bg-[#00463c] text-white px-4 py-3">
        <div className="max-w-6xl mx-auto flex items-center justify-between gap-2">
          <a href="/#hom-nay" className="text-sm font-bold tracking-tight text-white hover:opacity-90">
            ← Lộ trình 90 ngày
          </a>
          <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[#e6f5c8] text-[#10201b]">
            Daily Hub
          </span>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-sm bg-white rounded-3xl shadow-xl shadow-slate-900/5 border border-stone-200/80 p-7">
        <div className="flex items-center gap-3 mb-5">
          <div className="w-11 h-11 rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center shadow-sm">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-lg font-bold text-slate-900 leading-tight">My Daily Hub</h1>
            <p className="text-xs text-slate-500">Trạm Điều Phối Cá Nhân · Đà Nẵng</p>
          </div>
        </div>

        <p className="text-sm text-slate-600 mb-4 leading-relaxed">
          Nhập mã PIN cá nhân để mở Bản tin Sáng, 1–3 MITs và Tủ đồ thực chiến Đà Nẵng (phiên lưu 180 ngày trên Android).
        </p>

        {localDevHintPin && (
          <div className="mb-4 rounded-2xl bg-amber-50 border border-amber-200/80 px-3.5 py-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-amber-900">
              <Sparkles className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Chế độ Giả lập Local · PIN mặc định: <strong>{localDevHintPin}</strong>
              </span>
            </div>
            {pin !== localDevHintPin && (
              <button
                type="button"
                onClick={() => setPin(localDevHintPin)}
                className="text-xs font-semibold text-amber-800 underline cursor-pointer"
              >
                Điền
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <input
              type="password"
              inputMode="numeric"
              autoFocus
              value={pin}
              onChange={(e) => setPin(e.target.value)}
              placeholder="Nhập mã PIN..."
              className="w-full rounded-2xl border border-stone-300 bg-stone-50 px-4 py-3 text-center text-lg font-semibold tracking-widest text-slate-900 focus:border-slate-900 focus:bg-white focus:outline-none transition"
            />
          </div>

          {error && (
            <p className="text-xs font-medium text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || pin.trim().length < 4}
            className="w-full rounded-2xl bg-slate-900 text-white py-3 px-4 font-semibold text-sm flex items-center justify-center gap-2 hover:bg-slate-800 disabled:opacity-50 cursor-pointer transition"
          >
            <span>{loading ? 'Đang mở khóa...' : 'Mở Bản Tin Sáng'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
      </div>
    </div>
  );
}
