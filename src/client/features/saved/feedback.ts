import { toast } from 'sonner';
import type { CreateSavedLinkResult } from './queries';

/** Thông báo sau khi lưu link; `openSaved` (nếu có) thêm nút đi tới trang Đã lưu và làm nổi thẻ đó */
export function announceSavedLink(res: CreateSavedLinkResult, openSaved?: (linkId: string) => void): void {
  const action = openSaved ? { label: 'Xem', onClick: () => openSaved(res.link.id) } : undefined;
  const shortTitle = res.link.title.length > 60 ? `${res.link.title.slice(0, 59)}…` : res.link.title;

  if (res.duplicate) {
    toast.info('Bài này đã có trong Đã lưu.', { action });
    return;
  }
  if (res.restored) {
    toast.success(`Đã khôi phục "${shortTitle}" (bạn từng xoá bài này).`, { action });
    return;
  }
  if (!res.link.thumbnailUrl) {
    toast.success(`Đã lưu "${shortTitle}". Chưa lấy được ảnh bìa, bạn có thể dán ảnh chụp màn hình trong mục Sửa.`, {
      action
    });
    return;
  }
  toast.success(`Đã lưu "${shortTitle}".`, { action });
}
