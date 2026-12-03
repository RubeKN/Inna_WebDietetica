<?php
/**
 * Configuración base de WooCommerce para todas las tiendas de inna.
 * Se corre con WP-CLI:  wp eval-file /scripts/configurar_woocommerce.php
 * Se puede correr varias veces: deja siempre el mismo resultado.
 */

if ( ! class_exists( 'WooCommerce' ) ) {
	WP_CLI::error( 'WooCommerce no está activo.' );
}

$datos = json_decode( file_get_contents( '/datos/sinter.json' ), true );
$tienda = $datos['tienda'];

// --- Tienda, moneda y formato de precios ($ 6.200) ---
$opciones = array(
	'woocommerce_default_country'            => 'AR:C',
	'woocommerce_currency'                   => 'ARS',
	'woocommerce_currency_pos'               => 'left_space',
	'woocommerce_price_thousand_sep'         => '.',
	'woocommerce_price_decimal_sep'          => ',',
	'woocommerce_price_num_decimals'         => '0',
	'woocommerce_allowed_countries'          => 'specific',
	'woocommerce_specific_allowed_countries' => array( 'AR' ),
	'woocommerce_ship_to_countries'          => 'specific',
	'woocommerce_specific_ship_to_countries' => array( 'AR' ),
	// Inventario
	'woocommerce_manage_stock'               => 'yes',
	'woocommerce_hide_out_of_stock_items'    => 'yes',
	'woocommerce_notify_low_stock_amount'    => '5',
	// Compra sin cuenta (cero fricción)
	'woocommerce_enable_guest_checkout'      => 'yes',
	'woocommerce_enable_signup_and_login_from_checkout' => 'no',
	'woocommerce_enable_myaccount_registration' => 'no',
	'woocommerce_calc_taxes'                 => 'no',
	'woocommerce_enable_reviews'             => 'no',
	// Sin asistente de bienvenida ni modo "Próximamente"
	'woocommerce_onboarding_profile'         => array( 'skipped' => true ),
	'woocommerce_task_list_hidden'           => 'yes',
	'woocommerce_coming_soon'                => 'no',
	'woocommerce_allow_tracking'             => 'no',
	'woocommerce_show_marketplace_suggestions' => 'no',
	// Datos propios de inna (los usa mu-plugins/inna-funciones.php)
	'inna_whatsapp'                          => getenv( 'STORE_WHATSAPP' ) ?: $tienda['whatsapp'],
	'inna_descuento_transferencia'           => $tienda['descuento_transferencia'],
	// Datos que muestra el tema (ciudad de envíos, fin de la promo, reseñas del inicio)
	'inna_tienda'                            => array(
		'ciudad'      => $tienda['ciudad'] ?? '',
		'promo_hasta' => $tienda['promo_hasta'] ?? '',
		// Datos de ejemplo de la demo de Sinter: se reemplazan por los del comercio
		'direccion'   => 'Av. Ejemplo 1234',
		'horarios'    => 'Lunes a sábado de 9 a 13 y de 16 a 20 hs',
		'instagram'   => 'https://www.instagram.com/',
		'facebook'    => 'https://www.facebook.com/',
	),
	'inna_resenas'                           => $datos['resenas'] ?? array(),
);
// Lo que el comercio edita desde el panel (Configuración, Ofertas, Reseñas) solo se carga
// la primera vez: volver a correr el instalador no pisa sus cambios.
$editables = array( 'inna_whatsapp', 'inna_descuento_transferencia', 'inna_tienda', 'inna_resenas' );
foreach ( $opciones as $clave => $valor ) {
	if ( in_array( $clave, $editables, true ) && false !== get_option( $clave ) ) {
		continue;
	}
	update_option( $clave, $valor );
}
WP_CLI::log( 'Moneda, formato e inventario: OK' );

