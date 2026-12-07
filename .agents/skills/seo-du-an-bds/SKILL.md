---
name: seo-du-an-bds
description: >-
  Quy trình chuẩn SEO End-to-End để tạo mới hoặc hoàn thiện hồ sơ trang tổng Dự án bất động sản (`du_an`)
  kèm bộ 8 bài post vệ tinh phân tích trên kenhbatdongsan.vn. Sử dụng khi người dùng yêu cầu viết trang tổng dự án mới,
  hoàn thiện hồ sơ dự án BĐS, tạo landing page dự án đang mở bán/thấp tầng/nghỉ dưỡng, hoặc lên bộ bài vệ tinh review & quy hoạch dự án.
---

# SEO Dự Án Bất Động Sản (`kenhbatdongsan.vn`)

## 1. Thu thập & kiểm chứng thông tin thực tế
- Kiểm tra dự án đã tồn tại trong DB (`post_type = 'du_an'`) hoặc qua REST API `wp-json/wp/v2/du_an` chưa.
- Dùng `search_web` và ảnh/tài liệu người dùng cung cấp để xác minh chính xác:
  - Tên thương mại & tên pháp lý, **Chủ đầu tư** (trùng hoặc bổ sung vào taxonomy `chu_dau_tu` và `KBDS_Developer_Profiles`).
  - Địa chỉ hành chính mới theo **mô hình 2 cấp (`Phường / Xã / Đặc khu – Tỉnh / Thành phố`)** do Việt Nam đã bỏ cấp Quận/Huyện; chỉ ghi chú ngắn *(khu vực ... trước đây)* nếu cần đối chiếu bản đồ/quy hoạch cũ. Quy mô (ha, số tòa, số căn), cơ cấu sản phẩm, bảng giá tham khảo, chính sách thanh toán, pháp lý và tiến độ thực tế.
  - Tuyệt đối không bịa đặt số liệu chưa kiểm chứng.

## 2. Quy tắc URL, Phân tầng Từ khóa SEO (Rank Math) & Taxonomy
- **Slug URL (`post_name`)**: Sạch, không gắn năm cố định (ví dụ `metropoli5-nam-an-khanh`, tránh `-2026` ở URL mới). Năm cập nhật đặt trong SEO Title và nội dung.
- **Từ khóa (`rank_math_focus_keyword`, `rank_math_title`, `rank_math_description`)**:
  - **Dự án đang triển khai / mở bán mới (Cao tầng – KHÔNG trộn từ "chuyển nhượng"):**
    Tập trung: `dự án [Tên]`, `chung cư [Tên]`, `bảng giá [Tên]`.
  - **Dự án Thấp tầng / Khu đô thị hỗn hợp:**
    Bổ sung rõ: `shophouse [Tên]`, `liền kề [Tên]`, `biệt thự [Tên]`, `bảng giá [Tên]` (+ `chung cư [Tên]` nếu có tòa cao tầng).
  - **Dự án Đã bàn giao có thị trường chuyển nhượng:**
    Bổ sung thêm `bán căn hộ chung cư [Tên]`, `chuyển nhượng [Tên]` để phân biệt với dự án sơ cấp CĐT.
- **Gắn đủ 4 Taxonomy bắt buộc**:
  1. `chu_dau_tu` (không để trống; cập nhật hồ sơ CĐT trong `class-kbds-developer-profiles.php` nếu là CĐT mới).
  2. `khu_vuc_bds` (gắn Tỉnh/Thành phố cha như `ha-noi`, `tp-hcm` + khu vực con / phường tương ứng nếu có trên hệ thống; tuyệt đối không viết địa chỉ chính theo kiểu `Quận/Huyện` cũ).
  3. `loai_hinh_bds` (`can-ho-chung-cu`, `khu-do-thi-biet-thu`, `nha-pho-shophouse`, v.v.).
  4. `trang_thai_du_an` (`dang-mo-ban`, `sap-mo-ban`, `da-ban-giao`).
- **Meta bắt buộc (`_kbds_*`)**: `_kbds_project_code`, `_kbds_price_from`, `_kbds_price_min_num` (triệu/m² để lọc), `_kbds_address`, `_kbds_total_area`, `_kbds_scale`, `_kbds_legal_status`, `_kbds_handover_time`, `_kbds_bank_support`, `_kbds_review_score`, `_kbds_pros_cons`.

