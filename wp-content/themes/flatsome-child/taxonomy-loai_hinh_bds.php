<?php
/**
 * Template: Phân loại Dự án & BĐS theo Loại hình (/loai-hinh/<slug>/)
 */
get_header();
$term      = get_queried_object();
$term_name = isset( $term->name ) ? $term->name : 'Loại Hình Bất Động Sản';
$term_slug = isset( $term->slug ) ? $term->slug : '';
$term_desc = ( isset( $term->description ) && '' !== trim( $term->description ) )
	? trim( $term->description )
	: sprintf( 'Tổng hợp danh sách dự án %s nổi bật, thông tin quy hoạch, pháp lý 1/500 và bảng giá tham khảo mới nhất trên Kênh BĐS.', $term_name );

$all_types = get_terms( array(
	'taxonomy'   => 'loai_hinh_bds',
	'hide_empty' => true,
	'orderby'    => 'count',
	'order'      => 'DESC',
) );
?>
<div class="kbds-archive-wrapper kbds-loai-hinh-archive">
	<?php
	echo do_shortcode( sprintf(
		'[kbds_sec_hero badge="PHÂN LOẠI THEO LOẠI HÌNH BẤT ĐỘNG SẢN" title="Dự Án: %s" subtitle="%s"]',
		esc_attr( $term_name ),
		esc_attr( $term_desc )
	) );

	echo do_shortcode( sprintf(
		'[kbds_sec_projects limit="24" show_filter="1" loai_hinh="%s" subtitle="DANH SÁCH DỰ ÁN THEO PHÂN KHÚC" title="Hồ Sơ Dự Án Thuộc Nhóm %s"]',
		esc_attr( $term_slug ),
		esc_attr( $term_name )
	) );
	?>

	<?php if ( ! is_wp_error( $all_types ) && ! empty( $all_types ) ) : ?>
		<section class="kbds-section kbds-sec-ivory kbds-dev-directory-sec">
			<div class="kbds-container">
				<div class="kbds-sec-header">
					<div>
						<span class="kbds-sec-tag">DANH MỤC LOẠI HÌNH BẤT ĐỘNG SẢN</span>
						<h2 class="kbds-sec-title">Khám Phá Các Phân Khúc BĐS Khác</h2>
					</div>
				</div>
				<div class="kbds-dev-directory-grid">
					<?php foreach ( $all_types as $tp ) : ?>
						<?php
						$tlink = get_term_link( $tp );
						if ( is_wp_error( $tlink ) ) {
							continue;
						}
						$is_active = ( $tp->slug === $term_slug );
						?>
						<a href="<?php echo esc_url( $tlink ); ?>" class="kbds-dev-dir-chip <?php echo $is_active ? 'is-active' : ''; ?>">
							<span class="kbds-dev-dir-name"><?php echo esc_html( $tp->name ); ?></span>
							<span class="kbds-dev-dir-count"><?php echo esc_html( (int) $tp->count ); ?></span>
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
