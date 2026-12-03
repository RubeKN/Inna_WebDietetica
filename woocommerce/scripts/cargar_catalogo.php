<?php
/**
 * Carga un catálogo JSON en WooCommerce (categorías, productos, presentaciones y fotos).
 * Uso:  wp eval-file /scripts/cargar_catalogo.php /datos/sinter.json
 *
 * El formato del JSON es el de datos/sinter.json. Es el mismo que va a producir
 * la IA en el flujo de n8n, así que esta lógica después se replica con la API REST.
 * Se puede correr varias veces: si un producto ya existe (misma "ref"), lo saltea.
 */

require_once ABSPATH . 'wp-admin/includes/image.php';
require_once ABSPATH . 'wp-admin/includes/file.php';
require_once ABSPATH . 'wp-admin/includes/media.php';

$archivo = $args[0] ?? '/datos/sinter.json';
$datos   = json_decode( file_get_contents( $archivo ), true );
if ( ! $datos ) {
	WP_CLI::error( "No se pudo leer $archivo" );
}

// Los atributos recién creados se registran como taxonomías en la próxima carga de WordPress.
foreach ( array( 'pa_presentacion', 'pa_caracteristicas' ) as $tax ) {
	if ( ! taxonomy_exists( $tax ) ) {
		register_taxonomy( $tax, 'product' );
	}
}

/** Devuelve el id de un término, creándolo si no existe. */
function inna_termino( $nombre, $taxonomia, $slug = null ) {
	$existe = get_term_by( $slug ? 'slug' : 'name', $slug ?: $nombre, $taxonomia );
	if ( $existe ) {
		return (int) $existe->term_id;
	}
	$nuevo = wp_insert_term( $nombre, $taxonomia, $slug ? array( 'slug' => $slug ) : array() );
	if ( is_wp_error( $nuevo ) ) {
		WP_CLI::error( $nuevo->get_error_message() );
	}
	return (int) $nuevo['term_id'];
}

/** "250 g" -> 250, "1 kg" -> 1000, "360 ml" -> 360. Para ordenar presentaciones. */
function inna_gramos( $texto ) {
	if ( preg_match( '/([\d.,]+)\s*(kg|g|ml|l)\b/i', $texto, $m ) ) {
		$n = (float) str_replace( ',', '.', $m[1] );
		return (int) round( in_array( strtolower( $m[2] ), array( 'kg', 'l' ), true ) ? $n * 1000 : $n );
	}
	return 99999;
}

/** Arma un atributo de producto basado en una taxonomía global. */
function inna_atributo( $taxonomia, array $ids, $para_variaciones ) {
	$attr = new WC_Product_Attribute();
	$attr->set_id( wc_attribute_taxonomy_id_by_name( $taxonomia ) );
	$attr->set_name( $taxonomia );
	$attr->set_options( $ids );
	$attr->set_visible( true );
	$attr->set_variation( $para_variaciones );
	return $attr;
}

/** Sube una foto de img/ a la biblioteca de medios (una sola vez). */
function inna_imagen( $ruta_relativa ) {
	if ( ! $ruta_relativa ) {
		return 0;
	}
	$origen = '/img/' . $ruta_relativa;
	if ( ! file_exists( $origen ) ) {
		WP_CLI::warning( "Falta la foto $origen" );
		return 0;
	}
	$previo = get_posts(
		array(
			'post_type'  => 'attachment',
			'meta_key'   => '_inna_origen',
			'meta_value' => $ruta_relativa,
			'fields'     => 'ids',
		)
	);
	if ( $previo ) {
		return (int) $previo[0];
	}
	$tmp = wp_tempnam( basename( $origen ) );
	copy( $origen, $tmp );
	$id = media_handle_sideload( array( 'name' => basename( $origen ), 'tmp_name' => $tmp ), 0 );
	if ( is_wp_error( $id ) ) {
		WP_CLI::warning( "No se pudo subir $origen: " . $id->get_error_message() );
		return 0;
	}
	update_post_meta( $id, '_inna_origen', $ruta_relativa );
	return (int) $id;
}

// --- Categorías ---
$categorias = array();
foreach ( $datos['categorias'] as $orden => $c ) {
	$categorias[ $c['slug'] ] = inna_termino( $c['nombre'], 'product_cat', $c['slug'] );
	// Orden de los chips y color de la tarjeta sin foto (los usa el tema)
	update_term_meta( $categorias[ $c['slug'] ], 'order', $orden );
	if ( ! empty( $c['color'] ) ) {
		update_term_meta( $categorias[ $c['slug'] ], 'inna_color', sanitize_hex_color( $c['color'] ) );
	}
}

