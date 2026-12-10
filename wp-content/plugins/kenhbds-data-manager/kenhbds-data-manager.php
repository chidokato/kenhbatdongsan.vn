<?php
/**
 * Plugin Name: Kênh Bất Động Sản - Quản lý Dữ liệu & Backup Toàn diện (Core)
 * Plugin URI: https://kenhbatdongsan.vn
 * Description: Hệ thống lõi quản lý Dữ liệu Dự án (Mô hình B), Giỏ hàng xác thực & Phễu SEO (Mô hình D), CRM Khách hàng, Xuất/Nhập Excel-JSON và Sao lưu/Tối ưu Database tự động cho kenhbatdongsan.vn.
 * Version: 1.0.0
 * Author: KenhBatDongSan.vn
 * Text Domain: kenhbds-data-manager
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

define( 'KBDS_PLUGIN_DIR', plugin_dir_path( __FILE__ ) );
define( 'KBDS_PLUGIN_URL', plugin_dir_url( __FILE__ ) );

require_once KBDS_PLUGIN_DIR . 'includes/class-kbds-url-normalizer.php';
require_once KBDS_PLUGIN_DIR . 'includes/class-kbds-developer-profiles.php';
require_once KBDS_PLUGIN_DIR . 'includes/class-kbds-post-types.php';
require_once KBDS_PLUGIN_DIR . 'includes/class-kbds-backup-manager.php';
require_once KBDS_PLUGIN_DIR . 'includes/class-kbds-shortcodes.php';
require_once KBDS_PLUGIN_DIR . 'includes/class-kbds-seo-enhancer.php';
require_once KBDS_PLUGIN_DIR . 'includes/class-kbds-homepage-sections.php';
require_once KBDS_PLUGIN_DIR . 'includes/class-kbds-notification-service.php';
require_once KBDS_PLUGIN_DIR . 'includes/class-kbds-chi-can-router.php';
require_once KBDS_PLUGIN_DIR . 'includes/class-kbds-interactive-floorplan.php';
require_once KBDS_PLUGIN_DIR . 'includes/class-kbds-rental-hub.php';
require_once KBDS_PLUGIN_DIR . 'includes/class-kbds-inventory-app.php';

// Khởi chạy các phân hệ giao diện & dữ liệu
KBDS_URL_Normalizer::init();
KBDS_Post_Types::init();
KBDS_Backup_Manager::init();
KBDS_Shortcodes::init();
KBDS_SEO_Enhancer::init();
KBDS_Homepage_Sections::init();
KBDS_Notification_Service::init();
KBDS_Interactive_Floorplan::init();
KBDS_Rental_Hub::init();
KBDS_Inventory_App::init();

/**
 * Tắt hoàn toàn việc WordPress tự động thay Emoji thành thẻ <img> SVG
 * Loại bỏ 100% lỗi Emoji bị phóng to thành ảnh khổng lồ (300px-400px) trên Mobile & Desktop
 */
add_action( 'init', 'kbds_disable_wp_emojis' );
function kbds_disable_wp_emojis() {
	remove_action( 'wp_head', 'print_emoji_detection_script', 7 );
	remove_action( 'admin_print_scripts', 'print_emoji_detection_script' );
	remove_action( 'wp_print_styles', 'print_emoji_styles' );
	remove_action( 'admin_print_styles', 'print_emoji_styles' );
	remove_filter( 'the_content_feed', 'wp_staticize_emoji' );
	remove_filter( 'comment_text_rss', 'wp_staticize_emoji' );
	remove_filter( 'wp_mail', 'wp_staticize_emoji_for_email' );
	add_filter( 'tiny_mce_plugins', function( $plugins ) {
		return is_array( $plugins ) ? array_diff( $plugins, array( 'wpemoji' ) ) : array();
	} );
}

