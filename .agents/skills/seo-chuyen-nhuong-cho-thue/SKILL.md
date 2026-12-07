---
name: seo-chuyen-nhuong-cho-thue
description: >-
  Quy trình chuẩn SEO chuyên sâu cho mảng Chuyển nhượng và Cho thuê căn hộ/BĐS trên kenhbatdongsan.vn:
  dựng Hub [kbds_rental_hub], đăng giỏ hàng bat_dong_san, ánh xạ chuẩn _kbds_parent_project_id giữa Local và Live,
  và triển khai cụm 5–8 bài post vệ tinh kéo traffic chuyển đổi. Sử dụng khi người dùng yêu cầu viết bài/trang chuyển nhượng,
  cho thuê, quỹ căn, cắt lỗ, ký gửi hoặc lập kế hoạch bài vệ tinh chuyển nhượng/cho thuê cho một dự án hay khu vực.
---

# SEO Dự Án Chuyển Nhượng & Cho Thuê (`kenhbatdongsan.vn`)

## 1. Kiến trúc Phễu 3 Tầng (Chuyển nhượng / Cho thuê)
1. **Tầng 1 — Trang Hub Tổng Hợp (`post_type = 'page'`)**:
   - Tách riêng 2 trang Hub nếu dự án có cả hai nhu cầu (dùng shortcode `[kbds_rental_hub]`):
     - Hub Chuyển nhượng (`/chuyen-nhuong-<ten-du-an>/`): `[kbds_rental_hub tx_slug="chuyen-nhuong" view="grid" keyword="<tên dự án>" title="..." breadcrumb_current="..."]`
     - Hub Cho thuê (`/cho-thue-<ten-du-an>/`): `[kbds_rental_hub tx_slug="cho-thue" keyword="<tên dự án>" title="..." breadcrumb_current="..."]`
   - Kèm phần giới thiệu bảng giá tóm tắt theo loại căn (`1PN`, `2PN`, `3PN`), tiện ích, biểu mẫu nhận quỹ căn và liên kết sang các bài vệ tinh.
2. **Tầng 2 — Giỏ Hàng Chi Tiết (`post_type = 'bat_dong_san'`)**:
   - Tạo mỗi nhóm diện tích/loại căn (1PN, 2PN, 2PN+1, 3PN, căn góc) một tin xác thực với đủ meta:
     `_kbds_listing_code`, `_kbds_listing_price`, `_kbds_price_billion`, `_kbds_area_m2`, `_kbds_bedrooms`, `_kbds_bathrooms`, `_kbds_direction`, `_kbds_listing_legal`, `_kbds_is_verified = '1'`, `_kbds_parent_project_id`.
3. **Tầng 3 — Cụm 5–8 Bài Post Vệ Tinh (`post_type = 'post'`)**:
   - Mỗi khi xây dựng 1 trang chuyển nhượng (hoặc cho thuê), viết đồng bộ **5–8 bài post vệ tinh** gắn chuyên mục `chuyen-nhuong-cho-thue` (+ chuyên mục phụ như `cam-nang-phap-ly`, `review-du-an`).
   - Bao phủ các góc tìm kiếm chuyển đổi cao: *Bảng giá chuyển nhượng/thuê chi tiết 1PN–3PN, Review ở thực & phí dịch vụ, So sánh đồ cơ bản vs full nội thất, So sánh dự án lân cận cùng tầm giá, Mặt bằng & chọn mã căn/trục đẹp, Thủ tục sang tên HĐMB/sổ hồng & thuế phí, Thuê cho chuyên gia/xuất VAT, Checklist nhận nhà & hợp đồng đặt cọc*.

## 2. Quy tắc Từ Khóa SEO Phân Biệt (Không Giẫm Chân Dự Án Sơ Cấp)
- **Mảng Chuyển nhượng (Hub + Giỏ hàng)**:
  - Tập trung bộ từ khóa giao dịch thứ cấp: **`chuyển nhượng [Tên]`**, **`bán căn hộ chung cư [Tên]`**, **`bán căn hộ [Tên]`** để phân biệt rõ ràng với trang dự án mở bán mới của CĐT.
- **Mảng Cho thuê (Hub + Giỏ hàng)**:
  - Tập trung: **`cho thuê chung cư [Tên]`**, **`cho thuê căn hộ [Tên]`**, **`thuê căn hộ [1PN/2PN/3PN] [Tên]`**, gắn khoảng giá thực tế (triệu/tháng) vào SEO Title & Meta Description.
