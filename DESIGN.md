# DESIGN.md — Nhịp (Modern Bento & Glass · Dynamic OKLCH)

Hệ thống thiết kế chính thức cho **Nhịp** — ứng dụng quản lý thời gian, việc làm, thói quen, lộ trình 90 ngày và đời sống cá nhân (hợp nhất *My Daily Hub* & *Lộ trình 90 ngày*).

## 1. Tinh thần thẩm mỹ (Aesthetic Direction)

- **Giọng thiết kế**: *Modern Bento & Glass* — bề mặt kính mờ tiết chế đặt trên nền xám xanh tĩnh (`--bg`), thẻ Bento phân cấp rõ ràng, tối ưu cho việc đọc nhanh 5 phút mỗi sáng và dùng một tay trên điện thoại.
- **Không gian & Nhịp thở**: Nền studio mát dịu (`--bg`), thẻ Bento nổi tinh tế (`--surface`, `--glass-card`) kèm viền mảnh (`1px solid var(--border)`), lớp phủ dịu đọc chữ khi bật ảnh nền cá nhân (`bg-bg/35`) và màn phủ hộp thoại rõ (`bg-black/30 dark:bg-black/55`). Không dùng gradient tím/neon cố định — ánh nền môi trường luôn đi theo màu điểm nhấn người dùng chọn.
- **Điểm nhấn chủ đạo**: Xanh **Cobalt** sâu, điềm tĩnh (cùng 4 preset tuỳ chọn), chỉ dùng cho hành động chính duy nhất trên mỗi khung nhìn, trạng thái đang chọn, vạch giờ hiện tại và đường focus bàn phím.

## 2. Hệ thống Màu (Color Tokens — OKLCH)

Tất cả màu sắc được định nghĩa bằng `oklch(...)` trong `src/client/styles/globals.css` và chỉ sử dụng qua token CSS / Tailwind (`bg-bg`, `bg-surface`, `text-ink`, `text-ink-muted`, `border-border`, `bg-accent`, ...). Tuyệt đối không dùng màu Tailwind cố định kiểu `bg-blue-600`, `text-slate-500` hay mã hex rời rạc trong component.

### 2.1. Bề mặt & Chữ (Surfaces & Ink)

| Token | Light Mode (Studio Glass) | Dark Mode (Deep Slate Glass) | Vai trò |
| :--- | :--- | :--- | :--- |
| `--bg` | `oklch(0.946 0.011 255)` | `oklch(0.118 0.015 264)` | Nền chính toàn trang (`theme-color`: `#e9edf3` / `#0a0c12`) |
| `--surface` | `oklch(0.996 0.002 250)` | `oklch(0.178 0.015 264)` | Nền card, dialog, sheet, popover |
| `--surface-2` | `oklch(0.932 0.011 255)` | `oklch(0.228 0.016 264)` | Nền pill, tab strip, hover tinh tế |
| `--surface-3` | `oklch(0.892 0.013 255)` | `oklch(0.282 0.018 264)` | Trạng thái active, skeleton base |
| `--ink` | `oklch(0.18 0.016 262)` | `oklch(0.96 0.006 250)` | Chữ chính (độ tương phản ≥ 12:1) |
| `--ink-secondary` | `oklch(0.35 0.016 262)` | `oklch(0.82 0.008 255)` | Chữ phụ, mô tả (≥ 7:1) |
| `--ink-muted` | `oklch(0.46 0.014 260)` | `oklch(0.69 0.011 260)` | Nhãn metadata, giờ giấc (≥ 4.6:1) |
| `--border` | `oklch(0.862 0.013 255)` | `oklch(0.285 0.016 264)` | Viền 1px mặc định |
| `--border-strong` | `oklch(0.755 0.016 255)` | `oklch(0.39 0.020 264)` | Viền khi hover / phân tách rõ |

### 2.2. Màu Điểm nhấn (5 Accent Presets)

Mặc định là **Cobalt**. Người dùng có thể đổi qua `data-accent` trên `<html>` ở trang Cài đặt hoặc `⌘K`:

