<?php
/**
 * Plugin Name: inna · catálogo y pedidos para el tema
 * Description: Le da al tema de la tienda (inna-tema) el catálogo leído de WooCommerce y una ruta para crear pedidos reales de WooCommerce. Todo el dato vive en WooCommerce: productos, precios, stock, envíos y pedidos.
 * Version:     0.2.0
 *
 * - inna_catalogo()             arma el catálogo con el formato que espera el frontend (js/app.js)
 * - POST /wp-json/inna/v1/pedido crea el pedido en WooCommerce, descuenta stock y devuelve el
 *                               mensaje de WhatsApp. Los precios, el envío y el descuento se
 *                               calculan acá, nunca se toman del navegador.
 */

defined( 'ABSPATH' ) || exit;

/* -------------------------------------------------------------------------
 * Envíos: se leen de la zona de envío de WooCommerce
 * ---------------------------------------------------------------------- */

/** Métodos de envío habilitados: costo fijo, mínimo para envío gratis y retiro. */
function inna_envio_config() {
	$c = array( 'domicilio' => null, 'gratis' => null, 'retiro' => null, 'costo' => 0.0, 'gratis_desde' => 0.0 );
	foreach ( WC_Shipping_Zones::get_zones() as $zona ) {
		foreach ( $zona['shipping_methods'] as $m ) {
			if ( 'yes' !== $m->enabled ) {
				continue;
			}
			if ( 'flat_rate' === $m->id && ! $c['domicilio'] ) {
				$c['domicilio'] = $m;
				$c['costo']     = (float) $m->get_option( 'cost' );
			} elseif ( 'free_shipping' === $m->id && ! $c['gratis'] ) {
				$c['gratis']       = $m;
				$c['gratis_desde'] = (float) $m->get_option( 'min_amount' );
			} elseif ( 'local_pickup' === $m->id && ! $c['retiro'] ) {
				$c['retiro'] = $m;
			}
		}
	}
	return $c;
}

/* -------------------------------------------------------------------------
 * Catálogo: WooCommerce -> formato del frontend de Sinter
 * ---------------------------------------------------------------------- */

/** Gramos de una presentación ("500 g" -> 500, "1 kg" -> 1000). Para ordenarlas. */
function inna_peso_presentacion( $texto ) {
	if ( preg_match( '/([\d.,]+)\s*(kg|g|ml|l)\b/i', $texto, $m ) ) {
		$n = (float) str_replace( ',', '.', $m[1] );
		return in_array( strtolower( $m[2] ), array( 'kg', 'l' ), true ) ? $n * 1000 : $n;
	}
	return 1e9;
}

/** Términos de una taxonomía ordenados por el meta "order" (lo carga cargar_catalogo.php). */
function inna_terminos_ordenados( $taxonomia ) {
	$terminos = get_terms( array( 'taxonomy' => $taxonomia, 'hide_empty' => false ) );
	if ( is_wp_error( $terminos ) ) {
		return array();
	}
	usort(
		$terminos,
		function ( $a, $b ) {
			return (int) get_term_meta( $a->term_id, 'order', true ) <=> (int) get_term_meta( $b->term_id, 'order', true );
		}
	);
	return $terminos;
}

/** Una presentación con su precio y su precio anterior (si está en oferta). */
function inna_presentacion( WC_Product $p, $etiqueta ) {
	$precio = (float) $p->get_price();
	$antes  = $p->is_on_sale() ? (float) $p->get_regular_price() : null;
	return array( 'label' => $etiqueta, 'mult' => 1, 'price' => $precio, 'old' => $antes );
}

/** Producto de WooCommerce con el formato de js/data.js. */
function inna_producto_frontend( WC_Product $p ) {
	$presentaciones = array();
	if ( $p->is_type( 'variable' ) ) {
		foreach ( $p->get_children() as $id_var ) {
			$v = wc_get_product( $id_var );
			if ( ! $v || ! $v->is_purchasable() || 'publish' !== $v->get_status() ) {
				continue;
			}
			$presentaciones[] = inna_presentacion( $v, wc_get_formatted_variation( $v, true, false, false ) );
		}
		usort(
			$presentaciones,
			function ( $a, $b ) {
				return inna_peso_presentacion( $a['label'] ) <=> inna_peso_presentacion( $b['label'] );
			}
		);
	} else {
		$presentaciones[] = inna_presentacion( $p, $p->get_attribute( 'pa_presentacion' ) ?: 'Unidad' );
	}
	if ( ! $presentaciones ) {
		return null;
	}

	$categorias = wc_get_product_terms( $p->get_id(), 'product_cat', array( 'fields' => 'slugs' ) );
	$etiquetas  = wc_get_product_terms( $p->get_id(), 'pa_caracteristicas', array( 'fields' => 'slugs' ) );
	$imagen     = $p->get_image_id() ? wp_get_attachment_image_url( $p->get_image_id(), 'woocommerce_single' ) : '';

	if ( $p->managing_stock() ) {
		$stock = max( 0, (int) $p->get_stock_quantity() );
	} else {
		$stock = $p->is_in_stock() ? 999 : 0;
	}

	return array(
		'id'       => $p->get_id(),
		'name'     => $p->get_name(),
		'cat'      => $categorias[0] ?? '',
		'desc'     => wp_strip_all_tags( $p->get_short_description() ?: $p->get_description() ),
		'image'    => $imagen ?: '',
		'tags'     => array_values( $etiquetas ),
		'featured' => $p->is_featured(),
		'isNew'    => has_term( 'nuevo', 'product_tag', $p->get_id() ),
		'stock'    => $stock,
		// Las presentaciones tienen precio propio (cargado en WooCommerce): sin venta suelta por gramos
		'bulk'     => false,
		'variants' => $presentaciones,
		'price'    => $presentaciones[0]['price'],
		'oldPrice' => $presentaciones[0]['old'],
	);
}

