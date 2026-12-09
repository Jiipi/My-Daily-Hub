# DESIGN.md — Nhịp (Calm · Paper & Ink · Cobalt)

Hệ thống thiết kế chính thức cho **Nhịp** — ứng dụng quản lý thời gian, việc làm, thói quen, lộ trình 90 ngày và đời sống cá nhân (hợp nhất *My Daily Hub* & *Lộ trình 90 ngày*).

## 1. Tinh thần thẩm mỹ (Aesthetic Direction)

- **Giọng thiết kế**: *Calm · Paper & Ink* — ấm áp, tinh tĩnh như một cuốn sổ giấy tốt in bằng mực sâu, tối ưu cho việc đọc nhanh 5 phút mỗi sáng và dùng một tay trên điện thoại.
- **Không gian & Nhịp thở**: Nền giấy ấm (`--bg`), thẻ nổi nhẹ trên nền giấy sáng hơn (`--surface`) có viền mảnh (`1px solid var(--border)`), không dùng hiệu ứng glassmorphism lòe loẹt, không dùng gradient cầu vồng hay bóng đổ nặng nề.
- **Điểm nhấn duy nhất**: Xanh **Cobalt** sâu, điềm tĩnh, chỉ dùng cho hành động chính, trạng thái đang chọn, vạch giờ hiện tại và đường focus bàn phím.

## 2. Hệ thống Màu (Color Tokens — OKLCH)

Tất cả màu sắc được định nghĩa bằng `oklch(...)` trong `src/client/styles/globals.css` và chỉ sử dụng qua token CSS / Tailwind (`bg-bg`, `bg-surface`, `text-ink`, `text-ink-muted`, `border-border`, `bg-accent`, ...). Tuyệt đối không dùng màu Tailwind cố định kiểu `bg-blue-600`, `text-slate-500` hay mã hex rời rạc trong component.

### 2.1. Bề mặt & Chữ (Surfaces & Ink)

| Token | Light Mode (Paper & Ink) | Dark Mode (Warm Charcoal) | Vai trò |
| :--- | :--- | :--- | :--- |
| `--bg` | `oklch(0.985 0.004 85)` | `oklch(0.155 0.008 260)` | Nền giấy chính toàn trang |
| `--surface` | `oklch(0.996 0.002 85)` | `oklch(0.195 0.009 260)` | Nền card, sheet, popover |
| `--surface-2` | `oklch(0.958 0.006 85)` | `oklch(0.24 0.01 260)` | Nền ô nhập, hover tinh tế, pill |
| `--surface-3` | `oklch(0.925 0.008 85)` | `oklch(0.285 0.011 260)` | Trạng thái active, skeleton base |
| `--ink` | `oklch(0.20 0.012 260)` | `oklch(0.95 0.005 85)` | Chữ chính (độ tương phản ≥ 12:1) |
| `--ink-secondary` | `oklch(0.38 0.012 260)` | `oklch(0.80 0.007 85)` | Chữ phụ, mô tả (≥ 7:1) |
| `--ink-muted` | `oklch(0.50 0.010 260)` | `oklch(0.67 0.009 260)` | Nhãn metadata, giờ giấc (≥ 4.6:1) |
| `--border` | `oklch(0.89 0.008 85)` | `oklch(0.29 0.011 260)` | Viền 1px mặc định |
| `--border-strong` | `oklch(0.79 0.011 85)` | `oklch(0.39 0.014 260)` | Viền khi hover / phân tách rõ |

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
  - Desktop (`≥ 1024px`): Sidebar trái cố định `240px` (thu gọn còn `68px`), Header dính trên `56px`, nội dung chính `max-w-6xl` căn gọn, padding `24px–32px`.
  - Tablet (`768px–1023px`): Sidebar tự thu về thanh icon `68px` có tooltip.
  - Mobile (`< 768px`): Thanh tab dưới `64px + env(safe-area-inset-bottom)` gồm 5 mục (`Hôm nay`, `Lịch`, `Việc`, `Thói quen`, `Thêm`), kèm nút FAB `Thêm nhanh` nằm nổi gọn phía trên góc phải.
- **Bo góc**:
  - `--radius-sm`: `6px` (kbd, badge nhỏ, event bar)
  - `--radius-md`: `10px` (button, input, nav item)
  - `--radius-lg`: `14px` (card, bento tile, popover)
  - `--radius-xl`: `20px` (dialog, sheet, PIN card)
- **Độ sâu**: Ưu tiên viền `1px solid var(--border)` kết hợp phân tầng bề mặt `--bg` → `--surface` → `--surface-2`. Shadow cực nhẹ (`--shadow-sm`, `--shadow-md`) chỉ dùng cho Popover, Dialog, Command Palette và FAB.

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
