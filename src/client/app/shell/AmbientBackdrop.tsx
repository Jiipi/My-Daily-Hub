interface AmbientBackdropProps {
  showWallpaper?: boolean;
  wallpaperUrl?: string | null;
  wallpaperOpacity?: number;
}

/**
 * Lớp nền cố định dùng chung toàn hệ thống:
 * - Khi người dùng bật Ảnh nền tuỳ chỉnh: tắt lớp loang màu ambient để không nhuộm màu lên ảnh,
 *   phủ lớp nền studio đồng nhất giúp chữ và thẻ luôn rõ nét, không bị co giãn nhờ `scrollbar-gutter: stable`.
 * - Khi tắt Ảnh nền: hiển thị nền studio tĩnh với vệt điểm nhấn đơn sắc dịu ở đỉnh trang.
 */
export function AmbientBackdrop({
  showWallpaper = false,
  wallpaperUrl = null,
  wallpaperOpacity = 0.3
}: AmbientBackdropProps) {
  if (showWallpaper && wallpaperUrl) {
    return (
      <div
        aria-hidden="true"
        className="fixed inset-0 z-0 pointer-events-none overflow-hidden select-none"
      >
        <img
          src={wallpaperUrl}
          alt=""
          decoding="async"
          className="size-full object-cover object-center"
          style={{ opacity: wallpaperOpacity }}
        />
        <div className="absolute inset-0 bg-bg/62 dark:bg-bg/74" />
      </div>
    );
  }

  return null;
}
