import { startTransition } from 'react';
import { useNavigate } from 'react-router';
import { Command } from 'cmdk';
import {
  BookmarkPlus,
  CalendarPlus,
  CheckSquare,
  Moon,
  PiggyBank,
  Search,
  Sun
} from 'lucide-react';
import { NAV_ITEMS } from '@/app/nav-config';
import { useTheme } from '@/app/providers/ThemeProvider';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { normalizeVietnameseSearch } from '@/lib/platform';
import type { QuickCaptureTab } from './QuickCaptureSheet';

function accentInsensitiveFilter(value: string, search: string, keywords?: string[]): number {
  const normSearch = normalizeVietnameseSearch(search);
  if (!normSearch) return 1;
  const normValue = normalizeVietnameseSearch(value);
  if (normValue === normSearch) return 1;
  if (normValue.startsWith(normSearch)) return 0.95;
  if (normValue.includes(normSearch)) return 0.85;
  const normKeywords = normalizeVietnameseSearch((keywords ?? []).join(' '));
  if (normKeywords.includes(normSearch)) return 0.6;
  const haystack = `${normValue} ${normKeywords}`.trim();
  const tokens = normSearch.split(/\s+/).filter(Boolean);
  if (tokens.length > 0 && tokens.every((t) => haystack.includes(t))) {
    return tokens.every((t) => normValue.includes(t)) ? 0.75 : 0.45;
  }
  return 0;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onOpenQuickCapture: (tab?: QuickCaptureTab) => void;
}

export function CommandPalette({
  open,
  onOpenChange,
  onOpenQuickCapture
}: CommandPaletteProps) {
  const navigate = useNavigate();
  const { resolvedTheme, toggleTheme } = useTheme();

  const run = (fn: () => void) => {
    onOpenChange(false);
    fn();
  };

  const go = (to: string) => {
    run(() => {
      startTransition(() => {
        navigate(to);
      });
    });
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="p-0 overflow-hidden sm:max-w-lg border border-border bg-surface shadow-[var(--shadow-md)] rounded-[var(--radius-xl)]"
      >
        <DialogTitle className="sr-only">Bảng lệnh nhanh Nhịp</DialogTitle>
        <Command label="Bảng lệnh nhanh" filter={accentInsensitiveFilter} className="flex flex-col">
          <div className="flex items-center gap-2 border-b border-border px-3.5 h-12">
            <Search className="size-4 text-ink-muted shrink-0" />
            <Command.Input
              placeholder="Đi tới trang, tạo việc, tạo sự kiện…"
              className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted outline-none"
            />
            <kbd className="font-mono text-[10px] text-ink-muted bg-surface-2 border border-border rounded px-1.5 py-0.5 shrink-0">
              Esc
            </kbd>
          </div>

          <Command.List className="max-h-[340px] overflow-y-auto p-2 space-y-2">
            <Command.Empty className="py-8 text-center text-sm text-ink-muted">
              Không tìm thấy kết quả.
            </Command.Empty>

            <Command.Group heading="Tạo nhanh">
              <Command.Item
                value="tao viec moi them task"
                onSelect={() => run(() => onOpenQuickCapture('task'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <CheckSquare className="size-4 text-accent" />
                <span className="flex-1">Tạo việc mới</span>
                <kbd className="font-mono text-[11px] text-ink-muted">N</kbd>
              </Command.Item>
              <Command.Item
                value="tao su kien moi lich event"
                onSelect={() => run(() => onOpenQuickCapture('event'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <CalendarPlus className="size-4 text-accent" />
                <span className="flex-1">Tạo sự kiện lịch</span>
              </Command.Item>
              <Command.Item
                value="cho mua kho lam nguoi them mon mua sam cooling"
                onSelect={() => run(() => onOpenQuickCapture('cooling'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <PiggyBank className="size-4 text-accent" />
                <span className="flex-1">Thêm món chờ mua</span>
              </Command.Item>
              <Command.Item
                value="luu link youtube facebook tiktok nhac video da luu bookmark"
                onSelect={() => run(() => onOpenQuickCapture('link'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <BookmarkPlus className="size-4 text-accent" />
                <span className="flex-1">Lưu link</span>
              </Command.Item>
            </Command.Group>

            <Command.Group heading="Trang">
              {NAV_ITEMS.filter((i) => !i.hiddenInNav).map((item) => {
                const Icon = item.icon;
                return (
                  <Command.Item
                    key={item.id}
                    value={item.label}
                    keywords={[item.path, item.description]}
                    onSelect={() => go(item.path)}
                    className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                  >
                    <Icon className="size-4 text-ink-muted" />
                    <span className="flex-1">{item.label}</span>
                    {item.shortcut && (
                      <kbd className="font-mono text-[11px] text-ink-muted">{item.shortcut}</kbd>
                    )}
                  </Command.Item>
                );
              })}
            </Command.Group>

            <Command.Group heading="Giao diện">
              <Command.Item
                value="doi theme sang toi light dark"
                onSelect={() => run(toggleTheme)}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                {resolvedTheme === 'dark' ? (
                  <Sun className="size-4 text-ink-muted" />
                ) : (
                  <Moon className="size-4 text-ink-muted" />
                )}
                <span>
                  {resolvedTheme === 'dark' ? 'Giao diện sáng' : 'Giao diện tối'}
                </span>
              </Command.Item>
            </Command.Group>
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
