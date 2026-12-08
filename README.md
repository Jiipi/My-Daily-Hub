# Lộ Trình 90 Ngày · Daily Hub (`hub.tranngochung.id.vn`)

Ứng dụng hợp nhất **Lộ trình 90 ngày** (màn hình chính tại `/`) và **My Daily Hub · Đà Nẵng** (tại `/hub` cùng widget thời tiết & lối tắt ngay trong tab *Hôm nay*), vận hành trên VPS Ubuntu (`149.118.51.118`) bằng **Node.js 22 + SQLite (`node:sqlite`) + Nginx HTTPS**.

## Các Phân Hệ Hợp Nhất

1. **Lộ trình 90 ngày (`/`)**:
   - Giao diện tối giản xanh rừng (`#00463c`), hỗ trợ Light/Dark mode và điện thoại 1 tay.
   - 6 tab điều hướng thống nhất: `Hôm nay` · `Tuần` · `Mục tiêu` · `CV` · **`Hub`** · `Khác`.
   - Đồng bộ đám mây Supabase (tự kéo toàn bộ dữ liệu cũ của bạn khi đăng nhập ở tab `Khác`) + sao lưu/khôi phục JSON + **sao lưu dự phòng trực tiếp lên SQLite VPS**.
   - Tích hợp thẻ **Daily Hub · Đà Nẵng** ngay trên tab `Hôm nay` hiển thị thời tiết trực tiếp Đà Nẵng, gợi ý set đồ & lối tắt 1 chạm sang Bản tin, Xưởng Hook và Săn Deal.
2. **Daily Hub · Đà Nẵng (`/hub`)**:
   - Bảo vệ bằng mã PIN cá nhân (cookie `HttpOnly; Secure; SameSite=Lax` 180 ngày).
   - **Bản Tin Sáng (`/hub`)**: Thời tiết Đà Nẵng Open-Meteo, Phối đồ AI + Tủ đồ tách nền WebP + khóa giặt 3 ngày, 1–3 MITs & khóa WIP ≤ 3 dự án, Rà soát tuần, Hồ sơ DNA.
   - **Sáng Tạo & Hook (`/hub#content`)**: YouTube RSS Pain Miner, phân tích hook & Cầu nối Đời sống → Nội dung.
   - **Ví Tiền & Săn Deal (`/hub#wealth`)**: Kho Làm Nguội 48h/7d/30d/60d, Nhắc Bảo Dưỡng ≤ 25 thiết bị, Radar Săn Đáy Giá Game Steam VND.

## Phát Triển Cục Bộ & Kiểm Chứng

```bash
npm install
npm run dev     # Frontend Vite (5173) + API Node/SQLite (3100)
npm run check   # TypeScript + Rào chắn Privacy Airlock
npm test        # Bộ kiểm thử tự động trên SQLite in-memory
npm run build   # Build đa trang (dist/client/index.html + hub.html) & server (dist/server/*.mjs)
```

## Triển Khai Lên VPS (`149.118.51.118`)

```powershell
npm run deploy:vps
```

Tệp cấu hình trên VPS nằm tại `/etc/my-daily-hub/hub.env` (`chmod 600`), gồm `APP_ACCESS_PIN`, `GAS_WEBHOOK_SECRET`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, và các khóa AI/API tùy chọn (`GEMINI_API_KEY`, `IMAGEKIT_*`, `YOUTUBE_API_KEY`, `ITAD_API_KEY`).
