# SanGo

SanGo là ứng dụng đặt lịch sân thể thao theo giờ. Monorepo gồm React/Vite (`FE`), NestJS/Prisma (`BE`) và kiểu dữ liệu, schema Zod, hàm thời gian dùng chung (`shared`).

## Chạy cục bộ

Yêu cầu Node.js 22, npm 10 và Docker Desktop.

```bash
npm ci
docker compose up -d
cp BE/.env.example BE/.env
cp FE/.env.example FE/.env
npm run db:migrate
npm run db:seed
npm run dev
```

Lệnh `npm run dev` in sẵn link Website, API health và Mailpit trong terminal để mở nhanh.

Mở giao diện tại `http://localhost:5173`, API health tại `http://localhost:3000/api/health`, hộp thư Mailpit tại `http://localhost:8025`.

Khi clone hoặc cập nhật code, chạy `npm ci` tại thư mục gốc `SanGo` để cài đúng phiên bản trong `package-lock.json` cho cả FE, BE và shared. Menu tài khoản, ngôn ngữ và thao tác người dùng hỗ trợ rê chuột, bấm/chạm, hoặc dùng Tab rồi Enter/Space.

| Tài khoản | Mật khẩu | Vai trò |
|---|---|---|
| `admin@sango.vn` | `Admin@123` | Quản trị viên |
| `owner@sango.vn` | `Owner@123` | Chủ sân đã duyệt |
| `owner2@sango.vn` | `Owner@123` | Chủ sân đã duyệt |
| `owner.pending@sango.vn` | `Owner@123` | Chủ sân chờ duyệt |
| `customer@sango.vn` | `Customer@123` | Khách đặt sân |
| `customer2@sango.vn` | `Customer@123` | Khách đặt sân |

Seed tạo tổng cộng 10 khách đặt sân, 16 chủ sân và 1 quản trị viên. Trang Tổng quan có dữ liệu mẫu gồm 5 cụm sân, 201 đơn trong 7 ngày gần nhất, đánh giá và khiếu nại. Ảnh sân để trống để bổ sung sau. Mật khẩu demo chỉ dành cho môi trường phát triển; thay seed/secret trước khi triển khai công khai.

Để cập nhật dữ liệu mẫu Tổng quan theo ngày hiện tại trên database đang dùng:

```bash
npm run prisma:preview -w @sango/be
```

Lệnh này cập nhật các bản ghi demo, giảm số khách sinh tự động về 10 và giữ tài khoản đã có hoạt động. Có thể chạy lại; các bản ghi demo dùng mã cố định để tránh tạo trùng. `npm run db:seed` vẫn là lệnh khởi tạo lại toàn bộ dữ liệu.

## Kiểm tra

```bash
npm run lint
npm test
npm run build
```

## Hiệu năng Lighthouse

Hai ảnh chụp Lighthouse Scoring Calculator ở chế độ Desktop.

**54 điểm**

![Lighthouse Scoring Calculator ở chế độ Desktop, 54 điểm](1796798825625_2232913128932591711_g8204770310648891006_e5c2d320270c84009812dd41940c03e9.jpg)

**95 điểm**

![Lighthouse Scoring Calculator ở chế độ Desktop, 95 điểm](1796809638785_5212553984870528245_g8204770310648891006_3bacdb5427b7db95d1f8fb01e0443308.jpg)

## Cấu trúc

- `shared/src`: constants (bao gồm danh sách ngân hàng/BIN VietQR, trạng thái đơn/hoàn tiền), DTO, Zod schemas, máy trạng thái đơn, tiện ích giờ Việt Nam.
- `BE/src/common`: guard (`RateLimitGuard`, `JwtAuthGuard`, `RolesGuard`), pipe, filter, interceptor, phân trang, event.
- `BE/src/modules`: `health`, `auth`, `users`, `admin`, `mail`, `venues`, `courts`, `pricing`, `maintenance`, `search`, `availability`, `bookings`, `holds`, `booking-lifecycle`, `recurring`, `reviews`, `complaints`, `stats`, `payments`, `bank-hub`.
- `FE/src/app`: store, providers, router.
- `FE/src/components`: UI dùng chung, chia thành branding, feedback (`ErrorBoundary`, `OfflineBanner`, `EmptyState`, `ConfirmAction`), forms, icons và layout; xem [hướng dẫn components](FE/src/components/README.md).
- `FE/src/common`: API, hook, context (Theme, Language VI/EN), HOC, theme và tiện ích dùng chung.
- `FE/src/layouts`: layout của route, kết hợp các component dùng chung.
- `FE/src/features`: `auth`, `profile`, `search`, `venue-detail`, `map`, `availability`, `booking`, `my-bookings`, `recurring`, `reviews`, `complaints`, `owner-venues`, `pricing`, `maintenance`, `owner-schedule`, `owner-bookings`, `stats`, `admin-users`, `admin-dashboard`.
- `FE/src/features/<feature>/components`: component riêng của từng chức năng.
- `docs/Đề bài`, `docs/Phân chia`, `docs/Thiết kế`, `docs/bao-cao`: yêu cầu, phân công, giao diện, báo cáo.

## Triển khai

