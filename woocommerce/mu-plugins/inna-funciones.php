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

/** Texto del pedido, listo para mandar por WhatsApp. */
function inna_mensaje_pedido( WC_Order $pedido ) {
	$lineas   = array();
	$lineas[] = '¡Hola! Quiero confirmar mi pedido #' . $pedido->get_order_number() . ':';
	$lineas[] = '';
	foreach ( $pedido->get_items() as $item ) {
		$lineas[] = '• ' . $item->get_quantity() . 'x ' . $item->get_name() . ' — ' . wp_strip_all_tags( wc_price( $item->get_total(), array( 'currency' => $pedido->get_currency() ) ) );
	}
	$lineas[] = '';
	foreach ( $pedido->get_fees() as $recargo ) {
		$lineas[] = $recargo->get_name() . ': ' . wp_strip_all_tags( wc_price( $recargo->get_total() ) );
	}
	$envio = $pedido->get_shipping_method();
	if ( $envio ) {
		$lineas[] = 'Entrega: ' . $envio . ( (float) $pedido->get_shipping_total() > 0 ? ' (' . wp_strip_all_tags( wc_price( $pedido->get_shipping_total() ) ) . ')' : '' );
	}
	$lineas[] = 'Pago: ' . $pedido->get_payment_method_title();
	$lineas[] = '*Total: ' . wp_strip_all_tags( wc_price( $pedido->get_total() ) ) . '*';
	$lineas[] = '';
	$lineas[] = 'Nombre: ' . $pedido->get_formatted_billing_full_name();
	if ( $pedido->get_billing_phone() ) {
		$lineas[] = 'Teléfono: ' . $pedido->get_billing_phone();
	}
	$direccion = trim( $pedido->get_shipping_address_1() ?: $pedido->get_billing_address_1() );
	if ( $direccion && $pedido->get_shipping_total() > 0 ) {
		$lineas[] = 'Dirección: ' . $direccion . ', ' . ( $pedido->get_shipping_city() ?: $pedido->get_billing_city() );
	}
	if ( $pedido->get_customer_note() ) {
		$lineas[] = 'Nota: ' . $pedido->get_customer_note();
	}
	return html_entity_decode( implode( "\n", $lineas ), ENT_QUOTES, 'UTF-8' );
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
