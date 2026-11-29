# Chạy lặp 3 vòng toàn bộ kiểm thử, 29/11/2026

Mục đích: kiểm tra các bộ kiểm thử có cho kết quả ổn định khi chạy lại nhiều lần hay không. Toàn bộ bộ kiểm thử
backend, Web và Mobile được chạy 3 vòng liên tiếp trên cùng một môi trường, mỗi vòng ghi lại số ca đạt, thời gian
chạy và nguyên nhân của từng ca trượt.

## Môi trường

| Thành phần | Cấu hình |
|---|---|
| Mã nguồn | Nhánh `claude/realtime-sync`, commit `55dd11a` cộng thay đổi `test:e2e` đi kèm thư mục này |
| Cơ sở dữ liệu | MySQL 8 riêng, cổng 3311, CSDL `icd_regression_20261128_e2e`. Dùng lại từ đợt 28/11, không xoá dữ liệu giữa các vòng |
| API | `node dist/main.js`, cổng 3300 (cổng 3000 đang bị một dự án khác trên máy chiếm). Giới hạn tốc độ `API_THROTTLE_LIMIT=600`, `API_THROTTLE_TTL_MS=60000` |
| Web | Vite dev server `http://localhost:5173`, `VITE_API_URL` trỏ tới cổng 3300 |
| Mobile | Expo Web `http://localhost:8081`, `EXPO_PUBLIC_API_BASE_URL` trỏ tới cổng 3300, đã xoá cache Metro trước khi chạy |
| Trình duyệt tự động | Playwright 1.60 Chromium headless, dùng lại `capture-web.mjs` và `capture-mobile.mjs` của đợt 28/11 |
| Tài khoản thử | Đọc từ tệp cấu hình riêng ngoài kho; không ghi mật khẩu vào kho |

Thứ tự một vòng (`run_rounds.py`): API unit → Web unit → Mobile unit → API e2e → bật API → Web UI → chờ 65 giây
→ Mobile UI → tắt API. Trước vòng 1, kịch bản tải sẵn bundle Expo và xác nhận cả hai frontend đều gọi tới cổng 3300.

## Kết quả

| Bộ kiểm thử | Vòng 1 | Vòng 2 | Vòng 3 | Ổn định |
|---|---|---|---|---|
| API unit (59 bộ) | 342/342 | 342/342 | 342/342 | Có |
| Web unit | 125/125 | 125/125 | 125/125 | Có |
| Mobile unit | 193/193 | 193/193 | 193/193 | Có |
| API e2e (10 tệp, 1 tệp bỏ qua có chủ đích) | 48/48, 1 bỏ qua | 48/48, 1 bỏ qua | 48/48, 1 bỏ qua | Có |
| Giao diện Web | 15/31 | 15/31 | 15/31 | **Không**: trượt 16 ca mỗi vòng |
| Giao diện Mobile | 30/32 (5 ca không chạy) | 37/37 | 37/37 | Trượt ở vòng 1 do mạng máy chạy thử |

Thời gian chạy (giây):

| Bước | Vòng 1 | Vòng 2 | Vòng 3 |
|---|---|---|---|
| API unit | 36,1 | 30,0 | 29,5 |
| Web unit | 3,1 | 2,7 | 2,7 |
| Mobile unit | 3,2 | 3,3 | 3,2 |
| API e2e | 114,4 | 92,1 | 91,8 |
| Giao diện Web | 591,3 | 585,5 | 584,8 |
| Giao diện Mobile | 390,3 | 436,5 | 436,4 |
| Cả vòng | 1215,0 | 1226,6 | 1225,5 |

Đồng bộ thời gian thực đạt ở cả 3 vòng:

| Ca | Vòng 1 | Vòng 2 | Vòng 3 | Đợt 28/11 |
|---|---|---|---|---|
| WEB-RT-02: manifest do tài khoản khác tạo tự hiện trên màn hình quản trị | 4829 ms, 0 lần tải lại | 4649 ms, 0 lần tải lại | 3734 ms, 0 lần tải lại | 2563 ms |
| MB-RT-01: Mobile tự gọi lại `/containers/work-queue` sau thay đổi | 814 ms | 816 ms | 815 ms | 812 ms |