## 3. Cấu trúc Landing Page Chuẩn CRO & Schema (`du_an`)
- Bắt buộc đặt thanh neo `.kbds-project-subnav` trên đầu nội dung để `single-du_an.php` tự bật chế độ tràn viền (no-sidebar).
- **Đúng 1 thẻ `<h1>`**, phân tầng `<h2>` → `<h3>` mạch lạc gồm 7 phần:
  1. Hero Banner + 4 KPI nổi bật + Bảng thông số quy hoạch tổng quan.
  2. Phân tích Vị trí & Kết nối hạ tầng (khoảng cách km / phút di chuyển thực tế).
  3. Hệ sinh thái Tiện ích nội – ngoại khu.
  4. Mặt bằng tổng thể, phân khu & Layout sản phẩm.
  5. Bảng giá tham khảo & Chính sách bán hàng mới nhất.
  6. Tiến độ thi công thực tế & Đánh giá Ưu / Nhược điểm khách quan.
  7. Mục **Hỏi Đáp (`#hoi-dap`)**: viết dưới dạng `<details><summary>Câu hỏi?</summary><p>Trả lời</p></details>` hoặc `<h3>Câu hỏi?</h3><p>Trả lời</p>` để `KBDS_SEO_Enhancer::extract_project_faqs()` tự xuất **`FAQPage` JSON-LD** khớp 100% với nội dung hiển thị + Form `[kbds_lead_form type="cao_tang|thap_tang|general" project="..."]`.
- *(Không tự chèn thủ công Box E-E-A-T, Dự án cùng khu vực hay Tin tức dự án vì `single-du_an.php` đã tự động render ở cuối trang kèm `Residence + BreadcrumbList + FAQPage` Schema và `dateModified`).*

## 4. Chuẩn Hình Ảnh WebP & Không Lỗi URL
- Chuyển mọi ảnh (ảnh thật người dùng gửi hoặc ảnh phối cảnh từ `image-generator` không chữ/watermark) sang **`.webp`** chất lượng 84–88 trong `wp-content/uploads/YYYY/MM/`.
- Đặt tên file chứa từ khóa dự án, điền đủ thẻ `alt`, gắn `_thumbnail_id` WebP, và upload lên Live Media Library (`/wp-json/wp/v2/media`).
- Dùng URL canonical `https://kenhbatdongsan.vn/...` (không để lọt URL `http://localhost`).

## 5. Bộ 8 Bài Post Vệ Tinh Phân Tích Dự Án (`post`) & Chống Ăn Thịt Từ Khóa
- **Số lượng tiêu chuẩn:** Mỗi khi xây dựng hoặc hoàn thiện 1 trang dự án (`du_an`), hoàn thiện đồng bộ thêm **8 bài post vệ tinh** (`post_type = 'post'`) phủ đủ các góc tìm kiếm:
  1. Vị trí & Kết nối hạ tầng / Quy hoạch quanh dự án (`quy-hoach-ha-tang`).
  2. Mặt bằng tổng thể & Layout thiết kế sản phẩm (`review-du-an`).
  3. Bảng giá tham khảo & Chính sách thanh toán / Hỗ trợ lãi suất (`review-du-an` / `thi-truong-tai-chinh`).
  4. Pháp lý dự án & Tiến độ thi công thực tế (`cam-nang-phap-ly` / `review-du-an`).
  5. Hệ thống tiện ích nội – ngoại khu & Môi trường sống (`review-du-an`).
  6. Phân tích tiềm năng đầu tư, tăng giá & bài toán dòng tiền (`thi-truong-tai-chinh`).
  7. So sánh khách quan với 1–2 dự án lân cận cùng phân khúc (`review-du-an`).
  8. Đánh giá tổng hợp Ưu – Nhược điểm & Đối tượng khách hàng phù hợp (`review-du-an`).
- Không đặt slug kiểu `/tong-quan-.../` hoặc gắn `-2026` cố định ở URL bài mới.
- Có thể xuất bản trước 3–4 bài và hẹn lịch (`future`) các bài còn lại trong 2–3 ngày để nhịp xuất bản tự nhiên.
- Mỗi bài viết **bắt buộc có 1–2 internal link** trỏ về `/du-an/<slug>/` của dự án mẹ và gắn `[kbds_quick_lead_card]` / `[kbds_lead_form]`.

## 6. Đồng bộ & Kiểm Chứng Bắt Buộc Sau Khi Xuất Bản
1. Cập nhật cả **Localhost** lẫn **Live** qua REST API (`wp/v2/du_an`, `wp/v2/posts`).
2. Làm mới snapshot `wp-content/plugins/kenhbds-data-manager/data/kenhbds-content-latest.json` và chạy `php tools/submit-indexnow.php`.
3. Kiểm tra trực tiếp URL Live đạt:
   - `HTTP 200`, đúng `1` thẻ `<h1>`, hiển thị `.kbds-eeat-card` & `.kbds-project-card` dự án cùng khu vực.
   - JSON-LD có đủ `Residence` + `BreadcrumbList` + `FAQPage` + `dateModified`.
   - Có `og:image`, toàn bộ ảnh nội dung là `.webp` tải `HTTP 200`, `0` link `localhost`.