/**
 * Tối ưu Robots Meta cho các trang Pháp lý, Chính sách & Giới thiệu theo chuẩn E-E-A-T
 * 6 trang chính sách & quy chế: noindex, follow (tránh duplicate content, bảo toàn Crawl Budget)
 * 2 trang tín nhiệm (Giới thiệu, Liên hệ): index, follow
 */
add_filter( 'rank_math/frontend/robots', 'kbds_custom_policy_robots_meta' );
function kbds_custom_policy_robots_meta( $robots ) {
	if ( is_page( array(
		'chinh-sach-bao-mat',
		'dieu-khoan-su-dung',
		'tuyen-bo-mien-tru-trach-nhiem',
		'quy-che-hoat-dong',
		'che-tai-xu-ly-vi-pham',
		'giai-quyet-tranh-chap-khieu-nai',
	) ) ) {
		$robots['index']  = 'noindex';
		$robots['follow'] = 'follow';
	} elseif ( is_page( array( 'gioi-thieu', 'lien-he' ) ) ) {
		$robots['index']  = 'index';
		$robots['follow'] = 'follow';
	}
	return $robots;
}

add_filter( 'wp_robots', function( $robots ) {
	if ( is_page( array(
		'chinh-sach-bao-mat',
		'dieu-khoan-su-dung',
		'tuyen-bo-mien-tru-trach-nhiem',
		'quy-che-hoat-dong',
		'che-tai-xu-ly-vi-pham',
		'giai-quyet-tranh-chap-khieu-nai',
	) ) ) {
		$robots['noindex'] = true;
		$robots['follow']  = true;
	} elseif ( is_page( array( 'gioi-thieu', 'lien-he' ) ) ) {
		$robots['noindex'] = false;
		$robots['follow']  = true;
	}
	return $robots;
} );

/**
 * Tự động chèn CSS chuyên dụng cho 11 trang Pháp lý, Chính sách & Dịch vụ chuẩn E-E-A-T
 * Đảm bảo 100% trang hiển thị mượt mà, chuẩn Responsive và không phụ thuộc vào bộ nhớ đệm (Cache) của trình duyệt.
 */
add_action( 'wp_head', 'kbds_inject_legal_and_guide_page_css', 95 );
function kbds_inject_legal_and_guide_page_css() {
	if ( ! is_page( array(
		'chinh-sach-bao-mat',
		'dieu-khoan-su-dung',
		'tuyen-bo-mien-tru-trach-nhiem',
		'quy-che-hoat-dong',
		'che-tai-xu-ly-vi-pham',
		'giai-quyet-tranh-chap-khieu-nai',
		'gioi-thieu',
		'lien-he',
		'bao-gia-va-tu-van-du-an',
		'cam-nang-dau-tu-phap-ly',
		'so-do-website',
	) ) ) {
		return;
	}
	$css_file = get_stylesheet_directory() . '/style.css';
	if ( file_exists( $css_file ) ) {
		$css = file_get_contents( $css_file );
		$pos = strpos( $css, 'KBDS LEGAL & POLICY PAGES STYLES' );
		if ( $pos !== false ) {
			$rules = substr( $css, $pos );
			echo '<style id="kbds-legal-guide-inline-css">' . "\n" . $rules . "\n" . '</style>' . "\n";
			return;
		}
	}
}

// Chỉ nạp Công cụ Auto-Publisher khi ở trong Trang Quản Trị (wp-admin) hoặc chạy lệnh CLI
// -> Đảm bảo 0% tải thừa cho khách truy cập ngoài giao diện trang chủ!
if ( is_admin() || PHP_SAPI === 'cli' ) {
	require_once KBDS_PLUGIN_DIR . 'includes/class-kbds-auto-publisher.php';
	KBDS_Auto_Publisher::init();
}

/**
 * Tích hợp Phân hệ Tool Tạo Phiếu Chỉ Căn BĐS vào Menu Quản trị & Admin Bar
 */
