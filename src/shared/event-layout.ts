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