Trên Web, độ trễ realtime cao hơn đợt 28/11. Lần làm mới sau sự kiện cũng đọc lại dữ liệu chi tiết như mô tả ở mục
dưới, nên có thể chậm dần khi dữ liệu tăng. Đợt này chưa đo tách riêng phần chậm đó.

## Giao diện Web trượt 16/31 ca mỗi vòng

### Triệu chứng

Các ca trượt vì console trình duyệt ghi `Failed to load resource: the server responded with a status of 429 (Too
Many Requests)`. Màn hình hiện thông báo "Không tải được một số dữ liệu", kèm danh sách manifest và container chưa
đọc được chi tiết. Số lỗi 429 trên một tab tăng dần qua các vòng: 524, rồi 619, rồi 714.

Vòng 1 có thêm hai ca chỉ dính `net::ERR_NETWORK_CHANGED` (WEB-TAB-gate-in lúc 08:39:38 UTC, WEB-RBAC-operator lúc
08:43:56 UTC). Mạng của máy chạy thử chập chờn suốt từ 08:39 đến 08:51 UTC; đây cũng là nguyên nhân Mobile trượt ở mục
dưới. Nhóm tab trượt ở vòng 1 khác với vòng 2 và vòng 3, vì tab nào trượt tuỳ vào việc nó rơi vào khoảng 60 giây
endpoint đang bị khoá.

### Nguyên nhân gốc

Lỗi này xảy ra lần nào cũng như lần nào khi dữ liệu đủ lớn, không phải kiểm thử chập chờn. Nó do hai yếu tố cộng lại.

**1. Mỗi lần tải trang, Web đọc chi tiết cho từng bản ghi.** `apps/web/src/context/AppContext.tsx` đọc song song
31 danh sách, đi hết mọi trang với `pageSize=100`. Sau đó nó gửi thêm các request chi tiết cho từng bản ghi:

| Vị trí | Request | Số lần mỗi lần tải |
|---|---|---|
| `AppContext.tsx:557` | `GET /manifests/:id/master-bls` | 1 lần cho mỗi manifest |
| `AppContext.tsx:558` | `GET /manifests/:id/master-bls/:id/house-bls` | 1 lần cho mỗi master B/L |
| `AppContext.tsx:564` | `GET /admin/roles/:id` | 1 lần cho mỗi vai trò |
| `AppContext.tsx:568` | `GET /handovers/:id` | 1 lần cho mỗi bàn giao |
| `AppContext.tsx:591` | `GET /gate-passes/:id/qr` | 1 lần cho mỗi phiếu ra cổng còn hiệu lực |
| `AppContext.tsx:597` | `GET /containers/:id/holds` và `GET /containers/:id/gate-passes` | 2 lần cho mỗi lượt container, kể cả lượt đã ra bãi hoặc đã huỷ |

Kết quả đo sau vòng 3 (`probe-requests-per-load.json`) cho mỗi lần tải trang của quản trị viên, khoảng 10 giây:

- tổng cộng 1105 request;
- 244 request `master-bls`;
- 236 request `house-bls`;
- 236 request `holds`;
- 236 request `gate-passes`;
- 64 request `handovers/:id`;
- 14 request `roles/:id`;
- 12 request `qr`;
- mỗi danh sách chính chỉ 2 đến 4 trang.

**2. Bộ giới hạn tốc độ đếm riêng cho từng endpoint trên mỗi IP.** API dùng `@nestjs/throttler` 6.7.0 với cấu hình
mặc định. Khoá đếm được tạo từ `sha256("<Controller>-<handler>-<tên bộ giới hạn>-<IP>")`
(`throttler.guard.js` dòng 151 đến 153). Vì vậy giới hạn 600 request trong 60 giây áp cho **từng endpoint, theo
từng IP**, không phải cho cả phiên người dùng. Khi vượt giới hạn, endpoint đó bị khoá trong một khoảng bằng `ttl`, tức
60 giây, và mọi request tới nó trong thời gian này nhận 429.