add_action( 'admin_menu', 'kbds_register_chi_can_tool_menu', 20 );
function kbds_register_chi_can_tool_menu() {
	add_submenu_page(
		'kbds-data-backup',
		'Tạo Phiếu Chỉ Căn BĐS',
		'🎯 Tạo Phiếu Chỉ Căn',
		'manage_options',
		'kbds-tool-chi-can',
		'kbds_render_chi_can_tool_page'
	);
}

function kbds_render_chi_can_tool_page() {
	$tool_url = home_url( '/chi-can/imperia-sky-park' );
	?>
	<div class="wrap" style="margin: 10px 20px 0 0;">
		<div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
			<h1 style="font-weight: 700; color: #0b2b5e; margin: 0;">🎯 Tool Tạo Phiếu Chỉ Căn Căn Hộ BĐS</h1>
			<a href="<?php echo esc_url( $tool_url ); ?>" target="_blank" class="button button-primary" style="font-weight: 600;">
				Mở toàn màn hình tab mới ↗
			</a>
		</div>
		<iframe src="<?php echo esc_url( $tool_url ); ?>" style="width: 100%; height: calc(100vh - 110px); border: 1px solid #cbd5e1; border-radius: 12px; background: #fff; box-shadow: 0 4px 20px rgba(0,0,0,0.06);"></iframe>
	</div>
	<?php
}

// Nút tắt trên Admin Bar trên cùng
add_action( 'admin_bar_menu', 'kbds_add_chi_can_tool_admin_bar', 100 );
function kbds_add_chi_can_tool_admin_bar( $admin_bar ) {
	if ( ! current_user_can( 'edit_posts' ) ) {
		return;
	}
	$admin_bar->add_node( array(
		'id'    => 'kbds_tool_chi_can',
		'title' => '<span class="ab-icon dashicons dashicons-layout" style="top:2px;"></span> <span class="ab-label" style="font-weight:bold;color:#fcd34d;">Tool Chỉ Căn</span>',
		'href'  => home_url( '/chi-can/imperia-sky-park' ),
		'meta'  => array(
			'target' => '_blank',
			'title'  => 'Mở Tool Tạo Phiếu Chỉ Căn BĐS',
		),
	) );
}

/**
 * Kích hoạt Plugin: Khởi tạo Danh mục chuẩn, Lịch Backup tự động và Rewrite Rules
 */
register_activation_hook( __FILE__, 'kbds_activate_plugin' );

function kbds_activate_plugin() {
	KBDS_Post_Types::seed_default_terms();
	KBDS_Backup_Manager::get_backup_dir();
	KBDS_SEO_Enhancer::configure_seo_plugins_defaults();

	if ( ! wp_next_scheduled( KBDS_Backup_Manager::CRON_HOOK ) ) {
		wp_schedule_event( time() + 300, 'daily', KBDS_Backup_Manager::CRON_HOOK );
	}

	flush_rewrite_rules();
}

/**
 * Dọn dữ liệu mẫu/lỗi hiển thị đồng bộ cho cả Localhost & Live (chạy 1 lần tự động).
 */
