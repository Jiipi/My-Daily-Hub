import React, { useEffect, useState } from 'react';
import {
  X,
  Camera,
  CheckSquare,
  CalendarPlus,
  ShieldCheck,
  ShieldAlert
} from 'lucide-react';
import type { CoolingCategory, ProjectWip, WardrobeCategory } from '../../shared/types';
import { api } from '../lib/api';
import { processWardrobePhoto, type ProcessedClothingImage } from '../lib/image-pipeline';

export type QuickCaptureTab = 'wardrobe' | 'cooling' | 'mit_wip' | 'calendar';

interface QuickCaptureModalProps {
  open: boolean;
  initialTab: QuickCaptureTab;
  initialMitSlot?: 1 | 2 | 3;
  initialSharedPayload?: { title: string; url: string };
  activeProjects: ProjectWip[];
  onClose: () => void;
  onSuccess: (msg?: string) => void;
}

export function QuickCaptureModal({
  open,
  initialTab,
  initialMitSlot = 1,
  initialSharedPayload,
  activeProjects,
  onClose,
  onSuccess
}: QuickCaptureModalProps) {
  const [tab, setTab] = useState<QuickCaptureTab>(initialTab);

  // Wardrobe state
  const [processedImg, setProcessedImg] = useState<ProcessedClothingImage | null>(null);
  const [rawFile, setRawFile] = useState<File | null>(null);
  const [enableAiCutout, setEnableAiCutout] = useState(false);
  const [processingImg, setProcessingImg] = useState(false);
  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<WardrobeCategory | 'auto'>('auto');
  const [material, setMaterial] = useState<string>('auto');
  const [waterSafeMode, setWaterSafeMode] = useState<'auto' | '1' | '0'>('auto');
  const [hemClearance, setHemClearance] = useState<'auto' | 'high' | 'normal' | 'floor_drag'>('auto');

  // Cooling Vault state (<5s anti-impulse capture)
  const [coolTitle, setCoolTitle] = useState('');
  const [coolCategory, setCoolCategory] = useState<CoolingCategory>('tech');
  const [coolPriceStr, setCoolPriceStr] = useState('850000');
  const [coolUrl, setCoolUrl] = useState('');
  const [isPlannedNeed, setIsPlannedNeed] = useState(false);

  // MIT & WIP state
  const [mitSlot, setMitSlot] = useState<1 | 2 | 3>(initialMitSlot);
  const [mitTitle, setMitTitle] = useState('');
  const [mitProjectId, setMitProjectId] = useState<string>('');
  const [newProjDomain, setNewProjDomain] = useState<'work' | 'content' | 'personal'>('work');
  const [newProjTitle, setNewProjTitle] = useState('');

  // Calendar state
  const [timeSlot, setTimeSlot] = useState('16:30-17:30');
  const [calTitle, setCalTitle] = useState('');
  const [calCategory, setCalCategory] = useState<
    'work_meeting' | 'deep_work' | 'outdoor_errand' | 'social' | 'workout' | 'general'
  >('outdoor_errand');
  const [locationMode, setLocationMode] = useState<'indoor' | 'outdoor' | 'transit'>('outdoor');
  const [formality, setFormality] = useState<'casual' | 'smart_casual' | 'formal' | 'sporty'>('casual');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTab(initialTab);
    setMitSlot(initialMitSlot);
    if (initialSharedPayload && (initialSharedPayload.title || initialSharedPayload.url)) {
      const urlLower = initialSharedPayload.url.toLowerCase();
      if (
        /shopee|lazada|tiktok|tiki|steam|nshop|cellphones|gearvn/.test(urlLower) ||
        initialTab === 'cooling'
      ) {
        setCoolTitle(initialSharedPayload.title.slice(0, 150) || 'Món đồ chia sẻ nhanh');
        setCoolUrl(initialSharedPayload.url);
        if (/steam/.test(urlLower)) setCoolCategory('game');
        else if (/nshop|gundam|figure/.test(urlLower)) setCoolCategory('figure_hobby');
        setTab('cooling');
      } else {
        const combined = [initialSharedPayload.title, initialSharedPayload.url]
          .filter(Boolean)
          .join(' · ');
        setMitTitle(combined.slice(0, 150));
        setTab('mit_wip');
      }
    }
  }, [initialTab, initialMitSlot, initialSharedPayload, open]);

  useEffect(() => {
    const url = processedImg?.previewUrl;
    return () => {
      if (url) URL.revokeObjectURL(url);
    };
  }, [processedImg]);

  useEffect(() => {
    if (!open) {
      setProcessedImg(null);
      setRawFile(null);
    }
  }, [open]);

  useEffect(() => {
    if (!rawFile) return;
    let cancelled = false;
    setProcessingImg(true);
    setError(null);
    processWardrobePhoto(rawFile, enableAiCutout)
      .then((res) => {
        if (cancelled) {
          URL.revokeObjectURL(res.previewUrl);
        } else {
          setProcessedImg(res);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Lỗi nén ảnh WebP');
      })
      .finally(() => {
        if (!cancelled) setProcessingImg(false);
      });
    return () => {
      cancelled = true;
    };
  }, [rawFile, enableAiCutout]);

  if (!open) return null;

  const previewCoolingTierLabel = () => {
    if (isPlannedNeed) return 'Nhu cầu đã lập kế hoạch trước -> Được phép mua ngay khi gặp đúng giá';
    const price = Number(coolPriceStr.replace(/[^0-9]/g, '')) || 0;
    if (price <= 500_000) return 'Bậc < 500k -> Khóa làm nguội 48 giờ';
    if (price <= 2_000_000) return 'Bậc 500k–2 triệu -> Khóa làm nguội 7 ngày';
    if (price <= 10_000_000) return 'Bậc 2–10 triệu -> Khóa làm nguội 30 ngày';
    return 'Bậc > 10 triệu -> Khóa làm nguội 60 ngày';
  };

  const handleSaveWardrobe = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!processedImg) return;
    setSubmitting(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('image', new File([processedImg.webpBlob], 'item.webp', { type: 'image/webp' }));
      fd.append('name', itemName);
      fd.append('dominantColor', processedImg.dominantColorVi);
      fd.append('bgRemoved', processedImg.bgRemoved ? '1' : '0');
      if (category !== 'auto') fd.append('category', category);
      if (material !== 'auto') fd.append('material', material);
      if (waterSafeMode !== 'auto') fd.append('waterSafe', waterSafeMode);
      if (hemClearance !== 'auto') fd.append('hemClearance', hemClearance);

      await api.uploadWardrobeItem(fd);
      setProcessedImg(null);
      setRawFile(null);
      setItemName('');
      setCategory('auto');
      setMaterial('auto');
      setWaterSafeMode('auto');
      setHemClearance('auto');
      onSuccess('Đã lưu món đồ mới vào Tủ đồ!');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu món đồ');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveCooling = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!coolTitle.trim()) return;
    const priceVnd = Number(coolPriceStr.replace(/[^0-9]/g, '')) || 0;
    if (priceVnd < 1000) {
      setError('Vui lòng nhập giá tiền hợp lệ (>= 1.000₫).');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await api.createCoolingItem({
        title: coolTitle.trim(),
        category: coolCategory,
        priceVnd,
        sourceUrl: coolUrl.trim() || null,
        isPlannedNeed
      });
      setCoolTitle('');
      setCoolUrl('');
      onSuccess(
        res.coolingDays === 0
          ? 'Đã lưu vào danh sách Nhu cầu đã lập kế hoạch!'
          : `Đã khóa làm nguội ${res.coolingDays} ngày — thắng cơn bốc đồng đầu tiên!`
      );
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu vào Kho Làm Nguội');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveMit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mitTitle.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.upsertMit({
        slot: mitSlot,
        title: mitTitle.trim(),
        projectId: mitProjectId || null
      });
      setMitTitle('');
      onSuccess(`Đã chốt việc trọng tâm MIT #${mitSlot}!`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu MIT');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjTitle.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.createProject({
        domain: newProjDomain,
        title: newProjTitle.trim()
      });
      setNewProjTitle('');
      onSuccess('Đã mở dự án mới trong trần WIP!');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Bị chặn bởi Khóa WIP');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveCalendar = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!calTitle.trim()) return;
    setSubmitting(true);
    setError(null);
    try {
      await api.addCalendarEvent({
        timeSlot,
        privateTitle: calTitle.trim(),
        sanitizedCategory: calCategory,
        locationMode,
        formality
      });
      setCalTitle('');
      onSuccess('Đã thêm mốc lịch trình hôm nay!');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thêm lịch');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-white w-full sm:max-w-lg max-h-[90dvh] rounded-t-3xl sm:rounded-3xl shadow-2xl flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-stone-200 flex items-center justify-between">
          <h2 className="text-base font-bold text-slate-900">Thao Tác Nhanh (&lt;5 giây)</h2>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-stone-100 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="grid grid-cols-4 gap-1 p-2 bg-stone-100 border-b border-stone-200 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => {
              setTab('wardrobe');
              setError(null);
            }}
            className={`py-2 px-1.5 rounded-xl flex items-center justify-center gap-1 cursor-pointer ${
              tab === 'wardrobe' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <Camera className="w-3.5 h-3.5" /> Tủ Đồ
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('cooling');
              setError(null);
            }}
            className={`py-2 px-1.5 rounded-xl flex items-center justify-center gap-1 cursor-pointer ${
              tab === 'cooling' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" /> Làm Nguội
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('mit_wip');
              setError(null);
            }}
            className={`py-2 px-1.5 rounded-xl flex items-center justify-center gap-1 cursor-pointer ${
              tab === 'mit_wip' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <CheckSquare className="w-3.5 h-3.5" /> MIT/WIP
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('calendar');
              setError(null);
            }}
            className={`py-2 px-1.5 rounded-xl flex items-center justify-center gap-1 cursor-pointer ${
              tab === 'calendar' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            }`}
          >
            <CalendarPlus className="w-3.5 h-3.5" /> Lịch
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 text-sm">
          {error && (
            <div className="text-xs font-medium text-rose-700 bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5">
              {error}
            </div>
          )}

          {tab === 'wardrobe' && (
            <form onSubmit={handleSaveWardrobe} className="space-y-3.5">
              <label className="block border-2 border-dashed border-stone-300 hover:border-slate-900 rounded-2xl p-4 text-center cursor-pointer bg-stone-50 transition">
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) setRawFile(f);
                  }}
                  className="hidden"
                />
                {processingImg ? (
                  <p className="text-xs font-medium text-slate-600 py-4">
                    Đang thu nhỏ 768px WebP & xóa sạch EXIF...
                  </p>
                ) : processedImg ? (
                  <div className="flex items-center gap-3.5 text-left">
                    <img
                      src={processedImg.previewUrl}
                      alt="Preview"
                      className="w-20 h-20 rounded-xl object-contain bg-white border border-stone-200"
                    />
                    <div className="space-y-1">
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full">
                        <ShieldCheck className="w-3 h-3" /> Đã xóa 100% GPS/EXIF ·{' '}
                        {Math.round(processedImg.sizeBytes / 1024)} KB
                      </span>
                      <p className="text-xs text-slate-600">
                        Màu nhận diện: <strong>{processedImg.dominantColorVi}</strong>
                      </p>
                      <p className="text-[11px] text-slate-400">Chạm để chụp lại ảnh khác</p>
                    </div>
                  </div>
                ) : (
                  <div className="py-3 space-y-1">
                    <Camera className="w-6 h-6 mx-auto text-slate-500" />
                    <p className="text-xs font-semibold text-slate-800">
                      Chạm để mở Camera Android hoặc chọn ảnh
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Tự động nén WebP &lt;100KB và xóa sạch vị trí GPS trên máy
                    </p>
                  </div>
                )}
              </label>

              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={enableAiCutout}
                  onChange={(e) => setEnableAiCutout(e.target.checked)}
                  className="rounded border-stone-300"
                />
                <span>Tự tách nền cục bộ bằng @imgly (tải ~40MB vào bộ nhớ đệm lần đầu)</span>
              </label>

              <input
                type="text"
                value={itemName}
                onChange={(e) => setItemName(e.target.value)}
                placeholder="Tên gợi nhớ (VD: Giày da lộn nâu, Quần ống rộng, Áo Linen...)"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 bg-stone-50 text-xs"
              />

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Phân loại
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as WardrobeCategory | 'auto')}
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                  >
                    <option value="auto">✨ Tự động nhận diện</option>
                    <option value="top">Áo trên</option>
                    <option value="bottom">Quần / Váy</option>
                    <option value="outerwear">Áo khoác</option>
                    <option value="shoes">Giày / Sandal</option>
                    <option value="onepiece">Đồ bộ</option>
                    <option value="accessory">Phụ kiện</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Chất liệu
                  </label>
                  <select
                    value={material}
                    onChange={(e) => setMaterial(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                  >
                    <option value="auto">✨ Tự động nhận diện</option>
                    <option value="cotton">Cotton thoáng</option>
                    <option value="linen">Linen / Đũi mát</option>
                    <option value="synthetic">Thể thao nhanh khô</option>
                    <option value="waterproof">Dù / Trượt nước</option>
                    <option value="leather">Da trơn</option>
                    <option value="suede">Da lộn (kỵ mưa)</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <select
                  value={waterSafeMode}
                  onChange={(e) => setWaterSafeMode(e.target.value as 'auto' | '1' | '0')}
                  className="rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                >
                  <option value="auto">Chịu mưa: Tự động</option>
                  <option value="1">Đi mưa / ướt thoải mái</option>
                  <option value="0">Tránh dầm mưa</option>
                </select>
                <select
                  value={hemClearance}
                  onChange={(e) =>
                    setHemClearance(e.target.value as 'auto' | 'high' | 'normal' | 'floor_drag')
                  }
                  className="rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                >
                  <option value="auto">Độ cao gấu: Tự động</option>
                  <option value="high">Short / Trên gối</option>
                  <option value="normal">Gấu gọn trên mắt cá</option>
                  <option value="floor_drag">Ống rộng chạm đất (kỵ mưa)</option>
                </select>
              </div>

              <button
                type="submit"
                disabled={!processedImg || submitting || processingImg}
                className="w-full rounded-2xl bg-slate-900 text-white py-3 font-semibold text-xs hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Đang lưu vào tủ đồ...' : 'Lưu Món Đồ Vào Tủ'}
              </button>
            </form>
          )}

          {tab === 'cooling' && (
            <form onSubmit={handleSaveCooling} className="space-y-3.5 text-xs">
              <p className="text-slate-600 leading-relaxed">
                Dán nhanh món định mua cảm tính vào đây trong 5 giây. Khi hết hạn làm nguội mà bạn bấm từ bỏ, số tiền sẽ cộng vào <strong>Tiền Đã Giữ Lại</strong>!
              </p>
              <input
                type="text"
                value={coolTitle}
                onChange={(e) => setCoolTitle(e.target.value)}
                placeholder="Tên món đồ (VD: Mô hình RG Gundam, Áo khoác mới, Tai nghe)..."
                className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2.5"
              />
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Nhóm hàng
                  </label>
                  <select
                    value={coolCategory}
                    onChange={(e) => setCoolCategory(e.target.value as CoolingCategory)}
                    className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2"
                  >
                    <option value="clothing">Quần áo / Giày dép</option>
                    <option value="figure_hobby">Mô hình / Đồ chơi / Gunpla</option>
                    <option value="tech">Đồ công nghệ / Setup</option>
                    <option value="game">Game</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Giá tiền dự kiến (VND)
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    value={coolPriceStr}
                    onChange={(e) => setCoolPriceStr(e.target.value)}
                    placeholder="850000"
                    className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3 py-2 font-semibold"
                  />
                </div>
              </div>

              <input
                type="url"
                value={coolUrl}
                onChange={(e) => setCoolUrl(e.target.value)}
                placeholder="Link Shopee / nShop / Steam (tùy chọn)..."
                className="w-full rounded-xl border border-stone-300 bg-stone-50 px-3.5 py-2"
              />

              <label className="flex items-center gap-2 text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isPlannedNeed}
                  onChange={(e) => setIsPlannedNeed(e.target.checked)}
                />
                <span>Đây là <strong>Nhu cầu đã lập kế hoạch trước</strong> (không bị ép khóa chờ)</span>
              </label>

              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-[11px] font-semibold text-amber-950">
                ⏱ {previewCoolingTierLabel()}
              </div>

              <button
                type="submit"
                disabled={submitting || !coolTitle.trim()}
                className="w-full rounded-2xl bg-slate-900 text-white py-3 font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {submitting ? 'Đang đưa vào Kho Làm Nguội...' : 'Đưa Vào Kho Làm Nguội'}
              </button>
            </form>
          )}

          {tab === 'mit_wip' && (
            <div className="space-y-5">
              <form onSubmit={handleSaveMit} className="space-y-3">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Chốt 1–3 Việc Quan Trọng Nhất Hôm Nay (MITs)
                </h3>
                <div className="grid grid-cols-3 gap-2">
                  {([1, 2, 3] as const).map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setMitSlot(s)}
                      className={`py-2 rounded-xl text-xs font-semibold border cursor-pointer ${
                        mitSlot === s
                          ? 'bg-slate-900 text-white border-slate-900'
                          : 'bg-stone-50 text-slate-700 border-stone-300'
                      }`}
                    >
                      Ô MIT #{s}
                    </button>
                  ))}
                </div>
                <input
                  type="text"
                  value={mitTitle}
                  onChange={(e) => setMitTitle(e.target.value)}
                  placeholder="Việc tạo tác động lớn nhất hôm nay..."
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 bg-stone-50 text-xs"
                />
                <select
                  value={mitProjectId}
                  onChange={(e) => setMitProjectId(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-stone-50 text-xs"
                >
                  <option value="">-- Không gắn dự án cụ thể --</option>
                  {activeProjects.map((p) => (
                    <option key={p.id} value={p.id}>
                      [{p.domain.toUpperCase()}] {p.title}
                    </option>
                  ))}
                </select>
                <button
                  type="submit"
                  disabled={submitting || !mitTitle.trim()}
                  className="w-full rounded-2xl bg-slate-900 text-white py-2.5 font-semibold text-xs cursor-pointer disabled:opacity-50"
                >
                  Lưu MIT #{mitSlot}
                </button>
              </form>

              <div className="border-t border-stone-200 pt-4">
                <form onSubmit={handleCreateProject} className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                      Mở Dự Án Mới (Khóa Trần WIP: {activeProjects.length}/3)
                    </h3>
                  </div>
                  <div className="flex gap-2">
                    <select
                      value={newProjDomain}
                      onChange={(e) =>
                        setNewProjDomain(e.target.value as 'work' | 'content' | 'personal')
                      }
                      className="rounded-xl border border-stone-300 px-2.5 py-2 bg-stone-50 text-xs"
                    >
                      <option value="work">Công việc</option>
                      <option value="content">Nội dung</option>
                      <option value="personal">Cá nhân</option>
                    </select>
                    <input
                      type="text"
                      value={newProjTitle}
                      onChange={(e) => setNewProjTitle(e.target.value)}
                      placeholder="Tên dự án..."
                      className="flex-1 rounded-xl border border-stone-300 px-3 py-2 bg-stone-50 text-xs"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || !newProjTitle.trim()}
                    className="w-full rounded-xl border border-slate-900 text-slate-900 py-2 font-semibold text-xs hover:bg-stone-100 cursor-pointer disabled:opacity-50"
                  >
                    Thêm vào WIP ({activeProjects.length}/3 đang chạy)
                  </button>
                </form>
              </div>
            </div>
          )}

          {tab === 'calendar' && (
            <form onSubmit={handleSaveCalendar} className="space-y-3">
              <p className="text-xs text-slate-500 leading-relaxed">
                Thêm mốc lịch hôm nay để kiểm tra cảnh báo giao thoa với khung giờ mưa/UV tại Đà Nẵng (tên riêng của lịch được giữ nội bộ, không gửi sang AI).
              </p>
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Khung giờ (HH:MM-HH:MM)
                  </label>
                  <input
                    type="text"
                    value={timeSlot}
                    onChange={(e) => setTimeSlot(e.target.value)}
                    placeholder="16:30-17:30"
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-500 mb-1">
                    Bối cảnh di chuyển
                  </label>
                  <select
                    value={locationMode}
                    onChange={(e) =>
                      setLocationMode(e.target.value as 'indoor' | 'outdoor' | 'transit')
                    }
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                  >
                    <option value="outdoor">Ngoài trời</option>
                    <option value="transit">Di chuyển xe</option>
                    <option value="indoor">Trong nhà / Văn phòng</option>
                  </select>
                </div>
              </div>
              <input
                type="text"
                value={calTitle}
                onChange={(e) => setCalTitle(e.target.value)}
                placeholder="Tên lịch hiển thị (VD: Chạy xe dọc biển Mỹ Khê)"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 bg-stone-50 text-xs"
              />
              <div className="grid grid-cols-2 gap-2.5 text-xs">
                <select
                  value={calCategory}
                  onChange={(e) =>
                    setCalCategory(
                      e.target.value as
                        | 'work_meeting'
                        | 'deep_work'
                        | 'outdoor_errand'
                        | 'social'
                        | 'workout'
                        | 'general'
                    )
                  }
                  className="rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                >
                  <option value="outdoor_errand">Việc ngoài phố</option>
                  <option value="work_meeting">Họp công việc</option>
                  <option value="social">Gặp bạn bè / Cafe</option>
                  <option value="workout">Tập thể thao</option>
                  <option value="deep_work">Làm việc sâu</option>
                  <option value="general">Lịch chung</option>
                </select>
                <select
                  value={formality}
                  onChange={(e) =>
                    setFormality(
                      e.target.value as 'casual' | 'smart_casual' | 'formal' | 'sporty'
                    )
                  }
                  className="rounded-xl border border-stone-300 px-3 py-2 bg-stone-50"
                >
                  <option value="casual">Thoải mái (Casual)</option>
                  <option value="smart_casual">Lịch sự vừa (Smart Casual)</option>
                  <option value="formal">Trang trọng (Formal)</option>
                  <option value="sporty">Đồ tập (Sporty)</option>
                </select>
              </div>
              <button
                type="submit"
                disabled={submitting || !calTitle.trim()}
                className="w-full rounded-2xl bg-slate-900 text-white py-3 font-semibold text-xs cursor-pointer disabled:opacity-50"
              >
                Thêm Lịch Hôm Nay
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
