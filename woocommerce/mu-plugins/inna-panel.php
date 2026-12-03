<?php
/**
 * Plugin Name: inna · panel de la tienda
 * Description: Deja el panel de WordPress con las mismas secciones que el panel de Sinter (Inicio, Productos, Aumento de precios, Ofertas, Pedidos, Clientes, Categorías, Etiquetas, Portada, Reseñas, Configuración), con su estética, y oculta y bloquea todo lo demás.
 * Version:     0.1.0
 *
 * Para ver el panel completo de WordPress (solo nosotros, para soporte):
 *   INNA_PANEL_COMPLETO=1 en .env  ->  define( 'INNA_PANEL_COMPLETO', true ) en wp-config.
 */

defined( 'ABSPATH' ) || exit;

if ( defined( 'INNA_PANEL_COMPLETO' ) && INNA_PANEL_COMPLETO ) {
	return;
}

/* =========================================================================
 * 1. Menú: solo las secciones del panel de Sinter
 * ====================================================================== */

/** Pantalla de pedidos de WooCommerce (tabla nueva o la clásica). */
function inna_panel_pedidos_slug() {
	return 'yes' === get_option( 'woocommerce_custom_orders_table_enabled' ) ? 'admin.php?page=wc-orders' : 'edit.php?post_type=shop_order';
}

function inna_panel_secciones() {
	return array(
		// slug => [ título, ícono, función (null = pantalla de WordPress/WooCommerce) ]
		'inna-inicio'                                              => array( 'Inicio', 'dashicons-admin-home', 'inna_panel_inicio' ),
		'edit.php?post_type=product'                               => array( 'Productos', 'dashicons-archive', null ),
		'inna-precios'                                             => array( 'Aumento de precios', 'dashicons-chart-line', 'inna_panel_precios' ),
		'inna-ofertas'                                             => array( 'Ofertas', 'dashicons-tag', 'inna_panel_ofertas' ),
		inna_panel_pedidos_slug()                                  => array( 'Pedidos', 'dashicons-cart', null ),
		'inna-clientes'                                            => array( 'Clientes', 'dashicons-groups', 'inna_panel_clientes' ),
		'edit-tags.php?taxonomy=product_cat&post_type=product'     => array( 'Categorías', 'dashicons-category', null ),
		'edit-tags.php?taxonomy=pa_caracteristicas&post_type=product' => array( 'Etiquetas', 'dashicons-tag', null ),
		'inna-portada'                                             => array( 'Portada', 'dashicons-format-image', 'inna_panel_portada' ),
		'inna-resenas'                                             => array( 'Reseñas', 'dashicons-star-filled', 'inna_panel_resenas' ),
		'inna-config'                                              => array( 'Configuración', 'dashicons-admin-generic', 'inna_panel_config' ),
	);
}

add_action(
	'admin_menu',
	function () {
		global $menu;
		$menu = array(); // phpcs:ignore -- se arma de cero con las secciones de inna
		$pos  = 1;
		foreach ( inna_panel_secciones() as $slug => list( $titulo, $icono, $funcion ) ) {
			if ( $funcion ) {
				add_menu_page( $titulo . ' · Panel', $titulo, 'manage_woocommerce', $slug, $funcion, $icono, $pos++ );
			} else {
				$menu[ $pos++ ] = array( $titulo, 'manage_woocommerce', $slug, $titulo, 'menu-top', 'menu-' . sanitize_title( $titulo ), $icono );
			}
		}
		$menu[ $pos++ ] = array( '', 'read', 'separator-inna', '', 'wp-menu-separator' );
		$menu[ $pos++ ] = array( 'Ver tienda', 'read', home_url( '/' ), 'Ver tienda', 'menu-top inna-ver-tienda', 'menu-ver-tienda', 'dashicons-external' );
		// Los submenús quedan registrados (WordPress los usa para dar permiso a cada pantalla)
		// pero no se muestran: ver .wp-submenu en los estilos.
	},
	99999
);

/** Marca como activa la sección correcta en el menú. */
add_filter(
	'parent_file',
	function ( $padre ) {
		global $pagenow, $typenow, $taxonomy;
		if ( 'edit-tags.php' === $pagenow || 'term.php' === $pagenow ) {
			return 'pa_caracteristicas' === $taxonomy ? 'edit-tags.php?taxonomy=pa_caracteristicas&post_type=product' : 'edit-tags.php?taxonomy=product_cat&post_type=product';
		}
		if ( 'shop_order' === $typenow || ( isset( $_GET['page'] ) && 'wc-orders' === $_GET['page'] ) ) { // phpcs:ignore
			return inna_panel_pedidos_slug();
		}
		if ( 'product' === $typenow ) {
			return 'edit.php?post_type=product';
		}
		return $padre;
	}
);
add_filter( 'submenu_file', '__return_null' );

/* =========================================================================
 * 2. Bloqueo de lo que no se usa (para no romper la tienda sin querer)
 * ====================================================================== */

add_action(
	'admin_init',
	function () {
		if ( wp_doing_ajax() ) {
			return;
		}
		global $pagenow;
		$bloqueadas = array(
			'themes.php', 'theme-editor.php', 'theme-install.php', 'customize.php', 'site-editor.php', 'widgets.php', 'nav-menus.php',
			'plugins.php', 'plugin-install.php', 'plugin-editor.php', 'update-core.php', 'tools.php', 'import.php', 'export.php',
			'site-health.php', 'export-personal-data.php', 'erase-personal-data.php', 'options-general.php', 'options-writing.php',
			'options-reading.php', 'options-discussion.php', 'options-media.php', 'options-permalink.php', 'options-privacy.php',
			'edit-comments.php', 'comment.php', 'users.php', 'user-new.php', 'upload.php', 'media-new.php', 'privacy.php',
		);
		$tipo   = $_GET['post_type'] ?? ( isset( $_GET['post'] ) ? get_post_type( (int) $_GET['post'] ) : 'post' ); // phpcs:ignore
		$pagina = $_GET['page'] ?? ''; // phpcs:ignore
		$bloquear = in_array( $pagenow, $bloqueadas, true )
			|| ( in_array( $pagenow, array( 'edit.php', 'post-new.php', 'post.php' ), true ) && in_array( $tipo, array( 'post', 'page' ), true ) )
			|| ( 'admin.php' === $pagenow && $pagina && 0 !== strpos( $pagina, 'inna-' ) && 'wc-orders' !== $pagina );
		if ( 'index.php' === $pagenow || $bloquear ) {
			wp_safe_redirect( admin_url( 'admin.php?page=inna-inicio' ) );
			exit;
		}
	},
	1
);

