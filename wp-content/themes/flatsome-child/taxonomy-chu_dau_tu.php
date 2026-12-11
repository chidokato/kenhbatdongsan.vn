<?php
/**
 * Template: Hồ Sơ & Danh Mục Dự Án Theo Chủ Đầu Tư (/chu-dau-tu/<slug>/)
 */
get_header();

$term      = get_queried_object();
$term_id   = isset( $term->term_id ) ? (int) $term->term_id : 0;
$term_slug = isset( $term->slug ) ? $term->slug : '';
$fallback  = class_exists( 'KBDS_Developer_Profiles' ) ? KBDS_Developer_Profiles::get_profile( $term_slug, $term ) : array();

$term_name = ( isset( $term->name ) && $term->name !== $term_slug )
	? $term->name
	: ( ! empty( $fallback['name'] ) ? $fallback['name'] : ( isset( $term->name ) ? $term->name : 'Chủ Đầu Tư Bất Động Sản' ) );
$term_desc = isset( $term->description ) ? trim( $term->description ) : '';
if ( '' === $term_desc && ! empty( $fallback['description'] ) ) {
	$term_desc = $fallback['description'];
}

$logo_url  = class_exists( 'KBDS_Developer_Profiles' )
	? KBDS_Developer_Profiles::get_logo_url( $term_slug, $term_id )
	: ( $term_id ? get_term_meta( $term_id, '_kbds_dev_logo_url', true ) : '' );
$sub_text  = $term_id ? get_term_meta( $term_id, '_kbds_dev_subtitle', true ) : '';
if ( '' === $sub_text && ! empty( $fallback['subtitle'] ) ) {
	$sub_text = $fallback['subtitle'];
}
$facts_raw = $term_id ? get_term_meta( $term_id, '_kbds_dev_facts', true ) : '';
$facts     = is_string( $facts_raw ) && '' !== $facts_raw ? json_decode( $facts_raw, true ) : ( is_array( $facts_raw ) ? $facts_raw : array() );
if ( ! is_array( $facts ) || empty( $facts ) ) {
	$facts = $fallback;
} else {
	$facts = wp_parse_args( $facts, $fallback );
}

// Tránh hiển thị link localhost trên môi trường live
if ( $logo_url && false !== strpos( $logo_url, 'localhost' ) && false === strpos( home_url(), 'localhost' ) ) {
	$logo_url = '';
}

$hero_sub = $sub_text
	? sprintf( '%s — Tổng hợp hồ sơ năng lực, danh mục dự án, tiến độ pháp lý và giỏ hàng giao dịch chính thống trên Kênh BĐS.', $sub_text )
	: sprintf( 'Tổng hợp hồ sơ năng lực chủ đầu tư %s, danh mục dự án đang triển khai, pháp lý và giỏ hàng xác thực trên Kênh BĐS.', $term_name );

$related_projects = get_posts( array(
	'post_type'      => 'du_an',
	'post_status'    => 'publish',
	'posts_per_page' => -1,
	'fields'         => 'ids',
	'tax_query'      => array(
		array(
			'taxonomy' => 'chu_dau_tu',
			'field'    => 'slug',
			'terms'    => $term_slug,
		),
	),
) );
$project_count = is_array( $related_projects ) ? count( $related_projects ) : 0;

