<?php
/**
 * Tema hijo de inna (sobre Kadence).
 * Solo estética: la lógica de negocio va en mu-plugins/inna-funciones.php,
 * así sigue funcionando aunque algún día se cambie de tema.
 */

add_action(
	'wp_enqueue_scripts',
	function () {
		wp_enqueue_style( 'inna-fuente', 'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap', array(), null );
		wp_enqueue_style( 'inna-tema', get_stylesheet_uri(), array( 'kadence-global' ), wp_get_theme()->get( 'Version' ) );
	},
	20
);

/* -------------------------------------------------------------------------
 * La tienda (portada) usa el frontend de Sinter: sinter/css/styles.css y
 * sinter/js/app.js, los mismos archivos de la web original (en Docker se montan
 * desde la raíz del repo). Los datos salen de WooCommerce con js/db-woo.js.
 * Kadence queda para las páginas de WordPress (Mi cuenta, pedido recibido, etc.).
 * ---------------------------------------------------------------------- */

/** Las páginas de catálogo de WooCommerce llevan a la tienda (la navegación es dentro de la portada). */
add_action(
	'template_redirect',
	function () {
		if ( is_admin() || ! function_exists( 'is_shop' ) || is_front_page() ) {
			return;
		}
		if ( is_shop() || is_product() || is_product_taxonomy() || is_cart() || ( is_checkout() && ! is_wc_endpoint_url() ) ) {
			$destino = home_url( '/' );
			if ( is_product() ) {
				$destino .= '#/producto/' . get_queried_object_id();
			} elseif ( is_cart() || is_checkout() ) {
				$destino .= '#/checkout';
			}
			wp_safe_redirect( $destino );
			exit;
		}
	}
);

/** Portada = la tienda completa. */
add_filter(
	'template_include',
	function ( $plantilla ) {
		// is_home() también: así la portada es la tienda aunque se cambie "Ajustes > Lectura"
		return is_front_page() || is_home() ? get_stylesheet_directory() . '/tienda.php' : $plantilla;
	}
);