/** Todo lo que necesita el frontend: tienda, categorías, etiquetas, productos y reseñas. */
function inna_catalogo() {
	$extra = (array) get_option( 'inna_tienda', array() );
	$envio = inna_envio_config();
	$nombre = get_bloginfo( 'name' );

	$categorias = array();
	foreach ( inna_terminos_ordenados( 'product_cat' ) as $t ) {
		if ( 'uncategorized' === $t->slug || 'sin-categorizar' === $t->slug ) {
			continue;
		}
		$categorias[] = array(
			'id'    => $t->slug,
			'name'  => html_entity_decode( $t->name, ENT_QUOTES, 'UTF-8' ),
			'color' => get_term_meta( $t->term_id, 'inna_color', true ) ?: '#8a9a5b',
		);
	}

	$etiquetas = array();
	foreach ( inna_terminos_ordenados( 'pa_caracteristicas' ) as $t ) {
		$etiquetas[ $t->slug ] = html_entity_decode( $t->name, ENT_QUOTES, 'UTF-8' );
	}

	$productos = array();
	foreach ( wc_get_products( array( 'status' => 'publish', 'limit' => -1, 'orderby' => 'menu_order', 'order' => 'ASC' ) ) as $p ) {
		$fila = inna_producto_frontend( $p );
		if ( $fila ) {
			$orden_etiquetas = array_flip( array_keys( $etiquetas ) );
			usort( $fila['tags'], fn( $a, $b ) => ( $orden_etiquetas[ $a ] ?? 99 ) <=> ( $orden_etiquetas[ $b ] ?? 99 ) );
			$productos[] = $fila;
		}
	}

	$resenas = array();
	foreach ( (array) get_option( 'inna_resenas', array() ) as $r ) {
		$resenas[] = array(
			'name'   => $r['nombre'] ?? '',
			'stars'  => (int) ( $r['estrellas'] ?? 5 ),
			'title'  => $r['titulo'] ?? '',
			'text'   => $r['texto'] ?? '',
			'source' => $r['origen'] ?? '',
			'hidden' => ! empty( $r['oculta'] ),
		);
	}

	$banner_cat = $categorias[0]['id'] ?? '';
	$tienda     = array(
		'name'             => $nombre,
		'shortName'        => $extra['nombre_corto'] ?? mb_strtoupper( strtok( $nombre, ' ' ) ),
		'tagline'          => get_bloginfo( 'description' ),
		'logo'             => $extra['logo'] ?? inna_logo_url( 'logo-192.png' ),
		'colorBrand'       => $extra['color'] ?? '#c9d58b',
		'colorDark'        => $extra['color_oscuro'] ?? '#213f2f',
		'address'          => $extra['direccion'] ?? '',
		'hours'            => $extra['horarios'] ?? '',
		'instagram'        => $extra['instagram'] ?? '',
		'facebook'         => $extra['facebook'] ?? '',
		'city'             => $extra['ciudad'] ?? '',
		'whatsapp'         => preg_replace( '/\D/', '', (string) get_option( 'inna_whatsapp', '' ) ),
		'freeShippingFrom' => $envio['gratis'] ? $envio['gratis_desde'] : 0,
		'shippingCost'     => $envio['costo'],
		'transferDiscount' => (float) get_option( 'inna_descuento_transferencia', 0 ),
		'promoEndsAt'      => $extra['promo_hasta'] ?? '',
		'showCountdown'    => ! empty( $extra['promo_hasta'] ),
		'heroOrder'        => array_map( 'intval', (array) get_option( 'inna_portada_orden', array() ) ),
		'autoCancelHours'  => 0,
		'banners'          => $banner_cat ? array(
			array(
				'id'          => 'b1',
				'visible'     => true,
				'link'        => 'cat:' . $banner_cat,
				'title'       => $categorias[0]['name'],
				'highlight'   => 'seleccionados y frescos',
				'subtitle'    => 'Fraccionados en el día, sin conservantes',
				'tags'        => implode( ', ', array_slice( array_values( $etiquetas ), 0, 3 ) ),
				'image'       => '',
				'imageMobile' => '',
			),
		) : array(),
	);

	return array(
		'STORE'      => $tienda,
		'CATEGORIES' => $categorias,
		'TAGS'       => $etiquetas,
		'PRODUCTS'   => $productos,
		'REVIEWS'    => $resenas,
	);
}