// --- Páginas de WooCommerce (Tienda, Carrito, Finalizar compra, Mi cuenta) ---
WC_Install::create_pages();
// Carrito y checkout "clásicos" (shortcodes): son los que más fácil se adaptan a la
// estética propia y los que soportan los ganchos de inna-funciones.php.
$paginas = array(
	'cart'     => array( 'carrito', 'Carrito', '[woocommerce_cart]' ),
	'checkout' => array( 'finalizar-compra', 'Finalizar compra', '[woocommerce_checkout]' ),
);
foreach ( $paginas as $pagina => list( $slug, $titulo, $shortcode ) ) {
	$id = wc_get_page_id( $pagina );
	if ( $id > 0 ) {
		wp_update_post(
			array(
				'ID'           => $id,
				'post_name'    => $slug,
				'post_title'   => $titulo,
				'post_content' => "<!-- wp:shortcode -->{$shortcode}<!-- /wp:shortcode -->",
			)
		);
	}
}
// Páginas de ejemplo de WordPress que no sirven en una tienda
foreach ( array( 'sample-page', 'pagina-ejemplo' ) as $slug ) {
	$ejemplo = get_page_by_path( $slug );
	if ( $ejemplo ) {
		wp_delete_post( $ejemplo->ID, true );
	}
}

// Portada: la arma el tema (inna-tema muestra la tienda completa en "/")
update_option( 'show_on_front', 'posts' );
update_option( 'page_on_front', 0 );
// Sin mails en el entorno local (no hay servidor de correo)
update_option( 'woocommerce_new_order_settings', array_merge( (array) get_option( 'woocommerce_new_order_settings', array() ), array( 'enabled' => 'no' ) ) );

// --- Medios de pago: acordar por WhatsApp y transferencia ---
$cod = get_option( 'woocommerce_cod_settings', array() );
update_option(
	'woocommerce_cod_settings',
	array_merge(
		$cod,
		array(
			'enabled'     => 'yes',
			'title'       => 'Acordar por WhatsApp',
			'description' => 'Te escribimos por WhatsApp para coordinar el pago (efectivo o Mercado Pago).',
			'instructions' => 'Te vamos a escribir por WhatsApp para confirmar el pedido.',
			'enable_for_virtual' => 'yes',
		)
	)
);
$bacs = get_option( 'woocommerce_bacs_settings', array() );
$pct  = round( $tienda['descuento_transferencia'] * 100 );
update_option(
	'woocommerce_bacs_settings',
	array_merge(
		$bacs,
		array(
			'enabled'     => 'yes',
			'title'       => "Transferencia ({$pct}% de descuento)",
			'description' => 'Te enviamos los datos bancarios al confirmar el pedido.',
		)
	)
);
WP_CLI::log( 'Medios de pago: OK' );

// --- Zona de envío: local, con envío gratis desde un monto y retiro en el local ---
$nombre_zona = 'Zona local';
$zona        = null;
foreach ( WC_Shipping_Zones::get_zones() as $z ) {
	if ( $z['zone_name'] === $nombre_zona ) {
		$zona = new WC_Shipping_Zone( $z['id'] );
	}
}
if ( ! $zona ) {
	$zona = new WC_Shipping_Zone();
	$zona->set_zone_name( $nombre_zona );
	$zona->add_location( 'AR', 'country' );
	$zona->save();

	$metodos = array(
		'flat_rate'     => array( 'title' => 'Envío a domicilio', 'cost' => (string) $tienda['costo_envio'] ),
		'free_shipping' => array( 'title' => 'Envío gratis', 'requires' => 'min_amount', 'min_amount' => (string) $tienda['envio_gratis_desde'] ),
		'local_pickup'  => array( 'title' => 'Retiro en el local', 'cost' => '0' ),
	);
	foreach ( $metodos as $tipo => $ajustes ) {
		$instancia = $zona->add_shipping_method( $tipo );
		update_option( "woocommerce_{$tipo}_{$instancia}_settings", array_merge( array( 'tax_status' => 'none' ), $ajustes ) );
	}
}
WP_CLI::log( 'Envíos: OK' );

// --- Atributos globales: Presentación (pesos) y Características (Sin TACC, Vegano...) ---
$atributos = array(
	'presentacion'    => 'Presentación',
	'caracteristicas' => 'Características',
);
foreach ( $atributos as $slug => $nombre ) {
	if ( ! wc_attribute_taxonomy_id_by_name( $slug ) ) {
		wc_create_attribute(
			array(
				'name'         => $nombre,
				'slug'         => $slug,
				'type'         => 'select',
				'has_archives' => true,
			)
		);
	}
}
WP_CLI::success( 'WooCommerce configurado.' );
