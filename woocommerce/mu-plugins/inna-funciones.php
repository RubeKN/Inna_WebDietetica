<?php
/**
 * Plugin Name: inna · funciones de las tiendas
 * Description: Funciones propias de las tiendas de inna (pedido por WhatsApp, barra de envío gratis, descuento por transferencia). Es un "mu-plugin": siempre activo y no cuenta como plugin a mantener.
 * Version:     0.1.0
 *
 * Opciones que usa (las carga scripts/configurar_woocommerce.php):
 *   inna_whatsapp                  número del comercio con código de país, ej. 5491112345678
 *   inna_descuento_transferencia   ej. 0.05 = 5 % de descuento pagando por transferencia
 */

defined( 'ABSPATH' ) || exit;

/* -------------------------------------------------------------------------
 * 1. Pedido por WhatsApp
 *    Al terminar la compra, el cliente ve un botón que abre WhatsApp con el
 *    pedido ya escrito, dirigido al número del comercio. Reemplaza al plugin
 *    de terceros de la Fase 2 (un plugin menos que mantener).
 * ---------------------------------------------------------------------- */

/** Imagen de la marca (logo) que sirve el contenedor frontend en /img/. */
function inna_logo_url( $archivo ) {
	return home_url( '/img/' . $archivo );
}

/** Precio como texto plano: "$ 6.200". */
function inna_plata( $monto ) {
	return html_entity_decode( wp_strip_all_tags( wc_price( $monto ) ), ENT_QUOTES, 'UTF-8' );
}

/** Texto del pedido, listo para mandar por WhatsApp (mismo formato que la tienda Sinter). */
function inna_mensaje_pedido( WC_Order $pedido ) {
	$l   = array();
	$l[] = '*Nuevo pedido #' . $pedido->get_order_number() . '*';
	$l[] = '';
	foreach ( $pedido->get_items() as $item ) {
		$producto = $item->get_product();
		$nombre   = $item->get_name();
		if ( $producto && $producto->is_type( 'variation' ) ) {
			$nombre = get_the_title( $producto->get_parent_id() ) . ' (' . wc_get_formatted_variation( $producto, true, false, false ) . ')';
		}
		$l[] = '• ' . $item->get_quantity() . 'x ' . $nombre . ' — ' . inna_plata( $item->get_total() );
	}
	$l[] = '';
	$l[] = 'Subtotal: ' . inna_plata( $pedido->get_subtotal() );
	foreach ( $pedido->get_fees() as $recargo ) {
		$l[] = $recargo->get_name() . ': ' . inna_plata( $recargo->get_total() );
	}
	$retiro = 'retiro' === $pedido->get_meta( '_inna_entrega' );
	if ( ! $retiro ) {
		$l[] = 'Envío: ' . ( (float) $pedido->get_shipping_total() > 0 ? inna_plata( $pedido->get_shipping_total() ) : 'Gratis' );
	}
	$l[] = '*Total: ' . inna_plata( $pedido->get_total() ) . '*';
	$l[] = '';
	$l[] = '*Cliente:* ' . trim( $pedido->get_formatted_billing_full_name() ) . ( $pedido->get_billing_phone() ? ' · ' . $pedido->get_billing_phone() : '' );
	$direccion = trim( $pedido->get_shipping_address_1() ?: $pedido->get_billing_address_1() );
	if ( $retiro || ! $direccion ) {
		$l[] = '*Retiro en el local*';
	} else {
		$ref = $pedido->get_shipping_address_2();
		$l[] = '*Envío a:* ' . $direccion . ( $ref ? ' (' . $ref . ')' : '' );
	}
	$l[] = '*Pago:* ' . $pedido->get_payment_method_title();
	if ( $pedido->get_customer_note() ) {
		$l[] = '*Notas:* ' . $pedido->get_customer_note();
	}
	return html_entity_decode( implode( "\n", $l ), ENT_QUOTES, 'UTF-8' );
}

