<?php
/**
 * Ứng dụng Web Nội Bộ / PWA: Quỹ Căn BĐS (/quy-can/)
 * - Tên App trên màn hình điện thoại: Quỹ Căn BĐS
 * - Bảo mật tuyệt đối: KHÔNG index SEO (noindex, nofollow), KHÔNG public ra website
 * - Chỉ Thành viên (kbds_sale / editor) và Admin đăng nhập mới xem & thao tác được
 * - Hỗ trợ đồng thời: Quản lý Quỹ căn Chuyển nhượng/Cho thuê + Khách hàng CRM (bds_lead)
 */

if ( ! defined( 'ABSPATH' ) ) {
	exit;
}

class KBDS_Inventory_App {

	const REWRITE_VER = '20261210_v1';

	public static function init() {
		add_action( 'init', array( __CLASS__, 'register_rewrites' ), 12 );
		add_filter( 'query_vars', array( __CLASS__, 'add_query_vars' ) );
		add_action( 'template_redirect', array( __CLASS__, 'handle_route' ), 1 );
		add_action( 'wp_loaded', array( __CLASS__, 'maybe_flush_rewrites' ) );

		// Nút Quick Access chỉ hiện cho Admin / Thành viên đã đăng nhập
		add_action( 'wp_footer', array( __CLASS__, 'render_floating_quick_access' ), 95 );

		// Thông báo gọn trên trang danh sách Quỹ Căn Nội Bộ trong WP Admin
		add_action( 'admin_notices', array( __CLASS__, 'render_admin_banner' ) );

		// AJAX Endpoints: Login (nopriv + priv)
		add_action( 'wp_ajax_nopriv_kbds_app_login', array( __CLASS__, 'ajax_login' ) );
		add_action( 'wp_ajax_kbds_app_login', array( __CLASS__, 'ajax_login' ) );

		// AJAX Endpoints: Chỉ dành cho tài khoản đã đăng nhập & được cấp quyền
		add_action( 'wp_ajax_kbds_app_logout', array( __CLASS__, 'ajax_logout' ) );
		add_action( 'wp_ajax_kbds_app_bootstrap', array( __CLASS__, 'ajax_bootstrap' ) );
		add_action( 'wp_ajax_kbds_app_save_unit', array( __CLASS__, 'ajax_save_unit' ) );
		add_action( 'wp_ajax_kbds_app_quick_status', array( __CLASS__, 'ajax_quick_status' ) );
		add_action( 'wp_ajax_kbds_app_delete_unit', array( __CLASS__, 'ajax_delete_unit' ) );
		add_action( 'wp_ajax_kbds_app_push_to_web', array( __CLASS__, 'ajax_push_to_web' ) );
		add_action( 'wp_ajax_kbds_app_leads', array( __CLASS__, 'ajax_leads' ) );
		add_action( 'wp_ajax_kbds_app_update_lead', array( __CLASS__, 'ajax_update_lead' ) );
	}

	/**
	 * Kiểm tra quyền truy cập Quỹ Căn Nội Bộ
	 */
	public static function current_user_can_access() {
		if ( ! is_user_logged_in() ) {
			return false;
		}
		return current_user_can( 'kbds_access_quy_can' ) || current_user_can( 'manage_options' );
	}

	/**
	 * Đăng ký URL sạch /quy-can/, /quy-can/manifest.json, /quy-can/sw.js
	 */
	public static function register_rewrites() {
		add_rewrite_rule( '^quy-can/manifest\.json$', 'index.php?kbds_app_route=manifest', 'top' );
		add_rewrite_rule( '^quy-can/sw\.js$', 'index.php?kbds_app_route=sw', 'top' );
		add_rewrite_rule( '^quy-can/?$', 'index.php?kbds_app_route=app', 'top' );
	}

	public static function add_query_vars( $vars ) {
		$vars[] = 'kbds_app_route';
		return $vars;
	}

	public static function maybe_flush_rewrites() {
		$rules = get_option( 'rewrite_rules' );
		if (
			get_option( 'kbds_app_rewrite_ver' ) !== self::REWRITE_VER
			|| ! is_array( $rules )
			|| ! isset( $rules['^quy-can/?$'] )
		) {
			self::register_rewrites();
			flush_rewrite_rules( false );
			update_option( 'kbds_app_rewrite_ver', self::REWRITE_VER );
		}
	}

	/**
	 * Điều phối request vào PWA Shell / Manifest / Service Worker
	 */
	public static function handle_route() {
		$route = get_query_var( 'kbds_app_route' );
		if ( ! $route ) {
			$req_path = trim( (string) wp_parse_url( $_SERVER['REQUEST_URI'] ?? '', PHP_URL_PATH ), '/' );
			$home_path = trim( (string) wp_parse_url( home_url( '/' ), PHP_URL_PATH ), '/' );
			if ( $home_path && 0 === strpos( $req_path, $home_path . '/' ) ) {
				$req_path = trim( substr( $req_path, strlen( $home_path ) ), '/' );
			} elseif ( $home_path && $req_path === $home_path ) {
				$req_path = '';
			}

			if ( 'quy-can' === $req_path ) {
				$route = 'app';
			} elseif ( 'quy-can/manifest.json' === $req_path ) {
				$route = 'manifest';
			} elseif ( 'quy-can/sw.js' === $req_path ) {
				$route = 'sw';
			}
		}

		if ( ! $route ) {
			return;
		}

		status_header( 200 );
		header( 'X-Robots-Tag: noindex, nofollow, noarchive' );

		if ( 'manifest' === $route ) {
			self::output_manifest();
			exit;
		}
		if ( 'sw' === $route ) {
			self::output_service_worker();
			exit;
		}

		header( 'Cache-Control: no-store, no-cache, must-revalidate, private, max-age=0' );
		header( 'Pragma: no-cache' );
		self::render_app_shell();
		exit;
	}

	/**
	 * Web App Manifest (Icon ngoài màn hình chính: Quỹ Căn BĐS)
	 */
	private static function output_manifest() {
		header( 'Content-Type: application/manifest+json; charset=utf-8' );
		header( 'Cache-Control: public, max-age=3600' );

		$icon_base = KBDS_PLUGIN_URL . 'assets/pwa/';
		$app_path  = wp_parse_url( home_url( '/quy-can/' ), PHP_URL_PATH ) ?: '/quy-can/';

		$manifest = array(
			'id'               => $app_path,
			'name'             => 'Quỹ Căn BĐS - Kênh Bất Động Sản',
			'short_name'       => 'Quỹ Căn BĐS',
			'description'      => 'Hệ thống quản lý Quỹ Căn Chuyển Nhượng, Cho Thuê & Khách Hàng nội bộ.',
			'start_url'        => $app_path,
			'scope'            => $app_path,
			'display'          => 'standalone',
			'orientation'      => 'portrait-primary',
			'background_color' => '#0B2C4D',
			'theme_color'      => '#0B2C4D',
			'lang'             => 'vi',
			'icons'            => array(
				array(
					'src'     => $icon_base . 'icon-192.png',
					'sizes'   => '192x192',
					'type'    => 'image/png',
					'purpose' => 'any',
				),
				array(
					'src'     => $icon_base . 'icon-512.png',
					'sizes'   => '512x512',
					'type'    => 'image/png',
					'purpose' => 'any',
				),
				array(
					'src'     => $icon_base . 'icon-maskable-512.png',
					'sizes'   => '512x512',
					'type'    => 'image/png',
					'purpose' => 'maskable',
				),
			),
		);

		echo wp_json_encode( $manifest, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_PRETTY_PRINT );
	}

