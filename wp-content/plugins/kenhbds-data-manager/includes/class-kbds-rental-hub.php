<?php
/**
 * Rental Hub & Filterable Listing Directory ([kbds_rental_hub])
 * Giao diện Trang Tổng Cho Thuê chuẩn sàn BĐS (Thanh tìm kiếm, Bộ lọc nhanh, Thẻ đa ảnh, Sidebar lọc, Bảng giá SEO)
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class KBDS_Rental_Hub {

	public static function init() {
		add_shortcode( 'kbds_rental_hub', array( __CLASS__, 'render_rental_hub' ) );
	}

	/**
	 * Trích xuất tối đa 4 URL ảnh từ thumbnail và nội dung bài viết
	 */
	private static function extract_listing_images( $post ) {
		$images = array();

		$thumb = get_the_post_thumbnail_url( $post->ID, 'large' );
		if ( $thumb ) {
			$images[] = $thumb;
		}

		if ( ! empty( $post->post_content ) && preg_match_all( '/<img[^>]+src=["\']([^"\']+)["\']/i', $post->post_content, $matches ) ) {
			foreach ( $matches[1] as $src ) {
				if ( $src && ! in_array( $src, $images, true ) ) {
					$images[] = $src;
				}
			}
		}

		return $images;
	}

	/**
	 * Tách số giá thuê (triệu/tháng) hoặc giá chuyển nhượng (tỷ VNĐ)
	 */
	private static function parse_price_value( $price_str, $is_resale = false ) {
		$clean = mb_strtolower( trim( (string) $price_str ), 'UTF-8' );
		if ( empty( $clean ) || false !== strpos( $clean, 'thỏa thuận' ) || false !== strpos( $clean, 'liên hệ' ) ) {
			return 0.0;
		}
		if ( preg_match( '/([0-9]+(?:[\.,][0-9]+)?)/', $clean, $m ) ) {
			$num = (float) str_replace( ',', '.', $m[1] );
			if ( $is_resale ) {
				return ( false !== strpos( $clean, 'tỷ' ) ) ? $num : round( $num / 1000, 3 );
			}
			if ( false !== strpos( $clean, 'tỷ' ) ) {
				return $num * 1000;
			}
			return $num;
		}
		return 0.0;
	}

	/**
	 * Chuẩn hóa hướng ban công & nhóm phong thủy (Đông / Tây Tứ Trạch) để lọc nhanh
	 */
	private static function parse_direction_tokens( $dir_str, $title_str = '' ) {
		$raw    = mb_strtolower( trim( (string) $dir_str . ' ' . (string) $title_str ), 'UTF-8' );
		$tokens = array();

		$map = array(
			'dong-nam'  => array( 'đông nam' ),
			'dong-bac'  => array( 'đông bắc' ),
			'tay-bac'   => array( 'tây bắc' ),
			'tay-nam'   => array( 'tây nam' ),
			'huong-nam' => array( 'hướng nam', 'ban công nam' ),
			'huong-bac' => array( 'hướng bắc' ),
			'huong-dong'=> array( 'hướng đông' ),
			'huong-tay' => array( 'hướng tây' ),
		);
		foreach ( $map as $slug => $needles ) {
			foreach ( $needles as $needle ) {
				if ( false !== mb_strpos( $raw, $needle, 0, 'UTF-8' ) ) {
					$tokens[] = $slug;
					break;
				}
			}
		}

		// Nhóm Đông Tứ Trạch (Đông, Đông Nam, Nam, Bắc) & Tây Tứ Trạch (Tây, Tây Bắc, Tây Nam, Đông Bắc)
		$is_dong = false !== mb_strpos( $raw, 'đông tứ trạch', 0, 'UTF-8' )
			|| in_array( 'dong-nam', $tokens, true )
			|| in_array( 'huong-nam', $tokens, true )
			|| in_array( 'huong-bac', $tokens, true )
			|| in_array( 'huong-dong', $tokens, true );
		$is_tay  = false !== mb_strpos( $raw, 'tây tứ trạch', 0, 'UTF-8' )
			|| in_array( 'tay-bac', $tokens, true )
			|| in_array( 'tay-nam', $tokens, true )
			|| in_array( 'dong-bac', $tokens, true )
			|| in_array( 'huong-tay', $tokens, true );

		if ( $is_dong ) {
			$tokens[] = 'dong-tu-trach';
		}
		if ( $is_tay ) {
			$tokens[] = 'tay-tu-trach';
		}

		return implode( ' ', array_unique( $tokens ) );
	}

	/**
	 * Tách số diện tích m2
	 */
	private static function parse_area_m2( $area_str ) {
		if ( preg_match( '/([0-9]+(?:[\.,][0-9]+)?)/', (string) $area_str, $m ) ) {
			return (float) str_replace( ',', '.', $m[1] );
		}
		return 0.0;
	}

	/**
	 * Tách số phòng ngủ đầu tiên
	 */
	private static function parse_bedrooms( $bed_str ) {
		if ( preg_match( '/([0-9]+)/', (string) $bed_str, $m ) ) {
			return (int) $m[1];
		}
		return 0;
	}

	/**
	 * Shortcode [kbds_rental_hub] — hỗ trợ cả Cho thuê (tx_slug="cho-thue") và Chuyển nhượng (tx_slug="chuyen-nhuong")
	 */
	public static function render_rental_hub( $atts ) {
		$atts = shortcode_atts( array(
			'title'              => 'Cho Thuê Căn Hộ Chung Cư Hà Nội Mới Nhất 2026',
			'breadcrumb_current' => 'Hà Nội',
			'khu_vuc'            => '',
			'khu_vuc_keyword'    => '',
			'subtitle'           => 'Danh sách quỹ căn hộ cho thuê chính chủ, cam kết hình ảnh thật 100% và giá thuê minh bạch.',
			'tx_slug'            => 'cho-thue',
			'view'               => 'list',
		), $atts );

		$is_resale = ( 'chuyen-nhuong' === $atts['tx_slug'] );
		$is_grid   = ( 'grid' === $atts['view'] );

		$query_args = array(
			'post_type'      => 'bat_dong_san',
			'post_status'    => 'publish',
			'posts_per_page' => 50,
			'orderby'        => 'date',
			'order'          => 'DESC',
		);

		if ( ! empty( $atts['tx_slug'] ) ) {
			$query_args['tax_query'] = array(
				array(
					'taxonomy' => 'loai_giao_dich',
					'field'    => 'slug',
					'terms'    => sanitize_text_field( $atts['tx_slug'] ),
				),
			);
		}

		$raw_posts = get_posts( $query_args );
		$listings  = array();

		$kv_slug      = trim( (string) $atts['khu_vuc'] );
		$kv_keyword   = mb_strtolower( trim( (string) $atts['khu_vuc_keyword'] ), 'UTF-8' );
		$area_options = array();

		foreach ( $raw_posts as $item ) {
			$lid        = $item->ID;
			$address    = get_post_meta( $lid, '_kbds_address', true );
			$term_objs  = wp_get_post_terms( $lid, 'khu_vuc_bds' );
			$terms      = array();
			if ( is_array( $term_objs ) && ! is_wp_error( $term_objs ) ) {
				foreach ( $term_objs as $tobj ) {
					$terms[] = $tobj->slug;
				}
			}
			$haystack   = mb_strtolower( $item->post_title . ' ' . $address . ' ' . wp_strip_all_tags( $item->post_content ), 'UTF-8' );

			if ( $kv_slug || $kv_keyword ) {
				$matched_tax = $kv_slug && in_array( $kv_slug, $terms, true );
				$matched_kw  = $kv_keyword && false !== mb_strpos( $haystack, $kv_keyword, 0, 'UTF-8' );
				if ( ! $matched_tax && ! $matched_kw ) {
					continue;
				}
			}

			if ( is_array( $term_objs ) && ! is_wp_error( $term_objs ) ) {
				foreach ( $term_objs as $tobj ) {
					if ( ! isset( $area_options[ $tobj->slug ] ) ) {
						$area_options[ $tobj->slug ] = $tobj->name;
					}
				}
			}

			$price_raw  = get_post_meta( $lid, '_kbds_listing_price', true ) ?: get_post_meta( $lid, '_kbds_price', true );
			$area_raw   = get_post_meta( $lid, '_kbds_area_m2', true ) ?: get_post_meta( $lid, '_kbds_area', true );
			$beds_raw   = get_post_meta( $lid, '_kbds_bedrooms', true );
			$baths_raw  = get_post_meta( $lid, '_kbds_bathrooms', true );
			$dir_raw    = get_post_meta( $lid, '_kbds_direction', true );
			$verified   = get_post_meta( $lid, '_kbds_is_verified', true );
			$images     = self::extract_listing_images( $item );
			$price_num  = self::parse_price_value( $price_raw, $is_resale );
			$area_num   = self::parse_area_m2( $area_raw );
			$beds_num   = self::parse_bedrooms( $beds_raw );
			$dir_tokens = self::parse_direction_tokens( $dir_raw, $item->post_title );

			$is_full_furn = ( false !== mb_strpos( $haystack, 'full nội thất', 0, 'UTF-8' ) )
				|| ( false !== mb_strpos( $haystack, 'full đồ', 0, 'UTF-8' ) )
				|| ( false !== mb_strpos( $haystack, 'nội thất cao cấp', 0, 'UTF-8' ) );
			$furn_type  = $is_full_furn ? 'full' : 'basic';
			$furn_label = $is_full_furn ? 'Full nội thất' : 'Nội thất CĐT / Cơ bản';

			$clean_text = trim( preg_replace( '/\s+/', ' ', wp_strip_all_tags( $item->post_content ) ) );
			$clean_text = preg_replace( '/^✨\s*Hàng Hiếm Cho Thuê\s*2026\s*/iu', '', $clean_text );
			$snippet    = wp_trim_words( $clean_text, 34, '...' );

			$listings[] = array(
				'id'         => $lid,
				'title'      => $item->post_title,
				'url'        => get_permalink( $lid ),
				'price_raw'  => $price_raw ?: 'Thỏa thuận',
				'price_num'  => $price_num,
				'area_raw'   => $area_raw ? ( false !== strpos( $area_raw, 'm' ) ? $area_raw : $area_raw . ' m²' ) : 'Đang cập nhật',
				'area_num'   => $area_num,
				'beds_raw'   => $beds_raw ?: '2',
				'beds_num'   => $beds_num ?: 2,
				'baths_raw'  => $baths_raw ?: '2',
				'dir_raw'    => $dir_raw ?: '',
				'dir_tokens' => $dir_tokens,
				'area_slugs' => implode( ' ', $terms ),
				'address'    => $address ?: 'Hà Nội',
				'verified'   => '1' === (string) $verified,
				'furn_type'  => $furn_type,
				'furn_label' => $furn_label,
				'images'     => $images,
				'snippet'    => $snippet,
				'search_idx' => mb_strtolower( $item->post_title . ' ' . $address . ' ' . $price_raw . ' ' . $dir_raw . ' ' . $furn_label, 'UTF-8' ),
			);
		}

		$total_count = count( $listings );
		$uid         = 'kbds_rh_' . wp_rand( 1000, 9999 );
		$price_opts  = $is_resale ? array(
			'all'    => '💰 Khoảng giá: Tất cả',
			'under5' => 'Dưới 5 tỷ',
			'5to7'   => '5 – 7 tỷ',
			'7to9'   => '7 – 9 tỷ',
			'over9'  => 'Trên 9 tỷ',
		) : array(
			'all'     => '💰 Khoảng giá: Tất cả',
			'under8'  => 'Dưới 8 triệu/tháng',
			'8to12'   => '8 – 12 triệu/tháng',
			'12to18'  => '12 – 18 triệu/tháng',
			'18to30'  => '18 – 30 triệu/tháng',
			'over30'  => 'Trên 30 triệu/tháng',
		);

		ob_start();
		?>
		<div class="kbds-rh-wrapper" id="<?php echo esc_attr( $uid ); ?>" data-resale="<?php echo $is_resale ? '1' : '0'; ?>">
			<!-- KHỐI 1: THANH TÌM KIẾM & BỘ LỌC ĐẦU TRANG -->
			<div class="kbds-rh-topbar">
				<div class="kbds-container">
					<div class="kbds-rh-search-row">
						<div class="kbds-rh-search-input-wrap">
							<span class="kbds-rh-search-icon">🔍</span>
							<input type="text" class="kbds-rh-input-kw" placeholder="<?php echo esc_attr( $is_resale ? 'Tìm mã căn, tòa HH-01/HH-02, hướng ban công, số phòng ngủ...' : 'Tìm theo tên chung cư, đường phố (VD: HUD3 Nguyễn Đức Cảnh, Đền Lừ...)' ); ?>" />
						</div>
						<button type="button" class="kbds-rh-btn-search">Tìm kiếm</button>
					</div>

					<div class="kbds-rh-filter-pills">
						<label class="kbds-rh-pill-toggle">
							<input type="checkbox" class="kbds-rh-filter-verified" checked />
							<span class="kbds-rh-pill-badge">✔ Tin xác thực chính chủ</span>
						</label>

						<?php
						$show_area_filter = ( '' === $kv_slug && '' === $kv_keyword && count( $area_options ) > 1 );
						if ( $show_area_filter ) :
							asort( $area_options );
							?>
							<select class="kbds-rh-select kbds-rh-filter-loc" aria-label="Khu vực">
								<option value="all">📍 Khu vực: Tất cả</option>
								<?php foreach ( $area_options as $a_slug => $a_name ) : ?>
									<option value="<?php echo esc_attr( $a_slug ); ?>"><?php echo esc_html( $a_name ); ?></option>
								<?php endforeach; ?>
							</select>
						<?php endif; ?>

						<select class="kbds-rh-select kbds-rh-filter-price" aria-label="Khoảng giá">
							<?php foreach ( $price_opts as $val => $lbl ) : ?>
								<option value="<?php echo esc_attr( $val ); ?>"><?php echo esc_html( $lbl ); ?></option>
							<?php endforeach; ?>
						</select>

						<select class="kbds-rh-select kbds-rh-filter-area" aria-label="Diện tích">
							<option value="all">📐 Diện tích: Tất cả</option>
							<option value="under50">Dưới 50 m²</option>
							<option value="50to80">50 – 80 m²</option>
							<option value="80to120">80 – 120 m²</option>
							<option value="over120">Trên 120 m²</option>
						</select>

						<select class="kbds-rh-select kbds-rh-filter-beds" aria-label="Số phòng ngủ">
							<option value="all">🛏️ Số phòng ngủ: Tất cả</option>
							<option value="1">1 Phòng ngủ / Studio</option>
							<option value="2">2 Phòng ngủ</option>
							<option value="3">3 Phòng ngủ trở lên</option>
						</select>

						<select class="kbds-rh-select kbds-rh-filter-dir" aria-label="Hướng ban công">
							<option value="all">🧭 Hướng ban công: Tất cả</option>
							<option value="dong-tu-trach">Đông Tứ Trạch (ĐN, Đ, N, B)</option>
							<option value="tay-tu-trach">Tây Tứ Trạch (TB, TN, ĐB, T)</option>
							<option value="dong-nam">Ban công Đông Nam</option>
							<option value="dong-bac">Ban công Đông Bắc</option>
							<option value="tay-bac">Ban công Tây Bắc</option>
							<option value="tay-nam">Ban công Tây Nam</option>
							<option value="huong-nam">Ban công hướng Nam</option>
						</select>

						<select class="kbds-rh-select kbds-rh-filter-furn" aria-label="Nội thất">
							<option value="all">🛋️ Nội thất: Tất cả</option>
							<option value="full">Full nội thất (ở ngay)</option>
							<option value="basic">Nội thất CĐT / Cơ bản</option>
						</select>

						<button type="button" class="kbds-rh-btn-reset">↺ Đặt lại</button>
					</div>
				</div>
			</div>

			<!-- KHỐI 2: TIÊU ĐỀ H1 + DANH SÁCH + SIDEBAR -->
			<div class="kbds-container kbds-rh-main-container">
				<nav class="kbds-rh-breadcrumb" aria-label="Breadcrumb">
					<a href="<?php echo esc_url( home_url( '/' ) ); ?>">Trang chủ</a>
					<span>/</span>
					<a href="<?php echo esc_url( home_url( $is_resale ? '/giao-dich/chuyen-nhuong/' : '/chuyen-nhuong-cho-thue/' ) ); ?>"><?php echo $is_resale ? 'Chuyển nhượng' : 'Cho thuê'; ?></a>
					<span>/</span>
					<strong><?php echo esc_html( $atts['breadcrumb_current'] ); ?></strong>
				</nav>

				<div class="kbds-rh-title-row">
					<div>
						<h1 class="kbds-rh-h1"><?php echo esc_html( $atts['title'] ); ?></h1>
						<p class="kbds-rh-count-line">
							Hiện có <strong class="kbds-rh-visible-count"><?php echo esc_html( $total_count ); ?></strong> <?php echo $is_resale ? 'căn hộ chuyển nhượng đã xác thực.' : 'căn hộ cho thuê đã xác thực.'; ?>
							<span class="kbds-rh-subtitle-inline"><?php echo esc_html( $atts['subtitle'] ); ?></span>
						</p>
					</div>
					<div class="kbds-rh-sort-wrap">
						<select class="kbds-rh-select kbds-rh-sort" aria-label="Sắp xếp">
							<option value="default">Sắp xếp: Mặc định</option>
							<option value="price-asc"><?php echo $is_resale ? 'Giá bán: Thấp → Cao' : 'Giá thuê: Thấp → Cao'; ?></option>
							<option value="price-desc"><?php echo $is_resale ? 'Giá bán: Cao → Thấp' : 'Giá thuê: Cao → Thấp'; ?></option>
							<option value="area-desc">Diện tích: Lớn → Nhỏ</option>
						</select>
					</div>
				</div>

				<div class="kbds-rh-body">
					<!-- CỘT TRÁI: DANH SÁCH THẺ CĂN HỘ -->
					<div class="kbds-rh-feed">
						<div class="kbds-rh-list<?php echo $is_grid ? ' is-grid-3' : ''; ?>">
							<?php foreach ( $listings as $row ) : ?>
								<?php
								$imgs      = $row['images'];
								$img_count = count( $imgs );
								$main_img  = $img_count > 0 ? $imgs[0] : '';
								$sub_imgs  = array_slice( $imgs, 1, 3 );
								?>
								<?php if ( $is_grid ) : ?>
									<article class="kbds-bds-card kbds-rh-card-item"
										data-price="<?php echo esc_attr( $row['price_num'] ); ?>"
										data-area="<?php echo esc_attr( $row['area_num'] ); ?>"
										data-beds="<?php echo esc_attr( $row['beds_num'] ); ?>"
										data-dir="<?php echo esc_attr( $row['dir_tokens'] ); ?>"
										data-areas="<?php echo esc_attr( $row['area_slugs'] ); ?>"
										data-furn="<?php echo esc_attr( $row['furn_type'] ); ?>"
										data-verified="<?php echo $row['verified'] ? '1' : '0'; ?>"
										data-search="<?php echo esc_attr( $row['search_idx'] ); ?>">
										<a href="<?php echo esc_url( $row['url'] ); ?>" class="kbds-bds-card-thumb">
											<?php if ( $main_img ) : ?>
												<img src="<?php echo esc_url( $main_img ); ?>" alt="<?php echo esc_attr( $row['title'] ); ?>" loading="lazy" />
											<?php endif; ?>
											<?php if ( $row['dir_raw'] ) : ?>
												<span class="kbds-bds-card-badge">🧭 <?php echo esc_html( $row['dir_raw'] ); ?></span>
											<?php endif; ?>
										</a>
										<div class="kbds-bds-card-body">
											<h2 class="kbds-bds-card-title">
												<a href="<?php echo esc_url( $row['url'] ); ?>"><?php echo esc_html( $row['title'] ); ?></a>
											</h2>
											<div class="kbds-bds-card-loc">📍 <?php echo esc_html( $row['address'] ); ?></div>
											<div class="kbds-bds-card-price">Giá: <strong><?php echo esc_html( $row['price_raw'] ); ?></strong></div>
											<div class="kbds-bds-card-specs">
												<span>🛏️ <?php echo esc_html( $row['beds_raw'] ); ?> ngủ</span>
												<span>🚿 <?php echo esc_html( $row['baths_raw'] ); ?> tắm</span>
												<span>📐 <?php echo esc_html( $row['area_raw'] ); ?></span>
											</div>
										</div>
									</article>
								<?php else : ?>
								<article class="kbds-rh-card kbds-rh-card-item"
									data-price="<?php echo esc_attr( $row['price_num'] ); ?>"
									data-area="<?php echo esc_attr( $row['area_num'] ); ?>"
									data-beds="<?php echo esc_attr( $row['beds_num'] ); ?>"
									data-dir="<?php echo esc_attr( $row['dir_tokens'] ); ?>"
									data-areas="<?php echo esc_attr( $row['area_slugs'] ); ?>"
									data-furn="<?php echo esc_attr( $row['furn_type'] ); ?>"
									data-verified="<?php echo $row['verified'] ? '1' : '0'; ?>"
									data-search="<?php echo esc_attr( $row['search_idx'] ); ?>">

									<!-- Cụm ảnh Collage giống sàn BĐS -->
									<?php
									$collage_cls = 'is-single';
									if ( $img_count >= 4 ) {
										$collage_cls = 'is-collage-4';
									} elseif ( 3 === $img_count ) {
										$collage_cls = 'is-collage-3';
									} elseif ( 2 === $img_count ) {
										$collage_cls = 'is-collage-2';
									}
									?>
									<a href="<?php echo esc_url( $row['url'] ); ?>" class="kbds-rh-media-grid <?php echo esc_attr( $collage_cls ); ?>">
										<?php if ( $main_img ) : ?>
											<div class="kbds-rh-media-main">
												<img src="<?php echo esc_url( $main_img ); ?>" alt="<?php echo esc_attr( $row['title'] ); ?>" loading="lazy" />
											</div>
										<?php endif; ?>

										<?php if ( ! empty( $sub_imgs ) ) : ?>
											<div class="kbds-rh-media-subs">
												<?php foreach ( $sub_imgs as $s_img ) : ?>
													<div class="kbds-rh-media-sub-item">
														<img src="<?php echo esc_url( $s_img ); ?>" alt="<?php echo esc_attr( $row['title'] ); ?>" loading="lazy" />
													</div>
												<?php endforeach; ?>
											</div>
										<?php endif; ?>

										<?php if ( $row['verified'] ) : ?>
											<span class="kbds-rh-badge-vip">✔ XÁC THỰC CHÍNH CHỦ</span>
										<?php endif; ?>

										<?php if ( $img_count > 0 ) : ?>
											<span class="kbds-rh-photo-count">📷 <?php echo esc_html( $img_count ); ?> ảnh thực tế</span>
										<?php endif; ?>
									</a>

									<!-- Nội dung thông số & mô tả -->
									<div class="kbds-rh-card-content">
										<h2 class="kbds-rh-card-title">
											<a href="<?php echo esc_url( $row['url'] ); ?>"><?php echo esc_html( $row['title'] ); ?></a>
										</h2>

										<div class="kbds-rh-specs-line">
											<span class="kbds-rh-spec-price"><?php echo esc_html( $row['price_raw'] ); ?></span>
											<span class="kbds-rh-dot">·</span>
											<span class="kbds-rh-spec-val"><?php echo esc_html( $row['area_raw'] ); ?></span>
											<span class="kbds-rh-dot">·</span>
											<span class="kbds-rh-spec-val">🛏️ <?php echo esc_html( $row['beds_raw'] ); ?> PN</span>
											<span class="kbds-rh-dot">·</span>
											<span class="kbds-rh-spec-val">🚿 <?php echo esc_html( $row['baths_raw'] ); ?> WC</span>
											<span class="kbds-rh-dot">·</span>
											<span class="kbds-rh-spec-furn"><?php echo esc_html( $row['furn_label'] ); ?></span>
											<span class="kbds-rh-dot">·</span>
											<span class="kbds-rh-spec-loc">📍 <?php echo esc_html( $row['address'] ); ?></span>
										</div>

										<p class="kbds-rh-card-desc"><?php echo esc_html( $row['snippet'] ); ?></p>

										<div class="kbds-rh-card-footer">
											<div class="kbds-rh-agent">
												<span class="kbds-rh-agent-avatar">K</span>
												<div>
													<strong>Ban Quản Lý Quỹ Căn – Kênh BĐS</strong>
													<small>Cập nhật hôm nay • Cam kết giá thật 100%</small>
												</div>
											</div>
											<div class="kbds-rh-actions">
												<a href="tel:0942655111" class="kbds-rh-btn-phone">📞 0942 655 111</a>
												<a href="https://zalo.me/0942655111" target="_blank" rel="noopener noreferrer" class="kbds-rh-btn-zalo">💬 Zalo</a>
												<a href="<?php echo esc_url( $row['url'] ); ?>" class="kbds-rh-btn-detail">Xem chi tiết →</a>
											</div>
										</div>
									</div>
								</article>
								<?php endif; ?>
							<?php endforeach; ?>
						</div>

						<!-- Trạng thái khi không có căn khớp bộ lọc -->
						<div class="kbds-rh-empty" style="display:none;">
							<div style="font-size:32px;margin-bottom:8px;">🏠</div>
							<h3>Chưa có căn hộ công khai khớp bộ lọc bạn vừa chọn</h3>
							<p>Một số căn hộ mới về hàng được chủ nhà gửi kín chưa kịp đăng lên web. Hãy gọi ngay Hotline <strong>0942 655 111</strong> hoặc gửi nhu cầu bên dưới để nhận bảng hàng chi tiết qua Zalo sau 3 phút!</p>
							<div style="display:flex;gap:12px;justify-content:center;flex-wrap:wrap;margin-top:16px;">
								<button type="button" class="kbds-rh-btn-reset kbds-rh-btn-reset-empty">↺ Xem lại tất cả căn hộ</button>
								<a href="tel:0942655111" class="kbds-rh-btn-phone">📞 Gọi ngay 0942 655 111</a>
							</div>
						</div>
					</div>

					<!-- CỘT PHẢI: SIDEBAR BỘ LỌC NHANH & FORM -->
					<aside class="kbds-rh-sidebar">
						<?php if ( ! empty( $show_area_filter ) ) : ?>
						<div class="kbds-rh-widget">
							<h3 class="kbds-rh-widget-title">Lọc theo khu vực</h3>
							<ul class="kbds-rh-filter-links" data-filter-group="loc">
								<li><a href="#" data-val="all" class="is-active">Tất cả khu vực</a></li>
								<?php foreach ( $area_options as $a_slug => $a_name ) : ?>
									<li><a href="#" data-val="<?php echo esc_attr( $a_slug ); ?>">📍 <?php echo esc_html( $a_name ); ?></a></li>
								<?php endforeach; ?>
							</ul>
						</div>
						<?php endif; ?>

						<div class="kbds-rh-widget">
							<h3 class="kbds-rh-widget-title">Lọc theo khoảng giá</h3>
							<ul class="kbds-rh-filter-links" data-filter-group="price">
								<?php foreach ( $price_opts as $val => $lbl ) : ?>
									<li><a href="#" data-val="<?php echo esc_attr( $val ); ?>"<?php echo 'all' === $val ? ' class="is-active"' : ''; ?>><?php echo esc_html( str_replace( '💰 Khoảng giá: Tất cả', 'Tất cả mức giá', $lbl ) ); ?></a></li>
								<?php endforeach; ?>
							</ul>
						</div>

						<div class="kbds-rh-widget">
							<h3 class="kbds-rh-widget-title">Lọc theo hướng ban công</h3>
							<ul class="kbds-rh-filter-links" data-filter-group="dir">
								<li><a href="#" data-val="all" class="is-active">Tất cả hướng</a></li>
								<li><a href="#" data-val="dong-tu-trach">Đông Tứ Trạch (ĐN, Đ, N, B)</a></li>
								<li><a href="#" data-val="tay-tu-trach">Tây Tứ Trạch (TB, TN, ĐB, T)</a></li>
								<li><a href="#" data-val="dong-nam">Ban công Đông Nam</a></li>
								<li><a href="#" data-val="dong-bac">Ban công Đông Bắc</a></li>
								<li><a href="#" data-val="tay-bac">Ban công Tây Bắc</a></li>
							</ul>
						</div>

						<div class="kbds-rh-widget">
							<h3 class="kbds-rh-widget-title">Lọc theo diện tích</h3>
							<ul class="kbds-rh-filter-links" data-filter-group="area">
								<li><a href="#" data-val="all" class="is-active">Tất cả diện tích</a></li>
								<li><a href="#" data-val="under50">Dưới 50 m²</a></li>
								<li><a href="#" data-val="50to80">50 – 80 m²</a></li>
								<li><a href="#" data-val="80to120">80 – 120 m²</a></li>
								<li><a href="#" data-val="over120">Trên 120 m²</a></li>
							</ul>
						</div>

						<div class="kbds-rh-widget">
							<h3 class="kbds-rh-widget-title">Lọc theo số phòng ngủ</h3>
							<ul class="kbds-rh-filter-links" data-filter-group="beds">
								<li><a href="#" data-val="all" class="is-active">Tất cả loại căn</a></li>
								<li><a href="#" data-val="1">1 Phòng ngủ / Studio</a></li>
								<li><a href="#" data-val="2">2 Phòng ngủ (Phổ biến)</a></li>
								<li><a href="#" data-val="3">3 Phòng ngủ trở lên</a></li>
							</ul>
						</div>

						<div class="kbds-rh-widget">
							<h3 class="kbds-rh-widget-title"><?php echo $is_resale ? 'Giỏ hàng chuyển nhượng nổi bật' : 'Khu vực cho thuê nổi bật'; ?></h3>
							<ul class="kbds-rh-area-links">
								<?php if ( $is_resale ) : ?>
									<li><a href="<?php echo esc_url( home_url( '/chuyen-nhuong-hanoi-seasons-garden-masterise-nguyen-trai/' ) ); ?>">📍 Masterise Nguyễn Trãi – Thanh Xuân</a></li>
									<li><a href="<?php echo esc_url( home_url( '/chuyen-nhuong-chung-cu-keepler-tower-mo-lao/' ) ); ?>">📍 Keepler Tower Mỗ Lao – Hà Đông</a></li>
									<li><a href="<?php echo esc_url( home_url( '/chuyen-nhuong-can-ho-grand-sunlake-van-quan/' ) ); ?>">📍 Grand Sunlake Văn Quán – Hà Đông</a></li>
									<li><a href="<?php echo esc_url( home_url( '/du-an/vinhomes-grand-park/' ) ); ?>">📍 Vinhomes Grand Park TP. Thủ Đức</a></li>
									<li><a href="<?php echo esc_url( home_url( '/giao-dich/chuyen-nhuong/' ) ); ?>">📍 Tất cả căn hộ đang chuyển nhượng</a></li>
								<?php else : ?>
									<li><a href="<?php echo esc_url( home_url( '/cho-thue-hanoi-seasons-garden-masterise-nguyen-trai/' ) ); ?>">📍 Masterise Nguyễn Trãi – Thanh Xuân</a></li>
									<li><a href="<?php echo esc_url( home_url( '/cho-thue-chung-cu-grand-sunlake-van-quan/' ) ); ?>">📍 Grand Sunlake Văn Quán – Hà Đông</a></li>
									<li><a href="<?php echo esc_url( home_url( '/cho-thue-can-ho-chung-cu-vinhomes-smart-city-nam-tu-liem/' ) ); ?>">📍 Vinhomes Smart City Nam Từ Liêm</a></li>
									<li><a href="<?php echo esc_url( home_url( '/cho-thue-can-ho-chung-cu-quan-hoang-mai/' ) ); ?>">📍 Chung cư cho thuê Quận Hoàng Mai</a></li>
									<li><a href="<?php echo esc_url( home_url( '/mua-ban/can-ho-chuyen-nhuong-cho-thue-d-el-dorado-tay-ho/' ) ); ?>">📍 Căn hộ cho thuê Quận Tây Hồ</a></li>
									<li><a href="<?php echo esc_url( home_url( '/giao-dich/cho-thue/' ) ); ?>">📍 Tất cả căn hộ đang cho thuê</a></li>
								<?php endif; ?>
							</ul>
						</div>

						<div class="kbds-rh-sidebar-crm">
							<?php
							echo do_shortcode( sprintf(
								'[kbds_quick_lead_card type="cao_tang" project="%s" title="TÌM CĂN HỘ THEO NGÂN SÁCH" subtitle="Nhận ngay danh sách quỹ căn mới nhất kèm mặt bằng &amp; ảnh thật qua Zalo"]',
								esc_attr( $atts['title'] )
							) );
							?>
						</div>
					</aside>
				</div>
			</div>
		</div>

		<script>
		(function(){
			var root = document.getElementById('<?php echo esc_js( $uid ); ?>');
			if (!root) return;

			var kwInput    = root.querySelector('.kbds-rh-input-kw');
			var btnSearch  = root.querySelector('.kbds-rh-btn-search');
			var selLoc     = root.querySelector('.kbds-rh-filter-loc');
			var selPrice   = root.querySelector('.kbds-rh-filter-price');
			var selArea    = root.querySelector('.kbds-rh-filter-area');
			var selBeds    = root.querySelector('.kbds-rh-filter-beds');
			var selDir     = root.querySelector('.kbds-rh-filter-dir');
			var selFurn    = root.querySelector('.kbds-rh-filter-furn');
			var chkVerify  = root.querySelector('.kbds-rh-filter-verified');
			var selSort    = root.querySelector('.kbds-rh-sort');
			var resetBtns  = root.querySelectorAll('.kbds-rh-btn-reset');
			var listWrap   = root.querySelector('.kbds-rh-list');
			var emptyBox   = root.querySelector('.kbds-rh-empty');
			var countEl    = root.querySelector('.kbds-rh-visible-count');
			var sideGroups = root.querySelectorAll('.kbds-rh-filter-links');

			var priceBounds = {
				under8: [0.001, 7.999], '8to12': [8, 12], '12to18': [12.001, 18], '18to30': [18.001, 30], over30: [30.001, 99999],
				under5: [0.001, 4.999], '5to7': [5, 7], '7to9': [7.001, 9], over9: [9.001, 99999]
			};
			var areaBounds = {
				under50: [0.001, 49.999], '50to80': [50, 80], '80to120': [80.001, 120], over120: [120.001, 99999]
			};

			function matchRange(val, range, type) {
				if (range === 'all') return true;
				if (type === 'price' && priceBounds[range]) {
					return val >= priceBounds[range][0] && val <= priceBounds[range][1];
				}
				if (type === 'area' && areaBounds[range]) {
					return val >= areaBounds[range][0] && val <= areaBounds[range][1];
				}
				if (type === 'beds') {
					if (range === '1') return val <= 1;
					if (range === '2') return val === 2;
					if (range === '3') return val >= 3;
				}
				return true;
			}

			function syncSidebarLinks() {
				var map = {
					loc:   selLoc ? selLoc.value : 'all',
					price: selPrice.value,
					area:  selArea.value,
					beds:  selBeds.value,
					dir:   selDir ? selDir.value : 'all'
				};
				sideGroups.forEach(function(ul) {
					var grp = ul.getAttribute('data-filter-group');
					var activeVal = map[grp] || 'all';
					ul.querySelectorAll('a').forEach(function(a) {
						a.classList.toggle('is-active', a.getAttribute('data-val') === activeVal);
					});
				});
			}

			function applyFilters() {
				var kw       = (kwInput.value || '').trim().toLowerCase();
				var locVal   = selLoc ? selLoc.value : 'all';
				var priceRng = selPrice.value;
				var areaRng  = selArea.value;
				var bedsRng  = selBeds.value;
				var dirVal   = selDir ? selDir.value : 'all';
				var furnVal  = selFurn.value;
				var onlyVer  = chkVerify.checked;
				var sortMode = selSort.value;

				var cards = Array.prototype.slice.call(listWrap.querySelectorAll('.kbds-rh-card-item'));

				if (sortMode !== 'default') {
					cards.sort(function(a, b) {
						var pa = parseFloat(a.getAttribute('data-price')) || 0;
						var pb = parseFloat(b.getAttribute('data-price')) || 0;
						var aa = parseFloat(a.getAttribute('data-area')) || 0;
						var ab = parseFloat(b.getAttribute('data-area')) || 0;
						if (sortMode === 'price-asc')  return pa - pb;
						if (sortMode === 'price-desc') return pb - pa;
						if (sortMode === 'area-desc')  return ab - aa;
						return 0;
					});
					cards.forEach(function(c) { listWrap.appendChild(c); });
				}

				var visibleCount = 0;
				cards.forEach(function(card) {
					var p   = parseFloat(card.getAttribute('data-price')) || 0;
					var ar  = parseFloat(card.getAttribute('data-area')) || 0;
					var bd  = parseInt(card.getAttribute('data-beds'), 10) || 0;
					var lc  = card.getAttribute('data-areas') || '';
					var dr  = card.getAttribute('data-dir') || '';
					var fn  = card.getAttribute('data-furn') || '';
					var ver = card.getAttribute('data-verified') === '1';
					var txt = card.getAttribute('data-search') || '';

					var ok = true;
					if (kw && txt.indexOf(kw) === -1) ok = false;
					if (ok && locVal !== 'all' && (' ' + lc + ' ').indexOf(' ' + locVal + ' ') === -1) ok = false;
					if (ok && onlyVer && !ver) ok = false;
					if (ok && !matchRange(p, priceRng, 'price')) ok = false;
					if (ok && !matchRange(ar, areaRng, 'area')) ok = false;
					if (ok && !matchRange(bd, bedsRng, 'beds')) ok = false;
					if (ok && dirVal !== 'all' && dr.indexOf(dirVal) === -1) ok = false;
					if (ok && furnVal !== 'all' && fn !== furnVal) ok = false;

					card.style.display = ok ? '' : 'none';
					if (ok) visibleCount++;
				});

				if (countEl) countEl.textContent = visibleCount;
				if (emptyBox) emptyBox.style.display = visibleCount === 0 ? 'block' : 'none';
				syncSidebarLinks();
			}

			[selLoc, selPrice, selArea, selBeds, selDir, selFurn, chkVerify, selSort].forEach(function(el) {
				if (el) el.addEventListener('change', applyFilters);
			});
			if (btnSearch) btnSearch.addEventListener('click', applyFilters);
			if (kwInput) {
				kwInput.addEventListener('input', applyFilters);
				kwInput.addEventListener('keydown', function(e) {
					if (e.key === 'Enter') { e.preventDefault(); applyFilters(); }
				});
			}

			sideGroups.forEach(function(ul) {
				var grp = ul.getAttribute('data-filter-group');
				ul.querySelectorAll('a').forEach(function(a) {
					a.addEventListener('click', function(e) {
						e.preventDefault();
						var val = a.getAttribute('data-val');
						if (grp === 'loc' && selLoc) selLoc.value = val;
						if (grp === 'price') selPrice.value = val;
						if (grp === 'area')  selArea.value = val;
						if (grp === 'beds')  selBeds.value = val;
						if (grp === 'dir' && selDir) selDir.value = val;
						applyFilters();
					});
				});
			});

			resetBtns.forEach(function(btn) {
				btn.addEventListener('click', function() {
					kwInput.value = '';
					if (selLoc) selLoc.value = 'all';
					selPrice.value = 'all';
					selArea.value  = 'all';
					selBeds.value  = 'all';
					if (selDir) selDir.value = 'all';
					selFurn.value  = 'all';
					chkVerify.checked = true;
					selSort.value  = 'default';
					applyFilters();
				});
			});
		})();
		</script>
		<?php
		return ob_get_clean();
	}
}
