import { useEffect, useState } from 'react';
import { X, Shirt, Sparkles, RotateCcw, Trash2, Droplets } from 'lucide-react';
import type { WardrobeItem } from '../../shared/types';
import { api } from '../lib/api';

interface WardrobeDrawerProps {
  open: boolean;
  onClose: () => void;
  onChanged: () => void;
  onOpenAddPhoto: () => void;
}

const CATEGORY_LABELS: Record<WardrobeItem['category'], string> = {
  top: 'Áo trên',
  bottom: 'Quần / Váy',
  outerwear: 'Áo khoác',
  shoes: 'Giày / Sandal',
  onepiece: 'Đồ bộ',
  accessory: 'Phụ kiện'
};

export function WardrobeDrawer({
  open,
  onClose,
  onChanged,
  onOpenAddPhoto
}: WardrobeDrawerProps) {
  const [items, setItems] = useState<WardrobeItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [drawerError, setDrawerError] = useState<string | null>(null);

  const loadItems = async () => {
    setLoading(true);
    setDrawerError(null);
    try {
      const res = await api.getWardrobeItems();
      setItems(res.items);
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : 'Không thể tải danh sách tủ đồ');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open) {
      void loadItems();
    }
  }, [open]);

  if (!open) return null;

  const handleSeed = async () => {
    setSeeding(true);
    setDrawerError(null);
    try {
      await api.seedStarterWardrobe();
      await loadItems();
      onChanged();
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : 'Không thể nạp tủ đồ mẫu');
    } finally {
      setSeeding(false);
    }
  };

  const handleMarkClean = async (id: string) => {
    try {
      await api.markItemCleanEarly(id);
      await loadItems();
      onChanged();
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : 'Không thể cập nhật trạng thái');
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await api.deleteWardrobeItem(id);
      await loadItems();
      onChanged();
    } catch (err) {
      setDrawerError(err instanceof Error ? err.message : 'Không thể xóa món đồ');
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex justify-end">
      <div className="bg-stone-50 w-full max-w-lg h-full shadow-2xl flex flex-col">
        <div className="px-5 py-4 bg-white border-b border-stone-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <Shirt className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Tủ Đồ Thực Chiến ({items.length} món)
              </h2>
              <p className="text-xs text-slate-500">
                Mặc tới đâu chụp tới đó · Tự động khóa giặt 3 ngày
              </p>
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

        <div className="px-5 py-3 bg-white border-b border-stone-200 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAddPhoto();
            }}
            className="px-3.5 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
          >
            + Chụp / Tải món đồ mới
          </button>
          <button
            type="button"
            disabled={seeding}
            onClick={handleSeed}
            className="px-3.5 py-2 rounded-xl bg-amber-100 text-amber-950 text-xs font-semibold flex items-center gap-1.5 hover:bg-amber-200/80 disabled:opacity-50 cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{seeding ? 'Đang nạp...' : 'Nạp 10 món mẫu Đà Nẵng'}</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {drawerError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-700">
              {drawerError}
            </div>
          )}
          {loading ? (
            <p className="text-center text-sm text-slate-500 py-10">Đang mở tủ đồ...</p>
          ) : items.length === 0 ? (
            <div className="bg-white rounded-2xl border border-stone-200 p-6 text-center space-y-3">
              <p className="text-sm font-medium text-slate-700">
                Tủ đồ đang trống. Đừng chụp 100 món cùng lúc!
              </p>
              <p className="text-xs text-slate-500 leading-relaxed">
                Bạn có thể bấm <strong>Nạp 10 món mẫu Đà Nẵng</strong> ở trên để trải nghiệm ngay thuật toán lọc mưa/nắng, hoặc chụp từng món mỗi sáng khi mặc thật.
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="bg-white rounded-2xl border border-stone-200/90 p-3 flex items-center gap-3.5"
              >
                <img
                  src={item.imageUrl}
                  alt={item.name}
                  className="w-16 h-16 rounded-xl object-contain bg-stone-100 border border-stone-200 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-xs font-semibold text-slate-900 truncate">
                      {item.name}
                    </span>
                    {item.waterSafe && (
                      <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold px-1.5 py-0.5 rounded-md bg-sky-50 text-sky-700 border border-sky-200">
                        <Droplets className="w-2.5 h-2.5" /> Chịu nước
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    {CATEGORY_LABELS[item.category]} · {item.colorPrimary} · {item.material} · Đã mặc{' '}
                    <strong>{item.wearCount}</strong> lần
                  </p>
                  <div className="mt-1.5 flex items-center gap-2">
                    {item.isCleanToday ? (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Sẵn sàng mặc
                      </span>
                    ) : (
                      <>
                        <span className="text-[11px] font-medium px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                          Đang giặt đến {item.washUntilDateVn}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleMarkClean(item.id)}
                          className="text-[11px] font-semibold text-slate-700 hover:text-slate-900 inline-flex items-center gap-1 underline cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" /> Đã khô sớm
                        </button>
                      </>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDelete(item.id)}
                  title="Xóa món đồ"
                  className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