| Preset (`data-accent`) | Tên tiếng Việt | Light `--accent` | Light `--accent-fg` | Light `--accent-soft` | Dark `--accent` | Dark `--accent-fg` | Dark `--accent-soft` |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `cobalt` *(mặc định)* | Cobalt | `oklch(0.52 0.17 262)` | `oklch(0.99 0.003 85)` | `oklch(0.94 0.032 262)` | `oklch(0.72 0.13 262)` | `oklch(0.15 0.012 262)` | `oklch(0.25 0.045 262)` |
| `emerald` | Lục bảo | `oklch(0.49 0.13 160)` | `oklch(0.99 0.003 85)` | `oklch(0.94 0.030 160)` | `oklch(0.72 0.12 160)` | `oklch(0.15 0.012 160)` | `oklch(0.25 0.042 160)` |
| `amber` | Hổ phách | `oklch(0.55 0.14 68)` | `oklch(0.99 0.003 85)` | `oklch(0.95 0.035 72)` | `oklch(0.76 0.13 72)` | `oklch(0.16 0.015 68)` | `oklch(0.26 0.045 68)` |
| `rose` | Hồng | `oklch(0.53 0.17 12)` | `oklch(0.99 0.003 85)` | `oklch(0.95 0.030 12)` | `oklch(0.73 0.14 12)` | `oklch(0.15 0.012 12)` | `oklch(0.26 0.045 12)` |
| `graphite` | Than chì | `oklch(0.32 0.012 260)` | `oklch(0.99 0.003 85)` | `oklch(0.93 0.008 260)` | `oklch(0.84 0.008 85)` | `oklch(0.15 0.010 260)` | `oklch(0.27 0.010 260)` |

### 2.3. Màu Ngữ nghĩa (Semantic Status)

| Vai trò | Light `--status-*` / `-soft` / `-fg` | Dark `--status-*` / `-soft` / `-fg` |
| :--- | :--- | :--- |
| Thành công (`success`) | `oklch(0.49 0.13 155)` / `oklch(0.94 0.032 155)` / `oklch(0.32 0.10 155)` | `oklch(0.73 0.12 155)` / `oklch(0.24 0.045 155)` / `oklch(0.88 0.08 155)` |
| Cảnh báo (`warning`) | `oklch(0.58 0.14 75)` / `oklch(0.95 0.040 80)` / `oklch(0.38 0.10 70)` | `oklch(0.78 0.13 80)` / `oklch(0.26 0.048 75)` / `oklch(0.90 0.09 82)` |
| Nguy hiểm (`danger`) | `oklch(0.52 0.18 25)` / `oklch(0.95 0.032 25)` / `oklch(0.38 0.14 25)` | `oklch(0.72 0.15 25)` / `oklch(0.26 0.055 25)` / `oklch(0.90 0.08 25)` |

### 2.4. 6 Màu Sự kiện Lịch (Event Palette)

Mỗi màu sự kiện có đủ bộ 3 biến `--ev-<color>-bg`, `--ev-<color>-fg`, `--ev-<color>-border` đảm bảo tương phản WCAG AA (≥ 4.5:1) trên cả hai theme Sáng và Tối:

1. `cobalt` — Công việc / Họp chính
2. `sage` — Sức khỏe / Gym / Cá nhân
3. `amber` — Sáng tạo nội dung / Stream
4. `terracotta` — Việc gấp / Hạn chót
5. `plum` — Học tập / Ngôn ngữ
6. `slate` — Lịch Google chỉ đọc / Khung mẫu

## 3. Kiểu chữ (Typography — Self-hosted Vietnamese Subset)

Tất cả font được tự host qua `@fontsource-variable/*`, không gọi Google Fonts CDN:

- **Tiêu đề & Số lớn (`--font-display`)**: `Fraunces Variable`, `Georgia`, serif — dùng cho tiêu đề trang, tiêu đề ngày ở *Hôm nay*, số streak/KPI nổi bật (`font-variation-settings: "opsz" 36, "SOFT" 40`).
- **Giao diện (`--font-sans`)**: `Geist Variable`, system-ui, sans-serif — dùng cho toàn bộ nhãn, nội dung, nút, form.
- **Giờ giấc & Số liệu (`--font-mono`)**: `Geist Mono Variable`, ui-monospace, monospace — kết hợp `tabular-nums` cho mốc giờ (`08:30–11:30`), thời lượng, tiền VND, phím tắt `⌘K`.

### Thang kích thước

