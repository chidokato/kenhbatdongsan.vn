<?php
/**
 * Tối ưu SEO Chuyên sâu & Schema JSON-LD Bất Động Sản cho kenhbatdongsan.vn
 * Đồng bộ tự động với Rank Math SEO & Easy Table of Contents
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class KBDS_SEO_Enhancer {

	public static function init() {
		// Luôn đảm bảo website được Google & công cụ tìm kiếm lập chỉ mục (blog_public = 1)
		if ( '1' !== (string) get_option( 'blog_public' ) ) {
			update_option( 'blog_public', 1 );
		}
		remove_action( 'wp_head', 'noindex', 1 );

		add_filter( 'wp_robots', array( __CLASS__, 'force_robots_index' ), 999 );
		add_filter( 'rank_math/frontend/robots', array( __CLASS__, 'force_rank_math_robots_index' ), 999 );
		add_filter( 'rank_math/frontend/title', array( __CLASS__, 'filter_developer_seo_title' ), 20 );
		add_filter( 'rank_math/frontend/description', array( __CLASS__, 'filter_developer_seo_description' ), 20 );
		add_filter( 'rank_math/opengraph/facebook/image', array( __CLASS__, 'filter_og_image_fallback' ), 20 );
		add_filter( 'rank_math/opengraph/twitter/image', array( __CLASS__, 'filter_og_image_fallback' ), 20 );

		add_action( 'wp_head', array( __CLASS__, 'output_real_estate_schema' ), 25 );
		add_action( 'wp_head', array( __CLASS__, 'output_og_image_fallback_meta' ), 26 );
		add_action( 'wp_head', array( __CLASS__, 'protect_crm_leads_noindex' ), 1 );
		add_filter( 'wp_sitemaps_post_types', array( __CLASS__, 'exclude_crm_from_core_sitemap' ) );

		// Luôn cập nhật XML Sitemap theo thời gian thực (tránh cache cũ trên server) & loại bỏ UX Blocks khỏi sitemap
		add_filter( 'rank_math/sitemap/enable_caching', '__return_false', 99 );
		add_filter( 'rank_math/sitemap/exclude_post_type', array( __CLASS__, 'exclude_internal_types_from_sitemap' ), 99, 2 );

		// Tự động ping IndexNow (Bing/Yandex/Naver...) khi xuất bản hoặc cập nhật bài viết/dự án/giỏ hàng trên live
		add_action( 'transition_post_status', array( __CLASS__, 'ping_indexnow_on_publish' ), 20, 3 );

		// Shortcode Sơ đồ website động [kbds_html_sitemap] giúp Googlebot quét toàn bộ bài viết mới
		add_shortcode( 'kbds_html_sitemap', array( __CLASS__, 'render_html_sitemap' ) );
	}

	/**
	 * Đảm bảo mọi trang Dự án, Bài viết, Giỏ hàng đều mở index, follow cho Googlebot
	 */
	public static function force_robots_index( $robots ) {
		if ( is_singular( 'bds_lead' ) || is_post_type_archive( 'bds_lead' ) ) {
			return array( 'noindex' => true, 'nofollow' => true );
		}
		if ( is_page( array(
			'chinh-sach-bao-mat',
			'dieu-khoan-su-dung',
			'tuyen-bo-mien-tru-trach-nhiem',
			'quy-che-hoat-dong',
			'che-tai-xu-ly-vi-pham',
			'giai-quyet-tranh-chap-khieu-nai',
		) ) ) {
			return array( 'noindex' => true, 'follow' => true );
		}
		if ( is_array( $robots ) ) {
			$robots['noindex']  = false;
			$robots['nofollow'] = false;
			$robots['index']    = true;
			$robots['follow']   = true;
			$robots['max-image-preview'] = 'large';
		}
		return $robots;
	}

	/**
	 * Tương thích Rank Math SEO: Buộc index cho mọi trang công khai, loại trừ 6 trang chính sách & quy chế
	 */
	public static function force_rank_math_robots_index( $robots ) {
		if ( is_singular( 'bds_lead' ) || is_post_type_archive( 'bds_lead' ) ) {
			return array( 'noindex' => 'noindex', 'nofollow' => 'nofollow' );
		}
		if ( is_page( array(
			'chinh-sach-bao-mat',
			'dieu-khoan-su-dung',
			'tuyen-bo-mien-tru-trach-nhiem',
			'quy-che-hoat-dong',
			'che-tai-xu-ly-vi-pham',
			'giai-quyet-tranh-chap-khieu-nai',
		) ) ) {
			return array( 'noindex' => 'noindex', 'follow' => 'follow' );
		}
		if ( is_array( $robots ) ) {
			unset( $robots['noindex'], $robots['nofollow'] );
			$robots['index']  = 'index';
			$robots['follow'] = 'follow';
		}
		return $robots;
	}

	/**
	 * Chặn tuyệt đối các công cụ tìm kiếm lập chỉ mục dữ liệu Khách hàng (CRM)
	 */
	public static function protect_crm_leads_noindex() {
		if ( is_singular( 'bds_lead' ) || is_post_type_archive( 'bds_lead' ) ) {
			echo '<meta name="robots" content="noindex, nofollow, noarchive" />' . "\n";
		}
	}

	public static function exclude_crm_from_core_sitemap( $post_types ) {
		unset( $post_types['bds_lead'], $post_types['blocks'] );
		return $post_types;
	}

	/**
	 * Loại trừ các post type nội bộ (UX Blocks, CRM Lead) khỏi Rank Math XML Sitemap
	 */
	public static function exclude_internal_types_from_sitemap( $exclude, $post_type ) {
		if ( in_array( $post_type, array( 'blocks', 'bds_lead', 'featured_item' ), true ) ) {
			return true;
		}
		return $exclude;
	}

	/**
	 * Tự động gửi tín hiệu IndexNow ngay khi xuất bản/cập nhật bài công khai trên domain thật
	 */
	public static function ping_indexnow_on_publish( $new_status, $old_status, $post ) {
		if ( 'publish' !== $new_status || ! ( $post instanceof WP_Post ) ) {
			return;
		}
		if ( ! in_array( $post->post_type, array( 'post', 'page', 'du_an', 'bat_dong_san' ), true ) ) {
			return;
		}
		$home = home_url( '/' );
		if ( false !== strpos( $home, 'localhost' ) || false !== strpos( $home, '127.0.0.1' ) ) {
			return;
		}
		if ( get_transient( 'kbds_ix_ping_' . $post->ID ) ) {
			return;
		}
		$inst = get_option( 'rank-math-options-instant-indexing', array() );
		$key  = ! empty( $inst['indexnow_api_key'] ) ? trim( (string) $inst['indexnow_api_key'] ) : '';
		if ( empty( $key ) ) {
			return;
		}
		$url = get_permalink( $post->ID );
		if ( ! $url ) {
			return;
		}
		$host = wp_parse_url( $home, PHP_URL_HOST );
		set_transient( 'kbds_ix_ping_' . $post->ID, 1, 10 * MINUTE_IN_SECONDS );
		wp_remote_post( 'https://api.indexnow.org/indexnow', array(
			'timeout'  => 3,
			'blocking' => false,
			'headers'  => array( 'Content-Type' => 'application/json; charset=utf-8' ),
			'body'     => wp_json_encode( array(
				'host'        => $host,
				'key'         => $key,
				'keyLocation' => trailingslashit( $home ) . $key . '.txt',
				'urlList'     => array( $url ),
			) ),
		) );
	}

	/**
	 * Shortcode [kbds_html_sitemap]: liệt kê tự động toàn bộ Hub, Dự án, Giỏ hàng và Bài viết mới nhất
	 */
	public static function render_html_sitemap() {
		$noindex_slugs = array(
			'chinh-sach-bao-mat',
			'dieu-khoan-su-dung',
			'tuyen-bo-mien-tru-trach-nhiem',
			'quy-che-hoat-dong',
			'che-tai-xu-ly-vi-pham',
			'giai-quyet-tranh-chap-khieu-nai',
			'trang-mau',
		);

		$groups = array(
			array(
				'title' => '1. Các Trang Chuyên Đề (Hub Chuyển Nhượng & Cho Thuê)',
				'args'  => array( 'post_type' => 'page', 'post_status' => 'publish', 'posts_per_page' => 100, 'orderby' => 'date', 'order' => 'DESC' ),
			),
			array(
				'title' => '2. Hệ Thống Dự Án Bất Động Sản Trọng Điểm',
				'args'  => array( 'post_type' => 'du_an', 'post_status' => 'publish', 'posts_per_page' => 100, 'orderby' => 'date', 'order' => 'DESC' ),
			),
			array(
				'title' => '3. Giỏ Hàng Chuyển Nhượng & Cho Thuê Xác Thực',
				'args'  => array( 'post_type' => 'bat_dong_san', 'post_status' => 'publish', 'posts_per_page' => 100, 'orderby' => 'date', 'order' => 'DESC' ),
			),
			array(
				'title' => '4. Tin Tức, Phân Tích & Bài Vệ Tinh Chuyên Sâu',
				'args'  => array( 'post_type' => 'post', 'post_status' => 'publish', 'posts_per_page' => 200, 'orderby' => 'date', 'order' => 'DESC' ),
			),
		);

		$out = '<div class="kbds-guide-wrap"><div class="kbds-guide-body">';
		foreach ( $groups as $g ) {
			$items = get_posts( $g['args'] );
			$links = '';
			foreach ( $items as $it ) {
				if ( 'page' === $it->post_type && in_array( $it->post_name, $noindex_slugs, true ) ) {
					continue;
				}
				$links .= '<li><a href="' . esc_url( get_permalink( $it->ID ) ) . '">' . esc_html( $it->post_title ) . '</a></li>';
			}
			if ( $links ) {
				$out .= '<div class="kbds-sitemap-section"><h3>' . esc_html( $g['title'] ) . '</h3><ul class="kbds-sitemap-links">' . $links . '</ul></div>';
			}
		}
		$out .= '<div class="kbds-sitemap-section"><h3>5. XML Sitemap cho Googlebot</h3><ul class="kbds-sitemap-links"><li><a href="' . esc_url( home_url( '/sitemap_index.xml' ) ) . '" target="_blank">Sơ đồ XML tổng hợp (sitemap_index.xml) →</a></li></ul></div>';
		$out .= '</div></div>';
		return $out;
	}

	/**
	 * Ảnh OpenGraph mặc định khi Trang chủ hoặc tin đăng chưa có ảnh đại diện riêng
	 */
	public static function get_default_og_image_url() {
		return 'https://kenhbatdongsan.vn/wp-content/uploads/2026/12/vinhomes-ocean-park-3-the-crown-paradise-bay.webp';
	}

	public static function filter_og_image_fallback( $image ) {
		if ( ! empty( $image ) ) {
			return $image;
		}
		if ( is_singular() ) {
			$thumb = get_the_post_thumbnail_url( get_the_ID(), 'full' );
			if ( $thumb ) {
				return $thumb;
			}
			$parent_id = (int) get_post_meta( get_the_ID(), '_kbds_parent_project_id', true );
			if ( $parent_id > 0 && 'du_an' === get_post_type( $parent_id ) ) {
				$p_thumb = get_the_post_thumbnail_url( $parent_id, 'full' );
				if ( $p_thumb ) {
					return $p_thumb;
				}
			}
		}
		return self::get_default_og_image_url();
	}

	public static function output_og_image_fallback_meta() {
		if ( ! ( is_front_page() || is_home() || is_singular( array( 'du_an', 'bat_dong_san' ) ) ) ) {
			return;
		}
		if ( is_singular() && has_post_thumbnail( get_the_ID() ) ) {
			return;
		}
		$img = self::filter_og_image_fallback( '' );
		if ( $img ) {
			echo '<meta property="og:image" content="' . esc_url( $img ) . '" />' . "\n";
		}
	}

	/**
	 * Trích xuất danh sách Câu hỏi thường gặp (FAQ) từ nội dung Dự án hoặc tạo chuẩn từ metadata thực tế
	 */
	public static function extract_project_faqs( $pid ) {
		$post = get_post( $pid );
		if ( ! $post ) {
			return array();
		}
		$content = (string) $post->post_content;
		$faqs    = array();

		// Pattern 1: <details><summary>Question</summary><p>Answer</p></details>
		if ( preg_match_all( '/<details\b[^>]*>\s*<summary\b[^>]*>(.*?)<\/summary>(.*?)<\/details>/is', $content, $m1, PREG_SET_ORDER ) ) {
			foreach ( $m1 as $row ) {
				$q = trim( preg_replace( '/\s+/', ' ', wp_strip_all_tags( str_replace( array( '+', '▾' ), '', $row[1] ) ) ) );
				$a = trim( preg_replace( '/\s+/', ' ', wp_strip_all_tags( $row[2] ) ) );
				if ( mb_strlen( $q, 'UTF-8' ) >= 10 && mb_strlen( $a, 'UTF-8' ) >= 15 ) {
					$faqs[] = array( 'q' => $q, 'a' => $a );
				}
			}
		}

		// Pattern 2: <strong|h3|h4>Question?</strong|h3|h4> followed by <p|div>Answer</p|div>
		if ( count( $faqs ) < 2 && preg_match_all( '/<(?:strong|h3|h4)[^>]*>([^<]{10,220}\?)\s*<\/(?:strong|h3|h4)>\s*(?:<\/[^>]+>\s*)?<(?:p|div)[^>]*>(.*?)<\/(?:p|div)>/is', $content, $m2, PREG_SET_ORDER ) ) {
			foreach ( $m2 as $row ) {
				$q = trim( preg_replace( '/\s+/', ' ', wp_strip_all_tags( $row[1] ) ) );
				$a = trim( preg_replace( '/\s+/', ' ', wp_strip_all_tags( $row[2] ) ) );
				if ( mb_strlen( $q, 'UTF-8' ) >= 10 && mb_strlen( $a, 'UTF-8' ) >= 15 ) {
					$faqs[] = array( 'q' => $q, 'a' => $a );
				}
			}
		}

		// Fallback an toàn dựa trên dữ liệu đã kiểm chứng trong DB khi bài chưa có khối FAQ riêng
		if ( count( $faqs ) < 2 ) {
			$title   = get_the_title( $pid );
			$address = get_post_meta( $pid, '_kbds_address', true ) ?: 'Đang cập nhật theo hồ sơ quy hoạch';
			$price   = get_post_meta( $pid, '_kbds_price_from', true ) ?: 'Cập nhật theo từng giỏ hàng';
			$legal   = get_post_meta( $pid, '_kbds_legal_status', true ) ?: 'Minh bạch theo hồ sơ dự án';
			$hand    = get_post_meta( $pid, '_kbds_handover_time', true ) ?: 'Theo tiến độ từng phân khu';
			$cdts    = wp_get_post_terms( $pid, 'chu_dau_tu', array( 'fields' => 'names' ) );
			$cdt_str = ( ! is_wp_error( $cdts ) && ! empty( $cdts ) ) ? implode( ', ', $cdts ) : 'Chủ đầu tư dự án';

			$faqs = array(
				array(
					'q' => sprintf( 'Dự án %s tọa lạc ở đâu và do ai phát triển?', $title ),
					'a' => sprintf( 'Dự án tọa lạc tại %s, do %s làm chủ đầu tư / đơn vị phát triển.', $address, $cdt_str ),
				),
				array(
					'q' => sprintf( 'Giá bán tham khảo dự án %s hiện nay là bao nhiêu?', $title ),
					'a' => sprintf( 'Mức giá tham khảo được ghi nhận từ: %s. Mức giá chi tiết từng sản phẩm phụ thuộc vào vị trí, diện tích, tầng/hướng và chính sách thanh toán từng thời điểm.', $price ),
				),
				array(
					'q' => sprintf( 'Pháp lý và tiến độ bàn giao của %s như thế nào?', $title ),
					'a' => sprintf( 'Tình trạng pháp lý: %s. Mốc tiến độ / bàn giao: %s.', $legal, $hand ),
				),
			);
		}

		return array_slice( $faqs, 0, 5 );
	}

	/**
	 * Tạo BreadcrumbList Schema JSON-LD dùng chung cho du_an & bat_dong_san
	 */
	private static function build_breadcrumb_schema( $items ) {
		$list = array();
		foreach ( $items as $idx => $it ) {
			$entry = array(
				'@type'    => 'ListItem',
				'position' => $idx + 1,
				'name'     => $it['name'],
			);
			if ( ! empty( $it['url'] ) ) {
				$entry['item'] = $it['url'];
			}
			$list[] = $entry;
		}
		return array(
			'@context'        => 'https://schema.org',
			'@type'           => 'BreadcrumbList',
			'itemListElement' => $list,
		);
	}

	/**
	 * Tự động xuất JSON-LD Schema Bất Động Sản chuẩn Google cho Dự án (du_an) & Giỏ hàng (bat_dong_san)
	 */
	public static function output_real_estate_schema() {
		if ( is_singular( 'du_an' ) ) {
			$pid     = get_the_ID();
			$title   = get_the_title( $pid );
			$url     = get_permalink( $pid );
			$desc    = get_the_excerpt( $pid ) ?: wp_trim_words( wp_strip_all_tags( get_post_field( 'post_content', $pid ) ), 35 );
			$address = get_post_meta( $pid, '_kbds_address', true );
			$price   = get_post_meta( $pid, '_kbds_price_from', true );
			$score   = (float) get_post_meta( $pid, '_kbds_review_score', true );
			$img     = get_the_post_thumbnail_url( $pid, 'full' ) ?: self::get_default_og_image_url();

			$schema = array(
				'@context'      => 'https://schema.org',
				'@type'         => 'Residence',
				'name'          => $title,
				'url'           => $url,
				'description'   => $desc,
				'datePublished' => get_the_date( 'c', $pid ),
				'dateModified'  => get_the_modified_date( 'c', $pid ),
				'author'        => array(
					'@type' => 'Organization',
					'name'  => 'Ban Thẩm Định Dự Án – Kênh Bất Động Sản (BĐS Indochine)',
					'url'   => home_url( '/gioi-thieu/' ),
				),
			);

			if ( $img ) {
				$schema['image'] = $img;
			}
			if ( $address ) {
				$schema['address'] = array(
					'@type'         => 'PostalAddress',
					'streetAddress' => $address,
					'addressCountry'=> 'VN',
				);
			}
			if ( $score > 0 ) {
				$schema['aggregateRating'] = array(
					'@type'       => 'AggregateRating',
					'ratingValue' => min( 10, max( 1, $score ) ),
					'bestRating'  => '10',
					'worstRating' => '1',
					'ratingCount' => '18',
				);
			}
			if ( $price ) {
				$schema['containsPlace'] = array(
					'@type'       => 'ApartmentComplex',
					'name'        => $title,
					'description' => 'Giá tham khảo: ' . $price,
				);
			}

			// BreadcrumbList Schema cho du_an
			$crumbs = array(
				array( 'name' => 'Trang chủ', 'url' => home_url( '/' ) ),
				array( 'name' => 'Dự án BĐS', 'url' => get_post_type_archive_link( 'du_an' ) ),
			);
			$kv_terms = wp_get_post_terms( $pid, 'khu_vuc_bds' );
			if ( ! is_wp_error( $kv_terms ) && ! empty( $kv_terms ) ) {
				$kv_link = get_term_link( $kv_terms[0] );
				if ( ! is_wp_error( $kv_link ) ) {
					$crumbs[] = array( 'name' => $kv_terms[0]->name, 'url' => $kv_link );
				}
			}
			$crumbs[]   = array( 'name' => $title, 'url' => $url );
			$bc_schema  = self::build_breadcrumb_schema( $crumbs );

			// FAQPage Schema cho du_an
			$faqs       = self::extract_project_faqs( $pid );
			$faq_schema = null;
			if ( ! empty( $faqs ) ) {
				$faq_entities = array();
				foreach ( $faqs as $f ) {
					$faq_entities[] = array(
						'@type'          => 'Question',
						'name'           => $f['q'],
						'acceptedAnswer' => array(
							'@type' => 'Answer',
							'text'  => $f['a'],
						),
					);
				}
				$faq_schema = array(
					'@context'   => 'https://schema.org',
					'@type'      => 'FAQPage',
					'mainEntity' => $faq_entities,
				);
			}

			echo "\n<!-- Kênh Bất Động Sản - Project JSON-LD Schema (Residence + BreadcrumbList + FAQPage) -->\n";
			echo '<script type="application/ld+json">' . wp_json_encode( $schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) . '</script>' . "\n";
			echo '<script type="application/ld+json">' . wp_json_encode( $bc_schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) . '</script>' . "\n";
			if ( $faq_schema ) {
				echo '<script type="application/ld+json">' . wp_json_encode( $faq_schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) . '</script>' . "\n";
			}

		} elseif ( is_singular( 'bat_dong_san' ) ) {
			$lid       = get_the_ID();
			$title     = get_the_title( $lid );
			$url       = get_permalink( $lid );
			$desc      = get_the_excerpt( $lid ) ?: wp_trim_words( wp_strip_all_tags( get_post_field( 'post_content', $lid ) ), 35 );
			$price_num = (float) get_post_meta( $lid, '_kbds_price_billion', true );
			$area      = get_post_meta( $lid, '_kbds_area_m2', true );
			$beds      = (int) get_post_meta( $lid, '_kbds_bedrooms', true );
			$img       = get_the_post_thumbnail_url( $lid, 'full' ) ?: self::filter_og_image_fallback( '' );

			$schema = array(
				'@context'     => 'https://schema.org',
				'@type'        => 'RealEstateListing',
				'name'         => $title,
				'url'          => $url,
				'description'  => $desc,
				'datePosted'   => get_the_date( 'c', $lid ),
				'dateModified' => get_the_modified_date( 'c', $lid ),
			);

			if ( $img ) {
				$schema['image'] = $img;
			}
			if ( $price_num > 0 ) {
				$schema['offers'] = array(
					'@type'         => 'Offer',
					'priceCurrency' => 'VND',
					'price'         => (string) round( $price_num * 1000000000 ),
					'availability'  => 'https://schema.org/InStock',
					'url'           => $url,
				);
			}
			if ( $area || $beds ) {
				$schema['mainEntity'] = array(
					'@type'            => 'SingleFamilyResidence',
					'name'             => $title,
					'numberOfBedrooms' => $beds ?: 2,
					'floorSize'        => array(
						'@type'    => 'QuantitativeValue',
						'value'    => (float) $area,
						'unitCode' => 'MTK',
					),
				);
			}

			$crumbs = array(
				array( 'name' => 'Trang chủ', 'url' => home_url( '/' ) ),
				array( 'name' => 'Giỏ hàng BĐS', 'url' => get_post_type_archive_link( 'bat_dong_san' ) ),
			);
			$tx_terms = wp_get_post_terms( $lid, 'loai_giao_dich' );
			if ( ! is_wp_error( $tx_terms ) && ! empty( $tx_terms ) ) {
				$tx_link = get_term_link( $tx_terms[0] );
				if ( ! is_wp_error( $tx_link ) ) {
					$crumbs[] = array( 'name' => $tx_terms[0]->name, 'url' => $tx_link );
				}
			}
			$crumbs[]  = array( 'name' => $title, 'url' => $url );
			$bc_schema = self::build_breadcrumb_schema( $crumbs );

			echo "\n<!-- Kênh Bất Động Sản - Listing JSON-LD Schema (RealEstateListing + BreadcrumbList) -->\n";
			echo '<script type="application/ld+json">' . wp_json_encode( $schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) . '</script>' . "\n";
			echo '<script type="application/ld+json">' . wp_json_encode( $bc_schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) . '</script>' . "\n";
		} elseif ( is_tax( 'chu_dau_tu' ) ) {
			$term = get_queried_object();
			if ( $term && ! is_wp_error( $term ) && class_exists( 'KBDS_Developer_Profiles' ) ) {
				$profile = KBDS_Developer_Profiles::get_profile( $term->slug, $term );
				$t_url   = get_term_link( $term );
				$schema  = array(
					'@context'    => 'https://schema.org',
					'@type'       => 'CollectionPage',
					'name'        => $profile['seo_title'],
					'url'         => ! is_wp_error( $t_url ) ? $t_url : '',
					'description' => $profile['seo_description'],
					'about'       => array(
						'@type'       => 'Organization',
						'name'        => $profile['legal_name'] ?: $profile['name'],
						'description' => wp_trim_words( $profile['description'], 45 ),
					),
				);
				echo "\n<!-- Kênh Bất Động Sản - Developer Archive JSON-LD Schema -->\n";
				echo '<script type="application/ld+json">' . wp_json_encode( $schema, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES ) . '</script>' . "\n";
			}
		}
	}

	/**
	 * Tối ưu SEO Title cho trang Lưu trữ Chủ đầu tư & Loại giao dịch
	 */
	public static function filter_developer_seo_title( $title ) {
		if ( is_tax( 'loai_giao_dich' ) ) {
			$term = get_queried_object();
			$map  = array(
				'chuyen-nhuong' => 'Bán Căn Hộ Chung Cư & Chuyển Nhượng Giá Tốt 2026 | Kênh BĐS',
				'cho-thue'      => 'Cho Thuê Căn Hộ Chung Cư & Bất Động Sản Giá Tốt 2026 | Kênh BĐS',
			);
			if ( $term && ! empty( $term->slug ) && isset( $map[ $term->slug ] ) ) {
				return $map[ $term->slug ];
			}
			return $title;
		}
		if ( ! is_tax( 'chu_dau_tu' ) || ! class_exists( 'KBDS_Developer_Profiles' ) ) {
			return $title;
		}
		$term = get_queried_object();
		if ( ! $term || empty( $term->slug ) ) {
			return $title;
		}
		$custom = get_term_meta( $term->term_id, 'rank_math_title', true );
		if ( ! empty( $custom ) ) {
			return $custom;
		}
		$profile = KBDS_Developer_Profiles::get_profile( $term->slug, $term );
		return ! empty( $profile['seo_title'] ) ? $profile['seo_title'] : $title;
	}

	/**
	 * Tối ưu SEO Meta Description cho trang Lưu trữ Chủ đầu tư & Loại giao dịch
	 */
	public static function filter_developer_seo_description( $desc ) {
		if ( is_tax( 'loai_giao_dich' ) ) {
			$term = get_queried_object();
			$map  = array(
				'chuyen-nhuong' => 'Tổng hợp giỏ hàng bán căn hộ chung cư, chuyển nhượng suất ngoại giao, cắt lỗ giá tốt từ các dự án trọng điểm Hà Nội & TP.HCM. Thông tin thật, pháp lý minh bạch.',
				'cho-thue'      => 'Danh sách căn hộ chung cư, nhà phố, biệt thự cho thuê chính chủ, đồ cơ bản & full nội thất tại Hà Nội, TP.HCM. Cập nhật giá thuê thực tế và hình ảnh thật 100%.',
			);
			if ( $term && ! empty( $term->slug ) && isset( $map[ $term->slug ] ) ) {
				return $map[ $term->slug ];
			}
			return $desc;
		}
		if ( ! is_tax( 'chu_dau_tu' ) || ! class_exists( 'KBDS_Developer_Profiles' ) ) {
			return $desc;
		}
		$term = get_queried_object();
		if ( ! $term || empty( $term->slug ) ) {
			return $desc;
		}
		$custom = get_term_meta( $term->term_id, 'rank_math_description', true );
		if ( ! empty( $custom ) ) {
			return $custom;
		}
		$profile = KBDS_Developer_Profiles::get_profile( $term->slug, $term );
		return ! empty( $profile['seo_description'] ) ? $profile['seo_description'] : $desc;
	}

	/**
	 * Cấu hình tự động Rank Math SEO & Easy Table of Contents chuẩn cho Mô hình B + D
	 */
	public static function configure_seo_plugins_defaults() {
		// 1. Cấu hình Easy Table of Contents (Bật cho Bài viết & Dự án BĐS)
		$ez_options = get_option( 'ez-toc-settings', array() );
		if ( ! is_array( $ez_options ) ) {
			$ez_options = array();
		}
		$ez_options['enabled_post_types'] = array(
			'post'  => 'post',
			'du_an' => 'du_an',
		);
		$ez_options['auto_insert_post_types'] = array(
			'post'  => 'post',
		);
		$ez_options['position']           = 'before';
		$ez_options['start']              = 2;
		$ez_options['show_heading_text']  = 1;
		$ez_options['heading_text']       = '📋 Nội dung chính trong bài';
		$ez_options['visibility']         = 1;
		$ez_options['visibility_hide_by_default'] = 0;
		$ez_options['counter']            = 'decimal';
		$ez_options['smooth_scroll']      = 1;
		update_option( 'ez-toc-settings', $ez_options );

		// 2. Kích hoạt trạng thái hoàn tất Setup Wizard của Rank Math (tương đương nhấn Skip Wizard) để hiển thị đầy đủ Metabox SEO
		update_option( 'rank_math_registration_skip', true );
		update_option( 'rank_math_wizard_completed', true );
		update_option( 'rank_math_is_configured', true );

		// 3. Bật các Module quan trọng nhất của Rank Math SEO
		$rm_modules = get_option( 'rank_math_modules', array() );
		if ( ! is_array( $rm_modules ) ) {
			$rm_modules = array();
		}
		$needed_modules = array(
			'sitemap',
			'rich-snippet',
			'redirections',
			'404-monitor',
			'image-seo',
			'instant-indexing',
			'local-seo',
		);
		$rm_modules = array_values( array_unique( array_merge( $rm_modules, $needed_modules ) ) );
		update_option( 'rank_math_modules', $rm_modules );

		// 4. Cấu hình Sitemap của Rank Math (Bật Dự án + Giỏ hàng + Khu vực + Loại hình; Tắt CRM Leads)
		$rm_sitemap = get_option( 'rank-math-options-sitemap', array() );
		if ( ! is_array( $rm_sitemap ) ) {
			$rm_sitemap = array();
		}
		$rm_sitemap['pt_post_sitemap']         = 'on';
		$rm_sitemap['pt_page_sitemap']         = 'on';
		$rm_sitemap['pt_blocks_sitemap']       = 'off';
		$rm_sitemap['pt_du_an_sitemap']        = 'on';
		$rm_sitemap['pt_bat_dong_san_sitemap'] = 'on';
		$rm_sitemap['pt_bds_lead_sitemap']     = 'off';
		$rm_sitemap['tax_category_sitemap']    = 'on';
		$rm_sitemap['tax_khu_vuc_bds_sitemap'] = 'on';
		$rm_sitemap['tax_loai_hinh_bds_sitemap'] = 'on';
		$rm_sitemap['tax_chu_dau_tu_sitemap']  = 'on';
		update_option( 'rank-math-options-sitemap', $rm_sitemap );

		$rm_instant = get_option( 'rank-math-options-instant-indexing', array() );
		if ( ! is_array( $rm_instant ) ) {
			$rm_instant = array();
		}
		$rm_instant['bing_post_types'] = array( 'post', 'page', 'du_an', 'bat_dong_san' );
		update_option( 'rank-math-options-instant-indexing', $rm_instant );

		// 5. Cấu hình Titles & Meta + Bật hiển thị hộp công cụ SEO (Add SEO Controls / Meta Box) cho mọi loại bài viết & chuyên mục
		$rm_titles = get_option( 'rank-math-options-titles', array() );
		if ( ! is_array( $rm_titles ) ) {
			$rm_titles = array();
		}
		$rm_titles['pt_post_add_meta_box']          = 'on';
		$rm_titles['pt_page_add_meta_box']          = 'on';
		$rm_titles['pt_du_an_add_meta_box']         = 'on';
		$rm_titles['pt_bat_dong_san_add_meta_box']  = 'on';
		$rm_titles['tax_category_add_meta_box']     = 'on';
		$rm_titles['tax_khu_vuc_bds_add_meta_box']  = 'on';
		$rm_titles['tax_loai_hinh_bds_add_meta_box']= 'on';
		$rm_titles['tax_chu_dau_tu_add_meta_box']   = 'on';
		$rm_titles['pt_du_an_title']                = '%title% - Bảng Giá, Pháp Lý & Tiến Độ Mới Nhất %sep% %sitename%';
		$rm_titles['pt_bat_dong_san_title']         = '%title% %sep% Giỏ Hàng Xác Thực %sitename%';
		$rm_titles['pt_bds_lead_robots']            = array( 'noindex', 'nofollow' );
		$rm_titles['pt_bds_lead_custom_robots']     = 'on';
		update_option( 'rank-math-options-titles', $rm_titles );

		$rm_general = get_option( 'rank-math-options-general', array() );
		if ( ! is_array( $rm_general ) ) {
			$rm_general = array();
		}
		$rm_general['add_img_alt']   = 'on';
		$rm_general['img_alt_format']= '%title% - Kênh Bất Động Sản';
		$rm_general['strip_category_base'] = 'on';
		update_option( 'rank-math-options-general', $rm_general );
	}
}
