import type {
  GenshinDailyNoteSnapshot,
  GenshinElement
} from './types';

export const GENSHIN_RESIN_SECONDS_PER_POINT = 8 * 60; // 8 phút = 480 giây hồi 1 nhựa

export const GENSHIN_ELEMENT_META: Record<
  GenshinElement,
  { labelVi: string; shortVi: string; badgeClass: string }
> = {
  Pyro: {
    labelVi: 'Hỏa (Pyro)',
    shortVi: 'Hỏa',
    badgeClass: 'bg-ev-terracotta-bg text-ev-terracotta-fg'
  },
  Hydro: {
    labelVi: 'Thủy (Hydro)',
    shortVi: 'Thủy',
    badgeClass: 'bg-ev-cobalt-bg text-ev-cobalt-fg'
  },
  Anemo: {
    labelVi: 'Phong (Anemo)',
    shortVi: 'Phong',
    badgeClass: 'bg-ev-sage-bg text-ev-sage-fg'
  },
  Electro: {
    labelVi: 'Lôi (Electro)',
    shortVi: 'Lôi',
    badgeClass: 'bg-ev-plum-bg text-ev-plum-fg'
  },
  Dendro: {
    labelVi: 'Thảo (Dendro)',
    shortVi: 'Thảo',
    badgeClass: 'bg-ev-sage-bg text-ev-sage-fg'
  },
  Cryo: {
    labelVi: 'Băng (Cryo)',
    shortVi: 'Băng',
    badgeClass: 'bg-ev-cobalt-bg text-ev-cobalt-fg'
  },
  Geo: {
    labelVi: 'Nham (Geo)',
    shortVi: 'Nham',
    badgeClass: 'bg-ev-amber-bg text-ev-amber-fg'
  },
  Other: {
    labelVi: 'Khác',
    shortVi: 'Khác',
    badgeClass: 'bg-ev-slate-bg text-ev-slate-fg'
  }
};

export const GENSHIN_ELEMENTS_ORDER: readonly GenshinElement[] = [
  'Pyro',
  'Hydro',
  'Anemo',
  'Electro',
  'Dendro',
  'Cryo',
  'Geo'
];

export interface LiveResinEstimate {
  currentResin: number;
  maxResin: number;
  remainingSec: number;
  isFull: boolean;
  pct: number;
}

/**
 * Nội suy lượng Nhựa Nguyên Chất theo thời gian thực từ mốc `resinFullAt`
 * mà không cần spam API HoYoLAB liên tục (cứ 480 giây hồi 1 nhựa).
 */
export function computeLiveResin(
  note: GenshinDailyNoteSnapshot,
  nowMs: number = Date.now()
): LiveResinEstimate {
  const maxResin = Math.max(1, note.maxResin || 200);

  if (!note.resinFullAt || note.currentResin >= maxResin || note.resinRecoverySec <= 0) {
    return {
      currentResin: maxResin,
      maxResin,
      remainingSec: 0,
      isFull: true,
      pct: 100
    };
  }

  const fullAtMs = Date.parse(note.resinFullAt);
  if (!Number.isFinite(fullAtMs) || nowMs >= fullAtMs) {
    return {
      currentResin: maxResin,
      maxResin,
      remainingSec: 0,
      isFull: true,
      pct: 100
    };
  }

  const remainingSec = Math.max(0, Math.ceil((fullAtMs - nowMs) / 1000));
  const missingPoints = Math.ceil(remainingSec / GENSHIN_RESIN_SECONDS_PER_POINT);
  const currentResin = Math.max(0, Math.min(maxResin, maxResin - missingPoints));

  return {
    currentResin,
    maxResin,
    remainingSec,
    isFull: currentResin >= maxResin,
    pct: Math.min(100, Math.round((currentResin / maxResin) * 100))
  };
}

export function formatCountdownVi(totalSec: number): string {
  if (totalSec <= 0) return 'Đã đầy';
  const hours = Math.floor(totalSec / 3600);
  const mins = Math.ceil((totalSec % 3600) / 60);
  if (hours === 0) return `${Math.max(1, mins)} phút`;
  if (mins === 60) return `${hours + 1} giờ`;
  return mins > 0 ? `${hours}g ${mins}p` : `${hours} giờ`;
}

/** Định dạng dung lượng Google Drive (Bytes -> GB / MB / KB) */
export function formatDriveBytes(bytes: number | null | undefined): string {
  if (bytes === null || bytes === undefined || !Number.isFinite(bytes)) {
    return 'Không giới hạn';
  }
  const safe = Math.max(0, bytes);
  const gb = 1024 ** 3;
  const mb = 1024 ** 2;
  const kb = 1024;
  if (safe >= gb) {
    const val = safe / gb;
    return `${val >= 100 ? val.toFixed(0) : val >= 10 ? val.toFixed(1) : val.toFixed(2)} GB`;
  }
  if (safe >= mb) {
    const val = safe / mb;
    return `${val >= 10 ? val.toFixed(1) : val.toFixed(2)} MB`;
  }
  if (safe >= kb) {
    return `${Math.round(safe / kb)} KB`;
  }
  return `${safe} B`;
}
