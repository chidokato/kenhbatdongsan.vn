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

if ( 'submit_lead' === $action ) {
	$lead_project = kbds3d_sanitize_project( $payload['project'] ?? 'vinhomes-king-park' ) ?: 'vinhomes-king-park';
	$lead_name    = trim( (string) ( $payload['name'] ?? '' ) );
	$lead_phone   = preg_replace( '/[^0-9+\s\.\-]/', '', trim( (string) ( $payload['phone'] ?? '' ) ) );
	$lead_unit    = trim( (string) ( $payload['unit_code'] ?? '' ) );
	$lead_note    = trim( (string) ( $payload['note'] ?? '' ) );

	if ( '' === $lead_name || strlen( preg_replace( '/\D/', '', $lead_phone ) ) < 8 ) {
		http_response_code( 400 );
		echo json_encode( array( 'success' => false, 'message' => 'Vui lòng nhập đầy đủ Họ tên và Số điện thoại hợp lệ.' ), JSON_UNESCAPED_UNICODE );
		exit;
	}

	$leads_file = $data_root . '/' . $lead_project . '/leads.json';
	$existing   = file_exists( $leads_file ) ? json_decode( (string) @file_get_contents( $leads_file ), true ) : array();
	if ( ! is_array( $existing ) ) {
		$existing = array();
	}

	$entry = array(
		'id'         => uniqid( 'lead_', false ),
		'created_at' => gmdate( 'Y-m-d H:i:s', time() + 7 * 3600 ),
		'project_id' => $lead_project,
		'unit_code'  => $lead_unit,
		'name'       => $lead_name,
		'phone'      => $lead_phone,
		'note'       => $lead_note,
	);
	array_unshift( $existing, $entry );
	if ( ! kbds3d_write_json( $leads_file, $existing ) ) {
		http_response_code( 500 );
		echo json_encode( array( 'success' => false, 'message' => 'Không lưu được thông tin đăng ký. Vui lòng thử gọi Hotline.' ), JSON_UNESCAPED_UNICODE );
		exit;
	}

	echo json_encode( array(
		'success' => true,
		'message' => 'Đã gửi thông tin thành công! Chuyên viên sẽ gửi bảng giá & mặt bằng chi tiết qua Zalo/SĐT cho bạn ngay.',
		'lead'    => $entry,
	), JSON_UNESCAPED_UNICODE );
	exit;
}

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

if ( 'save_geojson_patches' === $action ) {
	$patches = $payload['patches'] ?? null;
	if ( ! is_array( $patches ) || empty( $patches ) ) {
		http_response_code( 400 );
		echo json_encode( array( 'success' => false, 'message' => 'Danh sách lô cập nhật vị trí đang trống hoặc không hợp lệ.' ), JSON_UNESCAPED_UNICODE );
		exit;
	}

	$target_dir   = $project ? ( $data_root . '/' . $project ) : $data_root;
	$geojson_file = $target_dir . '/units.geojson';
	$bak_file     = $target_dir . '/units.geojson.backup.json';

	if ( ! file_exists( $geojson_file ) ) {
		http_response_code( 404 );
		echo json_encode( array( 'success' => false, 'message' => 'Không tìm thấy file units.geojson trên máy chủ.' ), JSON_UNESCAPED_UNICODE );
		exit;
	}

	$current = json_decode( (string) @file_get_contents( $geojson_file ), true );
	if ( ! is_array( $current ) || ! isset( $current['features'] ) || ! is_array( $current['features'] ) ) {
		http_response_code( 500 );
		echo json_encode( array( 'success' => false, 'message' => 'File units.geojson hiện tại bị lỗi cấu trúc.' ), JSON_UNESCAPED_UNICODE );
		exit;
	}

	$patch_map = array();
	foreach ( $patches as $p ) {
		if ( is_array( $p ) && ! empty( $p['code'] ) && isset( $p['coordinates'] ) && is_array( $p['coordinates'] ) ) {
			$patch_map[ trim( (string) $p['code'] ) ] = $p;
		}
	}

	$updated_count = 0;
	foreach ( $current['features'] as $idx => $feat ) {
		$code = trim( (string) ( $feat['properties']['code'] ?? '' ) );
		if ( '' !== $code && isset( $patch_map[ $code ] ) ) {
			$p = $patch_map[ $code ];
			$current['features'][ $idx ]['geometry']['coordinates'] = $p['coordinates'];
			if ( isset( $p['lot_width_m'] ) && is_numeric( $p['lot_width_m'] ) ) {
				$current['features'][ $idx ]['properties']['lot_width_m'] = (float) $p['lot_width_m'];
			}
			if ( isset( $p['lot_depth_m'] ) && is_numeric( $p['lot_depth_m'] ) ) {
				$current['features'][ $idx ]['properties']['lot_depth_m'] = (float) $p['lot_depth_m'];
			}
			if ( isset( $p['angle_deg'] ) && is_numeric( $p['angle_deg'] ) ) {
				$current['features'][ $idx ]['properties']['angle_deg'] = (float) $p['angle_deg'];
			}
			$updated_count++;
		}
	}

	if ( 0 === $updated_count ) {
		http_response_code( 400 );
		echo json_encode( array( 'success' => false, 'message' => 'Không khớp được mã lô nào trong units.geojson.' ), JSON_UNESCAPED_UNICODE );
		exit;
	}

	@copy( $geojson_file, $bak_file );
	$compact = json_encode( $current, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES );
	if ( false === $compact || false === @file_put_contents( $geojson_file, $compact, LOCK_EX ) ) {
		http_response_code( 500 );
		echo json_encode( array( 'success' => false, 'message' => 'Không ghi được file units.geojson. Kiểm tra quyền ghi thư mục data/.' ), JSON_UNESCAPED_UNICODE );
		exit;
	}

	if ( 'vinhomes-king-park' === $project ) {
		if ( file_exists( $data_root . '/units.geojson' ) ) {
			@copy( $data_root . '/units.geojson', $data_root . '/units.geojson.backup.json' );
		}
		@file_put_contents( $data_root . '/units.geojson', $compact, LOCK_EX );
	}

	echo json_encode( array(
		'success' => true,
		'message' => 'Đã sao lưu bản cũ và cập nhật vị trí ' . $updated_count . ' lô thành công!',
		'updated' => $updated_count,
	), JSON_UNESCAPED_UNICODE );
	exit;
}

