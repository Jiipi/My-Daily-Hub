export interface TimeBlockInput {
  id: string;
  startMin: number; // 0..1440
  endMin: number;   // 0..1440
}

export interface PositionedTimeBlock<T extends TimeBlockInput> {
  item: T;
  column: number;
  columnCount: number;
  topPct: number;
  heightPct: number;
}

export function parseLocalTimeMinutes(isoLocal: string): number {
  const timePart = isoLocal.slice(11, 16);
  const [h, m] = timePart.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0;
  return Math.max(0, Math.min(1440, h * 60 + m));
}

export function minutesToHHmm(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function snapMinutes(minutes: number, step = 15): number {
  return Math.round(minutes / step) * step;
}

/**
 * Chuyển chuỗi giờ địa phương VN `YYYY-MM-DDTHH:mm` thành tổng số phút (dựa trên trục UTC thuần)
 * để tính chính xác thời lượng và cộng/trừ phút cho sự kiện kéo qua nửa đêm (ví dụ 23:30 -> 00:30 = 60 phút).
 */
export function parseVnDateTimeEpochMinutes(isoLocal: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(isoLocal);
  if (!m) return NaN;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  return Math.floor(Date.UTC(year, month - 1, day, hour, minute) / 60_000);
}

export function computeDurationMinutesVn(
  startAt: string,
  endAt: string,
  minMinutes = 15
): number {
  const s = parseVnDateTimeEpochMinutes(startAt);
  const e = parseVnDateTimeEpochMinutes(endAt);
  const diff = e - s;
  if (!Number.isFinite(diff) || diff < minMinutes) return minMinutes;
  return diff;
}

export function addMinutesVnDateTime(startAt: string, addMinutes: number): string {
  const baseEpochMin = parseVnDateTimeEpochMinutes(startAt);
  if (!Number.isFinite(baseEpochMin)) return startAt;
  const dt = new Date((baseEpochMin + Math.round(addMinutes)) * 60_000);
  const y = dt.getUTCFullYear();
  const mo = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(dt.getUTCDate()).padStart(2, '0');
  const h = String(dt.getUTCHours()).padStart(2, '0');
  const mi = String(dt.getUTCMinutes()).padStart(2, '0');
  return `${y}-${mo}-${d}T${h}:${mi}`;
}

function parseHHmmStrict(hhmm: string): number | null {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!m) return null;
  const h = Number(m[1]);
  const mi = Number(m[2]);
  if (h < 0 || h > 23 || mi < 0 || mi > 59) return null;
  return h * 60 + mi;
}

/**
 * Khi đổi giờ bắt đầu của sự kiện, dời giờ kết thúc tương ứng để giữ nguyên thời lượng
 * (tránh lỗi sửa 09:00->14:00 mà giữ 10:00 thành sự kiện kéo dài 20 tiếng).
 */
export function shiftEndTimePreservingDuration(
  prevStart: string,
  prevEnd: string,
  nextStart: string,
  fallbackDurationMin = 60
): string {
  const prevS = parseHHmmStrict(prevStart);
  const prevE = parseHHmmStrict(prevEnd);
  const nextS = parseHHmmStrict(nextStart);
  if (nextS === null) return prevEnd;

  let durationMin = fallbackDurationMin;
  if (prevS !== null && prevE !== null && prevS !== prevE) {
    durationMin = prevE > prevS ? prevE - prevS : 1440 - prevS + prevE;
  }
  const shiftedEndMin = (nextS + durationMin) % 1440;
  return minutesToHHmm(shiftedEndMin);
}

/**
 * Thuật toán xếp cột cho các sự kiện chồng giờ (tham khảo big-calendar / calendarcn).
 * Gom thành các cụm (cluster) giao nhau, phân làn trái→phải và chia đều chiều rộng trong từng cụm.
 */
export function layoutOverlappingBlocks<T extends TimeBlockInput>(
  items: T[],
  dayStartMin = 0,
  dayEndMin = 1440
): PositionedTimeBlock<T>[] {
  if (items.length === 0) return [];

  const totalSpan = Math.max(60, dayEndMin - dayStartMin);
  const sorted = items
    .map((item) => {
      const start = Math.max(dayStartMin, Math.min(dayEndMin - 15, item.startMin));
      const end = Math.min(dayEndMin, Math.max(start + 15, item.endMin));
      return { item, start, end };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const clusters: Array<typeof sorted> = [];
  let currentCluster: typeof sorted = [];
  let clusterMaxEnd = -1;

  for (const entry of sorted) {
    if (currentCluster.length === 0 || entry.start < clusterMaxEnd) {
      currentCluster.push(entry);
      clusterMaxEnd = Math.max(clusterMaxEnd, entry.end);
    } else {
      clusters.push(currentCluster);
      currentCluster = [entry];
      clusterMaxEnd = entry.end;
    }
  }
  if (currentCluster.length > 0) {
    clusters.push(currentCluster);
  }

  const positioned: PositionedTimeBlock<T>[] = [];

  for (const cluster of clusters) {
    const laneEndTimes: number[] = [];
    const assigned: Array<{ entry: (typeof cluster)[number]; col: number }> = [];

    for (const entry of cluster) {
      let col = laneEndTimes.findIndex((endTime) => endTime <= entry.start);
      if (col === -1) {
        col = laneEndTimes.length;
        laneEndTimes.push(entry.end);
      } else {
        laneEndTimes[col] = entry.end;
      }
      assigned.push({ entry, col });
    }

    const columnCount = Math.max(1, laneEndTimes.length);
    for (const { entry, col } of assigned) {
      const topPct = ((entry.start - dayStartMin) / totalSpan) * 100;
      const heightPct = Math.max(2.1, ((entry.end - entry.start) / totalSpan) * 100);
      positioned.push({
        item: entry.item,
        column: col,
        columnCount,
        topPct,
        heightPct
      });
    }
  }

  return positioned;
}
