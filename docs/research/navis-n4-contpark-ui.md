# Navis N4 và ContPark dạy gì cho icd-management

Hai sản phẩm thương mại hàng đầu trong quản lý cảng và bãi container — **Navis N4** (Kaleris/Navis, chuẩn công nghiệp cho cảng biển) và **ContPark** (Contpark Systems LTD, chuyên cảng cạn/ICD) — cung cấp bộ màn hình quản lý đã được kiểm chứng qua hàng trăm cảng thực tế. Dự án icd-management của nhóm sinh viên đã xây dựng được phần lõi vững chắc — gate/yard/billing/EDI — nhưng còn thiếu nhiều UX pattern quan trọng mà cả hai sản phẩm thương mại đều coi là bắt buộc: container inspector dạng slide-in với toàn bộ lịch sử sự kiện, saved filter có tên được lưu theo người dùng, sơ đồ thiệt hại chuẩn trên EIR, màn hình M&R, và cổng tự phục vụ cho khách hàng. Báo cáo này tổng hợp cấu trúc UI của hai sản phẩm, so sánh chi tiết theo module với icd-management, và đề xuất danh sách cải tiến ưu tiên P1/P2/P3 để nhóm thiết kế lại giao diện web + mobile.

---

## Tổng quan hai sản phẩm: vị trí thị trường và kiến trúc triển khai