if ( 'get_leads' === $action ) {
	$target_dir = $project ? ( $data_root . '/' . $project ) : $data_root;
	$leads_file = $target_dir . '/leads.json';
	$leads      = file_exists( $leads_file ) ? json_decode( (string) @file_get_contents( $leads_file ), true ) : array();
	if ( ! is_array( $leads ) ) {
		$leads = array();
	}
	echo json_encode( array(
		'success' => true,
		'leads'   => $leads,
	), JSON_UNESCAPED_UNICODE );
	exit;
}

if ( 'fetch_sheet_proxy' === $action ) {
	$raw_url = trim( (string) ( $payload['url'] ?? '' ) );
	if ( '' === $raw_url || ! preg_match( '#^https?://#i', $raw_url ) ) {
		http_response_code( 400 );
		echo json_encode( array( 'success' => false, 'message' => 'Link Google Drive / Google Sheets không hợp lệ.' ), JSON_UNESCAPED_UNICODE );
		exit;
	}

	// Normalize common Google Sheets / Google Drive sharing links to direct CSV export URL
	$fetch_url = $raw_url;
	if ( preg_match( '#docs\.google\.com/spreadsheets/d/([a-zA-Z0-9_-]+)#i', $raw_url, $m ) ) {
		$sheet_id = $m[1];
		if ( ! str_contains( $raw_url, 'output=csv' ) && ! str_contains( $raw_url, 'format=csv' ) ) {
			$gid = '0';
			if ( preg_match( '#gid=([0-9]+)#', $raw_url, $gm ) ) {
				$gid = $gm[1];
			}
			$fetch_url = "https://docs.google.com/spreadsheets/d/{$sheet_id}/export?format=csv&gid={$gid}";
		}
	} elseif ( preg_match( '#drive\.google\.com/(?:file/d/|open\?id=)([a-zA-Z0-9_-]+)#i', $raw_url, $m ) ) {
		$fetch_url = 'https://drive.google.com/uc?export=download&id=' . $m[1];
	}

	$csv_text = false;
	if ( function_exists( 'curl_init' ) ) {
		$ch = curl_init( $fetch_url );
		curl_setopt_array( $ch, array(
			CURLOPT_RETURNTRANSFER => true,
			CURLOPT_FOLLOWLOCATION => true,
			CURLOPT_MAXREDIRS      => 5,
			CURLOPT_TIMEOUT        => 20,
			CURLOPT_USERAGENT      => 'KenhBDS-3D-SheetSync/1.0',
		) );
		$resp = curl_exec( $ch );
		$code = (int) curl_getinfo( $ch, CURLINFO_HTTP_CODE );
		if ( 200 === $code && is_string( $resp ) ) {
			$csv_text = $resp;
		}
	} else {
		$ctx      = stream_context_create( array( 'http' => array( 'timeout' => 20, 'follow_location' => 1 ) ) );
		$csv_text = @file_get_contents( $fetch_url, false, $ctx );
	}

	if ( false === $csv_text || '' === trim( $csv_text ) ) {
		http_response_code( 502 );
		echo json_encode( array( 'success' => false, 'message' => 'Không tải được dữ liệu từ link Driver/Sheets. Hãy kiểm tra quyền chia sẻ "Bất kỳ ai có đường liên kết đều có thể xem".' ), JSON_UNESCAPED_UNICODE );
		exit;
	}

	if ( preg_match( '/^\s*<!DOCTYPE|^\s*<html/i', $csv_text ) ) {
		http_response_code( 422 );
		echo json_encode( array( 'success' => false, 'message' => 'Link Google Drive/Sheets đang trả về trang HTML thay vì CSV (hãy dùng link Google Sheets công bố CSV hoặc file .csv trên Drive).' ), JSON_UNESCAPED_UNICODE );
		exit;
	}

	echo json_encode( array(
		'success'      => true,
		'resolved_url' => $fetch_url,
		'csv'          => $csv_text,
	), JSON_UNESCAPED_UNICODE );
	exit;
}

http_response_code( 400 );
echo json_encode( array( 'success' => false, 'message' => 'Action không hợp lệ.' ), JSON_UNESCAPED_UNICODE );