/* -------------------------------------------------------------------------
 * API para el frontend (contenedor nginx, ver frontend/db-woo.js):
 *   GET  /wp-json/inna/v1/catalogo  -> lo mismo que inna_catalogo()
 *   POST /wp-json/inna/v1/pedido    -> crea el pedido
 * ---------------------------------------------------------------------- */

add_action(
	'rest_api_init',
	function () {
		register_rest_route(
			'inna/v1',
			'/catalogo',
			array(
				'methods'             => 'GET',
				'callback'            => function () {
					$respuesta = rest_ensure_response( inna_catalogo() );
					$respuesta->header( 'Cache-Control', 'no-cache' );
					return $respuesta;
				},
				'permission_callback' => '__return_true', // es lo que ve cualquiera en la tienda
			)
		);
		register_rest_route(
			'inna/v1',
			'/pedido',
			array(
				'methods'             => 'POST',
				'callback'            => 'inna_crear_pedido',
				'permission_callback' => '__return_true', // compra sin cuenta; se valida todo adentro
			)
		);
	}
);

/** Error con mensaje para mostrarle al cliente. */
function inna_error( $mensaje, $estado = 400 ) {
	return new WP_Error( 'inna_pedido', $mensaje, array( 'status' => $estado ) );
}

/** Freno simple contra abusos: hasta 10 pedidos cada 10 minutos por IP. */
function inna_limite_pedidos() {
	$ip    = WC_Geolocation::get_ip_address();
	$clave = 'inna_pedidos_' . md5( $ip );
	$usos  = (int) get_transient( $clave );
	if ( $usos >= 10 ) {
		return false;
	}
	set_transient( $clave, $usos + 1, 10 * MINUTE_IN_SECONDS );
	return true;
}

/** Busca la variación de un producto por el nombre de la presentación ("500 g"). */
function inna_buscar_presentacion( WC_Product $p, $etiqueta ) {
	if ( ! $p->is_type( 'variable' ) ) {
		return $p;
	}
	foreach ( $p->get_children() as $id_var ) {
		$v = wc_get_product( $id_var );
		if ( $v && wc_get_formatted_variation( $v, true, false, false ) === $etiqueta ) {
			return $v;
		}
	}
	return null;
}