`capture-web.mjs` mở mỗi tab bằng `page.goto`, tức tải lại toàn bộ SPA, nên mỗi tab lặp lại toàn bộ chuỗi request
trên. Khoảng 4 lần tải trong một phút đủ đẩy `GET /containers/:id/holds` vượt 600 khi có hơn 150 lượt container.

### Số liệu khớp với nguyên nhân

Số bản ghi trong CSDL hồi quy tại từng mốc (`db-growth.tsv`, đếm theo `created_at`):

| Mốc | Lượt container | Manifest | Bàn giao |
|---|---|---|---|
| 28/11, lúc bắt đầu chụp Web (31/31 đạt) | 81 | 81 | 24 |
| 29/11, chụp Web vòng 1 (sau e2e vòng 1) | 174 | khoảng 176 | 48 |
| 29/11, chụp Web vòng 2 | 205 | khoảng 209 | 56 |
| 29/11, chụp Web vòng 3 | 236 | khoảng 242 | 64 |

Mỗi vòng e2e thêm 31 lượt container. Số lỗi 429 trên một tab bằng đúng số request tới ba endpoint bị khoá:
`holds` và `gate-passes` (mỗi cái một request cho mỗi lượt container) cộng `master-bls` (một request cho mỗi manifest).
Vì `master-bls` trượt nên `house-bls` không được gọi.

- Vòng 1: 174 + 174 + 176 = 524
- Vòng 2: 205 + 205 + 209 = 619
- Vòng 3: 236 + 236 + 242 = 714

Ngày 28/11 chỉ có 81 lượt container. Ngay cả 7 lần tải trong một phút cũng chỉ là 567 request, dưới ngưỡng 600, nên
khi đó 31/31 ca đều đạt.

### Ý nghĩa và hướng sửa

Đây là khiếm khuyết thật về khả năng mở rộng của Web, không phải lỗi môi trường. Số request mỗi lần tải tăng tuyến
tính theo số lượt container và manifest. Danh sách lượt container trả về cả lượt đã ra bãi hoặc đã huỷ, nên con số
này không bao giờ giảm. Kiểm thử đơn vị và e2e không bắt được lỗi này vì chúng gọi API trực tiếp, không đi qua luồng
nạp dữ liệu của Web.

Hậu quả thực tế:

- Một ICD có vài trăm lượt container lưu trong hệ thống sẽ bị chặn 429 ngay sau vài lần mở lại trang.
- Nhiều nhân viên cùng một văn phòng dùng chung IP ra ngoài (NAT) sẽ dùng chung bộ đếm, nên bị chặn còn sớm hơn.

Mã nguồn còn một vòng lặp có thể làm tình trạng xấu thêm: khi luồng realtime nhận 429, nó đánh dấu cần đồng bộ lại.
Lúc kết nối lại, nó kích hoạt một lần làm mới toàn bộ (`realtime-stream.ts` dòng 216 đến 222, rồi `refresh-plan.ts`,
chủ đề `other` dẫn tới `full: true`). Đợt này không ghi nhận vòng lặp đó xảy ra, vì endpoint luồng realtime có bộ đếm
riêng.

Hai hướng sửa (chưa thực hiện trong thư mục này):

1. **Sửa tận gốc:**
   - gộp các request chi tiết thành endpoint đọc theo lô, hoặc trả thông tin giữ hàng và phiếu ra cổng ngay trong
     danh sách lượt container;
   - chỉ đọc chi tiết manifest, bàn giao và vai trò khi người dùng mở đúng màn hình hoặc bản ghi đó;
   - mặc định chỉ lấy lượt container còn hoạt động.
2. **Nới giới hạn tốc độ** cho các request GET đã xác thực: chỉ che triệu chứng, số request vẫn tăng theo dữ liệu.

## Giao diện Mobile vòng 1: 30/32 ca

Cả hai ca trượt đều do mạng của máy chạy thử chập chờn trong vòng 1 (từ 08:39 đến 08:51 UTC):