- `display-lg`: `clamp(1.75rem, 3vw, 2.35rem)` / line-height `1.1` / tracking `-0.025em` (Fraunces 600)
- `display-sm`: `1.375rem` / line-height `1.2` / tracking `-0.02em` (Fraunces 600)
- `heading`: `1.0625rem` / line-height `1.3` / tracking `-0.01em` (Geist 600)
- `body`: `0.9375rem` (15px) / line-height `1.55` (Geist 400)
- `caption`: `0.8125rem` (13px) / line-height `1.4` (Geist 500)
- `micro`: `0.75rem` (12px) / line-height `1.3` (Geist Mono 500)

## 4. Không gian, Bo góc & Độ sâu (Spacing, Radius & Elevation)

- **Bố cục**:
  - Desktop (`≥ 1024px`): Sidebar trái cố định `240px` (thu gọn còn `68px`, ghim `Cài đặt` ở thanh chân để không bị cuộn khuất, mặc định thu gọn nhóm `Kho & Tiện ích`), Header dính trên `56px`, nội dung chính `max-w-6xl` căn gọn, padding `24px–32px`.
  - Tablet (`768px–1023px`): Sidebar tự thu về thanh icon `68px` có vạch chia nhóm và tooltip.
  - Mobile (`< 768px`): Thanh dock dưới nổi gồm 5 mục (`Hôm nay`, `Lịch`, `Việc`, `Thói quen`, `Khác`), kèm nút FAB `+` ngữ cảnh tự ẩn khi trang có thanh hành động dính đáy.
- **Bo góc**:
  - `--radius-sm`: `8px` (kbd, badge nhỏ, event bar)
  - `--radius-md`: `12px` (button, input, textarea, select, nav item)
  - `--radius-lg`: `20px` (card, bento tile, popover)
  - `--radius-xl`: `26px` (hero card, dialog, sheet, PIN card)
- **Độ sâu**: Phân tầng bề mặt `--bg` → `--surface` → `--surface-2` kết hợp viền `1px solid var(--border)` và bóng đổ nhẹ có hướng (`--shadow-card`, `--shadow-glass`). Không đặt `backdrop-blur` trực tiếp lên `<input>` hoặc `<select>` để tránh tạo stacking context che mất icon lề trái.

## 5. Chuyển động tiết chế (Restrained Motion)

- **Thời lượng chuẩn**:
  - `--motion-fast`: `120ms` (hover, focus ring, toggle, tooltip)
  - `--motion-base`: `180ms` (popover, tab indicator, view slide 8–12px, task check)
  - `--motion-slow`: `260ms` (sheet/drawer, dialog, sidebar collapse)
- **Easing**: `--ease-out-quart: cubic-bezier(0.22, 1, 0.36, 1)`.
- **Quy tắc hiệu năng**: Chỉ animate `opacity` và `transform` (ngoại lệ duy nhất: kích thước `width` của sidebar có kiểm soát). Không bao giờ dùng bounce quá đà hay parallax gây chóng mặt.
- **Reduced Motion**: Tôn trọng `prefers-reduced-motion: reduce` và hỗ trợ công tắc ghi đè "Giảm chuyển động" trong Cài đặt (`MotionConfig reducedMotion="user" | "always"` + `[data-reduced-motion="true"]`).

## 6. Trợ năng & Trạng thái (Accessibility & States)

- **Tương phản**: Mọi cặp chữ/nền đạt tối thiểu WCAG 2.1 AA (`4.5:1` chữ thường, `3:1` chữ lớn & thành phần UI).
- **Vùng chạm**: Nút, tab, checkbox trên mobile đạt kích thước chạm tối thiểu `44×44px` (hoặc `min-h-10` trên desktop).
- **Bàn phím**: Toàn bộ điều hướng, dialog, popover, command palette (`⌘K`), và phím tắt (`N`, `T`, `1–4`, `Esc`) hoạt động hoàn toàn bằng bàn phím. Focus ring cobalt rõ `2px solid var(--accent)` + `outline-offset: 2px` qua `:focus-visible`.
- **Đủ 6 trạng thái bắt buộc**: `default`, `hover`, `active`, `focus-visible`, `disabled`, cùng `loading` (skeleton đúng hình khối), `empty` (có hướng dẫn & nút hành động), `error` (có nút thử lại).