function inna_crear_pedido( WP_REST_Request $req ) {
	if ( ! inna_limite_pedidos() ) {
		return inna_error( 'Hiciste muchos pedidos seguidos. Probá de nuevo en unos minutos o escribinos por WhatsApp.', 429 );
	}
	$d       = (array) $req->get_json_params();
	$cliente = (array) ( $d['customer'] ?? array() );
	$items   = (array) ( $d['items'] ?? array() );

	$nombre   = sanitize_text_field( $cliente['name'] ?? '' );
	$telefono = sanitize_text_field( $cliente['phone'] ?? '' );
	$entrega  = ( $d['delivery'] ?? '' ) === 'retiro' ? 'retiro' : 'envio';
	$direccion = sanitize_text_field( $cliente['address'] ?? '' );
	$referencia = sanitize_text_field( $cliente['ref'] ?? '' );
	$notas    = sanitize_textarea_field( $d['notes'] ?? '' );
	$pagos    = array( 'Transferencia' => 'bacs', 'Efectivo' => 'cod', 'Mercado Pago' => 'cod' );
	$pago     = isset( $pagos[ $d['pay'] ?? '' ] ) ? $d['pay'] : 'Efectivo';

	if ( ! $nombre || strlen( preg_replace( '/\D/', '', $telefono ) ) < 6 ) {
		return inna_error( 'Completá tu nombre y un teléfono válido.' );
	}
	if ( 'envio' === $entrega && ! $direccion ) {
		return inna_error( 'Completá la dirección de entrega.' );
	}
	if ( ! $items || count( $items ) > 60 ) {
		return inna_error( 'El pedido está vacío.' );
	}

	// Productos: precio y stock salen de WooCommerce
	$lineas = array();
	$uso    = array(); // unidades pedidas por cada producto que lleva el stock
	foreach ( $items as $it ) {
		$producto = wc_get_product( absint( $it['id'] ?? 0 ) );
		if ( ! $producto || 'publish' !== $producto->get_status() ) {
			return inna_error( 'Uno de los productos ya no está disponible. Actualizá la página.', 409 );
		}
		$comprar = inna_buscar_presentacion( $producto, (string) ( $it['variant'] ?? '' ) );
		$cant    = max( 1, min( 99, (int) ( $it['qty'] ?? 1 ) ) );
		if ( ! $comprar || ! $comprar->is_purchasable() || ! $comprar->is_in_stock() ) {
			return inna_error( sprintf( '%s ya no está disponible en esa presentación.', $producto->get_name() ), 409 );
		}
		$dueno_stock = $comprar->managing_stock() ? wc_get_product( $comprar->get_stock_managed_by_id() ) : null;
		if ( $dueno_stock ) {
			$uso[ $dueno_stock->get_id() ] = ( $uso[ $dueno_stock->get_id() ] ?? 0 ) + $cant;
			if ( $uso[ $dueno_stock->get_id() ] > (int) $dueno_stock->get_stock_quantity() ) {
				return inna_error( sprintf( 'Solo quedan %d de %s.', max( 0, (int) $dueno_stock->get_stock_quantity() ), $producto->get_name() ), 409 );
			}
		}
		$lineas[] = array( $comprar, $cant );
	}

	$pedido = wc_create_order( array( 'created_via' => 'inna-tienda' ) );
	if ( is_wp_error( $pedido ) ) {
		return inna_error( 'No pudimos guardar el pedido. Probá de nuevo.', 500 );
	}
	$subtotal = 0;
	foreach ( $lineas as list( $comprar, $cant ) ) {
		$pedido->add_product( $comprar, $cant );
		$subtotal += (float) $comprar->get_price() * $cant;
	}

	// Datos del cliente
	$extra = (array) get_option( 'inna_tienda', array() );
	$datos = array(
		'first_name' => $nombre,
		'address_1'  => 'envio' === $entrega ? $direccion : '',
		'address_2'  => 'envio' === $entrega ? $referencia : '',
		'city'       => $extra['ciudad'] ?? '',
		'country'    => 'AR',
	);
	$pedido->set_address( $datos + array( 'phone' => $telefono ), 'billing' );
	$pedido->set_address( $datos, 'shipping' );
	$pedido->set_customer_note( $notas );
	$pedido->update_meta_data( '_inna_entrega', $entrega );

	// Envío (con la configuración de la zona de WooCommerce)
	$envio = inna_envio_config();
	if ( 'retiro' === $entrega ) {
		$metodo = $envio['retiro'];
		$titulo = 'Retiro en el local';
		$costo  = 0;
	} elseif ( $envio['gratis'] && $subtotal >= $envio['gratis_desde'] ) {
		$metodo = $envio['gratis'];
		$titulo = 'Envío gratis';
		$costo  = 0;
	} else {
		$metodo = $envio['domicilio'];
		$titulo = 'Envío a domicilio';
		$costo  = $envio['costo'];
	}
	$item_envio = new WC_Order_Item_Shipping();
	$item_envio->set_method_title( $metodo ? $metodo->get_title() : $titulo );
	if ( $metodo ) {
		$item_envio->set_method_id( $metodo->id );
		$item_envio->set_instance_id( $metodo->get_instance_id() );
	}
	$item_envio->set_total( $costo );
	$pedido->add_item( $item_envio );

	// Descuento por transferencia
	$pct = (float) get_option( 'inna_descuento_transferencia', 0 );
	if ( 'Transferencia' === $pago && $pct > 0 ) {
		$descuento = round( $subtotal * $pct );
		$fee       = new WC_Order_Item_Fee();
		$fee->set_name( sprintf( 'Descuento transferencia (%d%%)', round( $pct * 100 ) ) );
		$fee->set_amount( -$descuento );
		$fee->set_total( -$descuento );
		$fee->set_tax_status( 'none' );
		$pedido->add_item( $fee );
	}

	$pedido->set_payment_method( $pagos[ $pago ] );
	$pedido->set_payment_method_title( $pago );
	$pedido->calculate_totals( false );
	// "En espera" = sin confirmar hasta que llegue el WhatsApp. WooCommerce descuenta el stock en este paso.
	$pedido->update_status( 'on-hold', 'Pedido desde la tienda. Falta que el cliente mande el WhatsApp.' );

	$mensaje = inna_mensaje_pedido( $pedido );
	return rest_ensure_response(
		array(
			'numero'   => $pedido->get_order_number(),
			'total'    => (float) $pedido->get_total(),
			'mensaje'  => $mensaje,
			'whatsapp' => inna_link_whatsapp( $mensaje ),
		)
	);
}
