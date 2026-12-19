# CLAUDE.md — Quy ước phát triển dự án Nhịp (My Daily Hub)

## 1. Tổng quan kiến trúc

- **Frontend**: Vite 8 + React 19.3 + TypeScript strict + Tailwind CSS v4 (`@tailwindcss/vite`) + Base UI (`@base-ui/react`) + shadcn primitives + TanStack Query + React Router 8.
- **Backend**: Hono + `@hono/node-server` + SQLite tích hợp `node:sqlite` (WAL mode, không cần native addon).
- **Đa trang chuyển tiếp**:
  - `/` (`index.html`): SPA chính **Nhịp** (Paper & Ink · cobalt).
  - `/classic` (`classic.html`): Bản tracker *Lộ trình 90 ngày* cũ dùng Supabase để đối chiếu và kéo dữ liệu cũ.
- **Rào chắn quyền riêng tư (Privacy Airlock)**: Chỉ duy nhất các file trong `src/server/ai/` được phép import `@google/genai`. Tiêu đề sự kiện riêng tư (`planner_events.title`, `calendar_day_context.private_title`) tuyệt đối không được đi vào `SanitizedPrompt`.

## 2. Quy chuẩn giao diện & chống "AI Slop"

> **BẮT BUỘC TUÂN THỦ `./DESIGN.md`**: Mọi thay đổi UI trong mọi phiên làm việc bắt buộc lấy [./DESIGN.md](./DESIGN.md) làm nguồn chân lý duy nhất về màu sắc, bề mặt, typography, border-radius, viền mảnh `1px` (không shadow dày trên card tĩnh, không gradient trang trí, không card lồng trong card) kết hợp kiểm định bằng `npx impeccable detect src/`.

1. **Chỉ dùng design token**: Sử dụng biến/class từ `src/client/styles/globals.css` (`bg-bg`, `bg-surface`, `bg-surface-2`, `text-ink`, `text-ink-muted`, `border-border`, `bg-accent`, `text-accent-fg`, `ev-*`). Cấm hardcode màu Tailwind kiểu `bg-blue-500`, `text-gray-600`, `bg-slate-900` hay hex rời rạc trong component mới.
2. **Không AI slop**:
   - Không dùng gradient tím/xanh neon, glow bóng bẩy, glassmorphism mờ ảo vô nghĩa, hay thẻ KPI trang trí vô dụng.
   - Không dùng câu chữ marketing rỗng, emoji lạm dụng trên tiêu đề/nút. Giữ tiếng Việt tự nhiên, ngắn gọn, đi thẳng vào hành động.
   - Ưu tiên mật độ thông tin rõ ràng, bảng số liệu dùng `font-mono tabular-nums`, tiêu đề lớn dùng `font-display` (Fraunces Variable).
3. **Font tự host**: Không thêm `<link>` Google Fonts CDN. Dùng `@fontsource-variable/fraunces`, `@fontsource-variable/geist`, `@fontsource-variable/geist-mono`.
4. **Chuyển động tiết chế**: Chỉ animate `opacity` và `transform` trong khoảng `120ms–260ms`. Tôn trọng `reducedMotion`.
5. **A11y bắt buộc**: Mọi nút chỉ có icon phải có `aria-label`; mọi form input có `<label>`; mọi focus hiển thị rõ qua `focus-visible`; kiểm tra 0 lỗi nghiêm trọng bằng `@axe-core/playwright`.
6. **Ngày giờ Việt Nam**: Mọi tính toán ngày (`YYYY-MM-DD`, `YYYY-MM-DDTHH:mm`) đi qua `src/shared/date-vn.ts` (`Asia/Ho_Chi_Minh`). Không dùng `new Date().toISOString().slice(0, 10)` cho ngày VN.

## 3. Tổ chức mã nguồn

- `src/shared/`: Types, Valibot schemas, `date-vn.ts`, `url-safety.ts`, logic thuần (`roadmap/`, `nl-parse.ts`, `event-layout.ts`) — không phụ thuộc DOM, test được trực tiếp bằng Vitest.
- `src/server/`: `index.ts`, `node-server.ts`, `db/bootstrap.ts`, `routes/planner.ts`, `routes/tracker.ts`, `domain/*`, `auth/*`, `privacy/airlock.ts`, `ai/*`.
- `src/client/`:
  - `styles/globals.css`: Toàn bộ design token `@theme`, `.dark`, 5 accent presets, 6 màu sự kiện.
  - `components/ui/`: Primitives dựa trên Base UI (shadcn).
  - `app/`: Providers, router, shell (`Sidebar`, `Header`, `MobileTabBar`, `CommandPalette`, `QuickCaptureSheet`, `PinLock`).
  - `features/<domain>/`: Mỗi domain có component và `queries.ts` riêng (`today`, `calendar`, `tasks`, `habits`, `goals`, `cv`, `wardrobe`, `content`, `wealth`, `settings`, `styleguide`).

## 4. Lệnh kiểm chứng bắt buộc

```bash
npm run check   # tsc -b --noEmit + Privacy Airlock + giới hạn asset <= 25 MiB
npm test        # Vitest trên SQLite in-memory (server API, tracker, logic thuần)
npm run build   # Build đa trang dist/client + Node server bundle dist/server/*.mjs
npm run e2e     # Playwright smoke + @axe-core/playwright trên DB_PATH=.scratch/e2e.sqlite
```

- Không tự ý `git push` hoặc `npm run deploy:vps` trừ khi người dùng yêu cầu trực tiếp.
- Mọi file tạm kiểm thử (SQLite E2E, ảnh chụp) đặt trong `.scratch/` (đã gitignore).