1. PostgreSQL: tạo Neon, đặt `DATABASE_URL` có `sslmode=require`, chạy `npm run prisma:deploy -w @sango/be` rồi `npm run db:seed` nếu cần dữ liệu demo.
2. API: trên Render, build từ gốc bằng `npm ci && npm run build:shared && npm run build -w @sango/be && npm run prisma:deploy -w @sango/be`; start `node BE/dist/main.js`. Cấu hình các biến trong `BE/.env.example`, đặc biệt `JWT_SECRET`, `CORS_ORIGIN`, `APP_URL`, `PUBLIC_API_URL`, `TRUST_PROXY=1`, `MAIL_PROVIDER=brevo`, `BREVO_API_KEY`. Đặt `PUBLIC_API_URL` thành URL công khai của Render có hậu tố `/api` để website hiển thị được ảnh tải lên.
3. Giao diện: trên Vercel, chọn root directory `FE`, build command `cd .. && npm ci && npm run build -w @sango/fe`, output `dist` và đặt `VITE_API_URL` thành URL `/api` của Render. `FE/vercel.json` hỗ trợ route SPA.

Link triển khai sẽ được bổ sung sau khi nhóm tạo các dịch vụ đám mây.

### VietQR động và xác nhận SePay

SanGo tự tạo VietQR với tổng tiền và mã chuyển khoản riêng cho đơn lẻ hoặc cả chuỗi lịch cố định. Chủ sân chọn ngân hàng và nhập số tài khoản ở **Doanh thu**. Tài khoản thuộc ngân hàng có mã BIN được hỗ trợ sẽ có QR động tự sinh.

#### SePay Bank Hub cho nhiều chủ sân

1. Xin bộ thông tin Bank Hub dành cho SanGo từ SePay. Để thử, dùng bộ khóa sandbox, backend và cơ sở dữ liệu thử riêng. Xem [hướng dẫn Sandbox của SePay](https://developer.sepay.vn/vi/bankhub/thong-tin-sandbox).
2. Trên backend, đặt `SEPAY_BANK_HUB_MODE` là `sandbox` hoặc `production`, rồi đặt `SEPAY_BANK_HUB_CLIENT_ID`, `SEPAY_BANK_HUB_CLIENT_SECRET`, `SEPAY_BANK_HUB_IPN_KEY` và `SEPAY_BANK_HUB_EVENT_SECRET`. `APP_URL` là địa chỉ frontend để SePay đưa chủ sân về trang Doanh thu. Chạy migration Prisma khi triển khai backend.
3. Cấu hình IPN Bank Hub trỏ tới `https://<backend>/api/payments/bank-hub/ipn` với `Authorization: Apikey <SEPAY_BANK_HUB_IPN_KEY>`. Cấu hình webhook sự kiện tới `https://<backend>/api/payments/bank-hub/events`, dùng `SECRET_KEY` trùng `SEPAY_BANK_HUB_EVENT_SECRET`, bật `BANK_ACCOUNT_UNLINKED` và `BANK_ACCOUNT_INACTIVATED`. Kiểm tra các công ty trên Bank Hub đang hoạt động và được cấp hạn mức nhận IPN. Xem [cấu hình IPN](https://developer.sepay.vn/vi/bankhub/thong-bao-bien-dong-so-du) và [cấu hình webhook](https://developer.sepay.vn/vi/bankhub/api/api-webhook/cap-nhat-webhook).
4. Chủ sân vào **Doanh thu**, lưu ngân hàng và số tài khoản rồi bấm **Liên kết ngân hàng**. Chủ sân xác minh trên trang SePay. Khi quay lại, SanGo đối chiếu tài khoản đã liên kết với thông tin đã lưu. Chủ sân có thể dùng **Kiểm tra liên kết** hoặc **Ngắt liên kết** tại đây.
5. Kiểm thử cả đơn lẻ và lịch cố định bằng giao dịch mô phỏng khớp mã và tổng tiền trên sandbox. Khi chạy thật, dùng bộ khóa production, cơ sở dữ liệu production và các webhook production tương ứng.

#### SePay thí điểm cho một tài khoản

Các biến sau chỉ cần cho kết nối SePay thí điểm đã có:

1. Đăng ký SePay và liên kết tài khoản của chủ sân. Trên Render, đặt `SEPAY_OWNER_ID` là ID tài khoản chủ sân trong bảng `User`; đặt `SEPAY_ACCOUNT_NUMBER` và `SEPAY_BANK_BIN` trùng tài khoản đã liên kết (ví dụ BIN của MB là `970422`). Chủ sân lưu cùng thông tin trên SanGo.
2. Tạo webhook **Tiền vào** cho tài khoản này, URL `https://<render-app>.onrender.com/api/payments/sepay/webhook`, Content-Type `application/json` và xác thực **HMAC-SHA256**. Bật gửi lại khi lỗi. Đặt cùng khóa ký trong `SEPAY_WEBHOOK_SECRET` trên Render và redeploy.
3. Mở một đơn thử trên SanGo. Kiểm tra số tiền, tài khoản và mã chuyển khoản khi quét QR. Dùng thông báo thử có chữ ký trước khi chạy thử giao dịch thật do chính chủ tài khoản thực hiện.

Với tài khoản đã liên kết SePay, SanGo lưu thông tin đặt sân khi mở QR. Webhook hợp lệ tự động tạo và xác nhận đơn (`CONFIRMED`) sau khi đối chiếu tài khoản nhận, số tiền, mã và thời điểm giao dịch; trang thanh toán tự mở đơn hoặc danh sách lịch cố định. Giao dịch sai số tiền, đến sau hạn hoặc không còn lịch trống được ghi nhận vào `PaymentTransaction` với trạng thái **Giao dịch cần đối soát** (`REVIEW`). Với chế độ mặc định (chưa liên kết SePay nhưng chủ sân đã lưu số tài khoản ngân hàng), SanGo vẫn tự sinh **VietQR động** kèm đúng số tiền và mã chuyển khoản; khách gửi đơn (`PENDING`) rồi chủ sân kiểm tra và duyệt lịch. Với sân chưa cấu hình ngân hàng, khách gửi đơn rồi liên hệ chủ sân để thanh toán.