/** Link de WhatsApp al comercio con un texto. */
function inna_link_whatsapp( $texto = '' ) {
	$numero = preg_replace( '/\D/', '', (string) get_option( 'inna_whatsapp', '' ) );
	return 'https://wa.me/' . $numero . ( $texto ? '?text=' . rawurlencode( $texto ) : '' );
}

add_action(
	'woocommerce_thankyou',
	function ( $pedido_id ) {
		$pedido = wc_get_order( $pedido_id );
		if ( ! $pedido || ! get_option( 'inna_whatsapp' ) ) {
			return;
		}
		$link = inna_link_whatsapp( inna_mensaje_pedido( $pedido ) );
		echo '<p><strong>Último paso:</strong> mandanos el pedido por WhatsApp para confirmarlo.</p>';
		// esc_attr y no esc_url: esc_url borra los saltos de línea (%0A) del mensaje.
		// Es seguro porque el link lo armamos nosotros y el texto va con rawurlencode.
		echo '<a class="inna-wa" id="inna-wa" href="' . esc_attr( $link ) . '" target="_blank" rel="noopener">Enviar pedido por WhatsApp</a>';
	},
	5
);

/* -------------------------------------------------------------------------
 * 2. Barra de envío gratis en el carrito
 *    Lee el monto mínimo del método "Envío gratis" y muestra cuánto falta.
 * ---------------------------------------------------------------------- */

/** Monto mínimo para envío gratis configurado en WooCommerce (0 si no hay). */
function inna_minimo_envio_gratis() {
	foreach ( WC_Shipping_Zones::get_zones() as $zona ) {
		foreach ( $zona['shipping_methods'] as $metodo ) {
			if ( 'free_shipping' === $metodo->id && 'yes' === $metodo->enabled && (float) $metodo->min_amount > 0 ) {
				return (float) $metodo->min_amount;
			}
		}
	}
	return 0;
}

function inna_barra_envio() {
	$minimo = inna_minimo_envio_gratis();
	if ( ! $minimo || ! WC()->cart ) {
		return;
	}
	$subtotal = (float) WC()->cart->get_displayed_subtotal();
	$falta    = max( 0, $minimo - $subtotal );
	$avance   = min( 100, round( $subtotal / $minimo * 100 ) );
	$texto    = $falta > 0
		? sprintf( 'Te faltan <strong>%s</strong> para el envío gratis.', wc_price( $falta ) )
		: '<strong>¡Tenés envío gratis!</strong>';
	printf(
		'<div class="inna-envio">%s<div class="inna-envio__barra"><span style="width:%d%%"></span></div></div>',
		wp_kses_post( $texto ),
		(int) $avance
	);
}
add_action( 'woocommerce_before_cart', 'inna_barra_envio' );
add_action( 'woocommerce_before_checkout_form', 'inna_barra_envio', 5 );

/* -------------------------------------------------------------------------
 * 3. Descuento por transferencia
 *    Si el cliente elige "Transferencia", se descuenta el % configurado.
 * ---------------------------------------------------------------------- */

add_action(
	'woocommerce_cart_calculate_fees',
	function ( WC_Cart $carrito ) {
		$pct = (float) get_option( 'inna_descuento_transferencia', 0 );
		if ( $pct <= 0 || ( is_admin() && ! wp_doing_ajax() ) ) {
			return;
		}
		$metodo = WC()->session ? WC()->session->get( 'chosen_payment_method' ) : '';
		if ( 'bacs' === $metodo ) {
			$carrito->add_fee( sprintf( 'Descuento transferencia (%d%%)', round( $pct * 100 ) ), -round( $carrito->get_subtotal() * $pct ) );
		}
	}
);

// Recalcular el total cuando el cliente cambia de medio de pago en el checkout clásico
add_action(
	'woocommerce_review_order_before_payment',
	function () {
		echo "<script>jQuery(function($){ $('form.checkout').on('change','input[name=payment_method]',function(){ $(document.body).trigger('update_checkout'); }); });</script>";
	}
);
