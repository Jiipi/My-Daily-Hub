import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { addDaysVn } from '../../../shared/date-vn';
import { dayOfWeekVn } from '../../../shared/roadmap/logic';
import { cn } from '@/lib/cn';

interface MiniCalendarProps {
  selectedDateVn: string;
  todayVn: string;
  weekStartsOn: 0 | 1;
  onSelectDate: (dateVn: string) => void;
}

const HEADERS_MON = ['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'];
const HEADERS_SUN = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

function buildMonthGrid(year: number, month: number, weekStartsOn: 0 | 1): string[] {
  const firstOfMonth = `${year}-${String(month).padStart(2, '0')}-01`;
  const firstDow = dayOfWeekVn(firstOfMonth);
  const leading = weekStartsOn === 1 ? (firstDow + 6) % 7 : firstDow;
  const start = addDaysVn(firstOfMonth, -leading);
  return Array.from({ length: 42 }, (_, i) => addDaysVn(start, i));
}

export function MiniCalendar({
  selectedDateVn,
  todayVn,
  weekStartsOn,
  onSelectDate
}: MiniCalendarProps) {
  const [viewYm, setViewYm] = useState(() => ({
    year: Number(selectedDateVn.slice(0, 4)),
    month: Number(selectedDateVn.slice(5, 7))
  }));

  useEffect(() => {
    setViewYm({
      year: Number(selectedDateVn.slice(0, 4)),
      month: Number(selectedDateVn.slice(5, 7))
    });
  }, [selectedDateVn]);

  const { year, month } = viewYm;
  const currentMonthPrefix = `${year}-${String(month).padStart(2, '0')}`;
  const days = buildMonthGrid(year, month, weekStartsOn);
  const headers = weekStartsOn === 1 ? HEADERS_MON : HEADERS_SUN;

  // Chuyển tháng chỉ lật khung lịch nhỏ, không ép lịch chính nhảy sang chế độ Ngày
  const shiftMonth = (delta: number) => {
    const dt = new Date(Date.UTC(year, month - 1 + delta, 1));
    setViewYm({
      year: dt.getUTCFullYear(),
      month: dt.getUTCMonth() + 1
    });
  };

  return (
    <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-ink font-mono">
          Tháng {String(month).padStart(2, '0')}/{year}
        </span>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => shiftMonth(-1)}
            aria-label="Tháng trước"
            className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7 rounded-md flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-2 cursor-pointer"
          >
            <ChevronLeft className="size-4 sm:size-3.5" />
          </button>
          <button
            type="button"
            onClick={() => shiftMonth(1)}
            aria-label="Tháng sau"
            className="min-h-11 min-w-11 sm:min-h-7 sm:min-w-7 rounded-md flex items-center justify-center text-ink-muted hover:text-ink hover:bg-surface-2 cursor-pointer"
          >
            <ChevronRight className="size-4 sm:size-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-0.5 text-center">
        {headers.map((h) => (
          <div key={h} className="text-[10px] font-mono text-ink-muted py-1">
            {h}
          </div>
        ))}
        {days.map((d) => {
          const inMonth = d.startsWith(currentMonthPrefix);
          const isToday = d === todayVn;
          const isSelected = d === selectedDateVn;
          return (
            <button
              key={d}
              type="button"
              onClick={() => onSelectDate(d)}
              aria-label={`Chọn ngày ${d}`}
              aria-pressed={isSelected}
              className={cn(
                'h-7 rounded-md text-xs font-mono tabular-nums transition-colors cursor-pointer',
                isSelected
                  ? 'bg-accent text-accent-fg font-semibold'
                  : isToday
                    ? 'bg-accent-soft text-accent-soft-fg font-semibold'
                    : inMonth
                      ? 'text-ink font-medium hover:bg-surface-2'
                      : 'text-ink-muted hover:bg-surface-2'
              )}
            >
              {Number(d.slice(8, 10))}
            </button>
          );
        })}
      </div>
    </div>
  );
}
