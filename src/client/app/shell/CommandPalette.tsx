import { startTransition } from 'react';
import { useNavigate } from 'react-router';
import { Command } from 'cmdk';
import {
  Archive,
  BookmarkPlus,
  CalendarDays,
  CalendarPlus,
  CheckSquare,
  Clapperboard,
  HardDrive,
  Moon,
  Palette,
  PiggyBank,
  Search,
  Shirt,
  Sparkles,
  Sun
} from 'lucide-react';
import { NAV_ITEMS } from '@/app/nav-config';
import { ACCENT_PRESETS, useTheme } from '@/app/providers/ThemeProvider';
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
  const { resolvedTheme, toggleTheme, setAccent, accent } = useTheme();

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
              placeholder="Đi tới trang, tạo việc, tạo sự kiện, đổi màu…"
              className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted outline-none"
            />
            <kbd className="font-mono text-[10px] text-ink-muted bg-surface-2 border border-border rounded px-1.5 py-0.5 shrink-0">
              Esc
            </kbd>
          </div>

          <Command.List className="max-h-[340px] overflow-y-auto p-2 space-y-2">
            <Command.Empty className="py-8 text-center text-sm text-ink-muted">
              Không tìm thấy lệnh phù hợp.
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
                <span className="flex-1">Tạo sự kiện lịch mới</span>
              </Command.Item>
              <Command.Item
                value="kho lam nguoi them mon mua sam cooling"
                onSelect={() => run(() => onOpenQuickCapture('cooling'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <PiggyBank className="size-4 text-accent" />
                <span className="flex-1">Đưa món vào Kho làm nguội</span>
              </Command.Item>
              <Command.Item
                value="them do tu do chup quan ao wardrobe"
                onSelect={() => run(() => onOpenQuickCapture('wardrobe'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <Shirt className="size-4 text-accent" />
                <span className="flex-1">Thêm món vào Tủ đồ</span>
              </Command.Item>
              <Command.Item
                value="luu link youtube facebook tiktok nhac video da luu bookmark"
                onSelect={() => run(() => onOpenQuickCapture('link'))}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <BookmarkPlus className="size-4 text-accent" />
                <span className="flex-1">Lưu link YouTube, Facebook, TikTok</span>
              </Command.Item>
              <Command.Item
                value="luu phim poster quoc gia truyen hinh netflix tvn wetv tu phim movies"
                onSelect={() => go('/movies')}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <Clapperboard className="size-4 text-accent" />
                <span className="flex-1">Lưu phim mới vào Tủ Phim</span>
              </Command.Item>
              <Command.Item
                value="genshin impact nhua resin hoyolab nhan vat dong am uy thac"
                onSelect={() => go('/genshin')}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <Sparkles className="size-4 text-accent" />
                <span className="flex-1">Mở Genshin Impact — Nhựa &amp; Nhân vật</span>
              </Command.Item>
              <Command.Item
                value="google drive dung luong gb thu muc tep nang da tai khoan gmail"
                onSelect={() => go('/drive')}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <HardDrive className="size-4 text-accent" />
                <span className="flex-1">Mở Google Drive — Dung lượng nhiều tài khoản</span>
              </Command.Item>
            </Command.Group>

            <Command.Group heading="Lịch & Ngày">
              <Command.Item
                value="nhay toi hom nay today"
                onSelect={() => go('/')}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <CalendarDays className="size-4 text-ink-muted" />
                <span className="flex-1">Nhảy tới Hôm nay</span>
                <kbd className="font-mono text-[11px] text-ink-muted">T</kbd>
              </Command.Item>
              <Command.Item
                value="lich tuan calendar week"
                onSelect={() => go('/calendar?view=week')}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <CalendarDays className="size-4 text-ink-muted" />
                <span>Mở Lịch — Chế độ Tuần</span>
              </Command.Item>
              <Command.Item
                value="lich thang calendar month"
                onSelect={() => go('/calendar?view=month')}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <CalendarDays className="size-4 text-ink-muted" />
                <span>Mở Lịch — Chế độ Tháng</span>
              </Command.Item>
              <Command.Item
                value="lich ngay calendar day"
                onSelect={() => go('/calendar?view=day')}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <CalendarDays className="size-4 text-ink-muted" />
                <span>Mở Lịch — Chế độ Ngày</span>
              </Command.Item>
              <Command.Item
                value="lich trinh agenda"
                onSelect={() => go('/calendar?view=agenda')}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <CalendarDays className="size-4 text-ink-muted" />
                <span>Mở Lịch — Chế độ Lịch trình</span>
              </Command.Item>
            </Command.Group>

            <Command.Group heading="Điều hướng">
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
              <Command.Item
                value="ban lo trinh cu classic 90 ngay"
                onSelect={() => {
                  onOpenChange(false);
                  window.location.href = '/classic';
                }}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
              >
                <Archive className="size-4 text-ink-muted" />
                <span>Mở bản Lộ trình cũ</span>
              </Command.Item>
            </Command.Group>

            <Command.Group heading="Giao diện & Màu nhấn">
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
                  {resolvedTheme === 'dark' ? 'Chuyển sang giao diện Sáng' : 'Chuyển sang giao diện Tối'}
                </span>
              </Command.Item>
              {ACCENT_PRESETS.map((preset) => (
                <Command.Item
                  key={preset.key}
                  value={`mau nhan accent ${preset.label} ${preset.key}`}
                  onSelect={() => run(() => setAccent(preset.key))}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-ink cursor-pointer"
                >
                  <Palette className="size-4 text-ink-muted" />
                  <span className="flex-1">Đổi màu nhấn: {preset.label}</span>
                  {accent === preset.key && (
                    <span className="text-xs font-mono text-accent">đang dùng</span>
                  )}
                </Command.Item>
              ))}
            </Command.Group>
          </Command.List>
        </Command>
      </DialogContent>
    </Dialog>
  );
}