- **URL bài viết mới**: Không đóng khung `-2026` vào URL slug (chỉ cập nhật năm trong Title/Description/H1).

## 3. Quy tắc Bắt Buộc Về Khu Vực (Hành Chính 2 Cấp) & Ánh Xạ `_kbds_parent_project_id`
- **Địa chỉ trong bài viết & Schema**: Viết chuẩn hành chính 2 cấp **Phường/Xã – Tỉnh/Thành phố** (không dùng cấp Quận/Huyện đã bãi bỏ; có thể mở ngoặc ghi ngắn *(khu vực ... trước đây)* nếu khách còn quen tìm từ khóa cũ).
- **Tích đủ `khu_vuc_bds` cha & khu vực con hiện có trên hệ thống**:
  - Gắn Tỉnh/Thành phố (`ha-noi`, `tp-hcm`...) và khu vực con tương ứng để bộ lọc `[kbds_rental_hub]` và `/khu-vuc/.../` lọc ra đúng toàn bộ quỹ căn.
- **Gắn đúng `loai_giao_dich`** (`chuyen-nhuong` hoặc `cho-thue`) và `loai_hinh_bds`.
- **Ánh xạ ID dự án cha khi sync lên Live (CỰC KỲ QUAN TRỌNG)**:
  - Tuyệt đối **không** copy trực tiếp ID `_kbds_parent_project_id` của Localhost sang Live (vì ID auto-increment giữa 2 DB khác nhau sẽ làm thẻ giỏ hàng hiển thị nhầm tiêu đề bài blog khác).
  - Luôn tra cứu ID thật trên Live bằng `GET /wp-json/wp/v2/du_an?slug=<slug-du-an>` trước khi cập nhật `_kbds_parent_project_id` cho `bat_dong_san` trên Live (hoặc dùng `tools/sync-all.php` đã tích hợp sẵn map theo slug).

## 4. Liên Kết Nội Bộ Hai Chiều & Ảnh Thực Tế WebP
- **Anchor link từ bài vệ tinh & giỏ hàng**:
  - Link chính đầu tiên & nút CTA trỏ về **trang Hub Chuyển nhượng / Cho thuê** tương ứng.
  - Nếu dự án đã có trang tổng `/du-an/<slug>/`, chèn thêm 1 link ngữ cảnh phụ về `/du-an/<slug>/` để kết nối toàn bộ cụm mà không làm mất lực SEO của Hub. Nếu dự án chưa có `/du-an/.../` riêng, chỉ trỏ về Hub và trang Khu vực.
- **Ảnh thực tế & WebP**: Nén ảnh người dùng gửi sang `.webp` trong `wp-content/uploads/YYYY/MM/` giữ tỷ lệ gốc sắc nét, điền đủ `alt` mô tả căn hộ/dự án, gắn `_thumbnail_id` WebP cho mọi Hub, Listing và Satellite Post.
- **Lịch đăng bài vệ tinh**: Với chuỗi **5–8 bài vệ tinh**, xuất bản trước 2–3 bài cốt lõi và hẹn giờ (`future`) các bài còn lại rải đều 2–3 ngày (cách nhau vài giờ/bài) thay vì đăng dồn toàn bộ trong một thời điểm.

## 5. Đồng Bộ & Kiểm Chứng Sau Xuất Bản
1. Đồng bộ Hub (`wp/v2/pages`), Giỏ hàng (`wp/v2/bat_dong_san`), Bài vệ tinh (`wp/v2/posts`), làm mới `kenhbds-content-latest.json` và chạy `php tools/submit-indexnow.php`.
2. Kiểm tra trực tiếp trên `kenhbatdongsan.vn`:
   - Mọi Hub, Listing và bài vệ tinh đã đăng trả về `HTTP 200`, `og:image=YES`, Schema `RealEstateListing + BreadcrumbList` trên `bat_dong_san`.
   - Kiểm tra trang chủ & Hub `[kbds_rental_hub]`: thẻ giỏ hàng hiển thị **đúng tên dự án cha** (không lệch ID), giá thuê/bán hiển thị đầy đủ không bị cắt từ, lọc khu vực hoạt động chính xác, `0` link `localhost`.
