Thực thi 2 implementation plan cho tính năng "Sơ đồ bãi dạng lưới kiểu ContPark" NGAY TRONG checkout chính `D:\Project\Đồ Án 4 +Mobile\icd-management` (thư mục của phiên này, không phải worktree). Việc đầu tiên: chạy `pwd` để xác nhận. Mọi file code phải sửa ở đây. Khi giao việc cho subagent, ghi rõ thư mục làm việc này và dùng đường dẫn tuyệt đối.

Dùng skill `superpowers:subagent-driven-development`. Trả lời bằng tiếng Việt, ghi tiến độ ngắn gọn.

## Bối cảnh

Dự án ICD management là pnpm monorepo:
- `apps/api`: NestJS + Prisma 7 (adapter mariadb, MySQL), test bằng Jest/ts-jest.
- `apps/web`: React 19 + Vite + Tailwind v4, test bằng node:test qua tsx.

Người dùng muốn tab "Sơ đồ bãi" trông giống ContPark: bỏ hẳn sơ đồ tổng thể cũ, thay bằng lưới Row×Bay cho từng block và từng tầng. Container 40/45ft trải trên 2 ô: bay neo và bay ngay sau nó, cùng block/row/tier, bayNo+1.

Các quyết định đã duyệt:
- Mặc định tô màu theo trạng thái, nhưng giữ nút chuyển "Theo loại vị trí".
- Dấu chân container tính tại chỗ từ `container_location_log` đang hoạt động. Không đổi DB, không migration.
- Chồng lấn đã có sẵn trong dữ liệu chỉ hiện cảnh báo; người dùng tự xử lý bằng Đảo chuyển.
- Thêm 3 mã lỗi `YARD_SLOT_COVERED`, `YARD_PARTNER_BAY_MISSING`, `YARD_PARTNER_BAY_UNAVAILABLE`.
- Khoá ô đích + bay trước + bay phụ, theo thứ tự id tăng dần.
- Sửa vị trí các container 40ft trong seed.

Ngoài phạm vi: mobile, vật lý xếp chồng, 3D, bất thường ở C-01-01-1.

## Tài liệu

Tài liệu nằm trong worktree khác và chưa commit. Chỉ ĐỌC bằng đường dẫn tuyệt đối: không sửa, không copy, không commit. Theo dõi tiến độ bằng task list của bạn, không đánh dấu checkbox trong file plan.

- Spec (đã duyệt, đọc trước tiên): `D:\Project\Đồ Án 4 +Mobile\icd-management\.claude\worktrees\bypass-auth-login-bb9019\docs\superpowers\specs\2026-12-11-yard-map-contpark-grid-design.md`
- Plan 01, API + seed (chạy TRƯỚC, Task 1→10): `D:\Project\Đồ Án 4 +Mobile\icd-management\.claude\worktrees\bypass-auth-login-bb9019\docs\superpowers\plans\2026-12-11-yard-map-01-api.md`
- Plan 02, web (chạy SAU, khi plan 01 đã xanh): `D:\Project\Đồ Án 4 +Mobile\icd-management\.claude\worktrees\bypass-auth-login-bb9019\docs\superpowers\plans\2026-12-11-yard-map-02-web.md`

Bỏ qua mọi thay đổi code trong worktree `bypass-auth-login-bb9019`. Một lần chạy trước đã sửa ở đó dựa trên code cũ hơn, sai baseline; không chép gì từ đó sang.

## Baseline đã ghi sẵn

Baseline lấy ở thư mục chính, ngày 2026-12-12, trước khi sửa gì:
- Test API phần yard + reports: 19/20 suite pass. Suite lỗi là `inspection-hold-resolution.spec.ts`, lỗi có sẵn từ trước, không sửa.
- Typecheck API và web: exit 0.
- Test web: 188/188 pass.

Log nằm ở `D:\tmp\yardmap\` (`baseline-*.log`). Bản sao các file API trước khi sửa nằm ở `D:\tmp\yardmap\base-api`, dùng để reviewer so sánh.

## Lệnh

- API test: `pnpm --filter @icd/api test -- <path>`
- API typecheck: `pnpm --filter @icd/api typecheck` (lệnh này không kiểm `*.spec.ts`)
- Web test, chạy trong `apps/web`: `pnpm exec tsx --test "src/**/*.test.ts" "src/**/*.test.tsx"`
- Web typecheck: `pnpm --filter @icd/web typecheck`

Nếu một bước trong plan lệch với code thật (fixture, chữ ký hàm, tên file), sửa ít nhất có thể sao cho đúng ý spec, và ghi lại độ lệch đó.

## Ràng buộc bắt buộc

- Không `git commit`, `stash`, `checkout`, `reset`, `clean`, `restore`. Không tạo worktree. Không `pnpm install`.
- Không `prisma migrate reset` hay bất kỳ force-reset nào. Tính năng này không cần migration. Nếu có lệnh prisma nào đòi reset thì dừng lại và hỏi người dùng.
- Không in nội dung `.env` / `.env.local`. Không lặp lại mật khẩu hay token.
- Task 9 (seed): chỉ sửa file dữ liệu seed theo plan. KHÔNG chạy seed hay re-seed quyền khi người dùng chưa đồng ý rõ ràng.
- Không tắt hay khởi động lại dev server đang chạy: API 3002 chạy `nest start --watch`, web 5174 chạy Vite. Chúng tự nạp lại khi file đổi.
- Không dùng code, hình ảnh hay logo độc quyền của ContPark.
- Nếu `rtk` có sẵn thì thêm tiền tố `rtk` cho lệnh bash, nhưng `rtk grep` bị lỗi, nên dùng grep thường.

## Xong khi

- Toàn bộ Task trong plan 01 và plan 02 đã làm xong.
- `pnpm --filter @icd/api test -- src/modules/yard src/modules/reports` pass, ngoại trừ suite lỗi có sẵn ở trên.
- Cả hai lệnh typecheck đều exit 0.
- Web test pass.

Báo cáo cuối gồm:
- Danh sách file đã sửa hoặc thêm.
- Kết quả từng lệnh test và typecheck.
- Các chỗ lệch so với plan.
