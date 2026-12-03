<?php
/**
 * Portada de la tienda: el mismo HTML que index.html de la web Sinter.
 * El contenido lo arma sinter/js/app.js; los datos vienen de WooCommerce
 * (inna_catalogo() en mu-plugins/inna-tienda-api.php) y los pedidos se
 * crean en WooCommerce con POST /wp-json/inna/v1/pedido.
 */
defined( 'ABSPATH' ) || exit;

$s        = content_url( 'sinter' ); // frontend de Sinter (ver docker-compose.yml)
$version  = wp_get_theme()->get( 'Version' );
$catalogo = inna_catalogo();
$tienda   = $catalogo['STORE'];
$logo     = $s . '/img/logo-96.png';
$logo2x   = $s . '/img/logo-192.png';
$inna     = array(
	'catalogo' => $catalogo,
	'pedido'   => esc_url_raw( rest_url( 'inna/v1/pedido' ) ),
	'nonce'    => wp_create_nonce( 'wp_rest' ),
);
// Lo que está en sinter/index.html, con las rutas apuntando al tema.
$html = file_get_contents( WP_CONTENT_DIR . '/sinter/index.html' );
$html = str_replace(
	array( 'href="css/', 'srcset="img/', 'src="img/', 'href="img/', ' img/' ),
	array( 'href="' . $s . '/css/', 'srcset="' . $s . '/img/', 'src="' . $s . '/img/', 'href="' . $s . '/img/', ' ' . $s . '/img/' ),
	$html
);
// Datos y scripts: en vez de data.js + db.js (demo), el catálogo de WooCommerce + db-woo.js
$scripts = '<script>window.INNA = ' . wp_json_encode( $inna, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_HEX_TAG ) . ';</script>' . "\n"
	. '  <script src="' . esc_url( get_stylesheet_directory_uri() . '/js/db-woo.js?v=' . $version ) . '"></script>' . "\n"
	. '  <script src="' . esc_url( $s . '/js/app.js?v=' . $version ) . '"></script>' . "\n"
	. '  <script src="' . esc_url( $s . '/js/scale.js?v=' . $version ) . '"></script>';
$html = preg_replace( '#<script src="js/data\.js[^"]*"></script>.*?<script src="js/scale\.js[^"]*"></script>#s', $scripts, $html );
// Título y descripción de la tienda
$html = preg_replace( '#<title>.*?</title>#', '<title>' . esc_html( $tienda['name'] . ' · ' . ( $tienda['tagline'] ?: 'Tienda online' ) ) . '</title>', $html );

echo $html; // phpcs:ignore -- HTML propio del tema, con datos escapados arriba
