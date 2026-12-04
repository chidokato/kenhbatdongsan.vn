<?php
/**
 * Đẩy hàng loạt toàn bộ URL từ XML Sitemap live lên IndexNow API (Bing, Yandex, Naver, Seznam...)
 * Chạy: php tools/submit-indexnow.php
 */
$root_dir = dirname( __DIR__ );
require_once $root_dir . '/wp-load.php';

$inst = get_option( 'rank-math-options-instant-indexing', array() );
$key  = ! empty( $inst['indexnow_api_key'] ) ? trim( (string) $inst['indexnow_api_key'] ) : '';
if ( empty( $key ) ) {
	echo "Chua co indexnow_api_key trong Rank Math.\n";
	exit( 1 );
}

$domain = 'https://kenhbatdongsan.vn';
$host   = 'kenhbatdongsan.vn';

function kbds_fetch_xml( $url ) {
	$ch = curl_init( $url );
	curl_setopt( $ch, CURLOPT_RETURNTRANSFER, true );
	curl_setopt( $ch, CURLOPT_SSL_VERIFYPEER, false );
	curl_setopt( $ch, CURLOPT_TIMEOUT, 30 );
	curl_setopt( $ch, CURLOPT_USERAGENT, 'Mozilla/5.0' );
	$res = curl_exec( $ch );
	curl_close( $ch );
	return (string) $res;
}

$index_xml = kbds_fetch_xml( $domain . '/sitemap_index.xml?nc=' . time() );
preg_match_all( '#<loc>([^<]+)</loc>#i', $index_xml, $sub_sitemaps );

$urls = array();
foreach ( $sub_sitemaps[1] as $sm_url ) {
	if ( false !== strpos( $sm_url, 'blocks-sitemap' ) ) {
		continue;
	}
	$sub_xml = kbds_fetch_xml( $sm_url . '?nc=' . time() );
	preg_match_all( '#<loc>([^<]+)</loc>#i', $sub_xml, $locs );
	foreach ( $locs[1] as $u ) {
		$urls[ trim( $u ) ] = true;
	}
}

$url_list = array_keys( $urls );
echo "Thu thap duoc " . count( $url_list ) . " URL tu sitemap_index.xml live.\n";
if ( empty( $url_list ) ) {
	exit( 1 );
}

$payload = array(
	'host'        => $host,
	'key'         => $key,
	'keyLocation' => $domain . '/' . $key . '.txt',
	'urlList'     => array_slice( $url_list, 0, 10000 ),
);

$ch = curl_init( 'https://api.indexnow.org/indexnow' );
curl_setopt( $ch, CURLOPT_RETURNTRANSFER, true );
curl_setopt( $ch, CURLOPT_SSL_VERIFYPEER, false );
curl_setopt( $ch, CURLOPT_POST, true );
curl_setopt( $ch, CURLOPT_TIMEOUT, 30 );
curl_setopt( $ch, CURLOPT_HTTPHEADER, array( 'Content-Type: application/json; charset=utf-8' ) );
curl_setopt( $ch, CURLOPT_POSTFIELDS, wp_json_encode( $payload ) );
$res  = curl_exec( $ch );
$code = curl_getinfo( $ch, CURLINFO_HTTP_CODE );
curl_close( $ch );

echo "IndexNow response: HTTP {$code} {$res}\n";