- **MB-NOTI-gate** (08:49:17 UTC): console ghi `net::ERR_NETWORK_CHANGED`. Ảnh
  `round-1/screenshots/mobile/14-gate-notifications.jpg` cho thấy ứng dụng hiện đúng biểu ngữ mất kết nối và nút
  "Thử lại".
- **MB-ROLE-operator** (08:51:14 UTC): hết 20 giây chờ màn đăng nhập biến mất. Console không ghi lỗi nào cho ca này.
  Ảnh `round-1/screenshots/mobile/23-operator-error.jpg` cho thấy form đăng nhập báo "Không kết nối được máy chủ. Kiểm
  tra mạng và thử đăng nhập lại." Đây không phải 429: thông báo là lỗi tầng mạng, và Mobile chỉ gọi đăng nhập vài lần
  mỗi vòng.

Vòng 1 chỉ ghi 32 ca vì `capture-mobile.mjs` bọc toàn bộ phiên của một vai trò trong một khối `try`. Khi đăng nhập
operator lỗi, khối `catch` chỉ ghi ca MB-ROLE-operator, còn 5 ca con không được ghi:

- MB-TAB-operator-Tra cứu;
- MB-TAB-operator-Việc ca;
- MB-TAB-operator-Điều phối;
- MB-NOTI-operator;
- MB-ACC-operator.

Vòng 2 và vòng 3 cùng mã, cùng CSDL, mạng ổn định, đạt 37/37.

Mobile không nạp hết danh sách khi đăng nhập. Hàm phân trang `readAllPages` chỉ chạy khi mở tab Bãi
(`apps/mobile/src/features/yard/api/yard.api.ts`), nên dữ liệu tăng không gây 429 trên Mobile.

## Thay đổi đi kèm

`apps/api` script `test:e2e` trước đây gán cứng chuỗi kết nối CSDL. Nay script đọc `MYSQL_DATABASE` và
`DATABASE_URL` từ biến môi trường. `test/helpers/require-e2e-env.ts` dừng ngay nếu hai biến không cùng trỏ tới một
CSDL có tên kết thúc bằng `_e2e`. Cả 3 vòng e2e ở trên đều chạy qua `pnpm --filter @icd/api run test:e2e` sau thay đổi này.

## Tệp trong thư mục

| Tệp | Nội dung |
|---|---|
| `summary.json` | Kết quả từng bước của từng vòng do `run_rounds.py` ghi |
| `runner.log` | Dòng tóm tắt từng bước |
| `round-N/logs/*.log` | Log đầy đủ của API unit, Web unit, Mobile unit, API e2e, máy chủ API, Web UI, Mobile UI. Đã thay đường dẫn tuyệt đối bằng `<repo>` |
| `round-N/web-cases.json`, `round-N/mobile-cases.json` | Kết quả từng ca. Danh sách lỗi lặp lại hàng trăm lần được rút gọn còn số đếm theo loại và một mẫu mỗi loại |
| `round-1/screenshots/`, `round-3/screenshots/` | Ảnh các ca trượt tiêu biểu và hai ca realtime |
| `probe-requests-per-load.json`, `probe.mjs`, `probe.py` | Phép đo số request mỗi lần tải trang Web |
| `db-growth.tsv`, `db_growth.py` | Số bản ghi theo mốc thời gian, chỉ đọc CSDL |
| `run_rounds.py`, `pack_evidence.py` | Kịch bản chạy 3 vòng và kịch bản đóng gói bằng chứng (có quét bí mật trước khi lưu) |

Ảnh đầy đủ của từng vòng không đưa vào kho để giữ kho gọn. Ảnh đầy đủ của một lượt chạy đạt 31/31 và 37/37 có
trong `../2026-11-28-full-regression/screenshots/`.

## Chạy lại

Đặt các biến môi trường của CSDL e2e riêng (`MYSQL_DATABASE`, `DATABASE_URL`, tài khoản quản trị bootstrap), bật Web
và Mobile trỏ tới API cổng 3300, rồi chạy `python run_rounds.py 3`. Các đường dẫn trong kịch bản là đường dẫn trên máy
chạy thử và cần sửa theo máy khác.