	/**
	 * Service Worker tối giản: cho phép cài App Android/Chrome nhưng LUÔN lấy dữ liệu trực tiếp từ server (network-only)
	 */
	private static function output_service_worker() {
		$app_path = wp_parse_url( home_url( '/quy-can/' ), PHP_URL_PATH ) ?: '/quy-can/';
		header( 'Content-Type: application/javascript; charset=utf-8' );
		header( 'Service-Worker-Allowed: ' . $app_path );
		header( 'Cache-Control: no-store, no-cache, must-revalidate, max-age=0' );
		?>
const CACHE_NAME = 'kbds-quy-can-assets-v1';

self.addEventListener('install', (event) => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Network-only cho toàn bộ dữ liệu động (/quy-can/ & admin-ajax.php) để không bao giờ lưu cache thông tin giá/căn cũ
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  event.respondWith(
    fetch(event.request).catch(() => {
      if (event.request.mode === 'navigate') {
        return new Response(
          '<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Mất kết nối</title><body style="font-family:sans-serif;text-align:center;padding:48px 20px;background:#0b2c4d;color:#fff;"><h2>Không có kết nối mạng</h2><p>Vui lòng kiểm tra 4G/Wi-Fi để tải dữ liệu Quỹ Căn mới nhất.</p><button onclick="location.reload()" style="padding:12px 24px;border-radius:10px;border:0;background:#d4af37;color:#0b2c4d;font-weight:700;font-size:15px;">Thử tải lại</button></body></html>',
          { headers: { 'Content-Type': 'text/html; charset=utf-8' } }
        );
      }
      return Response.error();
    })
  );
});
		<?php
	}

	/**
	 * Icon Quick Access chỉ hiển thị cho Thành viên & Admin đã đăng nhập
	 */
	public static function render_floating_quick_access() {
		if ( ! self::current_user_can_access() ) {
			return;
		}
		if ( get_query_var( 'kbds_app_route' ) ) {
			return;
		}
		$app_url = home_url( '/quy-can/' );
		$icon    = KBDS_PLUGIN_URL . 'assets/pwa/icon-180.png';
		?>
		<a href="<?php echo esc_url( $app_url ); ?>"
		   id="kbds-floating-app-btn"
		   title="Mở App Quỹ Căn BĐS Nội Bộ"
		   style="position:fixed;left:16px;bottom:84px;z-index:9990;display:inline-flex;align-items:center;gap:8px;padding:7px 14px 7px 8px;background:linear-gradient(135deg,#0B2C4D 0%,#144272 100%);color:#fff;border:1.5px solid #D4AF37;border-radius:999px;box-shadow:0 8px 24px rgba(11,44,77,0.35);text-decoration:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;font-size:13px;font-weight:700;line-height:1;">
			<img src="<?php echo esc_url( $icon ); ?>" alt="App Quỹ Căn" style="width:24px;height:24px;border-radius:50%;object-fit:cover;display:block;" />
			<span>Quỹ Căn App</span>
		</a>
		<?php
	}

	/**
	 * Banner tiện ích trong WP Admin tại màn hình Quỹ Căn Nội Bộ
	 */
	public static function render_admin_banner() {
		$screen = function_exists( 'get_current_screen' ) ? get_current_screen() : null;
		if ( ! $screen || 'kbds_quy_can' !== $screen->post_type ) {
			return;
		}
		?>
		<div class="notice notice-info" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;padding:12px 16px;">
			<div>
				<strong>📱 Quỹ Căn Nội Bộ (App /quy-can/):</strong> Dữ liệu bạn thêm hoặc sửa tại đây sẽ đồng bộ tức thì lên App điện thoại và <strong>KHÔNG</strong> công khai ra website hay Google.
			</div>
			<a href="<?php echo esc_url( home_url( '/quy-can/' ) ); ?>" target="_blank" class="button button-primary">Mở App Quỹ Căn BĐS ↗</a>
		</div>
		<?php
	}

	/**
	 * Kiểm tra Guard cho các AJAX endpoints
	 */
	private static function guard_ajax_access() {
		check_ajax_referer( 'kbds_app_nonce', 'nonce' );
		if ( ! self::current_user_can_access() ) {
			wp_send_json_error( array( 'message' => 'Bạn chưa đăng nhập hoặc không có quyền truy cập Quỹ Căn Nội Bộ.' ), 403 );
		}
	}

	/**
	 * Đăng nhập trực tiếp trong PWA (không rời giao diện App)
	 */
	public static function ajax_login() {
		check_ajax_referer( 'kbds_app_login_nonce', 'nonce' );

		$username = sanitize_text_field( wp_unslash( $_POST['username'] ?? '' ) );
		$password = (string) ( $_POST['password'] ?? '' );
		$remember = ! empty( $_POST['remember'] );

		if ( '' === $username || '' === $password ) {
			wp_send_json_error( array( 'message' => 'Vui lòng nhập đầy đủ Tên đăng nhập/Email và Mật khẩu.' ), 400 );
		}

		$user = wp_signon( array(
			'user_login'    => $username,
			'user_password' => $password,
			'remember'      => $remember,
		), is_ssl() );

		if ( is_wp_error( $user ) ) {
			wp_send_json_error( array( 'message' => 'Sai tài khoản hoặc mật khẩu. Vui lòng kiểm tra lại!' ), 401 );
		}

		if ( ! user_can( $user, 'kbds_access_quy_can' ) && ! user_can( $user, 'manage_options' ) ) {
			wp_logout();
			wp_send_json_error( array( 'message' => 'Tài khoản của bạn chưa được cấp quyền "Thành viên Quỹ Căn BĐS". Vui lòng báo Admin phân quyền!' ), 403 );
		}

		wp_send_json_success( array( 'message' => 'Đăng nhập thành công!' ) );
	}

	public static function ajax_logout() {
		check_ajax_referer( 'kbds_app_nonce', 'nonce' );
		wp_logout();
		wp_send_json_success( array( 'message' => 'Đã đăng xuất.' ) );
	}

	/**
	 * Nạp toàn bộ danh sách Quỹ căn Nội bộ, Dự án & KPI (kèm Giỏ Web tham khảo nếu được bật)
	 */
	public static function ajax_bootstrap() {
		self::guard_ajax_access();

		$include_web_ref = ! empty( $_POST['include_web_ref'] );

		// 1. Danh sách Dự án từ du_an
		$projects_raw = get_posts( array(
			'post_type'      => 'du_an',
			'posts_per_page' => -1,
			'post_status'    => array( 'publish', 'draft' ),
			'orderby'        => 'title',
			'order'          => 'ASC',
		) );
		$projects = array();
		foreach ( $projects_raw as $p ) {
			$projects[] = array(
				'id'    => (int) $p->ID,
				'title' => html_entity_decode( $p->post_title, ENT_QUOTES, 'UTF-8' ),
			);
		}

		// 2. Danh sách Quỹ căn Nội bộ (kbds_quy_can)
		$internal_posts = get_posts( array(
			'post_type'      => 'kbds_quy_can',
			'posts_per_page' => 250,
			'post_status'    => array( 'publish', 'draft', 'private' ),
			'orderby'        => 'modified',
			'order'          => 'DESC',
		) );

		$units     = array();
		$available = 0;
		$deposited = 0;
		$cn_count  = 0;
		$ct_count  = 0;

		foreach ( $internal_posts as $post ) {
			$u = self::format_internal_unit( $post );
			$units[] = $u;
			if ( 'available' === $u['status'] ) {
				$available++;
			} elseif ( 'deposited' === $u['status'] ) {
				$deposited++;
			}
			if ( 'cho-thue' === $u['tx'] ) {
				$ct_count++;
			} else {
				$cn_count++;
			}
		}

		// 3. Tùy chọn đọc tham khảo Giỏ hàng công khai (bat_dong_san) — Read-only
		$web_units = array();
		if ( $include_web_ref ) {
			$web_posts = get_posts( array(
				'post_type'      => 'bat_dong_san',
				'posts_per_page' => 150,
				'post_status'    => 'publish',
				'orderby'        => 'modified',
				'order'          => 'DESC',
			) );
			foreach ( $web_posts as $wp_post ) {
				$web_units[] = self::format_web_unit_readonly( $wp_post );
			}
		}

		// 4. Đếm số Lead mới (bds_lead)
		$new_leads = get_posts( array(
			'post_type'      => 'bds_lead',
			'posts_per_page' => -1,
			'post_status'    => array( 'publish', 'private', 'draft' ),
			'fields'         => 'ids',
			'meta_query'     => array(
				'relation' => 'OR',
				array(
					'key'   => '_kbds_lead_status',
					'value' => 'new',
				),
				array(
					'key'     => '_kbds_lead_status',
					'compare' => 'NOT EXISTS',
				),
			),
		) );

		$user = wp_get_current_user();
		$role_label = 'Thành viên Quỹ Căn';
		if ( in_array( 'administrator', $user->roles, true ) ) {
			$role_label = 'Quản trị viên (Admin)';
		} elseif ( in_array( 'editor', $user->roles, true ) ) {
			$role_label = 'Biên tập / Quản lý';
		}

		wp_send_json_success( array(
			'user' => array(
				'id'         => (int) $user->ID,
				'name'       => $user->display_name ?: $user->user_login,
				'login'      => $user->user_login,
				'role_label' => $role_label,
				'is_admin'   => current_user_can( 'manage_options' ),
				'can_delete' => current_user_can( 'delete_others_kbds_quy_cans' ),
			),
			'stats' => array(
				'total'     => count( $units ),
				'available' => $available,
				'deposited' => $deposited,
				'cn'        => $cn_count,
				'ct'        => $ct_count,
				'leads_new' => count( $new_leads ),
			),
			'projects'  => $projects,
			'units'     => $units,
			'web_units' => $web_units,
		) );
	}

	/**
	 * Chuẩn hóa Object 1 căn nội bộ trả về App
	 */
	private static function format_internal_unit( $post ) {
		$id        = (int) $post->ID;
		$tx        = get_post_meta( $id, '_kbds_qc_tx', true ) ?: 'chuyen-nhuong';
		$proj_id   = (int) get_post_meta( $id, '_kbds_qc_project_id', true );
		$proj_name = (string) get_post_meta( $id, '_kbds_qc_project_name', true );
		if ( '' === $proj_name && $proj_id > 0 ) {
			$proj_name = html_entity_decode( (string) get_the_title( $proj_id ), ENT_QUOTES, 'UTF-8' );
		}

		$gallery = get_post_meta( $id, '_kbds_qc_gallery', true );
		if ( ! is_array( $gallery ) ) {
			$gallery = array();
		}
		$thumb = get_the_post_thumbnail_url( $id, 'medium_large' );
		if ( $thumb && ! in_array( $thumb, $gallery, true ) ) {
			array_unshift( $gallery, $thumb );
		}

		$author = get_userdata( (int) $post->post_author );

		return array(
			'id'           => $id,
			'source'       => 'internal',
			'title'        => html_entity_decode( $post->post_title, ENT_QUOTES, 'UTF-8' ),
			'tx'           => $tx,
			'project_id'   => $proj_id,
			'project_name' => $proj_name,
			'code'         => (string) get_post_meta( $id, '_kbds_qc_code', true ),
			'type'         => (string) ( get_post_meta( $id, '_kbds_qc_type', true ) ?: 'chung-cu' ),
			'area'         => (string) get_post_meta( $id, '_kbds_qc_area', true ),
			'beds'         => (string) get_post_meta( $id, '_kbds_qc_beds', true ),
			'baths'        => (string) get_post_meta( $id, '_kbds_qc_baths', true ),
			'dir'          => (string) get_post_meta( $id, '_kbds_qc_dir', true ),
			'furniture'    => (string) ( get_post_meta( $id, '_kbds_qc_furniture', true ) ?: 'co-ban' ),
			'legal'        => (string) ( get_post_meta( $id, '_kbds_qc_legal', true ) ?: 'so-hong' ),
			'price_ask'    => (string) get_post_meta( $id, '_kbds_qc_price_ask', true ),
			'price_num'    => (float) get_post_meta( $id, '_kbds_qc_price_num', true ),
			'price_net'    => (string) get_post_meta( $id, '_kbds_qc_price_net', true ),
			'commission'   => (string) get_post_meta( $id, '_kbds_qc_commission', true ),
			'status'       => (string) ( get_post_meta( $id, '_kbds_qc_status', true ) ?: 'available' ),
			'owner_name'   => (string) get_post_meta( $id, '_kbds_qc_owner_name', true ),
			'owner_phone'  => (string) get_post_meta( $id, '_kbds_qc_owner_phone', true ),
			'door_code'    => (string) get_post_meta( $id, '_kbds_qc_door_code', true ),
			'note'         => (string) ( get_post_meta( $id, '_kbds_qc_note', true ) ?: wp_strip_all_tags( $post->post_content ) ),
			'gallery'      => array_values( $gallery ),
			'public_id'    => (int) get_post_meta( $id, '_kbds_qc_public_id', true ),
			'author_id'    => (int) $post->post_author,
			'author_name'  => $author ? ( $author->display_name ?: $author->user_login ) : 'Thành viên',
			'updated_at'   => get_the_modified_date( 'd/m/Y H:i', $id ),
			'can_edit'     => current_user_can( 'edit_post', $id ),
			'can_delete'   => current_user_can( 'delete_post', $id ),
			'admin_url'    => admin_url( 'post.php?post=' . $id . '&action=edit' ),
		);
	}

	/**
	 * Format Giỏ hàng Web công khai (bat_dong_san) ở chế độ Tham khảo Read-only
	 */
	private static function format_web_unit_readonly( $post ) {
		$id        = (int) $post->ID;
		$proj_id   = (int) get_post_meta( $id, '_kbds_parent_project_id', true );
		$proj_name = $proj_id ? html_entity_decode( (string) get_the_title( $proj_id ), ENT_QUOTES, 'UTF-8' ) : 'Độc lập';
		$tx_terms  = wp_get_post_terms( $id, 'loai_giao_dich', array( 'fields' => 'slugs' ) );
		$tx        = ( is_array( $tx_terms ) && in_array( 'cho-thue', $tx_terms, true ) ) ? 'cho-thue' : 'chuyen-nhuong';
		$thumb     = get_the_post_thumbnail_url( $id, 'medium_large' );

		return array(
			'id'           => $id,
			'source'       => 'web_ref',
			'title'        => html_entity_decode( $post->post_title, ENT_QUOTES, 'UTF-8' ),
			'tx'           => $tx,
			'project_id'   => $proj_id,
			'project_name' => $proj_name,
			'code'         => (string) get_post_meta( $id, '_kbds_listing_code', true ),
			'type'         => 'chung-cu',
			'area'         => (string) get_post_meta( $id, '_kbds_area_m2', true ),
			'beds'         => (string) get_post_meta( $id, '_kbds_bedrooms', true ),
			'baths'        => (string) get_post_meta( $id, '_kbds_bathrooms', true ),
			'dir'          => (string) get_post_meta( $id, '_kbds_direction', true ),
			'furniture'    => 'full-noi-that',
			'legal'        => (string) get_post_meta( $id, '_kbds_listing_legal', true ),
			'price_ask'    => (string) get_post_meta( $id, '_kbds_listing_price', true ),
			'price_num'    => (float) get_post_meta( $id, '_kbds_price_billion', true ),
			'price_net'    => '',
			'commission'   => '',
			'status'       => 'available',
			'owner_name'   => 'Giỏ Web Công Khai',
			'owner_phone'  => (string) get_post_meta( $id, '_kbds_contact_phone', true ),
			'door_code'    => '',
			'note'         => wp_trim_words( wp_strip_all_tags( $post->post_content ), 35, '...' ),
			'gallery'      => $thumb ? array( $thumb ) : array(),
			'permalink'    => get_permalink( $id ),
			'updated_at'   => get_the_modified_date( 'd/m/Y H:i', $id ),
			'can_edit'     => false,
			'can_delete'   => false,
		);
	}

	/**
	 * Tạo mới hoặc Cập nhật Căn Nội Bộ (kèm chuyển đổi ảnh đa tấm sang .webp nhẹ)
	 */
	public static function ajax_save_unit() {
		self::guard_ajax_access();

		$unit_id = isset( $_POST['unit_id'] ) ? absint( $_POST['unit_id'] ) : 0;
		if ( $unit_id > 0 ) {
			if ( 'kbds_quy_can' !== get_post_type( $unit_id ) || ! current_user_can( 'edit_post', $unit_id ) ) {
				wp_send_json_error( array( 'message' => 'Bạn không có quyền sửa căn này.' ), 403 );
			}
		} elseif ( ! current_user_can( 'edit_kbds_quy_cans' ) && ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( array( 'message' => 'Bạn không có quyền thêm căn mới.' ), 403 );
		}

		$tx         = sanitize_text_field( wp_unslash( $_POST['tx'] ?? 'chuyen-nhuong' ) );
		$tx         = in_array( $tx, array( 'chuyen-nhuong', 'cho-thue' ), true ) ? $tx : 'chuyen-nhuong';
		$proj_id    = absint( $_POST['project_id'] ?? 0 );
		$proj_name  = sanitize_text_field( wp_unslash( $_POST['project_name'] ?? '' ) );
		if ( $proj_id > 0 && '' === $proj_name ) {
			$p_obj = get_post( $proj_id );
			if ( $p_obj ) {
				$proj_name = html_entity_decode( $p_obj->post_title, ENT_QUOTES, 'UTF-8' );
			}
		}

		$code       = sanitize_text_field( wp_unslash( $_POST['code'] ?? '' ) );
		$type       = sanitize_text_field( wp_unslash( $_POST['type'] ?? 'chung-cu' ) );
		$area       = sanitize_text_field( wp_unslash( $_POST['area'] ?? '' ) );
		$beds       = sanitize_text_field( wp_unslash( $_POST['beds'] ?? '' ) );
		$baths      = sanitize_text_field( wp_unslash( $_POST['baths'] ?? '' ) );
		$dir        = sanitize_text_field( wp_unslash( $_POST['dir'] ?? '' ) );
		$furniture  = sanitize_text_field( wp_unslash( $_POST['furniture'] ?? 'co-ban' ) );
		$legal      = sanitize_text_field( wp_unslash( $_POST['legal'] ?? 'so-hong' ) );
		$price_ask  = sanitize_text_field( wp_unslash( $_POST['price_ask'] ?? '' ) );
		$price_num  = (float) str_replace( ',', '.', (string) ( $_POST['price_num'] ?? 0 ) );
		$price_net  = sanitize_text_field( wp_unslash( $_POST['price_net'] ?? '' ) );
		$commission = sanitize_text_field( wp_unslash( $_POST['commission'] ?? '' ) );
		$status     = sanitize_text_field( wp_unslash( $_POST['status'] ?? 'available' ) );
		$status     = in_array( $status, array( 'available', 'deposited', 'closed', 'paused' ), true ) ? $status : 'available';
		$owner_name  = sanitize_text_field( wp_unslash( $_POST['owner_name'] ?? '' ) );
		$owner_phone = sanitize_text_field( wp_unslash( $_POST['owner_phone'] ?? '' ) );
		$door_code   = sanitize_text_field( wp_unslash( $_POST['door_code'] ?? '' ) );
		$note        = sanitize_textarea_field( wp_unslash( $_POST['note'] ?? '' ) );
		$title       = sanitize_text_field( wp_unslash( $_POST['title'] ?? '' ) );

		if ( '' === $title ) {
			$tx_lbl = ( 'cho-thue' === $tx ) ? 'Cho thuê' : 'Chuyển nhượng';
			$parts  = array( $tx_lbl );
			if ( $beds ) {
				$parts[] = ( 'studio' === strtolower( $beds ) ) ? 'Studio' : $beds . 'PN';
			}
			if ( $proj_name ) {
				$parts[] = $proj_name;
			}
			if ( $code ) {
				$parts[] = '(' . $code . ')';
			}
			if ( '' !== $price_ask ) {
				$parts[] = '- ' . $price_ask;
			}
			$title   = implode( ' ', $parts );
		}

		$post_arr = array(
			'post_type'    => 'kbds_quy_can',
			'post_status'  => 'publish', // CPT private: không bao giờ ra web công khai
			'post_title'   => $title,
			'post_content' => $note,
		);

		if ( $unit_id > 0 ) {
			$post_arr['ID'] = $unit_id;
			$res_id         = wp_update_post( $post_arr, true );
		} else {
			$post_arr['post_author'] = get_current_user_id();
			$res_id                  = wp_insert_post( $post_arr, true );
		}

		if ( is_wp_error( $res_id ) ) {
			wp_send_json_error( array( 'message' => 'Không lưu được dữ liệu: ' . $res_id->get_error_message() ), 500 );
		}

		$meta_map = array(
			'_kbds_qc_tx'           => $tx,
			'_kbds_qc_project_id'   => $proj_id,
			'_kbds_qc_project_name' => $proj_name,
			'_kbds_qc_code'         => $code,
			'_kbds_qc_type'         => $type,
			'_kbds_qc_area'         => $area,
			'_kbds_qc_beds'         => $beds,
			'_kbds_qc_baths'        => $baths,
			'_kbds_qc_dir'          => $dir,
			'_kbds_qc_furniture'    => $furniture,
			'_kbds_qc_legal'        => $legal,
			'_kbds_qc_price_ask'    => $price_ask,
			'_kbds_qc_price_num'    => $price_num,
			'_kbds_qc_price_net'    => $price_net,
			'_kbds_qc_commission'   => $commission,
			'_kbds_qc_status'       => $status,
			'_kbds_qc_owner_name'   => $owner_name,
			'_kbds_qc_owner_phone'  => $owner_phone,
			'_kbds_qc_door_code'    => $door_code,
			'_kbds_qc_note'         => $note,
		);
		foreach ( $meta_map as $k => $v ) {
			update_post_meta( $res_id, $k, $v );
		}

		// Xử lý Gallery giữ lại + Ảnh upload mới (tự động nén sang .webp)
		$kept_raw = wp_unslash( $_POST['existing_gallery'] ?? '[]' );
		$kept     = json_decode( (string) $kept_raw, true );
		$gallery  = array();
		if ( is_array( $kept ) ) {
			foreach ( $kept as $u ) {
				$clean = esc_url_raw( (string) $u );
				if ( $clean ) {
					$gallery[] = $clean;
				}
			}
		}

		if ( ! empty( $_FILES['photos'] ) && ! empty( $_FILES['photos']['name'] ) ) {
			$uploaded_urls = self::handle_multi_webp_upload( $_FILES['photos'], $res_id );
			$gallery       = array_merge( $gallery, $uploaded_urls );
		}

		$gallery = array_values( array_unique( $gallery ) );
		update_post_meta( $res_id, '_kbds_qc_gallery', $gallery );

		$saved_post = get_post( $res_id );
		wp_send_json_success( array(
			'message' => ( $unit_id > 0 ? 'Đã cập nhật căn thành công!' : 'Đã đăng căn mới vào Quỹ Căn Nội Bộ!' ),
			'unit'    => self::format_internal_unit( $saved_post ),
		) );
	}

	/**
	 * Upload nhiều ảnh từ điện thoại -> resize max 1600px -> chuyển sang WebP vào thư mục nội bộ
	 */
	private static function handle_multi_webp_upload( $files, $unit_id ) {
		$upload_dir = wp_upload_dir();
		$ym         = gmdate( 'Y/m' );
		$sub_rel    = 'kbds-quy-can-private/' . $ym;
		$base_dir   = trailingslashit( $upload_dir['basedir'] ) . 'kbds-quy-can-private';
		$target_dir = trailingslashit( $upload_dir['basedir'] ) . $sub_rel;
		$target_url = trailingslashit( $upload_dir['baseurl'] ) . $sub_rel;

		if ( ! is_dir( $target_dir ) ) {
			wp_mkdir_p( $target_dir );
		}
		if ( ! file_exists( $base_dir . '/index.php' ) ) {
			@file_put_contents( $base_dir . '/index.php', "<?php // Silence is golden.\n" );
		}
		if ( ! file_exists( $base_dir . '/.htaccess' ) ) {
			@file_put_contents( $base_dir . '/.htaccess', "Options -Indexes\n<IfModule mod_headers.c>\nHeader set X-Robots-Tag \"noindex, nofollow\"\n</IfModule>\n" );
		}

		$names = is_array( $files['name'] ) ? $files['name'] : array( $files['name'] );
		$tmps  = is_array( $files['tmp_name'] ) ? $files['tmp_name'] : array( $files['tmp_name'] );
		$errs  = is_array( $files['error'] ) ? $files['error'] : array( $files['error'] );
		$sizes = is_array( $files['size'] ) ? $files['size'] : array( $files['size'] );

		$out   = array();
		$count = min( count( $names ), 12 );

		for ( $i = 0; $i < $count; $i++ ) {
			if ( UPLOAD_ERR_OK !== (int) $errs[ $i ] || empty( $tmps[ $i ] ) || (int) $sizes[ $i ] > 15 * 1024 * 1024 ) {
				continue;
			}
			$info = @getimagesize( $tmps[ $i ] );
			if ( ! $info || empty( $info[2] ) ) {
				continue;
			}

			$src = null;
			switch ( $info[2] ) {
				case IMAGETYPE_JPEG:
					$src = @imagecreatefromjpeg( $tmps[ $i ] );
					if ( function_exists( 'exif_read_data' ) ) {
						$exif = @exif_read_data( $tmps[ $i ] );
						if ( $src && ! empty( $exif['Orientation'] ) ) {
							if ( 3 === (int) $exif['Orientation'] ) {
								$src = imagerotate( $src, 180, 0 );
							} elseif ( 6 === (int) $exif['Orientation'] ) {
								$src = imagerotate( $src, -90, 0 );
							} elseif ( 8 === (int) $exif['Orientation'] ) {
								$src = imagerotate( $src, 90, 0 );
							}
						}
					}
					break;
				case IMAGETYPE_PNG:
					$src = @imagecreatefrompng( $tmps[ $i ] );
					break;
				case IMAGETYPE_WEBP:
					if ( function_exists( 'imagecreatefromwebp' ) ) {
						$src = @imagecreatefromwebp( $tmps[ $i ] );
					}
					break;
			}

			if ( ! $src ) {
				continue;
			}

			$ow = imagesx( $src );
			$oh = imagesy( $src );
			$max_side = 1400;
			if ( $ow > $max_side || $oh > $max_side ) {
				$ratio = min( $max_side / $ow, $max_side / $oh );
				$nw    = max( 1, (int) round( $ow * $ratio ) );
				$nh    = max( 1, (int) round( $oh * $ratio ) );
				$dst   = imagecreatetruecolor( $nw, $nh );
				imagealphablending( $dst, false );
				imagesavealpha( $dst, true );
				imagecopyresampled( $dst, $src, 0, 0, 0, 0, $nw, $nh, $ow, $oh );
				imagedestroy( $src );
				$src = $dst;
			}

			$slug_name = 'qc-' . $unit_id . '-' . wp_generate_password( 8, false, false );
			if ( function_exists( 'imagewebp' ) ) {
				$fname = $slug_name . '.webp';
				if ( @imagewebp( $src, trailingslashit( $target_dir ) . $fname, 82 ) ) {
					$out[] = trailingslashit( $target_url ) . $fname;
				}
			} else {
				$fname = $slug_name . '.jpg';
				if ( @imagejpeg( $src, trailingslashit( $target_dir ) . $fname, 85 ) ) {
					$out[] = trailingslashit( $target_url ) . $fname;
				}
			}
			imagedestroy( $src );
		}

		return $out;
	}

	/**
	 * Cập nhật nhanh Trạng thái căn 1 chạm
	 */
	public static function ajax_quick_status() {
		self::guard_ajax_access();

		$unit_id = absint( $_POST['unit_id'] ?? 0 );
		$status  = sanitize_text_field( wp_unslash( $_POST['status'] ?? '' ) );
		if ( ! $unit_id || 'kbds_quy_can' !== get_post_type( $unit_id ) ) {
			wp_send_json_error( array( 'message' => 'Không tìm thấy căn nội bộ.' ), 404 );
		}
		if ( ! current_user_can( 'edit_post', $unit_id ) ) {
			wp_send_json_error( array( 'message' => 'Bạn không có quyền cập nhật căn này.' ), 403 );
		}
		if ( ! in_array( $status, array( 'available', 'deposited', 'closed', 'paused' ), true ) ) {
			wp_send_json_error( array( 'message' => 'Trạng thái không hợp lệ.' ), 400 );
		}

		update_post_meta( $unit_id, '_kbds_qc_status', $status );
		wp_update_post( array( 'ID' => $unit_id ) );

		wp_send_json_success( array(
			'message' => 'Đã cập nhật trạng thái!',
			'unit'    => self::format_internal_unit( get_post( $unit_id ) ),
		) );
	}

	/**
	 * Xóa căn nội bộ (Đưa vào thùng rác - Chỉ Admin / quyền xóa)
	 */
	public static function ajax_delete_unit() {
		self::guard_ajax_access();
		$unit_id = absint( $_POST['unit_id'] ?? 0 );
		if ( ! $unit_id || 'kbds_quy_can' !== get_post_type( $unit_id ) ) {
			wp_send_json_error( array( 'message' => 'Không tìm thấy căn.' ), 404 );
		}
		if ( ! current_user_can( 'delete_post', $unit_id ) ) {
			wp_send_json_error( array( 'message' => 'Chỉ Quản trị viên mới có quyền xóa căn khỏi hệ thống.' ), 403 );
		}
		wp_trash_post( $unit_id );
		wp_send_json_success( array( 'message' => 'Đã chuyển căn vào Thùng rác.' ) );
	}

	/**
	 * Tùy chọn Admin-Only: Đẩy 1 căn nội bộ sang Giỏ hàng công khai (bat_dong_san)
	 * Lưu ý: KHÔNG BAO GIỜ tự động đẩy; nhân viên KHÔNG thấy nút này.
	 */
	public static function ajax_push_to_web() {
		self::guard_ajax_access();
		if ( ! current_user_can( 'manage_options' ) ) {
			wp_send_json_error( array( 'message' => 'Chỉ Admin mới có quyền xuất bản căn ra website công khai.' ), 403 );
		}
		$unit_id = absint( $_POST['unit_id'] ?? 0 );
		$unit_post = get_post( $unit_id );
		if ( ! $unit_post || 'kbds_quy_can' !== $unit_post->post_type ) {
			wp_send_json_error( array( 'message' => 'Không tìm thấy căn nội bộ.' ), 404 );
		}

		$u = self::format_internal_unit( $unit_post );
		$existing_pub = (int) $u['public_id'];
		$pub_args = array(
			'post_type'    => 'bat_dong_san',
			'post_status'  => 'publish',
			'post_title'   => $u['title'],
			'post_content' => wpautop( esc_html( $u['note'] ) ),
		);
		if ( $existing_pub > 0 && 'bat_dong_san' === get_post_type( $existing_pub ) ) {
			$pub_args['ID'] = $existing_pub;
			$pub_id         = wp_update_post( $pub_args, true );
		} else {
			$pub_id = wp_insert_post( $pub_args, true );
		}
		if ( is_wp_error( $pub_id ) ) {
			wp_send_json_error( array( 'message' => $pub_id->get_error_message() ), 500 );
		}

		update_post_meta( $pub_id, '_kbds_parent_project_id', $u['project_id'] );
		update_post_meta( $pub_id, '_kbds_listing_code', $u['code'] );
		update_post_meta( $pub_id, '_kbds_listing_price', $u['price_ask'] );
		update_post_meta( $pub_id, '_kbds_price_billion', $u['price_num'] );
		update_post_meta( $pub_id, '_kbds_area_m2', $u['area'] );
		update_post_meta( $pub_id, '_kbds_bedrooms', $u['beds'] );
		update_post_meta( $pub_id, '_kbds_bathrooms', $u['baths'] );
		update_post_meta( $pub_id, '_kbds_direction', $u['dir'] );
		update_post_meta( $pub_id, '_kbds_listing_legal', 'so-hong' === $u['legal'] ? 'Sổ hồng lâu dài' : 'Hợp đồng mua bán' );
		update_post_meta( $pub_id, '_kbds_is_verified', '1' );

		wp_set_object_terms( $pub_id, array( 'cho-thue' === $u['tx'] ? 'cho-thue' : 'chuyen-nhuong' ), 'loai_giao_dich' );
		if ( $u['project_id'] > 0 ) {
			$kv = wp_get_post_terms( $u['project_id'], 'khu_vuc_bds', array( 'fields' => 'ids' ) );
			if ( ! is_wp_error( $kv ) && ! empty( $kv ) ) {
				wp_set_object_terms( $pub_id, $kv, 'khu_vuc_bds' );
			}
		}

		update_post_meta( $unit_id, '_kbds_qc_public_id', $pub_id );

		wp_send_json_success( array(
			'message'   => 'Đã đồng bộ căn lên Giỏ hàng Website công khai!',
			'public_id' => $pub_id,
			'permalink' => get_permalink( $pub_id ),
		) );
	}

	/**
	 * Danh sách Khách hàng / CRM Leads (bds_lead)
	 */
	public static function ajax_leads() {
		self::guard_ajax_access();

		$leads_posts = get_posts( array(
			'post_type'      => 'bds_lead',
			'posts_per_page' => 150,
			'post_status'    => array( 'publish', 'private', 'draft' ),
			'orderby'        => 'date',
			'order'          => 'DESC',
		) );

		$leads = array();
		foreach ( $leads_posts as $lp ) {
			$id = (int) $lp->ID;
			$st = get_post_meta( $id, '_kbds_lead_status', true ) ?: 'new';
			$leads[] = array(
				'id'           => $id,
				'name'         => html_entity_decode( $lp->post_title, ENT_QUOTES, 'UTF-8' ),
				'phone'        => (string) get_post_meta( $id, '_kbds_lead_phone', true ),
				'email'        => (string) get_post_meta( $id, '_kbds_lead_email', true ),
				'project'      => (string) get_post_meta( $id, '_kbds_lead_project', true ),
				'demand'       => (string) get_post_meta( $id, '_kbds_lead_demand', true ),
				'notes'        => (string) get_post_meta( $id, '_kbds_lead_notes', true ),
				'source_url'   => (string) get_post_meta( $id, '_kbds_lead_source_url', true ),
				'source_title' => (string) get_post_meta( $id, '_kbds_lead_source_title', true ),
				'status'       => $st,
				'created_at'   => get_the_date( 'd/m/Y H:i', $id ),
			);
		}

		wp_send_json_success( array( 'leads' => $leads ) );
	}

	/**
	 * Cập nhật trạng thái chăm sóc & ghi chú khách Lead
	 */
	public static function ajax_update_lead() {
		self::guard_ajax_access();

		$lead_id = absint( $_POST['lead_id'] ?? 0 );
		if ( ! $lead_id || 'bds_lead' !== get_post_type( $lead_id ) ) {
			wp_send_json_error( array( 'message' => 'Không tìm thấy khách hàng này.' ), 404 );
		}

		$status = sanitize_text_field( wp_unslash( $_POST['status'] ?? 'new' ) );
		if ( ! in_array( $status, array( 'new', 'contacted', 'qualified', 'closed', 'archived' ), true ) ) {
			$status = 'new';
		}
		$notes = sanitize_textarea_field( wp_unslash( $_POST['notes'] ?? '' ) );

		update_post_meta( $lead_id, '_kbds_lead_status', $status );
		update_post_meta( $lead_id, '_kbds_lead_notes', $notes );

		wp_send_json_success( array(
			'message' => 'Đã lưu cập nhật chăm sóc khách!',
			'status'  => $status,
			'notes'   => $notes,
		) );
	}

	/**
	 * Render toàn bộ Standalone PWA Shell (/quy-can/)
	 * Không dùng header/footer theme công khai để đạt tốc độ & UX chuẩn App điện thoại
	 */
	private static function render_app_shell() {
		$icon_base    = KBDS_PLUGIN_URL . 'assets/pwa/';
		$manifest_url = home_url( '/quy-can/manifest.json' );
		$sw_url       = home_url( '/quy-can/sw.js' );
		$app_url      = home_url( '/quy-can/' );
		$ajax_url     = admin_url( 'admin-ajax.php' );
		$is_logged_in = is_user_logged_in();
		$has_access   = self::current_user_can_access();
		$login_nonce  = wp_create_nonce( 'kbds_app_login_nonce' );
		$app_nonce    = wp_create_nonce( 'kbds_app_nonce' );
		?>
<!DOCTYPE html>
<html lang="vi">
<head>
	<meta charset="utf-8" />
	<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
	<meta name="robots" content="noindex, nofollow, noarchive" />
	<title>Quỹ Căn BĐS — Quản Lý Nội Bộ</title>

	<!-- PWA & Home Screen Icon Config -->
	<link rel="manifest" href="<?php echo esc_url( $manifest_url ); ?>" />
	<meta name="theme-color" content="#0B2C4D" />
	<meta name="mobile-web-app-capable" content="yes" />
	<meta name="apple-mobile-web-app-capable" content="yes" />
	<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
	<meta name="apple-mobile-web-app-title" content="Quỹ Căn BĐS" />
	<link rel="apple-touch-icon" sizes="180x180" href="<?php echo esc_url( $icon_base . 'icon-180.png' ); ?>" />
	<link rel="icon" type="image/png" sizes="192x192" href="<?php echo esc_url( $icon_base . 'icon-192.png' ); ?>" />

	<style>
		:root {
			--navy: #0B2C4D;
			--navy-2: #123D68;
			--gold: #D4AF37;
			--gold-soft: #FEF9E7;
			--bg: #F1F5F9;
			--card: #FFFFFF;
			--text: #0F172A;
			--muted: #64748B;
			--border: #E2E8F0;
			--green: #16A34A;
			--green-bg: #DCFCE7;
			--amber: #D97706;
			--amber-bg: #FEF3C7;
			--red: #DC2626;
			--red-bg: #FEE2E2;
			--blue: #2563EB;
			--blue-bg: #DBEAFE;
			--safe-top: env(safe-area-inset-top, 0px);
			--safe-bot: env(safe-area-inset-bottom, 0px);
		}
		* { box-sizing: border-box; -webkit-tap-highlight-color: transparent; }
		html, body {
			margin: 0; padding: 0;
			font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
			background: var(--bg); color: var(--text);
			font-size: 14px; line-height: 1.45;
			overscroll-behavior-y: contain;
		}
		button, input, select, textarea { font-family: inherit; font-size: 14px; }
		.hidden { display: none !important; }

		/* LOGIN / DENIED SCREEN */
		.auth-wrap {
			min-height: 100dvh; display: flex; flex-direction: column;
			align-items: center; justify-content: center; padding: 24px 18px;
			background: radial-gradient(circle at top, #17497A 0%, #0B2C4D 58%, #071D34 100%);
		}
		.auth-card {
			width: 100%; max-width: 400px; background: #fff; border-radius: 22px;
			padding: 28px 22px; box-shadow: 0 24px 50px rgba(0,0,0,0.32);
		}
		.auth-logo {
			width: 68px; height: 68px; border-radius: 18px; margin: 0 auto 12px;
			display: block; box-shadow: 0 8px 20px rgba(11,44,77,0.22); border: 2px solid var(--gold);
		}
		.auth-title { margin: 0; text-align: center; font-size: 20px; font-weight: 800; color: var(--navy); }
		.auth-sub { margin: 6px 0 20px; text-align: center; font-size: 12.5px; color: var(--muted); }
		.f-group { margin-bottom: 14px; }
		.f-label { display: block; font-size: 12.5px; font-weight: 700; color: #334155; margin-bottom: 6px; }
		.f-input, .f-select, .f-textarea {
			width: 100%; border: 1.5px solid var(--border); border-radius: 12px;
			padding: 11px 13px; background: #fff; color: var(--text); outline: none;
			transition: border-color .15s, box-shadow .15s;
		}
		.f-input:focus, .f-select:focus, .f-textarea:focus {
			border-color: var(--navy); box-shadow: 0 0 0 3px rgba(11,44,77,0.10);
		}
		.btn-primary {
			width: 100%; border: 0; border-radius: 12px; padding: 13px 16px;
			background: linear-gradient(135deg, #0B2C4D 0%, #15497C 100%);
			color: #fff; font-weight: 700; font-size: 15px; cursor: pointer;
			display: inline-flex; align-items: center; justify-content: center; gap: 8px;
		}
		.btn-gold {
			border: 0; border-radius: 12px; padding: 12px 16px;
			background: linear-gradient(135deg, #D4AF37 0%, #B8911C 100%);
			color: #fff; font-weight: 700; cursor: pointer;
			display: inline-flex; align-items: center; justify-content: center; gap: 6px;
		}
		.alert-err {
			background: var(--red-bg); color: var(--red); border-radius: 10px;
			padding: 10px 12px; font-size: 13px; font-weight: 600; margin-bottom: 14px;
		}

		/* APP SHELL */
		.app-shell { min-height: 100dvh; padding-bottom: calc(74px + var(--safe-bot)); }
		.app-header {
			position: sticky; top: 0; z-index: 40;
			background: linear-gradient(135deg, #0B2C4D 0%, #13406E 100%);
			color: #fff;
			padding: calc(12px + var(--safe-top)) 16px 12px;
			box-shadow: 0 4px 16px rgba(11,44,77,0.22);
		}
		.header-row {
			max-width: 960px; margin: 0 auto; display: flex; align-items: center; justify-content: space-between; gap: 10px;
		}
		.brand-box { display: flex; align-items: center; gap: 10px; min-width: 0; }
		.brand-box img { width: 36px; height: 36px; border-radius: 10px; border: 1.5px solid var(--gold); flex-shrink: 0; }
		.brand-name { font-size: 16px; font-weight: 800; line-height: 1.2; white-space: nowrap; }
		.brand-badge {
			display: inline-block; font-size: 10.5px; color: #FDE68A; font-weight: 600;
		}
		.header-actions { display: flex; align-items: center; gap: 8px; }
		.h-btn {
			background: rgba(255,255,255,0.14); color: #fff; border: 1px solid rgba(255,255,255,0.22);
			border-radius: 10px; padding: 7px 11px; font-size: 12px; font-weight: 700; cursor: pointer;
			text-decoration: none; display: inline-flex; align-items: center; gap: 4px;
		}
		.h-btn-gold { background: var(--gold); color: #0B2C4D; border-color: var(--gold); }

		.container { max-width: 960px; margin: 0 auto; padding: 14px 14px 20px; }

		/* KPI STRIP */
		.kpi-strip {
			display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 12px;
		}
		.kpi-card {
			background: #fff; border-radius: 14px; padding: 10px 8px; text-align: center;
			border: 1px solid var(--border); box-shadow: 0 2px 6px rgba(15,23,42,0.03);
		}
		.kpi-num { font-size: 18px; font-weight: 800; color: var(--navy); line-height: 1.1; }
		.kpi-lbl { font-size: 11px; color: var(--muted); margin-top: 3px; font-weight: 600; }

		/* SEARCH & CHIPS */
		.filter-bar {
			background: #fff; border-radius: 16px; padding: 12px; border: 1px solid var(--border);
			margin-bottom: 14px; box-shadow: 0 2px 8px rgba(15,23,42,0.04);
		}
		.search-row { display: flex; gap: 8px; margin-bottom: 10px; }
		.search-row input { flex: 1; }
		.selects-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 10px; }
		.chip-scroll {
			display: flex; gap: 7px; overflow-x: auto; padding-bottom: 2px; scrollbar-width: none;
		}
		.chip-scroll::-webkit-scrollbar { display: none; }
		.chip {
			flex-shrink: 0; border: 1.5px solid var(--border); background: #F8FAFC; color: #334155;
			border-radius: 999px; padding: 6px 12px; font-size: 12.5px; font-weight: 700; cursor: pointer;
		}
		.chip.active { background: var(--navy); color: #fff; border-color: var(--navy); }
		.chip.gold-active { background: var(--gold-soft); color: #92400E; border-color: var(--gold); }

		/* UNIT CARDS */
		.unit-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(310px, 1fr)); gap: 12px; }
		.u-card {
			background: #fff; border-radius: 16px; border: 1px solid var(--border);
			overflow: hidden; box-shadow: 0 4px 12px rgba(15,23,42,0.05);
			display: flex; flex-direction: column;
		}
		.u-top { display: flex; gap: 12px; padding: 12px; cursor: pointer; }
		.u-thumb {
			width: 88px; height: 88px; border-radius: 12px; object-fit: cover; flex-shrink: 0;
			background: #E2E8F0;
		}
		.u-thumb-empty {
			width: 88px; height: 88px; border-radius: 12px; flex-shrink: 0;
			background: linear-gradient(135deg, #E2E8F0 0%, #CBD5E1 100%);
			display: flex; align-items: center; justify-content: center; color: #475569; font-weight: 800; font-size: 12px; text-align: center; padding: 6px;
		}
		.u-info { flex: 1; min-width: 0; }
		.u-badges { display: flex; flex-wrap: wrap; gap: 5px; margin-bottom: 5px; }
		.b-pill {
			font-size: 10.5px; font-weight: 800; padding: 2px 8px; border-radius: 999px;
			display: inline-flex; align-items: center; gap: 3px;
		}
		.b-cn { background: #E0F2FE; color: #0369A1; }
		.b-ct { background: #F3E8FF; color: #7E22CE; }
		.b-web { background: #FEF3C7; color: #B45309; }
		.st-available { background: var(--green-bg); color: var(--green); }
		.st-deposited { background: var(--amber-bg); color: var(--amber); }
		.st-closed { background: var(--red-bg); color: var(--red); }
		.st-paused { background: #F1F5F9; color: #475569; }
		.u-title {
			font-size: 14.5px; font-weight: 800; color: var(--text); margin: 0 0 4px;
			display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
		}
		.u-meta { font-size: 12px; color: var(--muted); margin-bottom: 5px; }
		.u-price-row { display: flex; align-items: baseline; gap: 8px; flex-wrap: wrap; }
		.u-price { font-size: 16px; font-weight: 900; color: #B91C1C; }
		.u-net { font-size: 11.5px; font-weight: 700; color: #0F766E; background: #CCFBF1; padding: 1px 7px; border-radius: 6px; }
		.u-actions {
			display: grid; grid-template-columns: repeat(3, 1fr); border-top: 1px solid var(--border);
			background: #F8FAFC;
		}
		.u-act-btn {
			border: 0; background: transparent; padding: 10px 6px; font-size: 12px; font-weight: 700;
			color: var(--navy); cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 4px;
			border-right: 1px solid var(--border); text-decoration: none;
		}
		.u-act-btn:last-child { border-right: 0; }
		.u-act-btn:active { background: #E2E8F0; }

		/* FORM SECTION */
		.form-card {
			background: #fff; border-radius: 18px; padding: 18px 16px; border: 1px solid var(--border);
			box-shadow: 0 4px 14px rgba(15,23,42,0.04);
		}
		.sec-title {
			font-size: 15px; font-weight: 800; color: var(--navy); margin: 14px 0 10px;
			padding-bottom: 6px; border-bottom: 1px solid var(--border);
		}
		.sec-title:first-child { margin-top: 0; }
		.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
		.grid-3 { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
		.proj-picker { position: relative; }
		.proj-picker-inp { padding-right: 34px !important; }
		.proj-picker-clear {
			position: absolute; right: 8px; top: 50%; transform: translateY(-50%);
			width: 24px; height: 24px; border-radius: 50%; border: 0;
			background: #E2E8F0; color: #334155; font-size: 12px; font-weight: 800; cursor: pointer;
			display: flex; align-items: center; justify-content: center;
		}
		.proj-picker-menu {
			position: absolute; left: 0; right: 0; top: calc(100% + 4px); z-index: 65;
			background: #fff; border: 1.5px solid #CBD5E1; border-radius: 12px;
			max-height: 240px; overflow-y: auto; box-shadow: 0 12px 28px rgba(15,23,42,0.16);
		}
		.proj-picker-opt {
			width: 100%; text-align: left; border: 0; background: #fff;
			padding: 10px 12px; font-size: 13px; color: var(--text); cursor: pointer;
			border-bottom: 1px solid #F1F5F9; display: block;
		}
		.proj-picker-opt:last-child { border-bottom: 0; }
		.proj-picker-opt:hover, .proj-picker-opt.selected { background: #EFF6FF; color: var(--navy); font-weight: 700; }
		.proj-picker-empty { padding: 12px; text-align: center; font-size: 12.5px; color: var(--muted); }
		.dir-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 7px; }
		.dir-chip {
			border: 1.5px solid var(--border); background: #F8FAFC; color: #334155;
			border-radius: 10px; padding: 9px 6px; font-size: 12.5px; font-weight: 700;
			cursor: pointer; text-align: center; transition: all .12s;
		}
		.dir-chip.active { background: var(--navy); color: #fff; border-color: var(--navy); box-shadow: 0 2px 6px rgba(11,44,77,0.22); }
		.photo-drop {
			display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px;
			width: 100%; border: 2px dashed #94A3B8; border-radius: 14px; padding: 20px 16px;
			text-align: center; background: #F8FAFC; cursor: pointer; margin-bottom: 12px;
			transition: border-color .15s, background .15s;
		}
		.photo-drop:hover, .photo-drop:active { border-color: var(--navy); background: #EFF6FF; }
		.photo-drop-cta {
			display: inline-flex; align-items: center; gap: 7px;
			background: #EFF6FF; color: var(--navy); border: 1px solid #BFDBFE;
			padding: 8px 16px; border-radius: 999px; font-weight: 700; font-size: 13.5px;
		}
		.photo-previews { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin-bottom: 14px; }
		.p-prev-item { position: relative; aspect-ratio: 1; border-radius: 10px; overflow: hidden; border: 1px solid var(--border); }
		.p-prev-item img { width: 100%; height: 100%; object-fit: cover; display: block; }
		.p-del {
			position: absolute; top: 4px; right: 4px; width: 22px; height: 22px; border-radius: 50%;
			background: rgba(15,23,42,0.78); color: #fff; border: 0; font-size: 12px; font-weight: 800; cursor: pointer;
		}

		/* LEAD CARDS */
		.lead-card {
			background: #fff; border-radius: 16px; padding: 14px; border: 1px solid var(--border);
			margin-bottom: 10px; box-shadow: 0 2px 8px rgba(15,23,42,0.04);
		}
		.lead-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-bottom: 8px; }
		.lead-name { font-size: 15px; font-weight: 800; color: var(--navy); margin: 0; }
		.lead-btns { display: flex; gap: 8px; margin: 10px 0; }
		.l-btn {
			flex: 1; text-align: center; padding: 9px 10px; border-radius: 10px; font-weight: 700;
			font-size: 12.5px; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; gap: 5px;
		}
		.l-call { background: var(--green); color: #fff; }
		.l-zalo { background: #0068FF; color: #fff; }

		/* TOP TX SEGMENTED TABS (1. CHO THUÊ / 2. CHUYỂN NHƯỢNG) */
		.tx-tabs {
			display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-bottom: 12px;
		}
		.tx-tab-btn {
			border: 1.5px solid var(--border); background: #fff; color: #334155;
			border-radius: 14px; padding: 11px 10px; font-size: 13.5px; font-weight: 800;
			cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;
			box-shadow: 0 2px 6px rgba(15,23,42,0.04); transition: all .15s;
		}
		.tx-tab-cnt {
			background: #F1F5F9; color: #475569; padding: 1px 8px; border-radius: 999px; font-size: 12px;
		}
		.tx-tab-btn.active-ct {
			background: linear-gradient(135deg, #6B21A8 0%, #7E22CE 100%);
			color: #fff; border-color: #6B21A8; box-shadow: 0 6px 16px rgba(126,34,206,0.25);
		}
		.tx-tab-btn.active-ct .tx-tab-cnt { background: rgba(255,255,255,0.22); color: #fff; }
		.tx-tab-btn.active-cn {
			background: linear-gradient(135deg, #0B2C4D 0%, #0369A1 100%);
			color: #fff; border-color: #0B2C4D; box-shadow: 0 6px 16px rgba(11,44,77,0.25);
		}
		.tx-tab-btn.active-cn .tx-tab-cnt { background: rgba(255,255,255,0.22); color: #fff; }

		/* BOTTOM NAV */
		.bottom-nav {
			position: fixed; left: 0; right: 0; bottom: 0; z-index: 50;
			background: #fff; border-top: 1px solid var(--border);
			padding: 6px 4px calc(6px + var(--safe-bot));
			display: grid; grid-template-columns: repeat(5, 1fr); gap: 2px;
			box-shadow: 0 -4px 20px rgba(15,23,42,0.08);
		}
		.nav-item {
			border: 0; background: transparent; padding: 5px 4px; border-radius: 12px;
			display: flex; flex-direction: column; align-items: center; gap: 2px;
			color: var(--muted); font-size: 11px; font-weight: 700; cursor: pointer; position: relative;
		}
		.nav-item.active { color: var(--navy); background: #EFF6FF; }
		.nav-ico { font-size: 19px; line-height: 1.1; }
		.nav-badge {
			position: absolute; top: 2px; right: 16%; background: var(--red); color: #fff;
			font-size: 10px; font-weight: 800; padding: 1px 5px; border-radius: 999px;
		}

		/* MODAL DETAIL SHEET */
		.modal-backdrop {
			position: fixed; inset: 0; background: rgba(15,23,42,0.62); z-index: 80;
			display: flex; align-items: flex-end; justify-content: center;
		}
		@media (min-width: 720px) { .modal-backdrop { align-items: center; padding: 20px; } }
		.modal-sheet {
			width: 100%; max-width: 640px; max-height: 92dvh; overflow-y: auto;
			background: #fff; border-radius: 22px 22px 0 0; padding: 18px 16px calc(24px + var(--safe-bot));
			box-shadow: 0 -10px 40px rgba(0,0,0,0.25);
		}
		@media (min-width: 720px) { .modal-sheet { border-radius: 22px; } }
		.modal-gallery { display: flex; gap: 8px; overflow-x: auto; margin-bottom: 12px; }
		.modal-gallery img { height: 170px; width: auto; max-width: 85%; border-radius: 12px; object-fit: cover; flex-shrink: 0; }
		.secret-box {
			background: #FFFBEB; border: 1.5px solid #FDE68A; border-radius: 14px; padding: 12px; margin: 12px 0;
		}
		.toast {
			position: fixed; top: 72px; left: 50%; transform: translateX(-50%); z-index: 99;
			background: #0F172A; color: #fff; padding: 10px 18px; border-radius: 999px;
			font-size: 13px; font-weight: 700; box-shadow: 0 10px 25px rgba(0,0,0,0.25);
			max-width: 90%; text-align: center;
		}
		.guide-box {
			background: #EFF6FF; border: 1px solid #BFDBFE; border-radius: 14px; padding: 14px; margin-top: 12px;
		}
		.empty-state {
			background: #fff; border-radius: 16px; padding: 36px 20px; text-align: center;
			color: var(--muted); border: 1px dashed #CBD5E1;
		}
	</style>
</head>
<body>

<?php if ( ! $is_logged_in || ! $has_access ) : ?>
	<div class="auth-wrap">
		<div class="auth-card">
			<img class="auth-logo" src="<?php echo esc_url( $icon_base . 'icon-180.png' ); ?>" alt="Quỹ Căn BĐS" />
			<h1 class="auth-title">Quỹ Căn BĐS Nội Bộ</h1>
			<p class="auth-sub">Cổng quản lý giỏ căn Chuyển nhượng, Cho thuê &amp; Khách hàng dành riêng cho Thành viên &amp; Admin Kênh BĐS.</p>

			<?php if ( $is_logged_in && ! $has_access ) : ?>
				<div class="alert-err">
					Tài khoản hiện tại của bạn chưa được cấp quyền truy cập Quỹ Căn Nội Bộ. Vui lòng liên hệ Admin để gán vai trò <strong>Thành viên Quỹ Căn BĐS</strong>.
				</div>
				<a href="<?php echo esc_url( wp_logout_url( $app_url ) ); ?>" class="btn-primary" style="text-decoration:none;">Đăng xuất &amp; Đổi tài khoản</a>
			<?php else : ?>
				<div id="kbds-login-err" class="alert-err hidden"></div>
				<form id="kbds-login-form">
					<div class="f-group">
						<label class="f-label" for="l_user">Tên đăng nhập hoặc Email</label>
						<input class="f-input" type="text" id="l_user" required autocomplete="username" placeholder="nhanvien hoặc email@..." />
					</div>
					<div class="f-group">
						<label class="f-label" for="l_pass">Mật khẩu</label>
						<input class="f-input" type="password" id="l_pass" required autocomplete="current-password" placeholder="••••••••" />
					</div>
					<label style="display:flex;align-items:center;gap:8px;margin-bottom:16px;font-size:13px;color:#475569;cursor:pointer;">
						<input type="checkbox" id="l_rem" checked /> Ghi nhớ đăng nhập trên điện thoại này
					</label>
					<button type="submit" class="btn-primary" id="l_btn">🔐 Đăng Nhập Vào Quỹ Căn</button>
				</form>
				<p style="text-align:center;font-size:12px;color:#64748B;margin:16px 0 0;">
					🔒 Dữ liệu bảo mật nội bộ • Không công khai ra Google
				</p>
			<?php endif; ?>
		</div>
	</div>
	<script>
	(function(){
		if ('serviceWorker' in navigator) {
			navigator.serviceWorker.register(<?php echo wp_json_encode( $sw_url ); ?>).catch(function(){});
		}
		var form = document.getElementById('kbds-login-form');
		if (!form) return;
		form.addEventListener('submit', function(e){
			e.preventDefault();
			var btn = document.getElementById('l_btn');
			var err = document.getElementById('kbds-login-err');
			err.classList.add('hidden');
			btn.disabled = true;
			btn.textContent = 'Đang xác thực...';

			var fd = new FormData();
			fd.append('action', 'kbds_app_login');
			fd.append('nonce', <?php echo wp_json_encode( $login_nonce ); ?>);
			fd.append('username', document.getElementById('l_user').value.trim());
			fd.append('password', document.getElementById('l_pass').value);
			fd.append('remember', document.getElementById('l_rem').checked ? '1' : '');

			fetch(<?php echo wp_json_encode( $ajax_url ); ?>, { method: 'POST', body: fd, credentials: 'same-origin' })
				.then(r => r.json())
				.then(res => {
					if (res.success) {
						window.location.reload();
					} else {
						err.textContent = (res.data && res.data.message) ? res.data.message : 'Đăng nhập thất bại.';
						err.classList.remove('hidden');
						btn.disabled = false;
						btn.textContent = '🔐 Đăng Nhập Vào Quỹ Căn';
					}
				})
				.catch(() => {
					err.textContent = 'Lỗi kết nối mạng. Vui lòng thử lại!';
					err.classList.remove('hidden');
					btn.disabled = false;
					btn.textContent = '🔐 Đăng Nhập Vào Quỹ Căn';
				});
		});
	})();
	</script>
<?php else : ?>
	<div id="kbds-toast" class="toast hidden"></div>

	<div class="app-shell">
		<header class="app-header">
			<div class="header-row">
				<div class="brand-box">
					<img src="<?php echo esc_url( $icon_base . 'icon-180.png' ); ?>" alt="Logo" />
					<div>
						<div class="brand-name">Quỹ Căn BĐS</div>
						<span class="brand-badge">🔒 Nội bộ · <span id="hdr-user-name">Đang tải...</span></span>
					</div>
				</div>
				<div class="header-actions">
					<button type="button" id="btn-install-pwa" class="h-btn h-btn-gold">📲 Tải App</button>
					<button type="button" id="btn-refresh" class="h-btn" title="Làm mới dữ liệu">↻ Tải lại</button>
				</div>
			</div>
		</header>

		<div id="pwa-install-banner" class="hidden" style="background:linear-gradient(90deg,#FEF9E7 0%,#FFFBEB 100%);border-bottom:1px solid #FDE68A;padding:10px 14px;">
			<div style="max-width:960px;margin:0 auto;display:flex;align-items:center;justify-content:space-between;gap:10px;">
				<div style="font-size:12.5px;color:#78350F;line-height:1.35;">
					<strong>📲 Gắn icon "Quỹ Căn BĐS"</strong> ra màn hình chính để vào 1 chạm như App thật.
				</div>
				<div style="display:flex;align-items:center;gap:6px;flex-shrink:0;">
					<button type="button" id="btn-banner-install" style="border:0;background:#0B2C4D;color:#fff;padding:7px 12px;border-radius:9px;font-size:12px;font-weight:700;cursor:pointer;">Cài ngay</button>
					<button type="button" id="btn-banner-close" style="border:0;background:transparent;color:#92400E;font-size:16px;font-weight:800;cursor:pointer;padding:2px 6px;">✕</button>
				</div>
			</div>
		</div>

		<main class="container">
			<!-- TAB 1 & 2: QUỸ CĂN CHO THUÊ / CHUYỂN NHƯỢNG -->
			<section id="tab-units">
				<div class="tx-tabs" id="tx-tabs">
					<button type="button" class="tx-tab-btn active-ct" data-tx-tab="cho-thue">
						<span>🔑 1. Cho Thuê</span>
						<span class="tx-tab-cnt" id="cnt-tab-ct">0</span>
					</button>
					<button type="button" class="tx-tab-btn" data-tx-tab="chuyen-nhuong">
						<span>🔄 2. Chuyển Nhượng</span>
						<span class="tx-tab-cnt" id="cnt-tab-cn">0</span>
					</button>
				</div>

				<div class="kpi-strip">
					<div class="kpi-card">
						<div class="kpi-num" id="kpi-total">0</div>
						<div class="kpi-lbl" id="kpi-total-lbl">Tổng Cho thuê</div>
					</div>
					<div class="kpi-card">
						<div class="kpi-num" id="kpi-avail" style="color:var(--green);">0</div>
						<div class="kpi-lbl">Đang sẵn</div>
					</div>
					<div class="kpi-card">
						<div class="kpi-num" id="kpi-dep" style="color:var(--amber);">0</div>
						<div class="kpi-lbl">Giữ cọc</div>
					</div>
					<div class="kpi-card">
						<div class="kpi-num" id="kpi-closed" style="color:var(--red);">0</div>
						<div class="kpi-lbl">Đã chốt</div>
					</div>
				</div>

				<div class="filter-bar">
					<div class="search-row">
						<input class="f-input" type="search" id="f-search" placeholder="🔍 Tìm mã căn, dự án, SĐT chủ, ghi chú..." />
					</div>
					<div class="selects-row">
						<div class="proj-picker" id="f-project-picker">
							<input type="hidden" id="f-project" value="" />
							<input class="f-input proj-picker-inp" type="text" id="f-project-search" placeholder="🏢 Tìm / chọn Dự án (VD: kepler)..." autocomplete="off" />
							<button type="button" class="proj-picker-clear hidden" id="f-project-clear" title="Bỏ chọn">✕</button>
							<div class="proj-picker-menu hidden" id="f-project-menu"></div>
						</div>
						<select class="f-select" id="f-beds">
							<option value="">Tất cả Số PN</option>
							<option value="studio">Studio</option>
							<option value="1">1 Phòng ngủ</option>
							<option value="2">2 Phòng ngủ</option>
							<option value="3">3 Phòng ngủ</option>
							<option value="4">4+ Phòng ngủ / Biệt thự</option>
						</select>
					</div>
					<div class="chip-scroll" id="f-chips">
						<button type="button" class="chip active" data-filter="status" data-val="">Tất cả trạng thái</button>
						<button type="button" class="chip" data-filter="status" data-val="available">🟢 Đang sẵn</button>
						<button type="button" class="chip" data-filter="status" data-val="deposited">🟡 Giữ cọc</button>
						<button type="button" class="chip" data-filter="status" data-val="closed">🔴 Đã chốt</button>
						<button type="button" class="chip" id="chip-web-ref">🌐 Kèm Giỏ Web tham khảo</button>
					</div>
				</div>

				<div id="units-list" class="unit-grid"></div>
			</section>

			<!-- TAB 2: ĐĂNG / SỬA CĂN -->
			<section id="tab-form" class="hidden">
				<div class="form-card">
					<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
						<h2 id="form-heading" style="margin:0;font-size:17px;color:var(--navy);">➕ Đăng Căn Mới (Nội Bộ)</h2>
						<button type="button" id="btn-reset-form" class="chip" style="padding:5px 10px;">Làm mới Form</button>
					</div>
					<p style="margin:0 0 14px;font-size:12px;color:#475569;background:#F0F9FF;padding:9px 11px;border-radius:10px;">
						🔒 Căn đăng lên lưu trực tiếp vào <strong>Quỹ Căn Nội Bộ</strong>. Chỉ Admin &amp; Thành viên đăng nhập xem được, <strong>KHÔNG</strong> công khai lên website.
					</p>

					<form id="kbds-unit-form">
						<input type="hidden" id="u-id" value="0" />

						<div class="sec-title">1. Phân loại &amp; Dự án</div>
						<div class="grid-2 f-group">
							<div>
								<label class="f-label">Loại giao dịch *</label>
								<select class="f-select" id="u-tx">
									<option value="chuyen-nhuong">🔄 Chuyển nhượng (Bán)</option>
									<option value="cho-thue">🔑 Cho thuê</option>
								</select>
							</div>
							<div>
								<label class="f-label">Trạng thái quỹ *</label>
								<select class="f-select" id="u-status">
									<option value="available">🟢 Đang sẵn</option>
									<option value="deposited">🟡 Đang giữ cọc</option>
									<option value="closed">🔴 Đã chốt / Đã thuê</option>
									<option value="paused">⚪ Tạm ngưng</option>
								</select>
							</div>
						</div>

						<div class="grid-2 f-group">
							<div>
								<label class="f-label">Chọn Dự án (gõ để tìm nhanh)</label>
								<div class="proj-picker" id="u-project-picker">
									<input type="hidden" id="u-project-id" value="0" />
									<input class="f-input proj-picker-inp" type="text" id="u-project-search" placeholder="Gõ tên dự án (VD: kepler)..." autocomplete="off" />
									<button type="button" class="proj-picker-clear hidden" id="u-project-clear" title="Bỏ chọn">✕</button>
									<div class="proj-picker-menu hidden" id="u-project-menu"></div>
								</div>
							</div>
							<div>
								<label class="f-label">Hoặc nhập Tên Dự án / Khu vực</label>
								<input class="f-input" type="text" id="u-project-name" placeholder="VD: Kepler Land, OCP3, Grand Era..." />
							</div>
						</div>

						<div class="f-group">
							<label class="f-label">Tiêu đề căn (Bỏ trống sẽ tự tạo chuẩn đẹp)</label>
							<input class="f-input" type="text" id="u-title" placeholder="VD: Chuyển nhượng 2PN Kepler Land view công viên - 5.2 tỷ" />
						</div>

						<div class="sec-title">2. Thông số kỹ thuật &amp; Giá</div>
						<div class="grid-2 f-group">
							<div>
								<label class="f-label">Mã căn / Tòa / Phân khu</label>
								<input class="f-input" type="text" id="u-code" placeholder="VD: HH1-1208 hoặc LK5-18" />
							</div>
							<div>
								<label class="f-label">Loại hình</label>
								<select class="f-select" id="u-type">
									<option value="chung-cu">Chung cư</option>
									<option value="nha-pho">Liền kề / Nhà phố</option>
									<option value="biet-thu">Biệt thự</option>
									<option value="shophouse">Shophouse</option>
									<option value="dat-nen">Đất nền</option>
									<option value="van-phong">Văn phòng / Officetel</option>
								</select>
							</div>
						</div>

						<div class="grid-3 f-group">
							<div>
								<label class="f-label">Diện tích (m²)</label>
								<input class="f-input" type="text" id="u-area" placeholder="75" />
							</div>
							<div>
								<label class="f-label">Phòng ngủ</label>
								<input class="f-input" type="text" id="u-beds" placeholder="2" />
							</div>
							<div>
								<label class="f-label">Phòng tắm</label>
								<input class="f-input" type="text" id="u-baths" placeholder="2" />
							</div>
						</div>

						<div class="f-group">
							<label class="f-label">Hướng cửa / Ban công (Chạm để chọn)</label>
							<input type="hidden" id="u-dir" value="" />
							<div class="dir-grid" id="u-dir-chips">
								<button type="button" class="dir-chip" data-dir="Đông">Đông</button>
								<button type="button" class="dir-chip" data-dir="Tây">Tây</button>
								<button type="button" class="dir-chip" data-dir="Nam">Nam</button>
								<button type="button" class="dir-chip" data-dir="Bắc">Bắc</button>
								<button type="button" class="dir-chip" data-dir="Đông Nam">Đông Nam</button>
								<button type="button" class="dir-chip" data-dir="Đông Bắc">Đông Bắc</button>
								<button type="button" class="dir-chip" data-dir="Tây Nam">Tây Nam</button>
								<button type="button" class="dir-chip" data-dir="Tây Bắc">Tây Bắc</button>
							</div>
						</div>

						<div class="grid-2 f-group">
							<div>
								<label class="f-label">Nội thất</label>
								<select class="f-select" id="u-furniture">
									<option value="full-noi-that">Full nội thất</option>
									<option value="co-ban">Cơ bản CĐT</option>
									<option value="nguyen-ban">Thô / Nguyên bản</option>
									<option value="cao-cap">Nội thất cao cấp</option>
								</select>
							</div>
							<div>
								<label class="f-label">Pháp lý</label>
								<select class="f-select" id="u-legal">
									<option value="so-hong">Sổ hồng</option>
									<option value="hdmb">HĐMB</option>
									<option value="cho-so">Chờ sổ</option>
								</select>
							</div>
						</div>

						<div class="grid-2 f-group">
							<div>
								<label class="f-label">Giá chào khách (Không bắt buộc)</label>
								<input class="f-input" type="text" id="u-price-ask" placeholder="VD: 5.2 tỷ hoặc 16 tr/tháng (bỏ trống = Thỏa thuận)" />
							</div>
							<div>
								<label class="f-label">Giá số (Tỷ / Tr) để sắp xếp</label>
								<input class="f-input" type="number" step="0.01" id="u-price-num" placeholder="5.2" />
							</div>
						</div>

						<div class="sec-title">3. Thông tin Nội bộ (Chủ nhà &amp; Hoa hồng)</div>
						<div class="grid-2 f-group">
							<div>
								<label class="f-label">Giá thu nét chủ nhà</label>
								<input class="f-input" type="text" id="u-price-net" placeholder="5.1 tỷ thu về" />
							</div>
							<div>
								<label class="f-label">Hoa hồng / Phí MG</label>
								<input class="f-input" type="text" id="u-commission" placeholder="1% hoặc 1 tháng thuê" />
							</div>
						</div>
						<div class="grid-2 f-group">
							<div>
								<label class="f-label">Tên chủ nhà / Đầu chủ</label>
								<input class="f-input" type="text" id="u-owner-name" placeholder="Anh Tuấn / Đầu chủ Hoa" />
							</div>
							<div>
								<label class="f-label">SĐT chủ nhà / Đầu chủ</label>
								<input class="f-input" type="tel" id="u-owner-phone" placeholder="09..." />
							</div>
						</div>
						<div class="f-group">
							<label class="f-label">Pass cửa / Hướng dẫn xem nhà</label>
							<input class="f-input" type="text" id="u-door-code" placeholder="Pass 1234#, xem ngoài giờ HC báo trước 30p..." />
						</div>
						<div class="f-group">
							<label class="f-label">Ghi chú chi tiết căn (Nội thất, bao phí, hiện trạng)</label>
							<textarea class="f-textarea" id="u-note" rows="3" placeholder="View công viên, khách thuê cũ hết HĐ tháng sau, chủ thiện chí thương lượng..."></textarea>
						</div>

						<div class="sec-title">4. Hình ảnh thực tế (Tự nén .WebP siêu nhẹ)</div>
						<label class="photo-drop" for="u-photos">
							<span class="photo-drop-cta">📷 Thêm ảnh căn hộ (Chụp hoặc chọn từ máy)</span>
							<span style="font-size:12px;color:var(--muted);">Hỗ trợ JPG/PNG/WebP từ iPhone &amp; Android (tối đa 12 ảnh/lần)</span>
							<input type="file" id="u-photos" accept="image/*" multiple class="hidden" />
						</label>
						<div id="u-photo-previews" class="photo-previews"></div>

						<button type="submit" class="btn-primary" id="btn-save-unit">💾 Lưu Căn Vào Quỹ Nội Bộ</button>
					</form>
				</div>
			</section>

			<!-- TAB 3: KHÁCH HÀNG CRM (bds_lead) -->
			<section id="tab-leads" class="hidden">
				<div class="filter-bar">
					<div class="search-row">
						<input class="f-input" type="search" id="l-search" placeholder="🔍 Tìm tên khách, SĐT, dự án quan tâm..." />
					</div>
					<div class="chip-scroll" id="l-chips">
						<button type="button" class="chip active" data-lstatus="">Tất cả khách</button>
						<button type="button" class="chip" data-lstatus="new">🟢 Mới ĐK</button>
						<button type="button" class="chip" data-lstatus="contacted">🔵 Đang tư vấn</button>
						<button type="button" class="chip" data-lstatus="qualified">⭐ Khách nét</button>
						<button type="button" class="chip" data-lstatus="closed">🏆 Đã chốt</button>
					</div>
				</div>
				<div id="leads-list"></div>
			</section>

			<!-- TAB 4: TÀI KHOẢN & CÀI ĐẶT ICON ĐIỆN THOẠI -->
			<section id="tab-account" class="hidden">
				<div class="form-card" style="margin-bottom:14px;">
					<div style="display:flex;align-items:center;gap:12px;margin-bottom:14px;">
						<img src="<?php echo esc_url( $icon_base . 'icon-180.png' ); ?>" alt="App" style="width:52px;height:52px;border-radius:14px;border:1.5px solid var(--gold);" />
						<div>
							<div style="font-size:16px;font-weight:800;color:var(--navy);" id="acc-name">—</div>
							<div style="font-size:12.5px;color:var(--muted);" id="acc-role">—</div>
						</div>
					</div>
					<div id="acc-admin-links" class="hidden" style="display:grid;gap:8px;margin-bottom:12px;">
						<a href="<?php echo esc_url( admin_url( 'edit.php?post_type=kbds_quy_can' ) ); ?>" target="_blank" class="chip" style="text-align:center;text-decoration:none;padding:10px;">🖥️ Mở Quản trị Quỹ Căn trên Web Admin ↗</a>
						<a href="<?php echo esc_url( admin_url( 'user-new.php' ) ); ?>" target="_blank" class="chip" style="text-align:center;text-decoration:none;padding:10px;">👤 Tạo thêm tài khoản Thành viên (Chọn vai trò Thành viên Quỹ Căn BĐS) ↗</a>
					</div>
					<button type="button" id="btn-logout" class="btn-primary" style="background:#DC2626;">🚪 Đăng xuất tài khoản</button>
				</div>

				<div class="form-card">
					<h3 style="margin:0 0 8px;color:var(--navy);font-size:15px;">📲 Cách gắn Icon "Quỹ Căn BĐS" ra màn hình điện thoại</h3>
					<p style="margin:0 0 10px;font-size:12.5px;color:var(--muted);">Nhân viên mở đúng đường dẫn <strong><?php echo esc_html( $app_url ); ?></strong> một lần và làm 3 bước dưới đây để dùng như App thật:</p>
					<div class="guide-box" style="margin-top:0;margin-bottom:10px;">
						<strong>🍎 Trên iPhone / iPad (Trình duyệt Safari):</strong><br/>
						1. Mở link <code>/quy-can/</code> bằng <strong>Safari</strong>.<br/>
						2. Bấm nút <strong>Chia sẻ</strong> (ô vuông mũi tên hướng lên ở đáy màn hình).<br/>
						3. Chọn <strong>"Thêm vào MH chính" (Add to Home Screen)</strong> → giữ nguyên tên <strong>Quỹ Căn BĐS</strong> → Bấm <strong>Thêm</strong>.
					</div>
					<div class="guide-box" style="background:#F0FDF4;border-color:#BBF7D0;">
						<strong>🤖 Trên Android (Trình duyệt Chrome):</strong><br/>
						1. Mở link <code>/quy-can/</code> bằng <strong>Chrome</strong>.<br/>
						2. Bấm dấu <strong>3 chấm (⋮)</strong> góc trên bên phải (hoặc nút <strong>📲 Cài App</strong> trên thanh tiêu đề nếu hiện).<br/>
						3. Chọn <strong>"Thêm vào Màn hình chính" / "Cài đặt ứng dụng"</strong> → Xác nhận.
					</div>
				</div>
			</section>
		</main>

		<!-- BOTTOM NAVIGATION (5 MỤC TÁCH RÕ CHO THUÊ & CHUYỂN NHƯỢNG) -->
		<nav class="bottom-nav">
			<button type="button" class="nav-item active" data-tab="thue">
				<span class="nav-ico">🔑</span>
				<span>Cho Thuê</span>
			</button>
			<button type="button" class="nav-item" data-tab="ban">
				<span class="nav-ico">🔄</span>
				<span>Chuyển Nhượng</span>
			</button>
			<button type="button" class="nav-item" data-tab="form">
				<span class="nav-ico">➕</span>
				<span>Đăng Căn</span>
			</button>
			<button type="button" class="nav-item" data-tab="leads">
				<span class="nav-ico">👥</span>
				<span>Lead</span>
				<span class="nav-badge hidden" id="nav-lead-badge">0</span>
			</button>
			<button type="button" class="nav-item" data-tab="account">
				<span class="nav-ico">👤</span>
				<span>Tài Khoản</span>
			</button>
		</nav>
	</div>

	<!-- MODAL CHI TIẾT CĂN -->
	<div id="unit-modal" class="modal-backdrop hidden">
		<div class="modal-sheet" id="unit-modal-body"></div>
	</div>

	<script>
	(function(){
		const APP_URL  = <?php echo wp_json_encode( $app_url ); ?>;
		const APP_PATH = <?php echo wp_json_encode( wp_parse_url( $app_url, PHP_URL_PATH ) ?: '/quy-can/' ); ?>;
		if ('serviceWorker' in navigator) {
			navigator.serviceWorker.register(<?php echo wp_json_encode( $sw_url ); ?>, { scope: APP_PATH }).catch(function(){});
		}

		// Cài App / Thêm icon ra màn hình điện thoại (Hỗ trợ cả Android Chrome, iPhone Safari & cảnh báo In-App Browser Zalo/FB)
		let deferredPrompt = null;
		const installBtn   = document.getElementById('btn-install-pwa');
		const bannerEl     = document.getElementById('pwa-install-banner');
		const bannerBtn    = document.getElementById('btn-banner-install');
		const bannerClose  = document.getElementById('btn-banner-close');
		const isStandalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;

		if (isStandalone) {
			installBtn.classList.add('hidden');
		} else if (!sessionStorage.getItem('kbds_hide_install_banner')) {
			bannerEl.classList.remove('hidden');
		}

		if (bannerClose) {
			bannerClose.addEventListener('click', () => {
				bannerEl.classList.add('hidden');
				sessionStorage.setItem('kbds_hide_install_banner', '1');
			});
		}

		window.addEventListener('beforeinstallprompt', (e) => {
			e.preventDefault();
			deferredPrompt = e;
			installBtn.classList.remove('hidden');
			installBtn.textContent = '📲 Cài App';
			if (bannerBtn) bannerBtn.textContent = 'Cài đặt ngay';
		});

		window.addEventListener('appinstalled', () => {
			deferredPrompt = null;
			installBtn.classList.add('hidden');
			bannerEl.classList.add('hidden');
			toast('Đã cài App Quỹ Căn BĐS lên màn hình chính!');
		});

		function openInstallGuideModal() {
			const ua         = navigator.userAgent || '';
			const isInApp    = /Zalo|FBAN|FBAV|Messenger|Instagram|Line|TikTok/i.test(ua);
			const isIOS      = /iPad|iPhone|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
			const modal      = document.getElementById('unit-modal');
			const body       = document.getElementById('unit-modal-body');

			let guideHtml = '';
			if (isInApp) {
				guideHtml = `
					<div style="background:#FEF2F2;border:1.5px solid #FECACA;border-radius:14px;padding:14px;margin-bottom:12px;color:#991B1B;">
						<strong>⚠️ Bạn đang mở link bên trong Zalo / Facebook!</strong><br/>
						Trình duyệt bên trong Zalo/Facebook bị khóa tính năng tạo icon App ra màn hình điện thoại.
					</div>
					<div class="guide-box" style="margin-top:0;">
						<strong>Cách cài đúng chỉ trong 10 giây:</strong><br/>
						1. Bấm dấu <strong>3 chấm (⋯ hoặc ⋮)</strong> ở góc trên bên phải.<br/>
						2. Chọn <strong>"Mở bằng ${isIOS ? 'Safari' : 'Chrome / Trình duyệt'}"</strong>.<br/>
						3. Hoặc bấm nút bên dưới để Copy link rồi dán vào <strong>${isIOS ? 'Safari' : 'Chrome'}</strong>:
					</div>
					<button type="button" id="m-copy-app-url" class="btn-gold" style="width:100%;margin-top:12px;">📋 Copy Link App (/quy-can/)</button>
				`;
			} else if (isIOS) {
				guideHtml = `
					<div class="guide-box" style="margin-top:0;">
						<strong>🍎 Hướng dẫn cài App trên iPhone / iPad (Safari):</strong><br/><br/>
						<strong>Bước 1:</strong> Bấm nút <strong>Chia sẻ (biểu tượng ô vuông có mũi tên hướng lên ⬆️)</strong> ở thanh công cụ dưới cùng màn hình Safari.<br/><br/>
						<strong>Bước 2:</strong> Kéo danh sách xuống và chọn <strong>"Thêm vào MH chính" (Add to Home Screen)</strong>.<br/><br/>
						<strong>Bước 3:</strong> Giữ nguyên tên <strong>Quỹ Căn BĐS</strong> → Bấm <strong>Thêm (Add)</strong> ở góc trên bên phải.
					</div>
					<p style="font-size:12px;color:var(--muted);margin:10px 0 0;">💡 Nếu đang mở bằng Chrome trên iPhone, hãy copy link này mở lại bằng <strong>Safari</strong> (Apple chỉ cho Safari thêm icon ra màn hình chính).</p>
					<button type="button" id="m-copy-app-url" class="chip" style="width:100%;padding:10px;margin-top:10px;">📋 Copy Link mở trên Safari</button>
				`;
			} else {
				guideHtml = `
					<div class="guide-box" style="margin-top:0;background:#F0FDF4;border-color:#BBF7D0;">
						<strong>🤖 Hướng dẫn cài App trên Android (Chrome / Samsung):</strong><br/><br/>
						<strong>Bước 1:</strong> Bấm vào biểu tượng <strong>3 chấm (⋮)</strong> ở góc trên bên phải trình duyệt Chrome.<br/><br/>
						<strong>Bước 2:</strong> Chọn <strong>"Thêm vào màn hình chính"</strong> hoặc <strong>"Cài đặt ứng dụng"</strong>.<br/><br/>
						<strong>Bước 3:</strong> Bấm <strong>Cài đặt / Thêm</strong> → Icon <strong>Quỹ Căn BĐS</strong> sẽ xuất hiện ngoài màn hình điện thoại ngay cạnh Zalo, Facebook.
					</div>
					<button type="button" id="m-copy-app-url" class="chip" style="width:100%;padding:10px;margin-top:10px;">📋 Copy Link App (/quy-can/)</button>
				`;
			}

			body.innerHTML = `
				<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
					<strong style="font-size:16px;color:var(--navy);">📲 Cài Icon "Quỹ Căn BĐS"</strong>
					<button type="button" id="m-close-btn" style="border:0;background:#F1F5F9;width:32px;height:32px;border-radius:50%;font-weight:800;cursor:pointer;">✕</button>
				</div>
				${guideHtml}
			`;
			modal.classList.remove('hidden');
			document.getElementById('m-close-btn').onclick = () => modal.classList.add('hidden');
			const cpBtn = document.getElementById('m-copy-app-url');
			if (cpBtn) {
				cpBtn.onclick = () => copyText(APP_URL, 'Đã copy link App! Dán vào Safari/Chrome để cài.');
			}
		}

		async function handleInstallClick() {
			if (deferredPrompt) {
				deferredPrompt.prompt();
				const choice = await deferredPrompt.userChoice;
				if (choice && choice.outcome === 'accepted') {
					deferredPrompt = null;
					installBtn.classList.add('hidden');
					bannerEl.classList.add('hidden');
					return;
				}
			}
			openInstallGuideModal();
		}

		installBtn.addEventListener('click', handleInstallClick);
		if (bannerBtn) bannerBtn.addEventListener('click', handleInstallClick);

		const AJAX_URL = <?php echo wp_json_encode( $ajax_url ); ?>;
		const NONCE    = <?php echo wp_json_encode( $app_nonce ); ?>;

		const STATE = {
			user: null,
			projects: [],
			units: [],
			webUnits: [],
			leads: [],
			leadsLoaded: false,
			includeWebRef: false,
			filter: { search: '', projectId: '', projectQuery: '', beds: '', tx: 'cho-thue', status: '' },
			leadFilter: { search: '', status: '' },
			keptGallery: [],
			newFiles: []
		};

		const STATUS_MAP = {
			available: { label: '🟢 Đang sẵn', cls: 'st-available' },
			deposited: { label: '🟡 Giữ cọc', cls: 'st-deposited' },
			closed:    { label: '🔴 Đã chốt', cls: 'st-closed' },
			paused:    { label: '⚪ Tạm ngưng', cls: 'st-paused' }
		};
		const FURN_MAP = {
			'nguyen-ban': 'Thô / Nguyên bản CĐT',
			'co-ban': 'Nội thất cơ bản',
			'full-noi-that': 'Full nội thất đẹp',
			'cao-cap': 'Nội thất cao cấp'
		};
		const LEGAL_MAP = {
			'so-hong': 'Sổ hồng / Sổ đỏ',
			'hdmb': 'HĐMB trực tiếp',
			'cho-so': 'Đang chờ sổ'
		};
		const LEAD_STATUS = {
			'new': '🟢 Mới ĐK',
			'contacted': '🔵 Đang tư vấn',
			'qualified': '⭐ Khách nét',
			'closed': '🏆 Đã chốt',
			'archived': '⚪ Tạm hoãn'
		};

		function toast(msg) {
			const el = document.getElementById('kbds-toast');
			el.textContent = msg;
			el.classList.remove('hidden');
			clearTimeout(el._t);
			el._t = setTimeout(() => el.classList.add('hidden'), 2600);
		}

		function esc(s) {
			return String(s == null ? '' : s)
				.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
		}

		async function postAjax(action, data) {
			const fd = data instanceof FormData ? data : new FormData();
			fd.set('action', action);
			fd.set('nonce', NONCE);
			if (!(data instanceof FormData) && data) {
				Object.keys(data).forEach(k => fd.set(k, data[k]));
			}
			const r = await fetch(AJAX_URL, { method: 'POST', body: fd, credentials: 'same-origin' });
			return await r.json();
		}

		function updateTxSectionUI() {
			const tx = STATE.filter.tx || 'cho-thue';
			const isCT = tx === 'cho-thue';
			let allUnits = [...STATE.units];
			if (STATE.includeWebRef && STATE.webUnits.length) {
				allUnits = allUnits.concat(STATE.webUnits);
			}
			const ctCount = allUnits.filter(u => u.tx === 'cho-thue').length;
			const cnCount = allUnits.filter(u => u.tx !== 'cho-thue').length;
			document.getElementById('cnt-tab-ct').textContent = ctCount;
			document.getElementById('cnt-tab-cn').textContent = cnCount;

			const curList = allUnits.filter(u => isCT ? u.tx === 'cho-thue' : u.tx !== 'cho-thue');
			document.getElementById('kpi-total-lbl').textContent = isCT ? 'Tổng Cho thuê' : 'Tổng Chuyển nhượng';
			document.getElementById('kpi-total').textContent     = curList.length;
			document.getElementById('kpi-avail').textContent     = curList.filter(u => u.status === 'available').length;
			document.getElementById('kpi-dep').textContent       = curList.filter(u => u.status === 'deposited').length;
			document.getElementById('kpi-closed').textContent    = curList.filter(u => u.status === 'closed').length;

			const btnCt = document.querySelector('#tx-tabs [data-tx-tab="cho-thue"]');
			const btnCn = document.querySelector('#tx-tabs [data-tx-tab="chuyen-nhuong"]');
			if (btnCt) btnCt.classList.toggle('active-ct', isCT);
			if (btnCn) btnCn.classList.toggle('active-cn', !isCT);
		}

		function switchTab(tab) {
			if (tab === 'thue') {
				STATE.filter.tx = 'cho-thue';
			} else if (tab === 'ban') {
				STATE.filter.tx = 'chuyen-nhuong';
			}
			const domTab = (tab === 'thue' || tab === 'ban') ? 'units' : tab;
			['units', 'form', 'leads', 'account'].forEach(t => {
				document.getElementById('tab-' + t).classList.toggle('hidden', t !== domTab);
			});
			document.querySelectorAll('.nav-item').forEach(btn => {
				btn.classList.toggle('active', btn.dataset.tab === tab);
			});
			if (tab === 'thue' || tab === 'ban') {
				updateTxSectionUI();
				renderUnits();
			} else if (tab === 'form' && document.getElementById('u-id').value === '0') {
				document.getElementById('u-tx').value = STATE.filter.tx || 'cho-thue';
			} else if (tab === 'leads' && !STATE.leadsLoaded) {
				loadLeads();
			}
			window.scrollTo({ top: 0, behavior: 'smooth' });
		}

		document.querySelectorAll('.nav-item').forEach(btn => {
			btn.addEventListener('click', () => switchTab(btn.dataset.tab));
		});
		document.getElementById('tx-tabs').addEventListener('click', (e) => {
			const b = e.target.closest('[data-tx-tab]');
			if (!b) return;
			switchTab(b.dataset.txTab === 'cho-thue' ? 'thue' : 'ban');
		});

		async function bootstrap() {
			const res = await postAjax('kbds_app_bootstrap', {
				include_web_ref: STATE.includeWebRef ? '1' : ''
			});
			if (!res.success) {
				toast((res.data && res.data.message) || 'Lỗi tải dữ liệu');
				return;
			}
			const d = res.data;
			STATE.user     = d.user;
			STATE.projects = d.projects || [];
			STATE.units    = d.units || [];
			STATE.webUnits = d.web_units || [];

			document.getElementById('hdr-user-name').textContent = d.user.name;
			document.getElementById('acc-name').textContent      = d.user.name + ' (@' + d.user.login + ')';
			document.getElementById('acc-role').textContent      = d.user.role_label;
			document.getElementById('acc-admin-links').classList.toggle('hidden', !d.user.is_admin);

			const lb = document.getElementById('nav-lead-badge');
			if (d.stats.leads_new > 0) {
				lb.textContent = d.stats.leads_new;
				lb.classList.remove('hidden');
			} else {
				lb.classList.add('hidden');
			}

			populateProjects();
			updateTxSectionUI();
			renderUnits();
		}

		function normText(s) {
			return String(s || '')
				.normalize('NFD')
				.replace(/[\u0300-\u036f]/g, '')
				.replace(/đ/gi, 'd')
				.toLowerCase()
				.trim();
		}

		function initProjectPicker(cfg) {
			const wrap   = document.getElementById(cfg.wrapId);
			const hidden = document.getElementById(cfg.hiddenId);
			const inp    = document.getElementById(cfg.inputId);
			const clr    = document.getElementById(cfg.clearId);
			const menu   = document.getElementById(cfg.menuId);

			function renderMenu(q) {
				const nq = normText(q);
				const matches = STATE.projects.filter(p => !nq || normText(p.title).includes(nq));
				let html = `<button type="button" class="proj-picker-opt ${hidden.value === cfg.emptyVal ? 'selected' : ''}" data-pid="${cfg.emptyVal}">${esc(cfg.emptyLabel)}</button>`;
				if (!matches.length) {
					html += '<div class="proj-picker-empty">Không tìm thấy dự án phù hợp</div>';
				} else {
					html += matches.map(p => `<button type="button" class="proj-picker-opt ${String(hidden.value) === String(p.id) ? 'selected' : ''}" data-pid="${p.id}" data-ptitle="${esc(p.title)}">${esc(p.title)}</button>`).join('');
				}
				menu.innerHTML = html;
			}

			function setVal(id, title, silent) {
				hidden.value = String(id != null ? id : cfg.emptyVal);
				inp.value    = (hidden.value && hidden.value !== cfg.emptyVal) ? (title || '') : '';
				clr.classList.toggle('hidden', !inp.value);
				menu.classList.add('hidden');
				if (!silent && cfg.onChange) cfg.onChange(hidden.value, title || '', '');
			}

			inp.addEventListener('focus', () => {
				renderMenu(inp.value);
				menu.classList.remove('hidden');
			});
			inp.addEventListener('input', () => {
				clr.classList.toggle('hidden', !inp.value);
				if (!inp.value.trim()) hidden.value = cfg.emptyVal;
				renderMenu(inp.value);
				menu.classList.remove('hidden');
				if (cfg.onType) cfg.onType(inp.value);
			});
			menu.addEventListener('click', (e) => {
				const opt = e.target.closest('[data-pid]');
				if (!opt) return;
				const pid = opt.dataset.pid;
				setVal(pid, pid === cfg.emptyVal ? '' : opt.dataset.ptitle, false);
			});
			clr.addEventListener('click', () => {
				setVal(cfg.emptyVal, '', false);
				if (cfg.onType) cfg.onType('');
			});
			document.addEventListener('click', (e) => {
				if (!wrap.contains(e.target)) menu.classList.add('hidden');
			});

			return {
				syncFromHidden() {
					const found = STATE.projects.find(p => String(p.id) === String(hidden.value));
					inp.value = found ? found.title : '';
					clr.classList.toggle('hidden', !inp.value);
				},
				setVal
			};
		}

		const fProjPicker = initProjectPicker({
			wrapId: 'f-project-picker', hiddenId: 'f-project', inputId: 'f-project-search',
			clearId: 'f-project-clear', menuId: 'f-project-menu',
			emptyVal: '', emptyLabel: '🏢 Tất cả Dự án',
			onChange(val) {
				STATE.filter.projectId = val;
				STATE.filter.projectQuery = '';
				renderUnits();
			},
			onType(txt) {
				STATE.filter.projectId = '';
				STATE.filter.projectQuery = txt;
				renderUnits();
			}
		});

		const uProjPicker = initProjectPicker({
			wrapId: 'u-project-picker', hiddenId: 'u-project-id', inputId: 'u-project-search',
			clearId: 'u-project-clear', menuId: 'u-project-menu',
			emptyVal: '0', emptyLabel: '-- Dự án ngoài / Nhà phố --',
			onChange(val, title) {
				const pn = document.getElementById('u-project-name');
				if (val !== '0' && title && !pn.value.trim()) pn.value = title;
			}
		});

		function populateProjects() {
			fProjPicker.syncFromHidden();
			uProjPicker.syncFromHidden();
		}

		function getFilteredUnits() {
			let list = [...STATE.units];
			if (STATE.includeWebRef && STATE.webUnits.length) {
				list = list.concat(STATE.webUnits);
			}
			const q  = normText(STATE.filter.search);
			const pq = normText(STATE.filter.projectQuery);
			return list.filter(u => {
				if (STATE.filter.tx && u.tx !== STATE.filter.tx) return false;
				if (STATE.filter.status && u.status !== STATE.filter.status) return false;
				if (STATE.filter.projectId && String(u.project_id) !== String(STATE.filter.projectId)) return false;
				if (pq) {
					const projHay = normText((u.project_name || '') + ' ' + (u.title || ''));
					if (!projHay.includes(pq)) return false;
				}
				if (STATE.filter.beds) {
					const b = String(u.beds || '').toLowerCase();
					if (STATE.filter.beds === '4') {
						if (!(parseInt(b, 10) >= 4)) return false;
					} else if (b !== STATE.filter.beds) {
						return false;
					}
				}
				if (q) {
					const hay = normText([u.title, u.project_name, u.code, u.owner_name, u.owner_phone, u.note, u.price_ask].join(' '));
					if (!hay.includes(q)) return false;
				}
				return true;
			});
		}

		function buildZaloPitch(u) {
			const txLabel = u.tx === 'cho-thue' ? 'CHO THUÊ' : 'CHUYỂN NHƯỢNG GIÁ TỐT';
			const lines = [
				`🏡 ${txLabel}${u.project_name ? ' — ' + u.project_name : ''}`,
				u.code ? `📍 Mã căn: ${u.code}` : '',
				`📐 Thông số: ${u.area ? u.area + 'm²' : ''}${u.beds ? ' · ' + u.beds + 'PN' : ''}${u.baths ? ' · ' + u.baths + 'WC' : ''}${u.dir ? ' · Hướng ' + u.dir : ''}`,
				u.furniture ? `🛋️ Nội thất: ${FURN_MAP[u.furniture] || u.furniture}` : '',
				u.legal ? `📄 Pháp lý: ${LEGAL_MAP[u.legal] || u.legal}` : '',
				`💰 Giá chào: ${u.price_ask || 'Thỏa thuận / Liên hệ'}`,
				u.note ? `✨ Ghi chú: ${u.note}` : '',
				`📞 Anh/chị quan tâm inbox hoặc liên hệ em hỗ trợ xem nhà trực tiếp ạ!`
			].filter(Boolean);
			return lines.join('\n');
		}

		function copyText(txt, okMsg) {
			if (navigator.clipboard && navigator.clipboard.writeText) {
				navigator.clipboard.writeText(txt).then(() => toast(okMsg)).catch(() => fallbackCopy(txt, okMsg));
			} else {
				fallbackCopy(txt, okMsg);
			}
		}
		function fallbackCopy(txt, okMsg) {
			const ta = document.createElement('textarea');
			ta.value = txt;
			document.body.appendChild(ta);
			ta.select();
			document.execCommand('copy');
			document.body.removeChild(ta);
			toast(okMsg);
		}

		function renderUnits() {
			const wrap = document.getElementById('units-list');
			const items = getFilteredUnits();
			if (!items.length) {
				const isCT = STATE.filter.tx === 'cho-thue';
				const labelTx = isCT ? 'Cho thuê' : 'Chuyển nhượng';
				wrap.innerHTML = `<div class="empty-state" style="grid-column:1/-1;"><div style="font-size:28px;margin-bottom:6px;">${isCT ? '🔑' : '🔄'}</div><strong>Chưa có căn ${labelTx} nào khớp bộ lọc</strong><div style="margin-top:8px;"><button type="button" id="btn-empty-add" class="btn-gold">➕ Đăng căn ${labelTx} mới</button></div></div>`;
				const addBtn = document.getElementById('btn-empty-add');
				if (addBtn) addBtn.onclick = () => switchTab('form');
				return;
			}
			wrap.innerHTML = items.map(u => {
				const st = STATUS_MAP[u.status] || STATUS_MAP.available;
				const txPill = u.tx === 'cho-thue'
					? '<span class="b-pill b-ct">🔑 Cho thuê</span>'
					: '<span class="b-pill b-cn">🔄 Chuyển nhượng</span>';
				const webPill = u.source === 'web_ref' ? '<span class="b-pill b-web">🌐 Giỏ Web</span>' : '';
				const thumbHtml = (u.gallery && u.gallery.length)
					? `<img class="u-thumb" src="${esc(u.gallery[0])}" loading="lazy" alt="" />`
					: `<div class="u-thumb-empty">${esc(u.code || (u.beds ? u.beds + 'PN' : 'BĐS'))}</div>`;

				const tel = String(u.owner_phone || '').replace(/[^0-9]/g, '');
				const callLink = tel
					? `<a class="u-act-btn" href="tel:${esc(tel)}">📞 Gọi chủ</a>`
					: `<button type="button" class="u-act-btn" data-detail="${u.source}:${u.id}">👁️ Chi tiết</button>`;

				return `
				<article class="u-card">
					<div class="u-top" data-detail="${u.source}:${u.id}">
						${thumbHtml}
						<div class="u-info">
							<div class="u-badges">
								${txPill}
								<span class="b-pill ${st.cls}">${st.label}</span>
								${webPill}
							</div>
							<h3 class="u-title">${esc(u.title)}</h3>
							<div class="u-meta">
								${u.project_name ? '<strong>' + esc(u.project_name) + '</strong> · ' : ''}
								${u.area ? esc(u.area) + 'm²' : ''}
								${u.beds ? ' · ' + esc(u.beds) + 'PN' : ''}
								${u.dir ? ' · ' + esc(u.dir) : ''}
							</div>
							<div class="u-price-row">
								<span class="u-price" style="${u.price_ask ? '' : 'color:var(--navy);font-size:14px;'}">${esc(u.price_ask || 'Giá: Thỏa thuận')}</span>
								${u.price_net ? `<span class="u-net">Nét: ${esc(u.price_net)}</span>` : ''}
							</div>
						</div>
					</div>
					<div class="u-actions">
						<button type="button" class="u-act-btn" data-copy="${u.source}:${u.id}">📋 Copy Zalo</button>
						${callLink}
						<button type="button" class="u-act-btn" data-detail="${u.source}:${u.id}">⚙️ Xử lý</button>
					</div>
				</article>`;
			}).join('');
		}

		function findUnit(key) {
			const [src, idStr] = key.split(':');
			const id = parseInt(idStr, 10);
			const list = src === 'web_ref' ? STATE.webUnits : STATE.units;
			return list.find(x => x.id === id);
		}

		document.getElementById('units-list').addEventListener('click', (e) => {
			const copyEl = e.target.closest('[data-copy]');
			if (copyEl) {
				const u = findUnit(copyEl.dataset.copy);
				if (u) copyText(buildZaloPitch(u), 'Đã copy mẫu gửi khách (đã ẩn SĐT chủ & giá nét)!');
				return;
			}
			const detEl = e.target.closest('[data-detail]');
			if (detEl) {
				const u = findUnit(detEl.dataset.detail);
				if (u) openUnitModal(u);
			}
		});

		function openUnitModal(u) {
			const modal = document.getElementById('unit-modal');
			const body  = document.getElementById('unit-modal-body');
			const st    = STATUS_MAP[u.status] || STATUS_MAP.available;
			const tel   = String(u.owner_phone || '').replace(/[^0-9]/g, '');

			const galHtml = (u.gallery && u.gallery.length)
				? `<div class="modal-gallery">${u.gallery.map(img => `<img src="${esc(img)}" alt="" />`).join('')}</div>`
				: '';

			const secretHtml = u.source === 'internal' ? `
				<div class="secret-box">
					<div style="font-size:12.5px;font-weight:800;color:#92400E;margin-bottom:6px;">🔐 THÔNG TIN BẢO MẬT NỘI BỘ (KHÔNG GỬI KHÁCH)</div>
					<div><strong>Giá thu nét:</strong> ${esc(u.price_net || '—')} &nbsp;|&nbsp; <strong>Hoa hồng:</strong> ${esc(u.commission || '—')}</div>
					<div style="margin-top:4px;"><strong>Chủ nhà:</strong> ${esc(u.owner_name || '—')} ${tel ? `— <a href="tel:${esc(tel)}" style="color:#0369A1;font-weight:800;">${esc(u.owner_phone)}</a> · <a href="https://zalo.me/${esc(tel)}" target="_blank" style="color:#0068FF;font-weight:800;">Zalo</a>` : ''}</div>
					<div style="margin-top:4px;"><strong>Pass cửa / Xem nhà:</strong> ${esc(u.door_code || '—')}</div>
				</div>` : '';

			const statusBtns = u.source === 'internal' ? `
				<div style="margin:12px 0;">
					<div style="font-size:12px;font-weight:700;color:var(--muted);margin-bottom:6px;">Đổi nhanh trạng thái 1 chạm:</div>
					<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;">
						${Object.keys(STATUS_MAP).map(k => `
							<button type="button" class="chip ${u.status === k ? 'active' : ''}" data-qst="${k}" data-uid="${u.id}" style="text-align:center;padding:8px 4px;font-size:11.5px;">
								${STATUS_MAP[k].label}
							</button>
						`).join('')}
					</div>
				</div>` : '';

			const adminBtns = u.source === 'internal' ? `
				<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:10px;">
					${u.can_edit ? `<button type="button" class="btn-primary" id="m-edit-btn">✏️ Chỉnh sửa căn</button>` : ''}
					<button type="button" class="btn-gold" id="m-copy-btn">📋 Copy tin gửi khách</button>
				</div>
				${STATE.user.is_admin ? `
					<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:8px;">
						<button type="button" class="chip" id="m-push-btn" style="padding:9px;background:#EFF6FF;color:#1D4ED8;border-color:#BFDBFE;">🌐 Đẩy ra Giỏ Web</button>
						<button type="button" class="chip" id="m-del-btn" style="padding:9px;background:#FEE2E2;color:#DC2626;border-color:#FECACA;">🗑️ Xóa căn</button>
					</div>` : ''}
			` : `
				<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;margin-top:12px;">
					<button type="button" class="btn-gold" id="m-copy-btn">📋 Copy tin gửi khách</button>
					${u.permalink ? `<a href="${esc(u.permalink)}" target="_blank" class="btn-primary" style="text-decoration:none;">🌐 Xem trên Web ↗</a>` : ''}
				</div>
			`;

			body.innerHTML = `
				<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
					<span class="b-pill ${st.cls}">${st.label}</span>
					<button type="button" id="m-close-btn" style="border:0;background:#F1F5F9;width:32px;height:32px;border-radius:50%;font-weight:800;cursor:pointer;">✕</button>
				</div>
				${galHtml}
				<h2 style="margin:0 0 6px;font-size:17px;color:var(--navy);">${esc(u.title)}</h2>
				<div style="font-size:19px;font-weight:900;color:#B91C1C;margin-bottom:8px;">${esc(u.price_ask || 'Giá: Thỏa thuận')}</div>
				<div style="font-size:13px;color:#334155;line-height:1.6;">
					<div><strong>Dự án:</strong> ${esc(u.project_name || 'Độc lập')} ${u.code ? `— <code>${esc(u.code)}</code>` : ''}</div>
					<div><strong>Thông số:</strong> ${esc(u.area || '?')}m² · ${esc(u.beds || '?')}PN · ${esc(u.baths || '?')}WC · Hướng ${esc(u.dir || '—')}</div>
					<div><strong>Nội thất &amp; Pháp lý:</strong> ${esc(FURN_MAP[u.furniture] || u.furniture)} · ${esc(LEGAL_MAP[u.legal] || u.legal)}</div>
					${u.note ? `<div style="margin-top:6px;"><strong>Ghi chú:</strong> ${esc(u.note)}</div>` : ''}
					<div style="margin-top:6px;font-size:11.5px;color:var(--muted);">Cập nhật: ${esc(u.updated_at)} ${u.author_name ? '· Người đăng: ' + esc(u.author_name) : ''}</div>
				</div>
				${secretHtml}
				${statusBtns}
				${adminBtns}
			`;

			modal.classList.remove('hidden');

			document.getElementById('m-close-btn').onclick = () => modal.classList.add('hidden');
			document.getElementById('m-copy-btn').onclick = () => copyText(buildZaloPitch(u), 'Đã copy mẫu gửi khách!');

			body.querySelectorAll('[data-qst]').forEach(btn => {
				btn.onclick = async () => {
					const res = await postAjax('kbds_app_quick_status', { unit_id: btn.dataset.uid, status: btn.dataset.qst });
					if (res.success && res.data.unit) {
						const idx = STATE.units.findIndex(x => x.id === res.data.unit.id);
						if (idx >= 0) STATE.units[idx] = res.data.unit;
						updateTxSectionUI();
						renderUnits();
						openUnitModal(res.data.unit);
						toast('Đã cập nhật trạng thái!');
					}
				};
			});

			const editBtn = document.getElementById('m-edit-btn');
			if (editBtn) {
				editBtn.onclick = () => {
					modal.classList.add('hidden');
					fillFormForEdit(u);
					switchTab('form');
				};
			}

			const pushBtn = document.getElementById('m-push-btn');
			if (pushBtn) {
				pushBtn.onclick = async () => {
					if (!confirm('Xác nhận xuất bản căn này lên Giỏ hàng công khai trên website?')) return;
					const res = await postAjax('kbds_app_push_to_web', { unit_id: u.id });
					toast((res.data && res.data.message) || 'Xong');
				};
			}

			const delBtn = document.getElementById('m-del-btn');
			if (delBtn) {
				delBtn.onclick = async () => {
					if (!confirm('Chuyển căn này vào Thùng rác?')) return;
					const res = await postAjax('kbds_app_delete_unit', { unit_id: u.id });
					if (res.success) {
						STATE.units = STATE.units.filter(x => x.id !== u.id);
						modal.classList.add('hidden');
						updateTxSectionUI();
						renderUnits();
						toast('Đã xóa căn!');
					}
				};
			}
		}

		document.getElementById('unit-modal').addEventListener('click', (e) => {
			if (e.target.id === 'unit-modal') e.target.classList.add('hidden');
		});

		// FILTERS
		document.getElementById('f-search').addEventListener('input', (e) => {
			STATE.filter.search = e.target.value;
			renderUnits();
		});
		document.getElementById('f-beds').addEventListener('change', (e) => {
			STATE.filter.beds = e.target.value;
			renderUnits();
		});

		function setSelectedDir(dirVal) {
			document.getElementById('u-dir').value = dirVal || '';
			document.querySelectorAll('#u-dir-chips .dir-chip').forEach(btn => {
				btn.classList.toggle('active', btn.dataset.dir === dirVal);
			});
		}
		document.getElementById('u-dir-chips').addEventListener('click', (e) => {
			const chip = e.target.closest('.dir-chip');
			if (!chip) return;
			const cur = document.getElementById('u-dir').value;
			setSelectedDir(cur === chip.dataset.dir ? '' : chip.dataset.dir);
		});

		document.getElementById('f-chips').addEventListener('click', (e) => {
			const chip = e.target.closest('.chip');
			if (!chip) return;
			if (chip.id === 'chip-web-ref') {
				STATE.includeWebRef = !STATE.includeWebRef;
				chip.classList.toggle('gold-active', STATE.includeWebRef);
				bootstrap();
				return;
			}
			const kind = chip.dataset.filter;
			const val  = chip.dataset.val;
			if (kind === 'status') {
				STATE.filter.status = val;
			}
			document.querySelectorAll('#f-chips [data-filter="status"]').forEach(c => c.classList.toggle('active', c.dataset.val === STATE.filter.status));
			renderUnits();
		});

		// FORM HANDLING & PHOTO PREVIEW
		function resetForm() {
			document.getElementById('kbds-unit-form').reset();
			document.getElementById('u-id').value = '0';
			uProjPicker.setVal('0', '', true);
			setSelectedDir('');
			document.getElementById('form-heading').textContent = '➕ Đăng Căn Mới (Nội Bộ)';
			document.getElementById('btn-save-unit').textContent = '💾 Lưu Căn Vào Quỹ Nội Bộ';
			STATE.keptGallery = [];
			STATE.newFiles = [];
			renderPhotoPreviews();
		}
		document.getElementById('btn-reset-form').onclick = resetForm;

		function fillFormForEdit(u) {
			document.getElementById('u-id').value           = u.id;
			document.getElementById('form-heading').textContent = '✏️ Sửa Căn #' + u.id;
			document.getElementById('btn-save-unit').textContent = '💾 Cập Nhật Căn Nội Bộ';
			document.getElementById('u-tx').value           = u.tx || 'chuyen-nhuong';
			document.getElementById('u-status').value       = u.status || 'available';
			document.getElementById('u-project-id').value   = String(u.project_id || 0);
			uProjPicker.syncFromHidden();
			document.getElementById('u-project-name').value = u.project_name || '';
			document.getElementById('u-title').value        = u.title || '';
			document.getElementById('u-code').value         = u.code || '';
			document.getElementById('u-type').value         = u.type || 'chung-cu';
			document.getElementById('u-area').value         = u.area || '';
			document.getElementById('u-beds').value         = u.beds || '';
			document.getElementById('u-baths').value        = u.baths || '';
			setSelectedDir(u.dir || '');
			document.getElementById('u-furniture').value    = u.furniture || 'co-ban';
			document.getElementById('u-legal').value        = u.legal || 'so-hong';
			document.getElementById('u-price-ask').value    = u.price_ask || '';
			document.getElementById('u-price-num').value    = u.price_num || '';
			document.getElementById('u-price-net').value    = u.price_net || '';
			document.getElementById('u-commission').value   = u.commission || '';
			document.getElementById('u-owner-name').value   = u.owner_name || '';
			document.getElementById('u-owner-phone').value  = u.owner_phone || '';
			document.getElementById('u-door-code').value    = u.door_code || '';
			document.getElementById('u-note').value         = u.note || '';
			STATE.keptGallery = [...(u.gallery || [])];
			STATE.newFiles = [];
			renderPhotoPreviews();
		}

		document.getElementById('u-photos').addEventListener('change', (e) => {
			const files = Array.from(e.target.files || []);
			files.forEach(f => {
				if (STATE.keptGallery.length + STATE.newFiles.length < 12) {
					STATE.newFiles.push(f);
				}
			});
			e.target.value = '';
			renderPhotoPreviews();
		});

		function renderPhotoPreviews() {
			const box = document.getElementById('u-photo-previews');
			let html = STATE.keptGallery.map((url, idx) => `
				<div class="p-prev-item">
					<img src="${esc(url)}" alt="" />
					<button type="button" class="p-del" data-del-kept="${idx}">✕</button>
				</div>`).join('');
			html += STATE.newFiles.map((f, idx) => {
				const objUrl = URL.createObjectURL(f);
				return `<div class="p-prev-item"><img src="${objUrl}" alt="" /><button type="button" class="p-del" data-del-new="${idx}">✕</button></div>`;
			}).join('');
			box.innerHTML = html;
		}

		document.getElementById('u-photo-previews').addEventListener('click', (e) => {
			const dk = e.target.closest('[data-del-kept]');
			if (dk) {
				STATE.keptGallery.splice(parseInt(dk.dataset.delKept, 10), 1);
				renderPhotoPreviews();
			}
			const dn = e.target.closest('[data-del-new]');
			if (dn) {
				STATE.newFiles.splice(parseInt(dn.dataset.delNew, 10), 1);
				renderPhotoPreviews();
			}
		});

		document.getElementById('kbds-unit-form').addEventListener('submit', async (e) => {
			e.preventDefault();
			const btn = document.getElementById('btn-save-unit');
			btn.disabled = true;
			btn.textContent = '⏳ Đang nén ảnh & lưu...';

			const fd = new FormData();
			fd.append('unit_id', document.getElementById('u-id').value);
			fd.append('tx', document.getElementById('u-tx').value);
			fd.append('status', document.getElementById('u-status').value);
			fd.append('project_id', document.getElementById('u-project-id').value);
			fd.append('project_name', document.getElementById('u-project-name').value);
			fd.append('title', document.getElementById('u-title').value);
			fd.append('code', document.getElementById('u-code').value);
			fd.append('type', document.getElementById('u-type').value);
			fd.append('area', document.getElementById('u-area').value);
			fd.append('beds', document.getElementById('u-beds').value);
			fd.append('baths', document.getElementById('u-baths').value);
			fd.append('dir', document.getElementById('u-dir').value);
			fd.append('furniture', document.getElementById('u-furniture').value);
			fd.append('legal', document.getElementById('u-legal').value);
			fd.append('price_ask', document.getElementById('u-price-ask').value);
			fd.append('price_num', document.getElementById('u-price-num').value);
			fd.append('price_net', document.getElementById('u-price-net').value);
			fd.append('commission', document.getElementById('u-commission').value);
			fd.append('owner_name', document.getElementById('u-owner-name').value);
			fd.append('owner_phone', document.getElementById('u-owner-phone').value);
			fd.append('door_code', document.getElementById('u-door-code').value);
			fd.append('note', document.getElementById('u-note').value);
			fd.append('existing_gallery', JSON.stringify(STATE.keptGallery));
			STATE.newFiles.forEach(f => fd.append('photos[]', f));

			const res = await postAjax('kbds_app_save_unit', fd);
			btn.disabled = false;
			if (res.success && res.data.unit) {
				const savedTx = res.data.unit.tx || 'cho-thue';
				toast(res.data.message);
				resetForm();
				await bootstrap();
				switchTab(savedTx === 'cho-thue' ? 'thue' : 'ban');
			} else {
				btn.textContent = '💾 Lưu Căn Vào Quỹ Nội Bộ';
				toast((res.data && res.data.message) || 'Lưu thất bại!');
			}
		});

		// LEADS TAB
		async function loadLeads() {
			const res = await postAjax('kbds_app_leads', {});
			if (res.success) {
				STATE.leads = res.data.leads || [];
				STATE.leadsLoaded = true;
				renderLeads();
			}
		}

		function renderLeads() {
			const wrap = document.getElementById('leads-list');
			const q = STATE.leadFilter.search.trim().toLowerCase();
			const items = STATE.leads.filter(l => {
				if (STATE.leadFilter.status && l.status !== STATE.leadFilter.status) return false;
				if (q) {
					const hay = [l.name, l.phone, l.project, l.demand, l.notes].join(' ').toLowerCase();
					if (!hay.includes(q)) return false;
				}
				return true;
			});

			if (!items.length) {
				wrap.innerHTML = '<div class="empty-state">Chưa có khách hàng (Lead) nào khớp bộ lọc.</div>';
				return;
			}

			wrap.innerHTML = items.map(l => {
				const tel = String(l.phone || '').replace(/[^0-9]/g, '');
				return `
				<div class="lead-card" data-lead-id="${l.id}">
					<div class="lead-head">
						<div>
							<h3 class="lead-name">${esc(l.name)}</h3>
							<div style="font-size:12px;color:var(--muted);">${esc(l.created_at)} · ${esc(l.project || 'Quan tâm BĐS')}</div>
						</div>
						<select class="f-select lead-st-sel" style="width:auto;padding:5px 8px;font-size:12px;font-weight:700;">
							${Object.keys(LEAD_STATUS).map(k => `<option value="${k}" ${l.status === k ? 'selected' : ''}>${LEAD_STATUS[k]}</option>`).join('')}
						</select>
					</div>
					${l.demand ? `<div style="font-size:13px;background:#F8FAFC;padding:8px 10px;border-radius:10px;margin-bottom:8px;"><strong>Nhu cầu:</strong> ${esc(l.demand)}</div>` : ''}
					${l.source_url ? `<div style="font-size:11.5px;margin-bottom:8px;"><a href="${esc(l.source_url)}" target="_blank" style="color:var(--blue);text-decoration:none;">🔗 Nguồn: ${esc(l.source_title || l.source_url)} ↗</a></div>` : ''}
					<div class="lead-btns">
						${tel ? `<a class="l-btn l-call" href="tel:${esc(tel)}">📞 Gọi ${esc(l.phone)}</a>` : ''}
						${tel ? `<a class="l-btn l-zalo" href="https://zalo.me/${esc(tel)}" target="_blank">💬 Zalo khách</a>` : ''}
					</div>
					<div style="display:flex;gap:6px;">
						<input type="text" class="f-input lead-note-inp" value="${esc(l.notes)}" placeholder="Nhập ghi chú chăm sóc khách..." style="padding:8px 10px;font-size:12.5px;" />
						<button type="button" class="chip active lead-save-btn" style="padding:8px 12px;">Lưu</button>
					</div>
				</div>`;
			}).join('');
		}

		document.getElementById('l-search').addEventListener('input', (e) => {
			STATE.leadFilter.search = e.target.value;
			renderLeads();
		});
		document.getElementById('l-chips').addEventListener('click', (e) => {
			const c = e.target.closest('.chip');
			if (!c) return;
			STATE.leadFilter.status = c.dataset.lstatus;
			document.querySelectorAll('#l-chips .chip').forEach(x => x.classList.toggle('active', x.dataset.lstatus === STATE.leadFilter.status));
			renderLeads();
		});
		document.getElementById('leads-list').addEventListener('click', async (e) => {
			const btn = e.target.closest('.lead-save-btn');
			if (!btn) return;
			const card = btn.closest('.lead-card');
			const id   = parseInt(card.dataset.leadId, 10);
			const st   = card.querySelector('.lead-st-sel').value;
			const note = card.querySelector('.lead-note-inp').value;
			const res  = await postAjax('kbds_app_update_lead', { lead_id: id, status: st, notes: note });
			if (res.success) {
				const l = STATE.leads.find(x => x.id === id);
				if (l) { l.status = st; l.notes = note; }
				toast('Đã lưu chăm sóc khách!');
			}
		});

		document.getElementById('btn-refresh').onclick = () => {
			bootstrap();
			if (STATE.leadsLoaded) loadLeads();
			toast('Đã làm mới dữ liệu!');
		};
		document.getElementById('btn-logout').onclick = async () => {
			await postAjax('kbds_app_logout', {});
			window.location.reload();
		};

		bootstrap();
	})();
	</script>
<?php endif; ?>

</body>
</html>
		<?php
	}
}