add_action( 'init', 'kbds_run_audit_cleanup_20261204', 99 );
function kbds_run_audit_cleanup_20261204() {
	if ( 'done' === get_option( 'kbds_audit_cleanup_20261204' ) ) {
		return;
	}

	// 1. Sửa email chính tả & hotline mẫu trong theme_mods (Header / Topbar)
	foreach ( array( 'theme_mods_flatsome', 'theme_mods_flatsome-child' ) as $opt_name ) {
		$mods = get_option( $opt_name );
		if ( is_array( $mods ) ) {
			$changed = false;
			foreach ( $mods as $k => $v ) {
				if ( is_string( $v ) && ( false !== strpos( $v, 'suport@kenhbatdongsan.vn' ) || false !== strpos( $v, '0909.888.999' ) ) ) {
					$mods[ $k ] = str_replace(
						array( 'suport@kenhbatdongsan.vn', '0909.888.999' ),
						array( 'support@kenhbatdongsan.vn', '0942.655.111' ),
						$v
					);
					$changed = true;
				}
			}
			if ( $changed ) {
				update_option( $opt_name, $mods );
			}
		}
	}

	// 2. Sửa email & gỡ nhãn tĩnh "Đã đăng ký Bộ Công Thương" trong Footer UX Block & Các trang Chính sách/Liên hệ
	global $wpdb;
	$footer_blocks = $wpdb->get_results( "SELECT ID, post_content FROM {$wpdb->posts} WHERE post_type = 'blocks' AND post_name = 'sec-8-footer-chan-trang'" );
	foreach ( $footer_blocks as $fb ) {
		$new_content = str_replace( 'suport@kenhbatdongsan.vn', 'support@kenhbatdongsan.vn', $fb->post_content );
		$new_content = preg_replace( '/<div\s+class="kbds-bct-badge"[^>]*>.*?<\/div>\s*<\/div>/is', '', $new_content );
		$new_content = preg_replace( '/<div\s+class="kbds-bct-badge"[^>]*>.*?BỘ CÔNG THƯƠNG.*?<\/div>/is', '', $new_content );
		if ( $new_content !== $fb->post_content ) {
			$wpdb->update( $wpdb->posts, array( 'post_content' => $new_content ), array( 'ID' => $fb->ID ) );
			clean_post_cache( $fb->ID );
		}
	}

	$email_posts = $wpdb->get_results(
		$wpdb->prepare(
			"SELECT ID, post_content FROM {$wpdb->posts} WHERE post_status = 'publish' AND post_content LIKE %s",
			'%suport@kenhbatdongsan.vn%'
		)
	);
	foreach ( $email_posts as $ep ) {
		$new_c = str_replace( 'suport@kenhbatdongsan.vn', 'support@kenhbatdongsan.vn', $ep->post_content );
		$wpdb->update( $wpdb->posts, array( 'post_content' => $new_c ), array( 'ID' => $ep->ID ) );
		clean_post_cache( $ep->ID );
	}

	// 3. Tạm ẩn mục menu "Chỉ Căn BĐS" & mục con "Imperia Sky Park" (tránh menu đơn lẻ chưa hoàn chỉnh)
	$nav_items = $wpdb->get_results(
		"SELECT ID FROM {$wpdb->posts} WHERE post_type = 'nav_menu_item' AND post_status = 'publish' AND (post_name IN ('chi-can-bds', 'imperia-sky-park') OR post_title IN ('Chỉ Căn BĐS', 'Imperia Sky Park'))"
	);
	foreach ( $nav_items as $ni ) {
		$wpdb->update( $wpdb->posts, array( 'post_status' => 'draft' ), array( 'ID' => $ni->ID ) );
		clean_post_cache( $ni->ID );
	}

	update_option( 'kbds_audit_cleanup_20261204', 'done' );
}

/**
 * Tạm ẩn mục menu "Chỉ Căn BĐS" & "Imperia Sky Park" trực tiếp trên thanh điều hướng (desktop + mobile)
 */
add_filter( 'wp_nav_menu_objects', 'kbds_hide_incomplete_chi_can_menu_items', 20, 2 );
function kbds_hide_incomplete_chi_can_menu_items( $items, $args ) {
	if ( empty( $items ) || is_admin() ) {
		return $items;
	}
	$filtered = array();
	foreach ( $items as $item ) {
		$url   = isset( $item->url ) ? (string) $item->url : '';
		$title = isset( $item->title ) ? trim( wp_strip_all_tags( (string) $item->title ) ) : '';
		if ( false !== strpos( $url, '/chi-can' ) || in_array( $title, array( 'Chỉ Căn BĐS', 'Imperia Sky Park' ), true ) ) {
			continue;
		}
		$filtered[] = $item;
	}
	return $filtered;
}