// Si alguien entra a una pantalla que no existe en este panel, vuelve al inicio en vez de ver un error
add_action(
	'admin_page_access_denied',
	function () {
		if ( current_user_can( 'manage_woocommerce' ) ) {
			wp_safe_redirect( admin_url( 'admin.php?page=inna-inicio' ) );
			exit;
		}
	}
);

// Sin el "WooCommerce Admin" (Estadísticas, Marketing, avisos, barra superior de Woo)
add_filter( 'woocommerce_admin_disabled', '__return_true' );
add_filter( 'woocommerce_show_admin_notice', '__return_false' );
add_filter( 'woocommerce_allow_marketplace_suggestions', '__return_false' );
add_filter( 'woocommerce_helper_suppress_admin_notices', '__return_true' );

// Sin avisos de WordPress ni de plugins dentro del panel (solo los propios de cada pantalla)
add_action(
	'in_admin_header',
	function () {
		remove_all_actions( 'admin_notices' );
		remove_all_actions( 'all_admin_notices' );
		add_action( 'admin_notices', 'inna_panel_aviso_guardado' );
	},
	1000
);

// Barra superior: solo "Ver tienda" y la cuenta
add_action(
	'admin_bar_menu',
	function ( WP_Admin_Bar $barra ) {
		foreach ( $barra->get_nodes() as $nodo ) {
			if ( ! in_array( $nodo->id, array( 'top-secondary', 'my-account', 'user-actions', 'user-info', 'edit-profile', 'logout', 'site-name', 'view-site', 'menu-toggle' ), true ) ) {
				$barra->remove_node( $nodo->id );
			}
		}
	},
	99999
);
add_filter( 'show_admin_bar', fn( $mostrar ) => is_admin() ? $mostrar : false );
add_filter( 'admin_footer_text', '__return_empty_string', 99 );
add_filter( 'update_footer', '__return_empty_string', 99 );
add_action( 'admin_head', fn() => get_current_screen() && get_current_screen()->remove_help_tabs() );
add_filter( 'screen_options_show_screen', '__return_false' );

// Una sola descripción por producto, como en Sinter (la "descripción corta" de WooCommerce)
add_action( 'init', fn() => remove_post_type_support( 'product', 'editor' ), 99 );
add_filter(
	'gettext',
	function ( $traduccion, $texto, $dominio ) {
		if ( 'woocommerce' === $dominio && 'Product short description' === $texto ) {
			return 'Descripción';
		}
		return $traduccion;
	},
	10,
	3
);

// Estados de pedido con los nombres del panel de Sinter
add_filter(
	'wc_order_statuses',
	function ( $estados ) {
		$estados['wc-on-hold']    = 'Sin confirmar';
		$estados['wc-processing'] = 'Preparando';
		$estados['wc-completed']  = 'Entregado';
		return $estados;
	}
);

/* =========================================================================
 * 3. Editor de producto: solo lo que se usaba en Sinter
 * ====================================================================== */

add_filter(
	'woocommerce_product_data_tabs',
	function ( $pestanas ) {
		unset( $pestanas['shipping'], $pestanas['linked_product'], $pestanas['advanced'] );
		return $pestanas;
	},
	99
);
add_filter( 'product_type_options', '__return_empty_array', 99 );
add_filter(
	'product_type_selector',
	fn( $tipos ) => array_intersect_key( $tipos, array( 'simple' => 1, 'variable' => 1 ) ),
	99
);
add_action(
	'add_meta_boxes',
	function () {
		foreach ( array( 'commentsdiv', 'commentstatusdiv', 'slugdiv', 'postcustom', 'tagsdiv-product_tag', 'product_branddiv', 'tagsdiv-product_brand', 'woocommerce-product-images' ) as $caja ) {
			remove_meta_box( $caja, 'product', 'normal' );
			remove_meta_box( $caja, 'product', 'side' );
			remove_meta_box( $caja, 'product', 'advanced' );
		}
	},
	99
);

/* =========================================================================
 * 4. Estética del panel de Sinter
 * ====================================================================== */

