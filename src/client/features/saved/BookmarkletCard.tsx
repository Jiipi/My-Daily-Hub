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
    <div className={cn('grid gap-4 sm:grid-cols-2', className)}>
      <div className="space-y-2 rounded-xl border border-border bg-surface p-4">
        <p className="text-sm font-medium text-ink">Trên máy tính: nút lưu 1 chạm</p>
        <p className="text-xs leading-relaxed text-ink-secondary">
          Kéo nút dưới đây lên thanh dấu trang của trình duyệt (Ctrl+Shift+B để hiện thanh). Đang nghe bài nào trên
          YouTube, Facebook hay TikTok thì bấm nút: bài được lưu trong một cửa sổ nhỏ, tab nhạc vẫn phát tiếp.
        </p>
        <a
          ref={linkRef}
          draggable
          onClick={(e) => {
            e.preventDefault();
            toast.info('Hãy kéo nút này lên thanh dấu trang, rồi bấm nó khi đang ở trang YouTube, Facebook hoặc TikTok.');
          }}
          className="inline-flex min-h-10 cursor-grab items-center gap-2 rounded-md border border-accent bg-accent-soft px-3 text-sm font-medium text-accent-soft-fg active:cursor-grabbing"
        >
          <BookmarkPlus className="size-4" aria-hidden="true" />
          Lưu vào Nhịp
        </a>
      </div>
      <div className="space-y-2 rounded-xl border border-border bg-surface p-4">
        <p className="flex items-center gap-1.5 text-sm font-medium text-ink">
          <Share2 className="size-4 text-ink-muted" aria-hidden="true" />
          Trên điện thoại: Chia sẻ → Nhịp
        </p>
        <p className="text-xs leading-relaxed text-ink-secondary">
          Thêm Nhịp vào màn hình chính (menu trình duyệt → Thêm vào màn hình chính). Sau đó trong app YouTube, Facebook
          hay TikTok, bấm Chia sẻ rồi chọn Nhịp: link tự vào mục Lưu link. Cách khác: Chia sẻ → Sao chép liên kết rồi dán
          vào ô phía trên.
        </p>
      </div>
    </div>
  );
}