$all_devs = get_terms( array(
	'taxonomy'   => 'chu_dau_tu',
	'hide_empty' => false,
	'orderby'    => 'count',
	'order'      => 'DESC',
) );
?>
<div class="kbds-archive-wrapper kbds-developer-archive">
	<?php
	echo do_shortcode( sprintf(
		'[kbds_sec_hero badge="HỒ SƠ CHỦ ĐẦU TƯ & ĐỐI TÁC PHÁT TRIỂN" title="%s" subtitle="%s"]',
		esc_attr( $term_name ),
		esc_attr( $hero_sub )
	) );
	?>

	<section class="kbds-section kbds-sec-ivory kbds-dev-profile-section">
		<div class="kbds-container">
			<nav class="kbds-dev-breadcrumb" aria-label="Breadcrumb">
				<a href="<?php echo esc_url( home_url( '/' ) ); ?>">Trang chủ</a>
				<span>/</span>
				<a href="<?php echo esc_url( get_post_type_archive_link( 'du_an' ) ); ?>">Dự án BĐS</a>
				<span>/</span>
				<span>Chủ đầu tư: <?php echo esc_html( $term_name ); ?></span>
			</nav>

			<div class="kbds-dev-dossier-card">
				<div class="kbds-dev-dossier-head">
					<div class="kbds-dev-brand-box">
						<?php if ( ! empty( $logo_url ) ) : ?>
							<img src="<?php echo esc_url( $logo_url ); ?>" alt="<?php echo esc_attr( $term_name ); ?>" class="kbds-dev-logo-img" />
						<?php else : ?>
							<div class="kbds-dev-monogram" aria-hidden="true">🏛️</div>
						<?php endif; ?>
						<div>
							<span class="kbds-dev-pill">Hồ sơ pháp lý &amp; Năng lực triển khai</span>
							<h2 class="kbds-dev-title">Tổng Quan Chủ Đầu Tư <?php echo esc_html( $term_name ); ?></h2>
							<?php if ( ! empty( $sub_text ) ) : ?>
								<p class="kbds-dev-sub"><?php echo esc_html( $sub_text ); ?></p>
							<?php endif; ?>
						</div>
					</div>
					<div class="kbds-dev-kpis">
						<div class="kbds-dev-kpi-item">
							<strong><?php echo esc_html( $project_count ); ?></strong>
							<span>Dự án trên Kênh BĐS</span>
						</div>
						<?php if ( ! empty( $facts['founded'] ) ) : ?>
							<div class="kbds-dev-kpi-item">
								<strong><?php echo esc_html( $facts['founded'] ); ?></strong>
								<span>Năm thành lập / Dấu mốc</span>
							</div>
						<?php endif; ?>
					</div>
				</div>

				<?php if ( ! empty( $facts ) ) : ?>
					<div class="kbds-dev-facts-grid">
						<?php if ( ! empty( $facts['legal_name'] ) ) : ?>
							<div class="kbds-dev-fact-box">
								<span class="kbds-dev-fact-label">Tên đầy đủ / Tập đoàn</span>
								<strong class="kbds-dev-fact-val"><?php echo esc_html( $facts['legal_name'] ); ?></strong>
							</div>
						<?php endif; ?>
						<?php if ( ! empty( $facts['focus'] ) ) : ?>
							<div class="kbds-dev-fact-box">
								<span class="kbds-dev-fact-label">Lĩnh vực &amp; Phân khúc chủ lực</span>
								<strong class="kbds-dev-fact-val"><?php echo esc_html( $facts['focus'] ); ?></strong>
							</div>
						<?php endif; ?>
						<?php if ( ! empty( $facts['headquarters'] ) ) : ?>
							<div class="kbds-dev-fact-box">
								<span class="kbds-dev-fact-label">Địa bàn trọng điểm</span>
								<strong class="kbds-dev-fact-val"><?php echo esc_html( $facts['headquarters'] ); ?></strong>
							</div>
						<?php endif; ?>
						<?php if ( ! empty( $facts['flagship'] ) ) : ?>
							<div class="kbds-dev-fact-box">
								<span class="kbds-dev-fact-label">Dự án tiêu biểu</span>
								<strong class="kbds-dev-fact-val"><?php echo esc_html( $facts['flagship'] ); ?></strong>
							</div>
						<?php endif; ?>
					</div>
				<?php endif; ?>

				<div class="kbds-dev-description">
					<?php if ( '' !== $term_desc ) : ?>
						<?php echo wp_kses_post( wpautop( $term_desc ) ); ?>
					<?php else : ?>
						<p><strong><?php echo esc_html( $term_name ); ?></strong> là một trong những chủ đầu tư / đơn vị phát triển bất động sản có dự án được cập nhật trên hệ thống <strong>Kênh Bất Động Sản (kenhbatdongsan.vn)</strong>. Thông tin chi tiết về hồ sơ năng lực, pháp lý 1/500, lịch sử bàn giao và giỏ hàng chuyển nhượng – cho thuê thuộc các dự án của <?php echo esc_html( $term_name ); ?> đang được đội ngũ chuyên viên tổng hợp và kiểm chứng liên tục.</p>
					<?php endif; ?>

					<?php if ( ! empty( $facts['reputation'] ) ) : ?>
						<div class="kbds-dev-highlight-note">
							<strong>Điểm nhấn nổi bật:</strong> <?php echo esc_html( $facts['reputation'] ); ?>
						</div>
					<?php endif; ?>
				</div>
			</div>
		</div>
	</section>

	<?php
	echo do_shortcode( sprintf(
		'[kbds_sec_projects limit="12" chu_dau_tu="%s" bg="light" subtitle="DANH MỤC DỰ ÁN TRỰC TIẾP" title="Các Dự Án Của %s Trên Kênh BĐS" desc="Tổng hợp thông tin quy hoạch, tiến độ xây dựng, pháp lý và bảng giá tham khảo mới nhất."]',
		esc_attr( $term_slug ),
		esc_attr( $term_name )
	) );

	echo do_shortcode( sprintf(
		'[kbds_sec_listings limit="8" chu_dau_tu="%s" hide_if_empty="1" subtitle="GIỎ HÀNG CHUYỂN NHƯỢNG &amp; CHO THUÊ" title="Sản Phẩm Giao Dịch Thuộc Dự Án Của %s"]',
		esc_attr( $term_slug ),
		esc_attr( $term_name )
	) );
	?>

	<?php if ( ! is_wp_error( $all_devs ) && ! empty( $all_devs ) ) : ?>
		<section class="kbds-section kbds-sec-ivory kbds-dev-directory-sec">
			<div class="kbds-container">
				<div class="kbds-sec-header">
					<div>
						<span class="kbds-sec-tag">DANH BẠ ĐỐI TÁC &amp; CHỦ ĐẦU TƯ</span>
						<h2 class="kbds-sec-title">Khám Phá Các Chủ Đầu Tư Khác</h2>
						<p class="kbds-sec-desc">Tra cứu nhanh hồ sơ năng lực và danh sách dự án theo từng chủ đầu tư uy tín trên toàn quốc.</p>
					</div>
				</div>
				<div class="kbds-dev-directory-grid">
					<?php foreach ( $all_devs as $dev_item ) : ?>
						<?php
						$is_current = ( (int) $dev_item->term_id === $term_id );
						$dev_link   = get_term_link( $dev_item );
						if ( is_wp_error( $dev_link ) ) {
							continue;
						}
						?>
						<a href="<?php echo esc_url( $dev_link ); ?>" class="kbds-dev-dir-chip <?php echo $is_current ? 'is-active' : ''; ?>">
							<span class="kbds-dev-dir-name"><?php echo esc_html( $dev_item->name ); ?></span>
							<span class="kbds-dev-dir-count"><?php echo esc_html( (int) $dev_item->count ); ?> dự án</span>
						</a>
					<?php endforeach; ?>
				</div>
			</div>
		</section>
	<?php endif; ?>

	<?php echo do_shortcode( '[kbds_sec_cta_lead]' ); ?>
</div>
<?php
get_footer();
