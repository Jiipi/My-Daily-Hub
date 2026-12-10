import type * as React from 'react';

/**
 * Giữ ranh giới tương thích cho layout chính mà không bật `document.startViewTransition`
 * khi Suspense vừa nạp xong trang (tránh lớp phủ ::view-transition khoá hit-testing ~250ms
 * làm nuốt thao tác bấm / kéo thả đầu tiên của người dùng).
 */
export function ViewTransitionBoundary({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
