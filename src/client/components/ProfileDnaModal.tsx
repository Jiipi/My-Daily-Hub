import React, { useEffect, useState } from 'react';
import { X, Save, UserCheck } from 'lucide-react';
import type { ProfileDna } from '../../shared/types';
import { api } from '../lib/api';

interface ProfileDnaModalProps {
  open: boolean;
  onClose: () => void;
  onSaved: () => void;
}

export function ProfileDnaModal({ open, onClose, onSaved }: ProfileDnaModalProps) {
  const [dna, setDna] = useState<ProfileDna | null>(null);
  const [neverWearText, setNeverWearText] = useState('');
  const [colorsText, setColorsText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    api
      .getProfileDna()
      .then((res) => {
        setDna(res);
        setNeverWearText(res.styleDna.neverWear.join(', '));
        setColorsText(res.styleDna.favoriteColors.join(', '));
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Lỗi tải Hồ sơ DNA'));
  }, [open]);

  if (!open) return null;

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dna) return;
    setSaving(true);
    setError(null);
    try {
      await api.updateProfileDna({
        climatePrefs: dna.climatePrefs,
        styleDna: {
          ...dna.styleDna,
          favoriteColors: colorsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 10),
          neverWear: neverWearText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 15)
        },
        contentDna: dna.contentDna,
        boundaries: dna.boundaries,
        aiModels: dna.aiModels
      });
      onSaved();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu cấu hình');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-xl max-h-[90dvh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center">
              <UserCheck className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Hồ sơ DNA Cá Nhân (Tầng 1)</h2>
              <p className="text-xs text-slate-500">Nền tảng để AI & luật phối đồ hiểu đúng gu của bạn</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!dna ? (
          <div className="p-8 text-center text-sm text-slate-500">Đang tải hồ sơ DNA...</div>
        ) : (
          <form onSubmit={handleSave} className="p-5 overflow-y-auto space-y-5 text-sm">
            {/* Khối 1: Đi lại & Thời tiết Đà Nẵng */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                1. Đi lại & Nhạy cảm Thời tiết Đà Nẵng
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Phương tiện chính
                  </label>
                  <select
                    value={dna.climatePrefs.commuteMode}
                    onChange={(e) =>
                      setDna({
                        ...dna,
                        climatePrefs: {
                          ...dna.climatePrefs,
                          commuteMode: e.target.value as ProfileDna['climatePrefs']['commuteMode']
                        }
                      })
                    }
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                  >
                    <option value="motorbike">Xe máy</option>
                    <option value="car">Ô tô / GrabCar</option>
                    <option value="walk_bus">Đi bộ / Xe buýt</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Cơ địa nhiệt độ
                  </label>
                  <select
                    value={dna.climatePrefs.heatSensitivity}
                    onChange={(e) =>
                      setDna({
                        ...dna,
                        climatePrefs: {
                          ...dna.climatePrefs,
                          heatSensitivity: e.target
                            .value as ProfileDna['climatePrefs']['heatSensitivity']
                        }
                      })
                    }
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                  >
                    <option value="high_sweat">Sợ nóng / dễ ra mồ hôi</option>
                    <option value="normal">Bình thường</option>
                    <option value="cold_sensitive">Dễ lạnh khi gió tối</option>
                  </select>
                </div>
              </div>
            </section>

            {/* Khối 2: Gu ăn mặc */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                2. Gu Thẩm Mỹ & Món Cấm Kỵ (Closet DNA)
              </h3>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Phong cách chủ đạo
                </label>
                <select
                  value={dna.styleDna.archetype}
                  onChange={(e) =>
                    setDna({
                      ...dna,
                      styleDna: {
                        ...dna.styleDna,
                        archetype: e.target.value as ProfileDna['styleDna']['archetype']
                      }
                    })
                  }
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                >
                  <option value="minimalist">Tối giản gọn gàng (Minimalist)</option>
                  <option value="smart_casual">Lịch sự năng động (Smart Casual)</option>
                  <option value="streetwear">Thoải mái cá tính (Streetwear)</option>
                  <option value="sporty">Thể thao linh hoạt (Sporty)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Tông màu yêu thích (ngăn cách bằng dấu phẩy)
                </label>
                <input
                  type="text"
                  value={colorsText}
                  onChange={(e) => setColorsText(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-600 mb-1">
                  Danh sách KHÔNG mặc (ngăn cách bằng dấu phẩy)
                </label>
                <input
                  type="text"
                  value={neverWearText}
                  onChange={(e) => setNeverWearText(e.target.value)}
                  placeholder="VD: Giày da lộn ngày mưa, quần bó..."
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                />
              </div>
            </section>

            {/* Khối 3: Nội dung */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                3. Định Hướng Kênh & 3 Trụ Cột Nội Dung
              </h3>
              <div className="grid grid-cols-3 gap-2">
                {(['youtube', 'tiktok', 'reels'] as const).map((plat) => (
                  <button
                    key={plat}
                    type="button"
                    onClick={() =>
                      setDna({ ...dna, contentDna: { ...dna.contentDna, mainPlatform: plat } })
                    }
                    className={`rounded-xl py-2 px-3 text-xs font-semibold border cursor-pointer ${
                      dna.contentDna.mainPlatform === plat
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-stone-50 text-slate-700 border-stone-300'
                    }`}
                  >
                    {plat === 'youtube' ? 'YouTube' : plat === 'tiktok' ? 'TikTok' : 'IG Reels'}
                  </button>
                ))}
              </div>
              {[0, 1, 2].map((idx) => (
                <input
                  key={idx}
                  type="text"
                  value={dna.contentDna.pillars[idx]}
                  onChange={(e) => {
                    const next: [string, string, string] = [...dna.contentDna.pillars] as [
                      string,
                      string,
                      string
                    ];
                    next[idx] = e.target.value;
                    setDna({ ...dna, contentDna: { ...dna.contentDna, pillars: next } });
                  }}
                  placeholder={`Trụ cột nội dung #${idx + 1}`}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                />
              ))}
            </section>

            {/* Khối 4: Giờ tập trung & Mô hình AI */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                4. Khung Giờ Deep Work & Định Tuyến Mô Hình AI
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Khung giờ tập trung sâu
                  </label>
                  <input
                    type="text"
                    value={dna.boundaries.deepWorkWindow}
                    onChange={(e) =>
                      setDna({
                        ...dna,
                        boundaries: { ...dna.boundaries, deepWorkWindow: e.target.value }
                      })
                    }
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    Mô hình gắn thẻ nhanh (~500 RPD)
                  </label>
                  <input
                    type="text"
                    value={dna.aiModels.fastModel}
                    onChange={(e) =>
                      setDna({
                        ...dna,
                        aiModels: { ...dna.aiModels, fastModel: e.target.value }
                      })
                    }
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                  />
                </div>
              </div>
            </section>

            {error && (
              <p className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl px-3 py-2">
                {error}
              </p>
            )}

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-xl border border-stone-300 text-slate-700 font-medium text-xs cursor-pointer"
              >
                Đóng
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2.5 rounded-xl bg-slate-900 text-white font-semibold text-xs flex items-center gap-1.5 hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{saving ? 'Đang lưu...' : 'Lưu Hồ sơ DNA'}</span>
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