function inna_panel_estilos() {
	?>
	<link rel="preconnect" href="https://fonts.googleapis.com">
	<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700;800&display=swap" rel="stylesheet">
	<style>
	:root { --forest:#213f2f; --forest-2:#2c5340; --pistachio:#c9d58b; --pistachio-soft:#eef3dd; --ink:#1f2a1a; --text:#2c3427; --muted:#6d7466; --bg:#f4f6ef; --border:#e3e8d6; --red:#c8302b; --radius:.75rem; --shadow:0 1px 2px rgba(31,42,26,.05),0 .375rem 1.125rem rgba(31,42,26,.05); }
	body.wp-admin, body.wp-admin #wpwrap { background: var(--bg); }
	body.wp-admin, .wp-admin input, .wp-admin select, .wp-admin textarea, .wp-admin button, #wpadminbar * { font-family: "Manrope", system-ui, sans-serif; }
	.wp-admin { color: var(--text); }
	.wp-admin h1, .wp-admin h2, .wp-admin h3 { color: var(--ink); letter-spacing: -.02em; font-weight: 800; }
	.wrap h1.wp-heading-inline, .wrap > h1 { font-size: 1.6rem; }
	/* Barra lateral */
	#adminmenuback, #adminmenuwrap, #adminmenu { background: var(--forest); }
	#adminmenuwrap { padding-top: .75rem; }
	@media (min-width: 961px) {
		#adminmenuback, #adminmenuwrap, #adminmenu { width: 15.5rem; }
		#wpcontent, #wpfooter { margin-left: 15.5rem; }
		#adminmenu .wp-menu-name { padding-right: .5rem; }
	}
	#adminmenu { margin: 0; }
	#adminmenu li.menu-top { border-radius: .5rem; margin: 0 .625rem 2px; }
	.woocommerce-layout__header, .woocommerce-layout, #woocommerce-embedded-root { display: none !important; }
	#adminmenu a { color: #cfdacb; font-weight: 600; }
	#adminmenu li.menu-top > a { border-radius: .5rem; padding: 3px 0; }
	#adminmenu div.wp-menu-image:before { color: #cfdacb; opacity: .85; }
	#adminmenu li.menu-top:hover, #adminmenu li > a.menu-top:focus, #adminmenu li.opensub > a.menu-top { background: rgba(255,255,255,.07); color: #fff; }
	#adminmenu li:hover div.wp-menu-image:before { color: #fff; }
	#adminmenu li.current a.menu-top, #adminmenu li.wp-has-current-submenu a.wp-has-current-submenu, #adminmenu .wp-has-current-submenu .wp-submenu .wp-submenu-head, .folded #adminmenu li.current.menu-top { background: var(--pistachio); color: var(--ink); }
	#adminmenu li.current div.wp-menu-image:before, #adminmenu li.wp-has-current-submenu div.wp-menu-image:before { color: var(--ink); }
	#adminmenu li.wp-has-current-submenu a.wp-has-current-submenu:after, #adminmenu li.current a.menu-top:after, #adminmenu .wp-submenu, #collapse-menu { display: none; }
	#adminmenu li.wp-menu-separator { border-top: 1px solid rgba(255,255,255,.12); height: 0; margin: .75rem 0; }
	/* Barra superior */
	#wpadminbar { background: var(--forest); }
	#wpadminbar .ab-item, #wpadminbar a.ab-item, #wpadminbar > #wp-toolbar span.ab-label { color: #dfe8da; }
	#wpadminbar #wp-admin-bar-site-name > .ab-item:before { content: ""; }
	#wpadminbar #wp-admin-bar-site-name > .ab-item { font-weight: 800; letter-spacing: .12em; text-transform: uppercase; }
	#wpadminbar #wp-admin-bar-site-name > .ab-item::after { content: "Panel"; margin-left: .5rem; font-size: .62rem; letter-spacing: .1em; background: rgba(255,255,255,.12); color: var(--pistachio); padding: 2px 7px; border-radius: 99px; }
	/* Contenido */
	#wpcontent { padding-left: 1.75rem; }
	.wrap { margin-top: 1.25rem; max-width: 80rem; }
	.wp-core-ui .button-primary { background: var(--forest); border-color: var(--forest); border-radius: .5rem; font-weight: 700; box-shadow: none; text-shadow: none; }
	.wp-core-ui .button-primary:hover, .wp-core-ui .button-primary:focus { background: var(--forest-2); border-color: var(--forest-2); }
	.wp-core-ui .button, .wp-core-ui .button-secondary, .page-title-action, .wrap .page-title-action { border-radius: .5rem; border-color: var(--border); color: var(--ink); background: #fff; font-weight: 700; }
	.wp-core-ui .button:hover, .wrap .page-title-action:hover { border-color: var(--pistachio); background: var(--pistachio-soft); color: var(--ink); }
	.wp-list-table, .postbox, .inna-card, #woocommerce-product-data { border: 1px solid var(--border) !important; border-radius: var(--radius); box-shadow: var(--shadow); background: #fff; overflow: hidden; }
	.wp-list-table thead th, .wp-list-table tfoot th { background: #fbfcf8; color: var(--muted); font-weight: 700; font-size: .8rem; }
	.wp-list-table tr:hover td { background: #fbfcf8; }
	.wp-list-table .row-title, .wp-list-table a { color: var(--forest); font-weight: 700; }
	input[type=text], input[type=number], input[type=search], input[type=tel], input[type=url], input[type=email], input[type=datetime-local], select, textarea { border-color: var(--border) !important; border-radius: .5rem !important; }
	input:focus, select:focus, textarea:focus { border-color: var(--forest) !important; box-shadow: 0 0 0 .1875rem var(--pistachio-soft) !important; }
	.subsubsub a.current { color: var(--forest); }
	.order-status.status-on-hold { background: #fff3cc; color: #7a5a00; }
	.order-status.status-processing { background: var(--pistachio-soft); color: var(--forest); }
	.order-status.status-completed { background: #e6efe9; color: #2a5a3b; }
	#screen-meta-links, .notice:not(.inna-aviso), .update-nag, #wpfooter { display: none !important; }
	/* Pantallas propias */
	.inna-head { display: flex; justify-content: space-between; align-items: flex-end; gap: 1rem; flex-wrap: wrap; margin-bottom: 1.125rem; }
	.inna-head h1 { margin: 0; font-size: 1.6rem; padding: 0; }
	.inna-head p { margin: .25rem 0 0; color: var(--muted); font-size: .95rem; }
	.inna-card { padding: 1.125rem 1.25rem; margin-bottom: 1.125rem; }
	.inna-card h2 { margin: 0 0 .75rem; font-size: 1.05rem; }
	.inna-kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1rem; margin-bottom: 1.125rem; }
	.inna-kpi { background: #fff; border: 1px solid var(--border); border-radius: var(--radius); padding: 1.125rem; box-shadow: var(--shadow); display: grid; gap: 2px; }
	.inna-kpi span { font-size: .8rem; font-weight: 700; color: var(--muted); }
	.inna-kpi b { font-size: 1.6rem; font-weight: 800; color: var(--ink); letter-spacing: -.02em; }
	.inna-kpi small { color: var(--muted); }
	.inna-kpi--warn { background: #fffaf0; border-color: #f0dc9a; }
	.inna-tabla { width: 100%; border-collapse: collapse; }
	.inna-tabla th { text-align: left; font-size: .78rem; color: var(--muted); font-weight: 700; padding: .5rem .625rem; border-bottom: 1px solid var(--border); }
	.inna-tabla td { padding: .625rem; border-bottom: 1px solid #eef1e6; vertical-align: middle; }
	.inna-tabla tr:last-child td { border-bottom: 0; }
	.inna-tabla a { color: var(--forest); font-weight: 700; text-decoration: none; }
	.inna-tabla input[type=number] { width: 5.5rem; }
	.inna-pill { display: inline-block; font-size: .74rem; font-weight: 800; padding: 2px 9px; border-radius: 99px; background: var(--pistachio-soft); color: var(--forest); }
	.inna-pill--off { background: #fde8e7; color: var(--red); }
	.inna-pill--warn { background: #fff3cc; color: #7a5a00; }
	.inna-campos { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .875rem 1.25rem; }
	.inna-campos label { display: grid; gap: .375rem; font-size: .84rem; font-weight: 700; color: var(--ink); }
	.inna-campos input, .inna-campos select, .inna-campos textarea { width: 100%; padding: .5rem .75rem; font-weight: 500; }
	.inna-campos .inna-completo { grid-column: 1 / -1; }
	.inna-campos small { font-weight: 500; color: var(--muted); }
	.inna-acciones { display: flex; gap: .625rem; align-items: center; margin-top: 1rem; }
	.inna-muted { color: var(--muted); }
	.inna-sube { color: #2a7a3b; font-weight: 800; } .inna-baja { color: var(--red); font-weight: 800; }
	@media (max-width: 782px) { .inna-kpis, .inna-campos { grid-template-columns: 1fr 1fr; } #wpcontent { padding-left: 10px; } }
	</style>
	<?php
}
add_action( 'admin_head', 'inna_panel_estilos' );

// Pantalla de ingreso con la estética del panel
add_action(
	'login_enqueue_scripts',
	function () {
		$logo = esc_url( content_url( 'sinter/img/logo-192.png' ) );
		echo '<link href="https://fonts.googleapis.com/css2?family=Manrope:wght@500;700;800&display=swap" rel="stylesheet">';
		echo "<style>
		body.login { background: radial-gradient(circle at 20% 10%, #2f5a43 0, transparent 45%), #213f2f; font-family: Manrope, system-ui, sans-serif; }
		.login h1 a { background-image: url($logo); background-size: 64px; width: 64px; height: 64px; }
		.login form { border: 0; border-radius: 1rem; box-shadow: 0 1.5rem 3.75rem rgba(0,0,0,.3); padding: 1.75rem; }
		.login label { font-weight: 700; color: #1f2a1a; }
		.login input[type=text], .login input[type=password] { border-radius: .5rem; border-color: #e3e8d6; }
		.wp-core-ui .button-primary { background: #213f2f; border-color: #213f2f; border-radius: .5rem; font-weight: 700; }
		.login #nav, .login #backtoblog a, .login .privacy-policy-page-link a { color: #dfe8da; }
		.language-switcher { display: none; }
		</style>";
	}
);
add_filter( 'login_headerurl', fn() => home_url( '/' ) );

/* =========================================================================
 * 5. Pantallas propias
 * ====================================================================== */

function inna_panel_url( $slug, $extra = array() ) {
	return add_query_arg( $extra, admin_url( 'admin.php?page=' . $slug ) );
}

function inna_panel_cabecera( $titulo, $texto = '', $accion = '' ) {
	echo '<div class="wrap"><div class="inna-head"><div><h1>' . esc_html( $titulo ) . '</h1>';
	if ( $texto ) {
		echo '<p>' . esc_html( $texto ) . '</p>';
	}
	echo '</div>' . $accion . '</div>'; // phpcs:ignore -- $accion lo arma este archivo
}

function inna_panel_aviso_guardado() {
	if ( isset( $_GET['inna_ok'] ) ) { // phpcs:ignore
		echo '<div class="notice notice-success inna-aviso is-dismissible"><p>' . esc_html( wp_unslash( $_GET['inna_ok'] ) ) . '</p></div>'; // phpcs:ignore
	}
}

/** Vuelve a la misma pantalla con un aviso. */
function inna_panel_volver( $slug, $mensaje, $extra = array() ) {
	wp_safe_redirect( inna_panel_url( $slug, array_merge( $extra, array( 'inna_ok' => rawurlencode( $mensaje ) ) ) ) );
	exit;
}

function inna_plata_panel( $n ) {
	return '$' . number_format( (float) $n, 0, ',', '.' );
}

/** Productos publicados (o todos los no borrados) en orden alfabético. */
function inna_panel_productos( $cat = '' ) {
	$args = array( 'status' => array( 'publish', 'draft', 'private' ), 'limit' => -1, 'orderby' => 'title', 'order' => 'ASC' );
	if ( $cat ) {
		$args['category'] = array( $cat );
	}
	return wc_get_products( $args );
}

/** Las presentaciones que tienen precio propio: variaciones o el producto simple. */
function inna_panel_con_precio( WC_Product $p ) {
	if ( ! $p->is_type( 'variable' ) ) {
		return array( $p );
	}
	return array_filter( array_map( 'wc_get_product', $p->get_children() ) );
}

function inna_redondear( $n, $a ) {
	return $a > 1 ? round( $n / $a ) * $a : round( $n );
}

function inna_panel_select_categorias( $nombre, $actual, $todas = 'Toda la tienda' ) {
	echo '<select name="' . esc_attr( $nombre ) . '"><option value="">' . esc_html( $todas ) . '</option>';
	foreach ( get_terms( array( 'taxonomy' => 'product_cat', 'hide_empty' => false ) ) as $t ) {
		if ( in_array( $t->slug, array( 'uncategorized', 'sin-categorizar' ), true ) ) {
			continue;
		}
		printf( '<option value="%s"%s>%s</option>', esc_attr( $t->slug ), selected( $actual, $t->slug, false ), esc_html( $t->name ) );
	}
	echo '</select>';
}

/* ---------- Inicio ---------- */

function inna_panel_inicio() {
	$hoy       = strtotime( 'today', current_time( 'timestamp' ) );
	$mes       = strtotime( date( 'Y-m-01', current_time( 'timestamp' ) ) );
	$validos   = array( 'on-hold', 'processing', 'completed' );
	$del_mes   = wc_get_orders( array( 'status' => $validos, 'limit' => -1, 'date_created' => '>=' . $mes ) );
	$total_mes = array_sum( array_map( fn( $o ) => (float) $o->get_total(), $del_mes ) );
	$de_hoy    = array_filter( $del_mes, fn( $o ) => $o->get_date_created() && $o->get_date_created()->getTimestamp() >= $hoy - wc_timezone_offset() );
	$sin_conf  = wc_get_orders( array( 'status' => 'on-hold', 'limit' => -1, 'return' => 'ids' ) );
	$preparar  = wc_get_orders( array( 'status' => 'processing', 'limit' => -1, 'return' => 'ids' ) );
	$poco      = array_filter( wc_get_products( array( 'status' => 'publish', 'limit' => -1 ) ), fn( $p ) => $p->managing_stock() && (int) $p->get_stock_quantity() <= 5 );

	inna_panel_cabecera( 'Inicio', wp_date( 'l j \d\e F' ) . ' · ' . get_bloginfo( 'name' ), '<a class="button button-primary" href="' . esc_url( admin_url( 'post-new.php?post_type=product' ) ) . '">Nuevo producto</a>' );
	echo '<div class="inna-kpis">';
	printf( '<div class="inna-kpi"><span>Ventas de hoy</span><b>%s</b><small>%d pedidos</small></div>', esc_html( inna_plata_panel( array_sum( array_map( fn( $o ) => (float) $o->get_total(), $de_hoy ) ) ) ), count( $de_hoy ) );
	printf( '<div class="inna-kpi"><span>Ventas del mes</span><b>%s</b><small>%d pedidos</small></div>', esc_html( inna_plata_panel( $total_mes ) ), count( $del_mes ) );
	printf( '<div class="inna-kpi %s"><span>Sin confirmar</span><b>%d</b><small>Esperando el WhatsApp del cliente</small></div>', $sin_conf ? 'inna-kpi--warn' : '', count( $sin_conf ) );
	printf( '<div class="inna-kpi"><span>Para preparar</span><b>%d</b><small>Confirmados</small></div>', count( $preparar ) );
	echo '</div>';

	echo '<div class="inna-card"><h2>Últimos pedidos</h2><table class="inna-tabla"><tr><th>Pedido</th><th>Cliente</th><th>Fecha</th><th>Estado</th><th>Total</th></tr>';
	$ultimos = wc_get_orders( array( 'limit' => 8, 'orderby' => 'date', 'order' => 'DESC', 'status' => array_keys( wc_get_order_statuses() ) ) );
	foreach ( $ultimos as $o ) {
		printf(
			'<tr><td><a href="%s">#%s</a></td><td>%s</td><td>%s</td><td><span class="inna-pill %s">%s</span></td><td><b>%s</b></td></tr>',
			esc_url( $o->get_edit_order_url() ),
			esc_html( $o->get_order_number() ),
			esc_html( trim( $o->get_formatted_billing_full_name() ) ),
			esc_html( $o->get_date_created() ? wp_date( 'j/n H:i', $o->get_date_created()->getTimestamp() ) : '' ),
			'on-hold' === $o->get_status() ? 'inna-pill--warn' : '',
			esc_html( wc_get_order_status_name( $o->get_status() ) ),
			esc_html( inna_plata_panel( $o->get_total() ) )
		);
	}
	if ( ! $ultimos ) {
		echo '<tr><td colspan="5" class="inna-muted">Todavía no hay pedidos.</td></tr>';
	}
	echo '</table><p><a class="button" href="' . esc_url( admin_url( inna_panel_pedidos_slug() ) ) . '">Ver todos los pedidos</a></p></div>';

	echo '<div class="inna-card"><h2>Poco stock</h2>';
	if ( $poco ) {
		echo '<table class="inna-tabla"><tr><th>Producto</th><th>Quedan</th></tr>';
		foreach ( $poco as $p ) {
			printf( '<tr><td><a href="%s">%s</a></td><td><span class="inna-pill %s">%d</span></td></tr>', esc_url( get_edit_post_link( $p->get_id() ) ), esc_html( $p->get_name() ), $p->get_stock_quantity() > 0 ? 'inna-pill--warn' : 'inna-pill--off', (int) $p->get_stock_quantity() );
		}
		echo '</table>';
	} else {
		echo '<p class="inna-muted">Todo con stock suficiente.</p>';
	}
	echo '</div></div>';
}

/* ---------- Aumento de precios ---------- */

add_action(
	'admin_post_inna_precios',
	function () {
		check_admin_referer( 'inna_precios' );
		$pct = (float) str_replace( ',', '.', wp_unslash( $_POST['pct'] ?? '0' ) );
		$red = (int) ( $_POST['redondeo'] ?? 10 );
		$cat = sanitize_title( wp_unslash( $_POST['cat'] ?? '' ) );
		if ( ! $pct ) {
			inna_panel_volver( 'inna-precios', 'Poné un porcentaje distinto de 0.' );
		}
		$n = 0;
		foreach ( inna_panel_productos( $cat ) as $p ) {
			foreach ( inna_panel_con_precio( $p ) as $v ) {
				if ( '' !== $v->get_regular_price() ) {
					$v->set_regular_price( (string) inna_redondear( (float) $v->get_regular_price() * ( 1 + $pct / 100 ), $red ) );
				}
				if ( '' !== $v->get_sale_price() ) {
					$v->set_sale_price( (string) inna_redondear( (float) $v->get_sale_price() * ( 1 + $pct / 100 ), $red ) );
				}
				$v->save();
			}
			if ( $p->is_type( 'variable' ) ) {
				WC_Product_Variable::sync( $p->get_id() );
			}
			$n++;
		}
		inna_panel_volver( 'inna-precios', sprintf( 'Listo: %s%s%% en %d productos.', $pct > 0 ? '+' : '', $pct, $n ) );
	}
);

function inna_panel_precios() {
	$pct = isset( $_GET['pct'] ) ? (float) str_replace( ',', '.', wp_unslash( $_GET['pct'] ) ) : 0; // phpcs:ignore
	$red = (int) ( $_GET['redondeo'] ?? 10 ); // phpcs:ignore
	$cat = sanitize_title( wp_unslash( $_GET['cat'] ?? '' ) ); // phpcs:ignore
	inna_panel_cabecera( 'Aumento de precios', 'Subí o bajá precios en bloque por porcentaje, a toda la tienda o por categoría, con vista previa y redondeo.' );
	?>
	<form class="inna-card" method="get">
		<input type="hidden" name="page" value="inna-precios">
		<div class="inna-campos">
			<label>Porcentaje <small>Ej: 8 para subir 8 %, -5 para bajar 5 %</small><input type="number" step="0.1" name="pct" value="<?php echo esc_attr( $pct ?: '' ); ?>" required></label>
			<label>A qué productos<?php inna_panel_select_categorias( 'cat', $cat ); ?></label>
			<label>Redondeo
				<select name="redondeo">
					<?php foreach ( array( 1 => 'Sin redondeo', 10 => 'A $10', 50 => 'A $50', 100 => 'A $100' ) as $v => $t ) : ?>
						<option value="<?php echo (int) $v; ?>" <?php selected( $red, $v ); ?>><?php echo esc_html( $t ); ?></option>
					<?php endforeach; ?>
				</select>
			</label>
		</div>
		<div class="inna-acciones"><button class="button">Ver vista previa</button></div>
	</form>
	<?php
	if ( $pct ) {
		echo '<div class="inna-card"><h2>Vista previa</h2><table class="inna-tabla"><tr><th>Producto</th><th>Presentación</th><th>Ahora</th><th>Queda</th></tr>';
		foreach ( inna_panel_productos( $cat ) as $p ) {
			foreach ( inna_panel_con_precio( $p ) as $v ) {
				$antes = (float) $v->get_price();
				printf(
					'<tr><td>%s</td><td class="inna-muted">%s</td><td>%s</td><td class="%s">%s</td></tr>',
					esc_html( $p->get_name() ),
					esc_html( $v->is_type( 'variation' ) ? wc_get_formatted_variation( $v, true, false, false ) : '' ),
					esc_html( inna_plata_panel( $antes ) ),
					$pct > 0 ? 'inna-sube' : 'inna-baja',
					esc_html( inna_plata_panel( inna_redondear( $antes * ( 1 + $pct / 100 ), $red ) ) )
				);
			}
		}
		echo '</table><form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '" class="inna-acciones">';
		wp_nonce_field( 'inna_precios' );
		printf( '<input type="hidden" name="action" value="inna_precios"><input type="hidden" name="pct" value="%s"><input type="hidden" name="redondeo" value="%d"><input type="hidden" name="cat" value="%s">', esc_attr( $pct ), (int) $red, esc_attr( $cat ) );
		echo '<button class="button button-primary" onclick="return confirm(\'¿Aplicar el cambio de precios?\')">Aplicar cambio</button></form></div>';
	}
	echo '</div>';
}

/* ---------- Ofertas ---------- */

add_action(
	'admin_post_inna_ofertas',
	function () {
		check_admin_referer( 'inna_ofertas' );
		$extra = (array) get_option( 'inna_tienda', array() );
		$hasta = sanitize_text_field( wp_unslash( $_POST['promo_hasta'] ?? '' ) );
		$extra['promo_hasta'] = $hasta ? $hasta . ':59-03:00' : '';
		update_option( 'inna_tienda', $extra );
		update_option( 'inna_descuento_transferencia', max( 0, min( 50, (float) ( $_POST['transferencia'] ?? 0 ) ) ) / 100 );

		$antes = (array) ( $_POST['off_antes'] ?? array() );
		foreach ( (array) ( $_POST['off'] ?? array() ) as $id => $pct ) {
			$p = wc_get_product( absint( $id ) );
			// Solo se tocan los productos a los que se les cambió el %
			if ( ! $p || '' === $pct || (string) $pct === (string) ( $antes[ $id ] ?? '' ) ) {
				continue;
			}
			$pct = max( 0, min( 90, (float) $pct ) );
			foreach ( inna_panel_con_precio( $p ) as $v ) {
				$v->set_sale_price( $pct > 0 ? (string) inna_redondear( (float) $v->get_regular_price() * ( 1 - $pct / 100 ), 10 ) : '' );
				$v->save();
			}
			if ( $p->is_type( 'variable' ) ) {
				WC_Product_Variable::sync( $p->get_id() );
			}
		}
		inna_panel_volver( 'inna-ofertas', 'Ofertas guardadas.' );
	}
);

/** % de descuento actual de un producto (según su primera presentación). */
function inna_panel_descuento( WC_Product $p ) {
	$v = inna_panel_con_precio( $p );
	$v = reset( $v );
	if ( ! $v || '' === $v->get_sale_price() || ! (float) $v->get_regular_price() ) {
		return 0;
	}
	return (int) round( ( 1 - (float) $v->get_sale_price() / (float) $v->get_regular_price() ) * 100 );
}

function inna_panel_ofertas() {
	$extra = (array) get_option( 'inna_tienda', array() );
	$hasta = ! empty( $extra['promo_hasta'] ) ? substr( $extra['promo_hasta'], 0, 16 ) : '';
	inna_panel_cabecera( 'Ofertas', 'Marcá productos en oferta, definí la fecha de fin de la promo semanal y el descuento por transferencia.' );
	echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
	wp_nonce_field( 'inna_ofertas' );
	echo '<input type="hidden" name="action" value="inna_ofertas">';
	?>
	<div class="inna-card"><h2>Promo de la semana</h2>
		<div class="inna-campos">
			<label>Termina el <small>Se muestra la cuenta regresiva en la tienda (hora argentina). Vacío = sin cuenta regresiva.</small><input type="datetime-local" name="promo_hasta" value="<?php echo esc_attr( $hasta ); ?>"></label>
			<label>Descuento por transferencia (%)<input type="number" min="0" max="50" step="1" name="transferencia" value="<?php echo esc_attr( round( (float) get_option( 'inna_descuento_transferencia', 0 ) * 100 ) ); ?>"></label>
		</div>
	</div>
	<div class="inna-card"><h2>Productos en oferta</h2>
		<p class="inna-muted">Poné el % de descuento. Se aplica a todas las presentaciones del producto. 0 = sin oferta.</p>
		<table class="inna-tabla"><tr><th>Producto</th><th>Categoría</th><th>Precio</th><th>% OFF</th></tr>
		<?php
		$productos = inna_panel_productos();
		usort( $productos, fn( $a, $b ) => inna_panel_descuento( $b ) <=> inna_panel_descuento( $a ) );
		foreach ( $productos as $p ) {
			$off  = inna_panel_descuento( $p );
			$cats = wp_strip_all_tags( wc_get_product_category_list( $p->get_id() ) );
			$pres = inna_panel_con_precio( $p );
			$pres = reset( $pres );
			printf(
				'<tr><td><a href="%1$s">%2$s</a> %3$s</td><td class="inna-muted">%4$s</td><td>%5$s</td><td><input type="number" min="0" max="90" name="off[%6$d]" value="%7$d"><input type="hidden" name="off_antes[%6$d]" value="%7$d"></td></tr>',
				esc_url( get_edit_post_link( $p->get_id() ) ),
				esc_html( $p->get_name() ),
				$off ? '<span class="inna-pill inna-pill--off">' . (int) $off . '% OFF</span>' : '',
				esc_html( $cats ),
				esc_html( $pres ? inna_plata_panel( $pres->get_regular_price() ) : '' ),
				(int) $p->get_id(),
				(int) $off
			);
		}
		?>
		</table>
	</div>
	<div class="inna-acciones"><button class="button button-primary">Guardar ofertas</button></div>
	</form></div>
	<?php
}

/* ---------- Clientes ---------- */

function inna_panel_clientes() {
	$buscar  = sanitize_text_field( wp_unslash( $_GET['s'] ?? '' ) ); // phpcs:ignore
	$pedidos = wc_get_orders( array( 'status' => array( 'on-hold', 'processing', 'completed' ), 'limit' => -1, 'orderby' => 'date', 'order' => 'DESC' ) );
	$clientes = array();
	foreach ( $pedidos as $o ) {
		$tel   = preg_replace( '/\D/', '', $o->get_billing_phone() );
		$clave = $tel ?: sanitize_title( $o->get_formatted_billing_full_name() );
		if ( ! isset( $clientes[ $clave ] ) ) {
			$clientes[ $clave ] = array( 'nombre' => trim( $o->get_formatted_billing_full_name() ), 'tel' => $o->get_billing_phone(), 'pedidos' => 0, 'total' => 0, 'ultima' => $o->get_date_created(), 'gustos' => array() );
		}
		$c = &$clientes[ $clave ];
		$c['pedidos']++;
		$c['total'] += (float) $o->get_total();
		foreach ( $o->get_items() as $it ) {
			$nombre = $it->get_product() && $it->get_product()->get_parent_id() ? get_the_title( $it->get_product()->get_parent_id() ) : $it->get_name();
			$c['gustos'][ $nombre ] = ( $c['gustos'][ $nombre ] ?? 0 ) + $it->get_quantity();
		}
		unset( $c );
	}
	if ( $buscar ) {
		$clientes = array_filter( $clientes, fn( $c ) => false !== stripos( $c['nombre'] . ' ' . $c['tel'], $buscar ) );
	}
	uasort( $clientes, fn( $a, $b ) => $b['total'] <=> $a['total'] );

	inna_panel_cabecera( 'Clientes', 'Todos los que te compraron: cuántas veces, cuánto gastaron, qué les gusta y su última compra.', '<form method="get"><input type="hidden" name="page" value="inna-clientes"><input type="search" name="s" placeholder="Buscar por nombre o teléfono" value="' . esc_attr( $buscar ) . '"></form>' );
	echo '<div class="inna-card"><table class="inna-tabla"><tr><th>Cliente</th><th>Teléfono</th><th>Pedidos</th><th>Gastó</th><th>Lo que más compra</th><th>Última compra</th></tr>';
	foreach ( $clientes as $c ) {
		arsort( $c['gustos'] );
		$wa = preg_replace( '/\D/', '', $c['tel'] );
		printf(
			'<tr><td><b>%s</b></td><td>%s</td><td>%d</td><td><b>%s</b></td><td class="inna-muted">%s</td><td class="inna-muted">%s</td></tr>',
			esc_html( $c['nombre'] ),
			$wa ? '<a href="https://wa.me/' . esc_attr( 0 === strpos( $wa, '54' ) ? $wa : '549' . $wa ) . '" target="_blank" rel="noopener">' . esc_html( $c['tel'] ) . '</a>' : '',
			(int) $c['pedidos'],
			esc_html( inna_plata_panel( $c['total'] ) ),
			esc_html( implode( ', ', array_slice( array_keys( $c['gustos'] ), 0, 2 ) ) ),
			esc_html( $c['ultima'] ? wp_date( 'j/n/Y', $c['ultima']->getTimestamp() ) : '' )
		);
	}
	if ( ! $clientes ) {
		echo '<tr><td colspan="6" class="inna-muted">Todavía no hay clientes.</td></tr>';
	}
	echo '</table></div></div>';
}

/* ---------- Portada ---------- */

add_action(
	'admin_post_inna_portada',
	function () {
		check_admin_referer( 'inna_portada' );
		$elegidos = array_map( 'absint', (array) ( $_POST['nuevo'] ?? array() ) );
		$orden    = array_map( 'intval', (array) ( $_POST['orden'] ?? array() ) );
		foreach ( inna_panel_productos() as $p ) {
			$id = $p->get_id();
			if ( in_array( $id, $elegidos, true ) ) {
				wp_add_object_terms( $id, 'nuevo', 'product_tag' );
			} else {
				wp_remove_object_terms( $id, 'nuevo', 'product_tag' );
			}
		}
		usort( $elegidos, fn( $a, $b ) => ( $orden[ $a ] ?? 99 ) <=> ( $orden[ $b ] ?? 99 ) );
		update_option( 'inna_portada_orden', array_values( $elegidos ) );
		inna_panel_volver( 'inna-portada', 'Portada guardada.' );
	}
);

function inna_panel_portada() {
	$orden = array_flip( (array) get_option( 'inna_portada_orden', array() ) );
	inna_panel_cabecera( 'Portada', 'Elegí qué productos aparecen en el carrusel de novedades y en qué orden.' );
	echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
	wp_nonce_field( 'inna_portada' );
	echo '<input type="hidden" name="action" value="inna_portada"><div class="inna-card"><table class="inna-tabla"><tr><th>En el carrusel</th><th>Orden</th><th>Producto</th><th>Precio</th></tr>';
	$productos = inna_panel_productos();
	$en        = fn( $p ) => has_term( 'nuevo', 'product_tag', $p->get_id() );
	usort( $productos, fn( $a, $b ) => ( $en( $b ) <=> $en( $a ) ) ?: ( ( $orden[ $a->get_id() ] ?? 99 ) <=> ( $orden[ $b->get_id() ] ?? 99 ) ) );
	$i = 1;
	foreach ( $productos as $p ) {
		$si = $en( $p );
		printf(
			'<tr><td><input type="checkbox" name="nuevo[]" value="%1$d" %2$s></td><td><input type="number" min="1" name="orden[%1$d]" value="%3$s"></td><td>%4$s</td><td>%5$s</td></tr>',
			(int) $p->get_id(),
			checked( $si, true, false ),
			$si ? (int) $i++ : '',
			esc_html( $p->get_name() ),
			esc_html( inna_plata_panel( $p->get_price() ) )
		);
	}
	echo '</table></div><div class="inna-acciones"><button class="button button-primary">Guardar portada</button></div></form></div>';
}

/* ---------- Reseñas ---------- */

add_action(
	'admin_post_inna_resenas',
	function () {
		check_admin_referer( 'inna_resenas' );
		$lista = array();
		foreach ( (array) ( $_POST['r'] ?? array() ) as $r ) {
			$r = wp_unslash( $r );
			if ( ! empty( $r['borrar'] ) || ( empty( $r['nombre'] ) && empty( $r['texto'] ) ) ) {
				continue;
			}
			$lista[] = array(
				'nombre'    => sanitize_text_field( $r['nombre'] ?? '' ),
				'estrellas' => max( 1, min( 5, (int) ( $r['estrellas'] ?? 5 ) ) ),
				'titulo'    => sanitize_text_field( $r['titulo'] ?? '' ),
				'texto'     => sanitize_textarea_field( $r['texto'] ?? '' ),
				'origen'    => sanitize_text_field( $r['origen'] ?? '' ),
				'oculta'    => ! empty( $r['oculta'] ),
			);
		}
		update_option( 'inna_resenas', $lista );
		inna_panel_volver( 'inna-resenas', 'Reseñas guardadas.' );
	}
);

function inna_panel_resenas() {
	$lista   = (array) get_option( 'inna_resenas', array() );
	$lista[] = array( 'nombre' => '', 'estrellas' => 5, 'titulo' => '', 'texto' => '', 'origen' => 'google', 'oculta' => false, 'nueva' => true );
	inna_panel_cabecera( 'Reseñas', 'Cargá, ocultá y ordená los comentarios de clientes que se muestran en el inicio.' );
	echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
	wp_nonce_field( 'inna_resenas' );
	echo '<input type="hidden" name="action" value="inna_resenas">';
	foreach ( $lista as $i => $r ) {
		printf( '<div class="inna-card"><h2>%s</h2><div class="inna-campos">', ! empty( $r['nueva'] ) ? 'Agregar reseña' : esc_html( $r['titulo'] ?: 'Reseña' ) );
		printf( '<label>Nombre<input name="r[%d][nombre]" value="%s"></label>', (int) $i, esc_attr( $r['nombre'] ?? '' ) );
		printf( '<label>Estrellas<input type="number" min="1" max="5" name="r[%d][estrellas]" value="%d"></label>', (int) $i, (int) ( $r['estrellas'] ?? 5 ) );
		printf( '<label>Título<input name="r[%d][titulo]" value="%s"></label>', (int) $i, esc_attr( $r['titulo'] ?? '' ) );
		printf( '<label>Origen <small>"google" muestra "Reseña de Google"</small><input name="r[%d][origen]" value="%s"></label>', (int) $i, esc_attr( $r['origen'] ?? '' ) );
		printf( '<label class="inna-completo">Comentario<textarea rows="3" name="r[%d][texto]">%s</textarea></label>', (int) $i, esc_textarea( $r['texto'] ?? '' ) );
		if ( empty( $r['nueva'] ) ) {
			printf( '<label><span><input type="checkbox" name="r[%d][oculta]" value="1" %s> Ocultar en la tienda</span></label>', (int) $i, checked( ! empty( $r['oculta'] ), true, false ) );
			printf( '<label><span><input type="checkbox" name="r[%d][borrar]" value="1"> Borrar</span></label>', (int) $i );
		}
		echo '</div></div>';
	}
	echo '<div class="inna-acciones"><button class="button button-primary">Guardar reseñas</button></div></form></div>';
}

/* ---------- Configuración ---------- */

add_action(
	'admin_post_inna_config',
	function () {
		check_admin_referer( 'inna_config' );
		$d = wp_unslash( $_POST );
		update_option( 'blogname', sanitize_text_field( $d['nombre'] ?? '' ) );
		update_option( 'blogdescription', sanitize_text_field( $d['lema'] ?? '' ) );
		update_option( 'inna_whatsapp', preg_replace( '/\D/', '', $d['whatsapp'] ?? '' ) );
		$extra = (array) get_option( 'inna_tienda', array() );
		foreach ( array( 'nombre_corto', 'ciudad', 'direccion', 'horarios' ) as $k ) {
			$extra[ $k ] = sanitize_text_field( $d[ $k ] ?? '' );
		}
		foreach ( array( 'instagram', 'facebook', 'logo' ) as $k ) {
			$extra[ $k ] = esc_url_raw( $d[ $k ] ?? '' );
		}
		foreach ( array( 'color', 'color_oscuro' ) as $k ) {
			$extra[ $k ] = sanitize_hex_color( $d[ $k ] ?? '' ) ?: ( 'color' === $k ? '#c9d58b' : '#213f2f' );
		}
		if ( ! $extra['logo'] ) {
			unset( $extra['logo'] );
		}
		update_option( 'inna_tienda', $extra );
		// Costos de envío: en la zona de envío de WooCommerce
		$envio = inna_envio_config();
		if ( $envio['domicilio'] ) {
			update_option( $envio['domicilio']->get_instance_option_key(), array_merge( $envio['domicilio']->instance_settings, array( 'cost' => (string) (float) ( $d['costo_envio'] ?? 0 ) ) ) );
		}
		if ( $envio['gratis'] ) {
			update_option( $envio['gratis']->get_instance_option_key(), array_merge( $envio['gratis']->instance_settings, array( 'min_amount' => (string) (float) ( $d['envio_gratis'] ?? 0 ) ) ) );
		}
		WC_Cache_Helper::get_transient_version( 'shipping', true );
		inna_panel_volver( 'inna-config', 'Configuración guardada.' );
	}
);

function inna_panel_config() {
	$t     = inna_catalogo()['STORE'];
	$extra = (array) get_option( 'inna_tienda', array() );
	inna_panel_cabecera( 'Configuración', 'Nombre, logo, colores, WhatsApp, dirección, horarios y costos de envío de la tienda.' );
	echo '<form method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
	wp_nonce_field( 'inna_config' );
	echo '<input type="hidden" name="action" value="inna_config">';
	$campo = function ( $nombre, $etiqueta, $valor, $tipo = 'text', $ayuda = '', $clase = '' ) {
		printf( '<label class="%s">%s%s<input type="%s" name="%s" value="%s"></label>', esc_attr( $clase ), esc_html( $etiqueta ), $ayuda ? ' <small>' . esc_html( $ayuda ) . '</small>' : '', esc_attr( $tipo ), esc_attr( $nombre ), esc_attr( $valor ) );
	};
	echo '<div class="inna-card"><h2>La tienda</h2><div class="inna-campos">';
	$campo( 'nombre', 'Nombre', $t['name'] );
	$campo( 'nombre_corto', 'Nombre corto (logo)', $t['shortName'] );
	$campo( 'lema', 'Frase debajo del nombre', $t['tagline'] );
	$campo( 'logo', 'Logo (link a la imagen)', $extra['logo'] ?? '', 'url', 'Vacío = logo actual' );
	$campo( 'color', 'Color de la marca', $t['colorBrand'], 'color' );
	$campo( 'color_oscuro', 'Color oscuro', $t['colorDark'], 'color' );
	echo '</div></div><div class="inna-card"><h2>Contacto</h2><div class="inna-campos">';
	$campo( 'whatsapp', 'WhatsApp de pedidos', $t['whatsapp'], 'tel', 'Con código de país, ej. 5492494123456' );
	$campo( 'direccion', 'Dirección', $t['address'] );
	$campo( 'horarios', 'Horarios', $t['hours'], 'text', '', 'inna-completo' );
	$campo( 'instagram', 'Instagram', $t['instagram'], 'url' );
	$campo( 'facebook', 'Facebook', $t['facebook'], 'url' );
	echo '</div></div><div class="inna-card"><h2>Envíos</h2><div class="inna-campos">';
	$campo( 'ciudad', 'Ciudad donde entregan', $t['city'] );
	$campo( 'costo_envio', 'Costo de envío', $t['shippingCost'], 'number' );
	$campo( 'envio_gratis', 'Envío gratis desde', $t['freeShippingFrom'], 'number' );
	echo '</div></div><div class="inna-acciones"><button class="button button-primary">Guardar configuración</button></div></form></div>';
}
