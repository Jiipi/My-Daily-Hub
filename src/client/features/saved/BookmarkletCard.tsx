import { useEffect, useRef } from 'react';
import { BookmarkPlus, Share2 } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from '@/lib/cn';

/** Mã nút dấu trang: mở cửa sổ nhỏ /capture?auto=1 để lưu bài đang xem, tab nhạc vẫn chạy tiếp */
export function buildBookmarkletHref(origin: string): string {
  const target = `${origin}/capture?auto=1&share_url=`;
  return (
    `javascript:(()=>{window.open('${target}'+encodeURIComponent(location.href)` +
    `+'&share_title='+encodeURIComponent(document.title),'nhip_save','width=520,height=720')})()`
  );
}

export function BookmarkletCard({ className }: { className?: string }) {
  const linkRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    // React chặn href="javascript:", nên gán thẳng vào DOM
    linkRef.current?.setAttribute('href', buildBookmarkletHref(window.location.origin));
  }, []);

  return (
    <div className={cn('grid gap-3 sm:grid-cols-2', className)}>
      <div className="space-y-2.5 rounded-xl border border-border bg-bg p-3.5">
        <p className="text-sm font-semibold text-ink">Trên máy tính</p>
        <p className="text-xs text-ink-secondary leading-relaxed">
          Kéo nút này lên thanh dấu trang (<kbd className="font-mono text-[11px]">Ctrl+Shift+B</kbd>), bấm khi đang xem YouTube, Facebook hoặc TikTok.
        </p>
        <a
          ref={linkRef}
          draggable
          onClick={(e) => {
            e.preventDefault();
            toast.info('Kéo nút này lên thanh dấu trang trình duyệt để dùng.');
          }}
          className="inline-flex min-h-10 sm:min-h-9 cursor-grab items-center gap-2 rounded-md border border-accent bg-accent-soft px-3 text-xs font-medium text-accent-soft-fg active:cursor-grabbing"
        >
          <BookmarkPlus className="size-3.5" aria-hidden="true" />
          Lưu vào Nhịp
        </a>
      </div>

      <div className="space-y-2.5 rounded-xl border border-border bg-bg p-3.5">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-ink">
          <Share2 className="size-3.5 text-accent" aria-hidden="true" />
          Trên điện thoại
        </p>
        <p className="text-xs text-ink-secondary leading-relaxed">
          Cài Nhịp ra màn hình chính, rồi bấm <strong className="text-ink">Chia sẻ → Nhịp</strong> trong app để lưu thẳng vào Đã lưu.
        </p>
      </div>
    </div>
  );
}
