<?php
/**
 * Backend PHP thuần cho Web Bản Đồ 3D Bất Động Sản (/ban-do-3d/api.php)
 * Không cần MySQL — lưu trực tiếp ra data/inventory.json & data/config.json.
 *
 * LƯU Ý BẢO MẬT KHI LÊN HOST:
 * Hãy đổi giá trị ADMIN_PASSWORD và TOKEN_SECRET bên dưới ngay sau khi đưa lên Live.
 */

define( 'ADMIN_PASSWORD', 'admin123' );
define( 'TOKEN_SECRET', 'kbds-3d-secret-2026-change-me' );

header( 'Content-Type: application/json; charset=utf-8' );
header( 'Access-Control-Allow-Origin: *' );
header( 'Access-Control-Allow-Methods: POST, OPTIONS' );
header( 'Access-Control-Allow-Headers: Content-Type, Authorization' );
header( 'Cache-Control: no-store, no-cache, must-revalidate' );

if ( 'OPTIONS' === ( $_SERVER['REQUEST_METHOD'] ?? '' ) ) {
	http_response_code( 204 );
	exit;
}

if ( 'POST' !== ( $_SERVER['REQUEST_METHOD'] ?? '' ) ) {
	http_response_code( 405 );
	echo json_encode( array( 'success' => false, 'message' => 'Chỉ hỗ trợ phương thức POST.' ), JSON_UNESCAPED_UNICODE );
	exit;
}

$raw_body = file_get_contents( 'php://input' );
$payload  = json_decode( (string) $raw_body, true );
if ( ! is_array( $payload ) ) {
	http_response_code( 400 );
	echo json_encode( array( 'success' => false, 'message' => 'Dữ liệu JSON gửi lên không hợp lệ.' ), JSON_UNESCAPED_UNICODE );
	exit;
}

$action = isset( $payload['action'] ) ? (string) $payload['action'] : '';

function kbds3d_make_token() {
	$exp  = time() + 12 * 3600;
	$sig  = hash_hmac( 'sha256', (string) $exp, TOKEN_SECRET . ADMIN_PASSWORD );
	return $exp . '.' . $sig;
}

function kbds3d_verify_token( $token ) {
	$parts = explode( '.', (string) $token, 2 );
	if ( 2 !== count( $parts ) ) {
		return false;
	}
	list( $exp, $sig ) = $parts;
	if ( ! ctype_digit( $exp ) || (int) $exp < time() ) {
		return false;
	}
	$expected = hash_hmac( 'sha256', $exp, TOKEN_SECRET . ADMIN_PASSWORD );
	return hash_equals( $expected, $sig );
}

function kbds3d_sanitize_project( $slug ) {
	$clean = preg_replace( '/[^a-z0-9\-]/', '', strtolower( (string) $slug ) );
	return $clean ?: '';
}

function kbds3d_write_json( $path, $data ) {
	$dir = dirname( $path );
	if ( ! is_dir( $dir ) && ! @mkdir( $dir, 0755, true ) ) {
		return false;
	}
	$encoded = json_encode( $data, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
	return false !== @file_put_contents( $path, $encoded . "\n", LOCK_EX );
}

$data_root = __DIR__ . '/data';

if ( 'login' === $action ) {
	$password = isset( $payload['password'] ) ? (string) $payload['password'] : '';
	if ( '' === $password || ! hash_equals( ADMIN_PASSWORD, $password ) ) {
		http_response_code( 401 );
		echo json_encode( array( 'success' => false, 'message' => 'Mật khẩu quản trị không chính xác.' ), JSON_UNESCAPED_UNICODE );
		exit;
	}
	echo json_encode( array(
		'success' => true,
		'token'   => kbds3d_make_token(),
		'message' => 'Đăng nhập thành công.',
	), JSON_UNESCAPED_UNICODE );
	exit;
}

// Mọi action ghi dữ liệu đều bắt buộc xác thực token
$token = isset( $payload['token'] ) ? (string) $payload['token'] : '';
if ( ! kbds3d_verify_token( $token ) ) {
	http_response_code( 403 );
	echo json_encode( array( 'success' => false, 'message' => 'Phiên đăng nhập hết hạn hoặc token không hợp lệ.' ), JSON_UNESCAPED_UNICODE );
	exit;
}

$project = kbds3d_sanitize_project( $payload['project'] ?? '' );

if ( 'save_inventory' === $action ) {
	$inventory = $payload['inventory'] ?? null;
	if ( ! is_array( $inventory ) || ( ! empty( $inventory ) && ( array_values( $inventory ) !== $inventory || ! isset( $inventory[0]['code'] ) ) ) ) {
		http_response_code( 400 );
		echo json_encode( array( 'success' => false, 'message' => 'Dữ liệu inventory phải là danh sách JSON hợp lệ chứa mã căn (code).' ), JSON_UNESCAPED_UNICODE );
		exit;
	}

	$target_dir = $project ? ( $data_root . '/' . $project ) : $data_root;
	$inv_file   = $target_dir . '/inventory.json';
	$bak_file   = $target_dir . '/inventory.backup.json';

	if ( file_exists( $inv_file ) ) {
		@copy( $inv_file, $bak_file );
	}
	if ( ! kbds3d_write_json( $inv_file, $inventory ) ) {
		http_response_code( 500 );
		echo json_encode( array( 'success' => false, 'message' => 'Không ghi được file inventory.json. Kiểm tra quyền ghi thư mục data/.' ), JSON_UNESCAPED_UNICODE );
		exit;
	}

	// Đồng bộ ra root data/inventory.json nếu là dự án mặc định đầu tiên
	if ( 'vinhomes-king-park' === $project ) {
		if ( file_exists( $data_root . '/inventory.json' ) ) {
			@copy( $data_root . '/inventory.json', $data_root . '/inventory.backup.json' );
		}
		@kbds3d_write_json( $data_root . '/inventory.json', $inventory );
	}

	echo json_encode( array(
		'success' => true,
		'message' => 'Đã sao lưu bản cũ và cập nhật inventory.json thành công (' . count( $inventory ) . ' căn).',
	), JSON_UNESCAPED_UNICODE );
	exit;
}

if ( 'save_config' === $action ) {
	$config = $payload['config'] ?? null;
	if ( ! is_array( $config ) ) {
		http_response_code( 400 );
		echo json_encode( array( 'success' => false, 'message' => 'Dữ liệu config không hợp lệ.' ), JSON_UNESCAPED_UNICODE );
		exit;
	}

	$target_dir = $project ? ( $data_root . '/' . $project ) : $data_root;
	if ( ! kbds3d_write_json( $target_dir . '/config.json', $config ) ) {
		http_response_code( 500 );
		echo json_encode( array( 'success' => false, 'message' => 'Không ghi được file config.json.' ), JSON_UNESCAPED_UNICODE );
		exit;
	}

	if ( 'vinhomes-king-park' === $project ) {
		@kbds3d_write_json( $data_root . '/config.json', $config );
	}

	echo json_encode( array(
		'success' => true,
		'message' => 'Đã lưu cấu hình dự án thành công.',
	), JSON_UNESCAPED_UNICODE );
	exit;
}

http_response_code( 400 );
echo json_encode( array( 'success' => false, 'message' => 'Action không hợp lệ.' ), JSON_UNESCAPED_UNICODE );