// --- Características (Sin TACC, Vegano...) en el orden del catálogo ---
$orden = 0;
foreach ( $datos['etiquetas'] as $slug => $nombre ) {
	update_term_meta( inna_termino( $nombre, 'pa_caracteristicas', $slug ), 'order', $orden++ );
}

// --- Productos ---
$creados = 0;
$salteados = 0;
foreach ( $datos['productos'] as $p ) {
	if ( wc_get_product_id_by_sku( $p['ref'] ) ) {
		$salteados++;
		continue;
	}

	$presentaciones = $p['presentaciones'] ?: array( array( 'nombre' => 'Unidad', 'precio' => $p['precio'], 'precio_anterior' => $p['precio_anterior'] ) );
	$es_variable    = count( $presentaciones ) > 1;
	$producto       = $es_variable ? new WC_Product_Variable() : new WC_Product_Simple();

	$producto->set_name( $p['nombre'] );
	$producto->set_sku( $p['ref'] );
	$producto->set_short_description( $p['descripcion'] );
	$producto->set_status( 'publish' );
	$producto->set_featured( $p['destacado'] );
	$producto->set_manage_stock( true );
	$producto->set_stock_quantity( $p['stock'] );
	if ( isset( $categorias[ $p['categoria'] ] ) ) {
		$producto->set_category_ids( array( $categorias[ $p['categoria'] ] ) );
	}
	if ( $p['nuevo'] ) {
		$producto->set_tag_ids( array( inna_termino( 'Nuevo', 'product_tag' ) ) );
	}
	$imagen = inna_imagen( $p['imagen'] );
	if ( $imagen ) {
		$producto->set_image_id( $imagen );
	}

	// Atributos: presentaciones (para elegir) y características (informativas, sirven de filtro)
	$ids_presentacion = array();
	foreach ( $presentaciones as $pr ) {
		$ids_presentacion[ $pr['nombre'] ] = inna_termino( $pr['nombre'], 'pa_presentacion' );
		// Orden de menor a mayor (250 g, 500 g, 1 kg) en vez de alfabético
		update_term_meta( $ids_presentacion[ $pr['nombre'] ], 'order', inna_gramos( $pr['nombre'] ) );
	}
	$atributos = array( inna_atributo( 'pa_presentacion', array_values( $ids_presentacion ), $es_variable ) );
	if ( $p['etiquetas'] ) {
		$ids_caract = array();
		foreach ( $p['etiquetas'] as $slug ) {
			$ids_caract[] = inna_termino( $datos['etiquetas'][ $slug ] ?? $slug, 'pa_caracteristicas', $slug );
		}
		$atributos[] = inna_atributo( 'pa_caracteristicas', $ids_caract, false );
	}
	$producto->set_attributes( $atributos );

	if ( ! $es_variable ) {
		$pr = $presentaciones[0];
		$producto->set_regular_price( (string) ( $pr['precio_anterior'] ?: $pr['precio'] ) );
		if ( $pr['precio_anterior'] ) {
			$producto->set_sale_price( (string) $pr['precio'] );
		}
	}
	$id = $producto->save();

	// Términos de los atributos asociados al producto (necesario para filtros y variaciones)
	wp_set_object_terms( $id, array_values( $ids_presentacion ), 'pa_presentacion' );
	if ( ! empty( $ids_caract ) ) {
		wp_set_object_terms( $id, $ids_caract, 'pa_caracteristicas' );
	}
	unset( $ids_caract );

	if ( $es_variable ) {
		foreach ( $presentaciones as $pr ) {
			$variacion = new WC_Product_Variation();
			$variacion->set_parent_id( $id );
			$variacion->set_attributes( array( 'pa_presentacion' => get_term( $ids_presentacion[ $pr['nombre'] ] )->slug ) );
			$variacion->set_regular_price( (string) ( $pr['precio_anterior'] ?: $pr['precio'] ) );
			if ( $pr['precio_anterior'] ) {
				$variacion->set_sale_price( (string) $pr['precio'] );
			}
			// El stock se maneja en el producto padre: una sola cantidad para todas las presentaciones
			$variacion->set_manage_stock( false );
			$variacion->save();
		}
		WC_Product_Variable::sync( $id );
	}
	$creados++;
}

WP_CLI::success( "Catálogo cargado: $creados productos nuevos, $salteados ya existían." );