**Navis N4** (tên đầy đủ SPARCS N4) là Terminal Operating System (TOS) của **Navis LLC**, công ty thuộc tập đoàn **Kaleris** có trụ sở tại Oakland, California. Đây là TOS thống lĩnh thị trường cảng biển cỡ lớn — được triển khai tại hơn **140–240+ cảng container** trên toàn cầu ([NC Ports](https://ncports.com/customer-tools/cargo-tools/)). N4 tập trung vào marine terminal (cảng biển đại dương), hỗ trợ toàn bộ hoạt động: tàu/cần cẩu/yard/cổng/EDI/billing. Phiên bản kiến trúc ban đầu là **Java Swing rich-client** (các phiên bản 2.x–3.x); từ **N4 3.6** (2018–2019) chuyển dần sang HTML5 web client; và đến **N4 4.0** (ra mắt công khai năm 2023, triển khai sản xuất từ giữa 2025) toàn bộ giao diện đã là **browser-based** ([LPC N4 4.0 Training, July 2025](https://www.lpc.co.nz/wp-content/uploads/2025/07/N4-4.0v1-External-Customer-Training.pdf)). N4 không có giá công khai và không phải lựa chọn cho ICD quy mô nhỏ; nhưng các pattern UX của nó là chuẩn tham chiếu ngành. *(Lưu ý: Hầu hết phát hiện về UI của N4 là VERIFIED từ tài liệu công khai dạng PDF/text; không tìm được ảnh màn hình N4 4.0 do nằm sau tường đăng nhập của Kaleris.)*

**ContPark** là sản phẩm của **Contpark Systems LTD**, công ty đăng ký tại **Nicosia/Limassol, Cyprus**, thành lập năm **2008** bởi Vladimir Bondarev ([Tracxn](https://tracxn.com/d/companies/contpark/__b7aHiRq4ENrrFbxYUwjsWPL_M2HDMZoWJWsV4D8wn3w); [Crunchbase](https://www.crunchbase.com/organization/contpark)). Không có sản phẩm nào khác tên "ContPark" trong lĩnh vực logistics — tên này độc quyền chỉ container management. ContPark là **cloud-based SaaS** (tháng 9/2025 bổ sung thêm private cloud/on-premise với mã hoá AES-256), phục vụ container depot, ICD, cảng cạn, và các terminal vừa và nhỏ. Sản phẩm đã triển khai tại Việt Nam, Malaysia, và Indonesia, hỗ trợ giao diện tiếng Việt ([contpark.com](https://contpark.com/)). Có ba phiên bản: **CTOS** (đầy đủ nhất, có vessel/rail), **DEPOT/CDMS** (phù hợp ICD nhất: gate/yard/M&R/billing), và **LOGIST/LogPark** (quản lý tồn kho đơn thuần). Phiên bản mới nhất là **ContPark 5**, với **22 module tích hợp** ([contpark.com/shop/](https://contpark.com/shop/)). Đây là sản phẩm tham chiếu trực tiếp nhất cho icd-management. *(Các phát hiện về UI ContPark phần lớn là VERIFIED từ trang web chính thức; các trang sản phẩm có ảnh minh họa, nhưng muốn xem chi tiết từng màn hình thì cần tài khoản demo — báo cáo này không đăng ký.)*

---

## Navis N4: kiến trúc giao diện và các màn hình quản lý chính

### Kiến trúc điều hướng ba tầng

N4 tổ chức toàn bộ giao diện theo **ba chế độ làm việc** (work modes) chọn từ panel bên trái: **Operations** (vận hành hàng ngày — gate, yard, vessel, crane), **Configuration** (thiết lập cơ sở dữ liệu tham chiếu — tuyến tàu, thiết bị, hãng tàu, biểu giá), và **Administration** (bảo mật, cài đặt hệ thống, EDI, topology) ([Biznovate TOS Training Deck 2026](https://www.biznovatetech.com/wp-content/uploads/2026/04/Biznovate_TOS_Trainer_FINAL-Deck-2.pdf)). Việc chuyển chế độ thay đổi toàn bộ thanh menu phía trên. Đây là **pattern quan trọng nhất** của N4: phân tách rõ ràng giữa màn hình vận hành hàng ngày và màn hình cấu hình/quản trị, giảm thiểu nguy cơ nhầm lẫn.

Bên trong mỗi chế độ, N4 sử dụng **tab-based multi-window**: người dùng mở tab qua nút "+" ở trên cùng, đặt tên tab hoặc chọn từ danh sách, có thể kéo thả để sắp xếp lại. Các tab mở lần trước được tự động khôi phục khi đăng nhập lại — giảm thao tác điều hướng mỗi ngày ([LPC N4 4.0 Training](https://www.lpc.co.nz/wp-content/uploads/2025/07/N4-4.0v1-External-Customer-Training.pdf)). N4 4.0 bổ sung **Quick Filter** trên panel dọc bên trái (thay thế ô tìm kiếm phổ thông), **Light/Dark mode**, và tùy chọn **Display Density** (độ nén hàng dữ liệu) ([LPC N4 4.0 Training](https://www.lpc.co.nz/wp-content/uploads/2025/07/N4-4.0v1-External-Customer-Training.pdf)).

### Màn hình danh sách (List Views) và Saved Filters

Mọi thực thể đều có một list view dạng **data grid**: sortable columns (click header), drag-to-reorder columns, Manage Columns qua right-click header. **Saved Filters** là tính năng cốt lõi: người dùng lọc dữ liệu theo bộ tiêu chí, đặt tên và lưu lại — khi apply, nền tab chuyển **màu xanh lá** và tab được đổi tên theo bộ lọc; nút **Re-run Filter** áp dụng lại ngay lập tức. Filter riêng tư lưu theo user. Data có thể export sang Excel/CSV ([PNCT N4 User Guide](https://www.pnct.net/content/pdf/PNCTN4%20User%20Guide.pdf); [What's New in Navis N4 2019](https://images.g2crowd.com/uploads/attachment/file/151388/brochure-whats-new-navis-n4-2019.pdf)). Màu sắc trong grid: **xanh lá = row đang được chọn**, **đỏ = job bị hủy**, **xám = WI đã hoàn thành** ([PNCT N4 User Guide](https://www.pnct.net/content/pdf/PNCTN4%20User%20Guide.pdf); [PTP.com.my Equipment Control](https://n4.ptp.com.my/apex/webHelp/apexHelp/Content/N4%20Equipment%20Control/Work%20instruction.htm)).

### Unit Inspector — container detail panel

Nhân của N4 Operations là **Unit Inspector**: panel chi tiết trượt ra từ cạnh phải (hoặc pop-out sang màn hình phụ), luôn mở trong khi người dùng thao tác ở các view khác. Mở bằng cách double-click, right-click > Inspect Unit, hoặc dùng **Inspector Launcher** (kính lúp trên góc phải trên) nhập container number. Inspector gồm nhiều tab: **Details** (ngày vào/ra, trọng lượng, seal, trạng thái), **Container Basics** (ISO code, kích thước), **Position** (Block/Row/Tier hiện tại và dự kiến), **Holds/Perms** (holds đang active, permissions chưa cấp), **History/Move** (lịch sử toàn bộ sự kiện), **Damages**, **Reefer**, **Storage** ([LPC N4 4.0 Training](https://www.lpc.co.nz/wp-content/uploads/2025/07/N4-4.0v1-External-Customer-Training.pdf); [PNCT N4 User Guide](https://www.pnct.net/content/pdf/PNCTN4%20User%20Guide.pdf)). Từ tab Holds/Perms: Grant Permission, Release Hold, Cancel Permission. Từ Inspector Actions: Update Hazards, Query Charges, Create Service Order — không cần rời khỏi panel.

### Gate Operations UI

Gate form trong N4 là một form cấu hình được (**Configurable Gate**) với **100+ field elements** tùy chọn, một form cho mỗi stage (in-gate/out-gate). Thao tác chuẩn: nhập truck license → xác nhận container/booking → ghi nhận seal/weight → "proceed to next stage." Panel **"all transactions"** hiển thị tiến trình đã hoàn thành của chuyến xe theo thời gian thực. Xe gặp vấn đề (seal sai, hold active, bão lãnh chưa thanh toán) được chuyển sang **Trouble Gate** — gate ảo cho xử lý ngoại lệ. Hệ thống kiosk tại cổng hiển thị lý do từ chối (gate code hết hạn, nợ phí, xuất sớm...) ([PNCT N4 User Guide](https://www.pnct.net/content/pdf/PNCTN4%20User%20Guide.pdf); [TraPac Oakland N4 Webinar](https://www.trapac.com/wp-content/uploads/2022/01/N4-eModal-Webinar.pdf)). Ảnh chụp từ camera OCR tại cổng được gắn vào gate transaction và xem qua action "Truck Visit Images."

### Yard / XPS và Work Queue

Phần đồ họa yard thuộc **XPS (Expert Planning System)** — ứng dụng riêng biệt kết nối real-time với N4 cache. XPS cung cấp: Berth Scheduler (kéo thả tàu trên trục thời gian), vessel bay plan view (2D grid row×tier màu sắc theo category), click-and-drag chọn vùng bãi, Expert Decking (tự động phân cụm container theo hãng tàu/loại/trạng thái), Yard Allocations. *(Chưa tìm được ảnh màn hình XPS trong nguồn công khai — đây là suy luận từ mô tả văn bản.)* Work Queue trong ECN4/ECN4Web hiển thị danh sách Work Instructions (WI) màu sắc theo dispatch state; VMT của lái xe reachstacker/RTG hiển thị danh sách job đơn cột, tap để xem chi tiết — đây là pattern trực tiếp cho mobile app của ICD ([PTP.com.my ECN4 Dispatching](https://n4.ptp.com.my/apex/webHelp/apexHelp/Content/N4%20Equipment%20Control/ECN4%20Dispatching%20and%20Operations.htm); [Navis Collaboration Center VMT blog](https://collaboration.navis.com/blogDetails?id=9061M000000ACDvQAO)).

### Billing, EDI, và Customer Access Portal

Billing trong N4 là module riêng (đôi khi chạy tách biệt), tích hợp qua billing extract tự động từ container events. Workflow: **Configuration → Billing → Tariffs** thiết lập biểu giá; operator right-click container → **Query Charges** xem phí chưa thanh toán; batch invoice generation chạy ngầm. N4 có cài đặt hệ thống để hiển thị storage/reefer charges ngay trong Unit Inspector ([PNCT N4 User Guide](https://www.pnct.net/content/pdf/PNCTN4%20User%20Guide.pdf); [Biznovate TOS Training Deck](https://www.biznovatetech.com/wp-content/uploads/2026/04/Biznovate_TOS_Trainer_FINAL-Deck-2.pdf)). EDI quản lý qua **Administration → EDI** gồm: Trading Partners, Mailboxes, Sessions, Posting Rules, Message Types (BAPLIE, CODECO, COARRI, COPRAR, COPARN, VERMAS, ANSI 322/810). EDI Batch Inspector (double-click batch → tab Processes) hiển thị lỗi inbound file. **Customer Access Portal (CAP)** là portal web riêng (không Java) cho shipping lines, forwarder, trucking company: tracking container, truck appointment, pre-advice, online payment, báo cáo, đặt dịch vụ đặc biệt. Track & Trace (không đăng nhập) là tầng công khai tối thiểu ([NC Ports CAP](https://ncports.com/customer-tools/cargo-tools/)).

---

## ContPark: kiến trúc giao diện và các màn hình quản lý chính

### Dashboard tổng quan và điều hướng

ContPark là **SaaS web thuần túy** với giao diện modern flat design: header navigation ngang (module sections), content area với **KPI cards** dạng tile ở trên + data grid bên dưới. ContPark 5 bổ sung hỗ trợ giao diện responsive cho mọi nền tảng (Windows, Linux, macOS, Android, iOS) ([softwaresuggest.com/contpark](https://www.softwaresuggest.com/contpark)). Dashboard chính hiển thị **10+ metric cards** real-time: số container trong bãi, hoạt động trong ngày, TEU trend, slot availability, cảnh báo billing ([contpark.com/solutions/container-terminal-management-system/](https://contpark.com/solutions/container-terminal-management-system/)).

### Yard Map: Terminal Designer và Compact Yard Mode

Module **Contpark.Yard (CYMS)** cung cấp hai mode sử dụng: **Terminal Designer** (thiết lập layout bãi — section editor grid dạng công cụ kéo thả, nhập tọa độ, tổ chức zones theo sidebar) và **Compact Yard Mode** (vận hành hàng ngày — inline container moves, cập nhật AJAX không reload trang, cải thiện 70% tốc độ theo nhà cung cấp) ([contpark.com/contparkyard/](https://contpark.com/contparkyard/); [contpark.com/contpark-5-next-generation-container-terminal-management/](https://contpark.com/contpark-5-next-generation-container-terminal-management/)). Ngoài ra có: **2D satellite map** (vùng bãi phủ lên ảnh vệ tinh thực, màu sắc theo zone), **3D digital twin** (isometric view từng stack, hiển thị container number/type/status cho từng vị trí), **heatmap analytics** (mức độ sử dụng từng ô). AI placement (ContPark 5) tự động đề xuất vị trí tối ưu dựa trên tình trạng ô, khoảng cách cổng, và quy định xếp chồng ([contpark.com/contpark-5-next-generation-container-terminal-management/](https://contpark.com/contpark-5-next-generation-container-terminal-management/)). *(Tính năng AI là VERIFIED từ trang sản phẩm; phân tích thuật toán chi tiết là suy luận.)*

### Gate In/Out, EIR và Photo Capture

Màn hình Gate của ContPark xử lý đầy đủ: xác minh xe tải/tài xế/container/booking/hải quan/seal/trọng lượng, check-in/check-out tự động, đặt lịch time-slot cho xe. AI OCR (AiVision.Contpark) nhận dạng số container với **độ chính xác 99%** ([contpark.com](https://contpark.com/)). **EIR (Equipment Interchange Receipt)** số hóa đi kèm với **photo capture** tại cổng vào/ra — bằng chứng thiệt hại dạng hình ảnh được đính kèm vào từng sự kiện ([contpark.com](https://contpark.com/)). Đây là pattern ICD nhất định phải có: EIR không chỉ là ghi chú text mà là ảnh thực tế.

### M&R (Maintenance & Repair) — Contpark.Repair

Đây là module mà icd-management chưa có. **Contpark.Repair (CRMS)** bao gồm: danh sách khuyết tật (defect list), upload ảnh chứng minh, ước tính chi phí EOR (Estimate Of Repairs), mã hóa thiệt hại theo chuẩn **CEDEX** (Container Damage EXchange), quản lý work order sửa chữa, tích hợp billing, và **AI-assisted CEDEX code classification** (tháng 6/2026). Khách hàng (hãng tàu/leasing) có thể duyệt hoặc từ chối repair estimate qua Customer Portal ([contpark.com/contpark-com-contpark-repair-container-maintenance-system/](https://contpark.com/contpark-com-contpark-repair-container-maintenance-system/)). Luồng công việc M&R là: Inspection → Defect Log + Photo → EOR → Customer Approval → Work Order → Complete → Billing.

### Billing, EDI Builder, và Customer Portal

**Contpark.Billing** xử lý: storage fees, handling fees, free storage days, cấu hình tariff, xuất invoice, tích hợp EDI/API với các nền tảng kế toán (ZohoBooks, QuickBooks, Xero, Odoo, SAP) ([contpark.com/func/billing-management-module/](https://contpark.com/func/billing-management-module/)). **CODECO File Builder** là UX nổi bật nhất về EDI: drag-and-drop sắp xếp thứ tự các segment EDIFACT, preview payload CODECO D95B real-time với validator feedback, sandbox SFTP testing, versioning + audit trail + one-click rollback ([contpark.com/codeco-d95b-file-builder-real-time-gate-events/](https://contpark.com/codeco-d95b-file-builder-real-time-gate-events/)). **Customer Portal** cho phép hãng tàu xem trạng thái container 24/7, gửi gate request, duyệt/từ chối repair estimate, xem invoice — không cần liên lạc qua điện thoại/email ([contpark.com/solutions/container-depot-management-system/](https://contpark.com/solutions/container-depot-management-system/)).

### Mobile và Tablet

ContPark hỗ trợ toàn bộ OS theo kiểu **responsive web app** (không tìm thấy listing App Store/Play Store riêng — suy luận là web app). Tablet interface dành cho crane/reachstacker operator hiển thị block-bay-row-tier và task được giao. Role-based accounts có loại mobile/tablet cho operator, inspector, và dispatcher ([contpark.com/solutions/container-terminal-management-system/](https://contpark.com/solutions/container-terminal-management-system/)). *(Việc không có native app là suy luận — thiếu xác nhận từ nguồn công khai.)*

---

## Tư liệu hình ảnh tham khảo

Phần này liệt kê các nguồn **có thể xem được** kèm mô tả nội dung. Nguồn được đánh dấu **(VERIFIED)** nếu truy cập trực tiếp được xác nhận; **(Chưa xác minh)** nếu chỉ biết qua kết quả tìm kiếm.

| # | URL | Nội dung | Trạng thái |
|---|-----|----------|------------|
| 1 | [PNCT N4 User Guide (PDF, 52tr)](https://www.pnct.net/content/pdf/PNCTN4%20User%20Guide.pdf) | 40+ ảnh màn hình N4 Java Swing classic client: login form, menu bar, list views (Units/Gate/Bookings/BL/Vessel), Unit Inspector (3-column layout, expandable tabs), Gate Transactions grid (rất nhiều cột), Booking form, Vessel Schedule. UI N4 ~3.1 năm 2017. | VERIFIED (PDF binary, cần PDF viewer) |
| 2 | [ContPark CTLP page](https://contpark.com/solutions/container-terminal-layout-planning-software/) | 2D satellite map với color zones; 3D digital twin isometric view (SVG, 2026); section editor grid; occupancy dashboard có bar charts. | VERIFIED (web page với ảnh nhúng) |
| 3 | [ContPark CTMS page](https://contpark.com/solutions/container-terminal-management-system/) | ~7 ảnh: container status table, terminal editor 2021, repair record + ảnh, slot availability, mobile view, TEU trend dashboard, train composition tool. | VERIFIED (web page với ảnh nhúng) |
| 4 | [ContPark CYMS page](https://contpark.com/solutions/container-yard-management-system/) | 2D stack editor, live status dashboard, EDI builder, gate scheduling calendar. | VERIFIED (web page với ảnh nhúng) |
| 5 | [ContPark CDMS page](https://contpark.com/solutions/container-dry-port-management-system/) | Inventory management, repair dashboard, billing interface, KPI analytics, mobile responsive view. | VERIFIED (web page với ảnh nhúng) |
| 6 | [SoftwareSuggest ContPark listing](https://www.softwaresuggest.com/contpark) | 4 ảnh PNG trực tiếp: `contpark_1.png` đến `contpark_4.png` (nội dung chi tiết không xác định vì PNG binary). | VERIFIED (URL trực tiếp đến PNG) |
| 7 | [Biznovate TOS Training Deck (PDF, 177tr, 2026)](https://www.biznovatetech.com/wp-content/uploads/2026/04/Biznovate_TOS_Trainer_FINAL-Deck-2.pdf) | Slides training N4 + XPS: topology diagram, Quick Search/Filter panels, Vessel Creation Form, vessel stow plan entry, XPS planning content, billing overview. | VERIFIED (PDF binary, cần PDF viewer) |
| 8 | [YouTube: Navis N4 Control Room](https://www.youtube.com/watch?v=G6kEGi0a9bQ) | Video dispatcher/control room dùng N4 để ra quyết định — có thể là UI thực. | Chưa xác minh (video, cần xem trực tiếp) |
| 9 | [YouTube: Get More with N4 (Kaleris)](https://www.youtube.com/watch?v=D9Ny0jEw4Ng) | Video marketing tổng quan N4. Có thể có animation, chưa rõ UI thực. | Chưa xác minh |
| 10 | [Kaleris Webinar N4 4.0 UI (March 2024)](https://kaleris.com/events/webinar-navis-n4-tos-unveiling-the-latest-ui-features-and-enhanced-intuitiveness/) | Trang đăng ký webinar về N4 4.0 HTML UI. Bản ghi có thể có footage UI 4.0. | Chưa xác minh (cần đăng ký xem on-demand) |
| 11 | [Twitter/X Kaleris: N4 4.0 Favorites feature](https://twitter.com/KalerisOfficial/status/1798728334097973413) | Video ngắn của Kaleris demo tính năng "Favorites" trong N4 4.0 browser UI — bằng chứng trực quan duy nhất công khai về giao diện N4 4.0. | Chưa xác minh (X/Twitter có thể yêu cầu đăng nhập) |
| 12 | [ContPark Changelog (2019–2026)](https://contpark.com/history/) | Mô tả text các tính năng UI được thêm theo từng tháng; hữu ích để hiểu tiến trình phát triển. | VERIFIED (trang web) |
| 13 | [ContPark Repair module page](https://contpark.com/contpark-com-contpark-repair-container-maintenance-system/) | Mô tả chi tiết M&R workflow; có thể có ảnh minh họa. | VERIFIED (web page) |
| 14 | [ContPark CODECO EDI Builder](https://contpark.com/codeco-d95b-file-builder-real-time-gate-events/) | Mô tả UX drag-and-drop EDI builder; có thể có ảnh/video demo. | VERIFIED (web page) |
| 15 | [ContPark Presentation PDF (2024)](https://contpark.com/wp-content/uploads/2024/03/Presentation_ContPark.pdf) | Brochure PDF chính thức. Có thể có ảnh màn hình chi tiết. | Chưa xác minh (PDF binary, cần PDF viewer) |

> **Ghi chú quan trọng**: Tất cả ảnh màn hình chi tiết của **Navis N4 4.0 browser UI** đều nằm sau hệ thống đăng nhập của Kaleris (community.navis.com / collaboration.navis.com) và không có trong nguồn công khai. PNCT PDF (mục 1) là nguồn ảnh màn hình N4 duy nhất được xác nhận công khai, nhưng chỉ áp dụng cho UI Java Swing cũ (~2017). Các phát hiện về N4 4.0 ở báo cáo này dựa trên mô tả text từ tài liệu training (VERIFIED) và suy luận từ ngữ cảnh.

---

## Bảng so sánh theo module: Navis N4, ContPark, và icd-management

**Giải thích cột icd-management**: "Đã có" = có trong cả web + mobile + API, "Một phần" = có nhưng thiếu tính năng hoặc chỉ có backend/API chưa có UI, "Chưa có" = không tìm thấy trong codebase.

| Module / Tính năng | Navis N4 | ContPark | icd-management | File/Route liên quan |
|---|---|---|---|---|
| **Gate In** | Configurable Gate form (100+ fields), multi-stage, trouble gate, pre-advice | Gate module + AI OCR + time-slot booking | **Đã có** | `apps/web/src/components/GateInView.tsx`; `GateInScanScreen.tsx`, `GateInFormScreen.tsx` (mobile) |
| **Gate Out** | Multi-stage out-gate form, truck visit images | Automated check-out, photo EIR | **Đã có** | `GatePassView.tsx`; `GatePassScanScreen.tsx`, `GateOutConfirmScreen.tsx` (mobile) |
| **EIR với sơ đồ thiệt hại** | Unit Inspector tab Damages; structured damage codes | Photo EIR tại gate + Contpark.Repair với CEDEX coding | **Một phần** | `conditionNotes` (text thuần); FieldEvidence (ảnh) có nhưng chưa xác nhận end-to-end; không có sơ đồ container chuẩn |
| **Yard Map 2D** | XPS: color-coded bay grid, Expert Decking, drag-and-drop | Terminal Designer + Compact Yard Mode (AJAX inline) | **Đã có** | `apps/web/src/components/yard/YardSiteMap.tsx` (custom React grid, không SVG/Canvas) |
| **Yard Map 3D / Isometric** | XPS: inferred 2D bay view (3D không được xác nhận) | 3D digital twin isometric SVG (ContPark 5) | **Chưa có** | README ghi "đang phát triển" |
| **Heatmap / yard analytics** | BI Portal: yard utilization, dwell time per block | Cell utilization heatmap (ContPark 5) | **Chưa có** | — |
| **AI slot recommendation** | XPS Expert Decking (tự động phân cụm) | AI placement (gate proximity, stacking rules) | **Một phần** | `YardRecommendation` model + ML service skeleton; không có UI |
| **Container Inspector (slide-in panel)** | Unit Inspector: tabbed, always-on, pop-out | Inferred: container detail view (không có ảnh) | **Một phần** | `ContainersView.tsx` có Container 360 (6 tab) nhưng là modal che danh sách, không phải slide-in inspector |
| **Saved Filters (named, per-user)** | Saved Filters với tab đổi màu xanh, Re-run Filter button | Inferred: filter cơ bản (không có ảnh xác nhận) | **Chưa có** | Không tìm thấy saved filter feature trong web UI |
| **Right-click context menu** | Right-click → Create Service Order, Query Charges, Manage Holds | Inferred tương tự (không có ảnh xác nhận) | **Chưa có** | Hành động thông qua buttons trong view, không có context menu |
| **Work Queue (vận hành)** | ECN4 Work Instructions: color-coded, dispatch state, VMT job list | Dispatcher interface: task assignment | **Đã có** | `WorkQueueView.tsx`; `WorkQueueScreen.tsx` (mobile) |
| **M&R / Repair module** | N4 M&R (không có tài liệu công khai; inferred tồn tại) | Contpark.Repair: defect list, CEDEX, EOR, photo, approval | **Chưa có** | Chỉ có `conditionNotes` text và `ContainerInspection` model |
| **Booking / Pre-advice** | Pre-advice via web CAP hoặc COPARN EDI | Booking module + gate integration | **Chưa có** | Không có booking/pre-advice workflow |
| **Appointment / Time-slot** | Truck appointment system (via CAP hoặc eModal) | Vehicle time-slot booking tại gate | **Chưa có** | — |
| **Manifests / B/L management** | Bills of Lading view, Vessel Visits, Bookings list | CTOS edition (inferred) | **Đã có** | `ManifestsView.tsx`; `manifests` API module (MBL/HBL tree) |
| **Billing / Tariff / Invoice** | N4 Billing module: tariff setup, Query Charges, batch invoice | Contpark.Billing: storage/handling, free days, invoice | **Đã có** | `BillingView.tsx` (3 sub-tabs: INVOICES, ORDERS, TARIFFS) |
| **Billing trong Container Inspector** | Setting cấu hình hiển thị storage charges ngay trong Unit Inspector | Inferred: charges visible từ container view | **Chưa có** | Billing readiness trong `ContainersView` nhưng không hiện số tiền |
| **EDI outbox / routing** | Administration → EDI: sessions, posting rules, batch monitor | EDI module: CODECO, SFTP/HTTPS, route per line | **Đã có** | `EDIView.tsx` (3 sub-tabs: OUTBOX, ROUTES, ALERTS) |
| **EDI Batch Inspector (error detail)** | EDI Batch Inspector: Processes tab với chi tiết lỗi | CODECO builder với validator feedback | **Một phần** | ALERTS sub-tab có; không có timeline message hoặc ACK tracking |
| **COPARN / COARRI inbound** | COPARN, COARRI, BAPLIE (đầy đủ EDI message types) | ContPark: CODECO confirmed; COPARN/COARRI inferred | **Chưa có** | Chỉ có CODECO outbox |
| **Customer / Agent Portal** | CAP: tracking, truck appointment, payment, reports | Customer Portal: container status, gate request, repair approval, invoice | **Chưa có** | AGENT/CONSIGNEE roles bị block do `CUSTOMER_SCOPE_NOT_CONFIGURED` |
| **Track & Trace (public, no login)** | Track & Trace không cần đăng nhập | Inferred: customer portal tầng công khai | **Chưa có** | — |
| **Master Data** | Configuration → Organizations (Lines, Trucking, Shippers); Equipment Types; Carriers | Contractor module (inferred) | **Đã có** | `MasterDataView.tsx` (SHIPPING_LINES, CONSIGNEES, CLEARING_AGENTS, TRANSPORTERS) |
| **Users / Roles / RBAC** | Administration → Security: Roles, Privileges, Users | Role-based accounts (mobile/tablet/inspector roles) | **Đã có** | `UsersRolesView.tsx` (56 permission codes, 7 roles) |
| **Reports / Analytics** | BI Portal: 50+ dashboards, crane/yard/gate/vessel KPIs, ad-hoc designer | Built-in reporting + analytics dashboard | **Đã có** | `ReportsView.tsx` (7 loại báo cáo, nút "Xuất bảng CSV" và "Xuất Excel tổng hợp" gọi `GET /reports/export.xlsx`) |
| **Dashboard KPI** | BI Portal embedded; BI/CAP SSO | 10+ metric cards, TEU trend, billing insights | **Đã có** | `DashboardView.tsx` (4 KPI cards, overdue banner, EDI alerts) |
| **Photo / Field Evidence** | Truck Visit Images (gate camera); damage photos (inferred) | Photo EIR + Contpark.Repair photo upload | **Một phần** | `FieldPhoto.tsx`, `VisitEvidence.tsx` (mobile); 4 kinds; chưa xác nhận end-to-end pipeline |
| **Thông báo / Push notification** | Inferred: alert system (không có tài liệu công khai) | Inferred: notifications | **Một phần** | Backend infrastructure đầy đủ; mobile basic screen; không có web notification management |
| **Multi-site / Multi-facility** | Topology: Operator→Complex→Facility→Yard | Inferred: multi-terminal | **Chưa có** | `IcdSite` model tồn tại; không có switching UI |
| **Stuffing / Stripping (CFS)** | CFS service orders (inferred từ service type codes) | CTOS/DEPOT editions | **Một phần** | `InYardBooking` STRIPPING/STUFFING types trong backend; không có màn hình CFS riêng |
| **Dangerous Goods / IMDG** | IMDG configuration (inferred từ Configuration Mode) | Inferred | **Chưa có** | — |
| **Reefer monitoring** | Storage/power charge per reefer; reefer tariff | Inferred | **Một phần** | REEFER enum và reefer flag trong YardSlot; không có temperature monitoring |
| **Display Density / Light-Dark mode** | N4 4.0: Display Density + Light/Dark mode toggle | Inferred: standard web UI | **Một phần** | Mobile có theme persist (`MoreScreen.tsx`); web chưa có light/dark toggle rõ ràng |
| **Export Excel/CSV** | Mọi list view đều export được Excel/CSV | Export Excel tích hợp | **Một phần** | Chỉ `ReportsView.tsx` có export (CSV + Excel tổng hợp); các list view nghiệp vụ (Containers, Truck visits, Billing, Work queue…) chưa có |

---

## Danh sách cải tiến ưu tiên cho icd-management

Mỗi mục được gắn với pattern cụ thể từ N4 hoặc ContPark và vùng code bị ảnh hưởng.

### P1 — Cần làm sớm nhất (ảnh hưởng vận hành hàng ngày)

**P1-1: Container Inspector dạng slide-in panel (N4 Unit Inspector / ContPark container detail)**
*Tại sao P1*: Hiện tại `ContainersView.tsx` mở "Container 360" bằng một modal 6 tab căn giữa màn hình (`ModalOverlay`, khoảng dòng 505–1359), che kín danh sách; đóng modal mới xem được container khác. Không có inspector panel luôn hiển thị khi duyệt danh sách. Nhân viên ICD cần xem lịch sử sự kiện, holds active, và trạng thái billing của container **trong khi vẫn đang duyệt danh sách** — đây là thao tác hàng trăm lần mỗi ca.
*Pattern tham chiếu*: N4 Unit Inspector: slide-in từ cạnh phải, tabbed (Events, Holds/Perms, Billing, Position, Damages), pop-out sang màn hình phụ, luôn mở khi điều hướng các view khác.
*Code bị ảnh hưởng*: `apps/web/src/components/ContainersView.tsx`, `apps/web/src/components/ModalOverlay.tsx` (cân nhắc thay bằng slide-in panel).

**P1-2: Saved Filters có tên, lưu theo user (N4 Saved Filters / ContPark filters)**
*Tại sao P1*: Với 20 tab hiện tại, không có cách nào lưu "bộ lọc container hãng tàu X đang có hold" hay "container sắp hết free storage days" — nhân viên phải lọc lại từ đầu mỗi ca.
*Pattern tham chiếu*: N4 Saved Filters: lưu tên bộ lọc, tab đổi màu khi áp dụng, nút Re-run, filter riêng tư theo user. Áp dụng cho containers list, work queue, truck visits.
*Code bị ảnh hưởng*: `apps/web/src/components/ContainersView.tsx`, `apps/web/src/components/WorkQueueView.tsx`, `apps/web/src/components/TruckVisitsView.tsx`.

**P1-3: EIR với sơ đồ thiệt hại chuẩn (ContPark Photo EIR + damage notation)**
*Tại sao P1*: Hiện tại gate-in chỉ có `conditionNotes` (text thuần). `FieldEvidence` ảnh đã có trong backend nhưng pipeline chưa xác nhận end-to-end. Thiếu sơ đồ container chuẩn 6 mặt để đánh dấu vị trí thiệt hại.
*Pattern tham chiếu*: ContPark Photo EIR: ảnh chụp tại cổng gắn vào từng sự kiện; Contpark.Repair: sơ đồ container 6 mặt với CEDEX damage codes. N4: tab Damages trong Unit Inspector.
*Code bị ảnh hưởng*: `apps/mobile/src/features/gate-in/screens/GateInFormScreen.tsx` (thêm photo capture + damage diagram); `apps/api/src/modules/gate-in/` (validate FieldEvidence pipeline); `apps/api/prisma/schema.prisma` (ContainerReception — cân nhắc thêm structured damage fields).

**P1-4: Export Excel/CSV từ các list view nghiệp vụ (N4 list view export)**
*Tại sao P1*: Màn hình Báo cáo đã có "Xuất bảng CSV" và "Xuất Excel tổng hợp" (`GET /reports/export.xlsx`), nhưng các danh sách dùng hằng ngày như container trong bãi, lượt xe, hóa đơn, công việc trong ca chưa xuất được — nhân viên phải chuyển sang Báo cáo hoặc chép tay. Đây là việc nhỏ, chỉ làm ở frontend, tái dùng được cách làm sẵn có trong `ReportsView.tsx`.
*Pattern tham chiếu*: N4 cho export Excel/CSV từ mọi list view, theo đúng bộ lọc và cột đang hiển thị; ContPark export Excel từ inventory.
*Code bị ảnh hưởng*: `apps/web/src/components/ContainersView.tsx`, `TruckVisitsView.tsx`, `BillingView.tsx`, `WorkQueueView.tsx` (thêm nút xuất theo bộ lọc hiện tại); có thể tách hàm `download` trong `ReportsView.tsx` thành tiện ích dùng chung.

### P2 — Quan trọng (nâng cao chất lượng vận hành)

**P2-1: Màn hình M&R / Inspection chính thức (ContPark.Repair)**
*Tại sao P2*: Backend có `ContainerInspection` model và `SurveyHomeScreen.tsx` (mobile). Nhưng chưa có màn hình web quản lý inspection results, defect list, cost estimation. Đây là workflow đặc thù ICD (container depot).
*Pattern tham chiếu*: ContPark.Repair: defect list + ảnh + EOR cost + customer approval/rejection workflow. N4: service orders qua right-click context menu.
*Code bị ảnh hưởng*: Cần tạo màn hình mới trong `apps/web/src/components/`; `apps/api/src/modules/containers/` (ContainerInspection endpoints); `apps/mobile/src/features/yard/screens/SurveyHomeScreen.tsx` (nâng cấp).

**P2-2: Hiển thị phí billing ngay trong Container Inspector (N4 Billing trong Unit Inspector)**
*Tại sao P2*: Hiện tại nhân viên phải chuyển sang tab Billing riêng để xem phí của một container. N4 cho phép cấu hình hiển thị storage charges ngay trong Unit Inspector — giảm số màn hình cần chuyển.
*Pattern tham chiếu*: N4: trong Billing Settings có tùy chọn cho phép hiển thị phí lưu bãi, line storage và phí điện reefer ngay trong Unit Inspector ([PTP N4 Billing Settings](https://n4.ptp.com.my/apex/webHelp/apexHelp/Content/N4%20EDI,%20Billing,%20and%20Services%20Guide/Billing%20Settings%20in%20N4.htm) — tên mã cấu hình cụ thể không có trong nguồn công khai); ContPark: container view tích hợp billing summary *(suy luận)*.
*Code bị ảnh hưởng*: `apps/web/src/components/ContainersView.tsx` (thêm billing summary trong Container360); `apps/api/src/modules/billing/services/billing-readiness.service.ts` (đã có blocker list, bổ sung amount preview).

**P2-3: Color coding nhất quán và Display Density trong data grids (N4 UX)**
*Tại sao P2*: Hiện tại màu sắc trong grid chưa nhất quán theo chuẩn. Với dataset lớn (200+ container), màu sắc theo trạng thái (đang giữ/hold, sắp hết free days, overdue) giúp nhân viên quét nhanh.
*Pattern tham chiếu*: N4: xanh lá = active/selected, đỏ = error/canceled, xám = completed; ContPark: corporate blue/white với color-coded zones. Thêm Display Density tùy chọn (compact/comfortable).
*Code bị ảnh hưởng*: Tailwind CSS classes trong `ContainersView.tsx`, `WorkQueueView.tsx`, `TruckVisitsView.tsx`; thêm setting vào `SettingsView.tsx` hoặc `MoreScreen.tsx`.

**P2-4: Mobile Work Queue với màu sắc dispatch state (N4 VMT/ECN4 job list)**
*Tại sao P2*: `WorkQueueScreen.tsx` (mobile) đã có nhưng chưa tối ưu cho thao tác một tay và chưa có màu dispatch state.
*Pattern tham chiếu*: N4 VMT: danh sách job một cột đơn giản, tap để xem detail, màu xám = done, đỏ = canceled, planning dot = in-progress. ContPark tablet: coordinates + task cho operator.
*Code bị ảnh hưởng*: `apps/mobile/src/features/work-queue/screens/WorkQueueScreen.tsx`; `apps/mobile/src/features/yard/screens/YardOperationDetailScreen.tsx`.

**P2-5: EDI message timeline và ACK tracking (N4 EDI Batch Inspector / ContPark CODECO builder)**
*Tại sao P2*: `EDIView.tsx` hiện có OUTBOX/ROUTES/ALERTS nhưng thiếu visual timeline của message và trạng thái ACK từ từng partner.
*Pattern tham chiếu*: N4 EDI Batch Inspector: Processes tab với lỗi chi tiết theo batch; ContPark CODECO builder: validator feedback + audit trail + one-click rollback.
*Code bị ảnh hưởng*: `apps/web/src/components/EDIView.tsx`; `apps/api/src/modules/edi/` (EdiAcknowledgement endpoints đã có).

### P3 — Dài hạn (mở rộng tính năng)

**P3-1: Customer / Agent Portal (N4 CAP / ContPark Customer Portal)**
*Tại sao P3*: AGENT và CONSIGNEE roles đã có trong schema nhưng bị block do thiếu User-company binding. Đây là tính năng có giá trị cao nhưng cần thiết kế lại data model trước.
*Pattern tham chiếu*: N4 CAP: tracking container, truck appointment, online payment, special services requests (no login = Track & Trace; with login = full portal). ContPark: gate request + repair approval + invoice view.
*Code bị ảnh hưởng*: `apps/api/prisma/schema.prisma` (thêm User-company binding); tạo portal route riêng trong `apps/web`; `apps/api/src/modules/auth/` (scope guard).

**P3-2: Booking / Pre-advice / Time-slot (N4 Pre-advice / ContPark time-slot booking)**
*Tại sao P3*: Hiện tại `TruckVisit` được tạo thủ công; không có pre-notification hay appointment booking trước.
*Pattern tham chiếu*: N4: pre-advice via CAP hoặc COPARN EDI; ContPark: vehicle time-slot booking tại gate.
*Code bị ảnh hưởng*: Cần module mới; `apps/api/src/modules/truck-visits/`; EDI module (COPARN inbound).

**P3-3: Dashboard KPI nâng cao và dwell time analytics (N4 BI Portal / ContPark analytics)**
*Tại sao P3*: Dashboard hiện tại chỉ có 4 KPI cards. Quản lý ICD cần dwell time trends, throughput per shipping line, revenue breakdown, và yard utilization theo block.
*Pattern tham chiếu*: N4 BI Portal: Yard Operations Dashboard với hourly block moves, dwell time, CHE performance, drill-down. ContPark: 10+ metric cards, TEU trend, billing analytics.
*Code bị ảnh hưởng*: `apps/web/src/components/DashboardView.tsx`; `apps/api/src/modules/reports/` (đã có nhiều endpoints); `services/ml-service/` (skeleton, dùng cho dwell time prediction).

**P3-4: Yard 3D visualization (ContPark 3D digital twin)**
*Tại sao P3*: ContPark 5 có 3D isometric SVG view cho từng container trong stack. Useful cho planning nhưng không thiết yếu cho vận hành hàng ngày.
*Pattern tham chiếu*: ContPark 3D digital twin: isometric SVG rendering row/slot/tier; mỗi container hiển thị number/type/status.
*Code bị ảnh hưởng*: `apps/web/src/components/yard/YardSiteMap.tsx` (nâng cấp từ custom React grid sang có thêm 3D mode).

---

## Kết luận

icd-management đã xây dựng được phần khung vững: 20 route/tab web, 17 màn hình mobile, 22 API module với 205 endpoints và 53 Prisma models — một nền tảng đủ trưởng thành để so sánh với sản phẩm thương mại. Điểm mạnh rõ ràng là tích hợp gate-yard-billing-EDI theo chuỗi, hệ thống phân quyền 56 permission codes, và Work Queue với SLA tracking. ContPark — sản phẩm gần nhất về mặt use case — cho thấy bốn gap quan trọng nhất: **(1) không có inspector panel "luôn mở"** buộc người dùng phải chuyển trang để xem chi tiết container, **(2) không có saved filters** khiến nhân viên lặp lại thao tác lọc mỗi ca, **(3) EIR thiếu sơ đồ thiệt hại chuẩn**, và **(4) không có module M&R** mặc dù đây là nghiệp vụ cốt lõi của depot. Navis N4 củng cố thêm bài học về kiến trúc điều hướng ba tầng (Operations / Configuration / Administration), color coding nhất quán trong data grid, và context menu actions trong list view thay vì buttons riêng biệt. Thực hiện P1-1 đến P1-4 trước sẽ cải thiện đáng kể trải nghiệm người dùng vận hành hàng ngày; P1-1 và P1-4 chỉ là việc frontend, P1-2 có thể bắt đầu bằng lưu bộ lọc phía trình duyệt rồi mới chuyển lên server, còn P1-3 nếu muốn lưu vị trí/mã hư hỏng có cấu trúc thì cần bổ sung data model — đây là lộ trình ít rủi ro nhất cho nhóm sinh viên trước khi bảo vệ.
