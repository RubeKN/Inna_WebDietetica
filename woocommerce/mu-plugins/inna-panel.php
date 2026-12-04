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

// WP-CLI (instalar.sh, actualizaciones) carga el panel para activar plugins y temas:
// los bloqueos de abajo lo cortarían sin avisar (redirigen y salen).
if ( defined( 'WP_CLI' ) && WP_CLI ) {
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
		// slug => [ título, ícono (ver inna_icono), función (null = pantalla de WordPress/WooCommerce) ]
		'inna-inicio'                                              => array( 'Inicio', 'home', 'inna_panel_inicio' ),
		'edit.php?post_type=product'                               => array( 'Productos', 'box', null ),
		'inna-precios'                                             => array( 'Aumento de precios', 'trend', 'inna_panel_precios' ),
		'inna-ofertas'                                             => array( 'Ofertas', 'tag', 'inna_panel_ofertas' ),
		inna_panel_pedidos_slug()                                  => array( 'Pedidos', 'bag', null ),
		'inna-clientes'                                            => array( 'Clientes', 'users', 'inna_panel_clientes' ),
		'inna-categorias'                                          => array( 'Categorías', 'grid', 'inna_panel_categorias' ),
		'inna-etiquetas'                                           => array( 'Etiquetas', 'tag', 'inna_panel_etiquetas' ),
		'inna-portada'                                             => array( 'Portada', 'image', 'inna_panel_portada' ),
		'inna-resenas'                                             => array( 'Reseñas', 'star', 'inna_panel_resenas' ),
		'inna-config'                                              => array( 'Configuración', 'gear', 'inna_panel_config' ),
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
				add_menu_page( $titulo . ' · Panel', $titulo, 'manage_woocommerce', $slug, $funcion, 'none', $pos );
				$menu[ $pos ][4] .= ' inna-ico inna-ico--' . $icono;
				$pos++;
			} else {
				$menu[ $pos++ ] = array( $titulo, 'manage_woocommerce', $slug, $titulo, 'menu-top inna-ico inna-ico--' . $icono, 'menu-' . sanitize_title( $titulo ), 'none' );
			}
		}
		$menu[ $pos++ ] = array( '', 'read', 'separator-inna', '', 'wp-menu-separator' );
		$menu[ $pos++ ] = array( 'Ver tienda', 'read', home_url( '/' ), 'Ver tienda', 'menu-top inna-ico inna-ico--store', 'menu-ver-tienda', 'none' );
		// Los submenús quedan registrados (WordPress los usa para dar permiso a cada pantalla)
		// pero no se muestran: ver .wp-submenu en los estilos.
	},
	99999
);

/** Marca como activa la sección correcta en el menú. */
add_filter(
	'parent_file',
	function ( $padre ) {
		global $typenow;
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
		// Categorías y etiquetas se manejan desde las pantallas propias
		if ( in_array( $pagenow, array( 'edit-tags.php', 'term.php' ), true ) ) {
			$tax = $_GET['taxonomy'] ?? ''; // phpcs:ignore
			wp_safe_redirect( admin_url( 'admin.php?page=' . ( 'pa_caracteristicas' === $tax ? 'inna-etiquetas' : 'inna-categorias' ) ) );
			exit;
		}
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

// Barra superior: solo la marca (logo + nombre + "Panel") y la cuenta
add_action(
	'admin_bar_menu',
	function ( WP_Admin_Bar $barra ) {
		$extra  = (array) get_option( 'inna_tienda', array() );
		$nombre = $extra['nombre_corto'] ?? mb_strtoupper( strtok( get_bloginfo( 'name' ), ' ' ) );
		$logo   = $extra['logo'] ?? inna_logo_url( 'logo-96.png' );
		$barra->add_node(
			array(
				'id'    => 'site-name',
				'title' => '<img class="inna-marca__logo" src="' . esc_url( $logo ) . '" alt=""><span class="inna-marca__nombre">' . esc_html( $nombre ) . '</span><small class="inna-marca__panel">Panel</small>',
				'href'  => admin_url( 'admin.php?page=inna-inicio' ),
				'meta'  => array( 'class' => 'inna-marca' ),
			)
		);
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
	#adminmenu li.current a.menu-top, #adminmenu li.wp-has-current-submenu a.wp-has-current-submenu, #adminmenu .wp-has-current-submenu .wp-submenu .wp-submenu-head, .folded #adminmenu li.current.menu-top { background: var(--pistachio); color: var(--ink); }
	#adminmenu li.wp-has-current-submenu a.wp-has-current-submenu:after, #adminmenu li.current a.menu-top:after, #adminmenu .wp-submenu, #collapse-menu { display: none; }
	#adminmenu li.wp-menu-separator { border-top: 1px solid rgba(255,255,255,.12); height: 0; margin: .75rem 0; }
	/* Barra superior */
	#wpadminbar { background: var(--forest); }
	#wpadminbar .ab-item, #wpadminbar a.ab-item, #wpadminbar > #wp-toolbar span.ab-label { color: #dfe8da; }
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

	/* Marca arriba a la izquierda (como .side__brand del panel de Sinter) */
	#wpadminbar { height: 3.25rem; box-shadow: 0 1px 0 rgba(255,255,255,.06); }
	html { --wp-admin--admin-bar--height: 3.25rem; }
	html.wp-toolbar { padding-top: 3.25rem; }
	#wpadminbar .quicklinks > ul > li > .ab-item, #wpadminbar .quicklinks .ab-empty-item { height: 3.25rem; line-height: 3.25rem; }
	#wpadminbar #wp-admin-bar-site-name > .ab-item { display: flex; align-items: center; gap: .625rem; padding: 0 1.25rem 0 1.125rem; color: #fff !important; background: transparent !important; }
	#wpadminbar #wp-admin-bar-site-name > .ab-item:before { display: none; }
	#wpadminbar .inna-marca__logo { width: 1.875rem; height: 1.875rem; border-radius: 50%; background: #fff; padding: 2px; box-sizing: border-box; }
	#wpadminbar .inna-marca__nombre { font-weight: 800; letter-spacing: .14em; font-size: .95rem; color: #fff; }
	#wpadminbar .inna-marca__panel { font-size: .62rem; font-weight: 800; letter-spacing: .1em; text-transform: uppercase; background: rgba(255,255,255,.12); color: var(--pistachio); padding: .1875rem .5rem; border-radius: 99px; line-height: 1.4; }
	#wpadminbar #wp-admin-bar-site-name .ab-sub-wrapper { display: none !important; }
	#wpadminbar #wp-admin-bar-my-account > .ab-item { display: flex; align-items: center; gap: .5rem; }
	#wpadminbar #wp-admin-bar-my-account.with-avatar > .ab-empty-item img, #wpadminbar #wp-admin-bar-my-account.with-avatar > a img { border-radius: 50%; }

	/* Menú: íconos de línea del panel de Sinter y hover suave */
	#adminmenu .inna-ico div.wp-menu-image { background: none !important; }
	#adminmenu .inna-ico div.wp-menu-image::before { content: ""; display: block; width: 1.25rem; height: 1.25rem; margin: .5rem auto 0; padding: 0; background: currentColor; color: inherit; opacity: .85; -webkit-mask: var(--ico) center / contain no-repeat; mask: var(--ico) center / contain no-repeat; }
	#adminmenu li.menu-top > a { color: #cfdacb; transition: background .15s, color .15s; }
	#adminmenu li.menu-top:hover, #adminmenu li.opensub > a.menu-top, #adminmenu li > a.menu-top:focus { background: transparent; }
	#adminmenu li.menu-top:hover > a, #adminmenu li.menu-top > a:focus { background: rgba(255,255,255,.07); color: #fff; box-shadow: none; }
	#adminmenu li.menu-top:hover div.wp-menu-image::before { color: #fff; opacity: 1; }
	#adminmenu li.current > a.menu-top, #adminmenu li.wp-has-current-submenu > a.wp-has-current-submenu,
	#adminmenu li.current:hover > a.menu-top, #adminmenu li.wp-has-current-submenu:hover > a.wp-has-current-submenu { background: var(--pistachio); color: var(--ink); }
	#adminmenu li.current div.wp-menu-image::before, #adminmenu li.wp-has-current-submenu div.wp-menu-image::before { color: var(--ink); opacity: 1; }
	#adminmenu .wp-submenu, #adminmenu li.opensub .wp-submenu, #adminmenu .wp-not-current-submenu:hover .wp-submenu, #adminmenu a.wp-has-submenu:after, #adminmenu li.menu-top::after { display: none !important; }
	#adminmenu div.wp-menu-name { font-size: .92rem; padding: .625rem .5rem .625rem .25rem; }
	#adminmenu div.wp-menu-image { width: 2.5rem; flex: none; }
	#adminmenu li.menu-top { min-height: 0; }
	#adminmenu a.menu-top { display: flex; align-items: center; min-height: 2.5rem; }
	#adminmenu div.wp-menu-image { height: 2.5rem; }
	#adminmenu .inna-ico--home { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 11l9-7 9 7'/%3E%3Cpath d='M5 10v10h14V10'/%3E%3C/svg%3E"); }
	#adminmenu .inna-ico--box { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 7l9-4 9 4-9 4-9-4z'/%3E%3Cpath d='M3 7v10l9 4 9-4V7'/%3E%3Cpath d='M12 11v10'/%3E%3C/svg%3E"); }
	#adminmenu .inna-ico--trend { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 17l6-6 4 4 8-8'/%3E%3Cpath d='M15 7h6v6'/%3E%3C/svg%3E"); }
	#adminmenu .inna-ico--tag { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M3 12V4h8l10 10-8 8L3 12z'/%3E%3Ccircle cx='7.5' cy='8.5' r='1.3'/%3E%3C/svg%3E"); }
	#adminmenu .inna-ico--bag { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M5 8h14l-1 12H6L5 8z'/%3E%3Cpath d='M9 8V6a3 3 0 0 1 6 0v2'/%3E%3C/svg%3E"); }
	#adminmenu .inna-ico--users { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='9' cy='8' r='3.5'/%3E%3Cpath d='M2.5 20c1-3.6 3.6-5.5 6.5-5.5s5.5 1.9 6.5 5.5'/%3E%3Cpath d='M16 4.6a3.5 3.5 0 0 1 0 6.8'/%3E%3Cpath d='M18 14.8c1.8.7 3 2.4 3.5 5.2'/%3E%3C/svg%3E"); }
	#adminmenu .inna-ico--grid { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='4' y='4' width='7' height='7' rx='1'/%3E%3Crect x='13' y='4' width='7' height='7' rx='1'/%3E%3Crect x='4' y='13' width='7' height='7' rx='1'/%3E%3Crect x='13' y='13' width='7' height='7' rx='1'/%3E%3C/svg%3E"); }
	#adminmenu .inna-ico--image { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Crect x='3' y='5' width='18' height='14' rx='2'/%3E%3Ccircle cx='9' cy='10' r='2'/%3E%3Cpath d='M21 16l-5-5-9 8'/%3E%3C/svg%3E"); }
	#adminmenu .inna-ico--star { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z'/%3E%3C/svg%3E"); }
	#adminmenu .inna-ico--gear { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Ccircle cx='12' cy='12' r='3'/%3E%3Cpath d='M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z'/%3E%3C/svg%3E"); }
	#adminmenu .inna-ico--store { --ico: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='black' stroke-width='1.8' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M4 10v10h16V10'/%3E%3Cpath d='M3 10l2-6h14l2 6'/%3E%3Cpath d='M3 10h18'/%3E%3Cpath d='M10 20v-5h4v5'/%3E%3C/svg%3E"); }

	/* Inicio: mismas piezas que css/admin.css del panel de Sinter */
	.inna-dash { --card:#fff; --bar:#3f7a57; --bar-hi:#213f2f; }
	.inna-dash .muted { color: var(--muted); font-size: .86rem; }
	.inna-dash a { text-decoration: none; }
	.inna-dash .btn { display: inline-flex; align-items: center; justify-content: center; gap: .5rem; border: 1px solid transparent; border-radius: .5rem; padding: .625rem 1rem; font-weight: 700; font-size: .92rem; }
	.inna-dash .btn--primary { background: var(--forest); color: #fff; } .inna-dash .btn--primary:hover { background: var(--forest-2); color: #fff; }
	.inna-dash .dash-head { display: flex; justify-content: space-between; align-items: center; gap: 1rem; margin-bottom: 1.125rem; flex-wrap: wrap; }
	.inna-dash .dash-head h2 { margin: 0; font-size: 1.6rem; }
	.inna-dash .dash-head p { margin: .25rem 0 0; color: var(--muted); font-size: .95rem; }
	.inna-dash .dash-head p::first-letter { text-transform: uppercase; }
	.inna-dash .alert-unconf { display: flex; align-items: center; gap: .75rem; background: #fff; border: 1.5px dashed #e3b75b; border-radius: .75rem; padding: .75rem 1rem; margin-bottom: 1.125rem; color: #5c4600; font-size: .92rem; }
	.inna-dash .alert-unconf svg { flex: none; color: #b07800; }
	.inna-dash .alert-unconf em { margin-left: auto; font-style: normal; font-weight: 800; display: inline-flex; align-items: center; gap: .25rem; white-space: nowrap; color: var(--forest); }
	.inna-dash .alert-unconf:hover { background: #fffaf0; }
	.inna-dash .kpis { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1rem; margin-bottom: 1.125rem; }
	.inna-dash .kpi { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius); padding: 1.125rem; display: flex; gap: .875rem; align-items: flex-start; box-shadow: var(--shadow); }
	.inna-dash .kpi__ico { width: 2.5rem; height: 2.5rem; border-radius: .625rem; background: var(--pistachio-soft); color: var(--forest); display: grid; place-items: center; flex: none; }
	.inna-dash .kpi--warn .kpi__ico { background: #fff3cc; color: #8a6400; }
	.inna-dash .kpi > div { display: grid; gap: 2px; min-width: 0; }
	.inna-dash .kpi__label { font-size: .8rem; font-weight: 700; color: var(--muted); }
	.inna-dash .kpi__value { font-size: 1.6rem; font-weight: 800; color: var(--ink); letter-spacing: -.02em; }
	.inna-dash .kpi__sub { font-size: .8rem; color: var(--muted); }
	.inna-dash .kpi__sub .up { color: #2a7a3b; font-weight: 800; } .inna-dash .kpi__sub .down { color: var(--red); font-weight: 800; }
	.inna-dash .card { background: var(--card); border: 1px solid var(--border); border-radius: var(--radius); padding: 1.125rem 1.25rem; box-shadow: var(--shadow); min-width: 0; margin: 0; max-width: none; }
	.inna-dash .card__head { display: flex; justify-content: space-between; align-items: baseline; gap: .75rem; margin-bottom: .75rem; }
	.inna-dash .card__head h3 { margin: 0; font-size: 1.02rem; }
	.inna-dash .link { display: inline-flex; align-items: center; gap: .25rem; color: var(--forest); font-weight: 700; font-size: .86rem; }
	.inna-dash .link:hover { text-decoration: underline; }
	.inna-dash .chart-card { margin-bottom: 1.125rem; }
	.inna-dash .chart { position: relative; }
	.inna-dash .chart svg { display: block; width: 100%; height: auto; }
	.inna-dash .chart .grid { stroke: #edf0e6; stroke-width: 1; } .inna-dash .chart .grid.base { stroke: #cfd5c2; }
	.inna-dash .chart .ax { fill: var(--muted); font-size: .6875rem; font-family: "Manrope", sans-serif; }
	.inna-dash .chart .bar path { fill: var(--bar); transition: fill .15s; }
	.inna-dash .chart .bar.today path, .inna-dash .chart .bar.on path { fill: var(--bar-hi); }
	.inna-dash .chart .hit { fill: transparent; cursor: pointer; }
	.inna-dash .tip { position: absolute; pointer-events: none; background: var(--ink); color: #fff; border-radius: .5rem; padding: .5rem .625rem; font-size: .78rem; display: grid; gap: 1px; white-space: nowrap; box-shadow: 0 .5rem 1.25rem rgba(0,0,0,.2); }
	.inna-dash .tip[hidden] { display: none; }
	.inna-dash .tip b { font-size: .95rem; } .inna-dash .tip span { color: #cfdacb; }
	.inna-dash .tip span:first-of-type::first-letter { text-transform: uppercase; }
	.inna-dash .chart-table { margin-top: .5rem; font-size: .84rem; }
	.inna-dash .chart-table summary { cursor: pointer; color: var(--forest); font-weight: 700; }
	.inna-dash .chart-table table { width: 100%; border-collapse: collapse; margin-top: .5rem; }
	.inna-dash .chart-table td, .inna-dash .chart-table th { padding: .3125rem .5rem; border-bottom: 1px solid var(--border); text-align: left; }
	.inna-dash .dash-cols { display: grid; grid-template-columns: 1.55fr 1fr; gap: 1.125rem; align-items: start; }
	.inna-dash .dash-side { display: grid; gap: 1.125rem; }
	.inna-dash .table-wrap { overflow-x: auto; margin: 0 -.25rem; }
	.inna-dash .tbl { width: 100%; border-collapse: collapse; font-size: .88rem; }
	.inna-dash .tbl th { text-align: left; font-size: .74rem; text-transform: uppercase; letter-spacing: .06em; color: var(--muted); font-weight: 700; padding: .5rem .375rem; border-bottom: 1px solid var(--border); }
	.inna-dash .tbl td { padding: .6875rem .375rem; border-bottom: 1px solid #f0f2ea; white-space: nowrap; }
	.inna-dash .tbl tr:last-child td { border-bottom: 0; }
	.inna-dash .tbl .num { text-align: right; font-variant-numeric: tabular-nums; }
	.inna-dash .tbl a { color: var(--ink); }
	.inna-dash .row-link { cursor: pointer; } .inna-dash .row-link:hover td { background: #fbfcf8; }
	.inna-dash .st, .inna-tabla .st { display: inline-flex; align-items: center; gap: .375rem; font-size: .74rem; font-weight: 800; border-radius: 99px; padding: .1875rem .625rem; white-space: nowrap; }
	.inna-dash .st::before { content: ""; width: .375rem; height: .375rem; border-radius: 50%; background: currentColor; }
	.inna-dash .st--prep { background: #fff3cc; color: #8a6400; }
	.inna-dash .st--done { background: #eef0ea; color: #5f6658; }
	.inna-dash .st--cancel { background: #fde8e6; color: #b3261e; }
	.inna-dash .st--pending { background: #fff; color: #8a5a00; border: 1.5px dashed #e3b75b; padding: 2px .5625rem; }
	.inna-dash .stock-list { list-style: none; margin: 0; padding: 0; display: grid; }
	.inna-dash .stock-list li { display: flex; justify-content: space-between; align-items: center; gap: .625rem; padding: .5625rem 0; border-bottom: 1px solid #f0f2ea; font-size: .88rem; margin: 0; }
	.inna-dash .stock-list li:last-child { border-bottom: 0; }
	.inna-dash .stock-list a { color: var(--text); } .inna-dash .stock-list a:hover { text-decoration: underline; }
	.inna-dash .top-list { margin: 0; padding: 0; list-style: none; display: grid; gap: .75rem; }
	.inna-dash .top-list li { margin: 0; }
	.inna-dash .top-list__row { display: flex; justify-content: space-between; gap: .625rem; font-size: .88rem; margin-bottom: .3125rem; }
	.inna-dash .top-list__row b { color: var(--ink); white-space: nowrap; }
	.inna-dash .top-list__bar { height: .375rem; background: #eef1e6; border-radius: .25rem; overflow: hidden; }
	.inna-dash .top-list__bar span { display: block; height: 100%; background: var(--bar); border-radius: .25rem; }
	@media (max-width: 1100px) { .inna-dash .kpis { grid-template-columns: repeat(2, 1fr); } .inna-dash .dash-cols { grid-template-columns: 1fr; } }
	@media (max-width: 560px) { .inna-dash .col-date { display: none; } .inna-dash .kpis { gap: .625rem; } }

	/* Categorías y Etiquetas (css/admin.css del panel de Sinter) */
	.add-row { display: flex; gap: .625rem; align-items: center; flex-wrap: wrap; padding-bottom: 1rem; margin-bottom: .375rem; border-bottom: 1px solid #f0f2ea; }
	.add-row .input { flex: 1 1 16.25rem; }
	.input { font: inherit; padding: .625rem .75rem !important; border: 1px solid var(--border); border-radius: .5rem; background: #fff; color: var(--ink); min-width: 0; }
	.cats { list-style: none; margin: 0; padding: 0; }
	.cats li { display: grid; grid-template-columns: 2.5rem minmax(0, 1fr) 6.875rem auto; gap: .75rem; align-items: center; padding: .5rem 0; margin: 0; border-bottom: 1px solid #f0f2ea; }
	.cats li:last-child { border-bottom: 0; }
	.cats__color { width: 2.25rem; height: 2.25rem; padding: 0; border: 1px solid var(--border); border-radius: .5rem; background: none; cursor: pointer; }
	.cats__color::-webkit-color-swatch-wrapper { padding: .1875rem; } .cats__color::-webkit-color-swatch { border: 0; border-radius: .3125rem; }
	.cats__name { width: 100%; font-weight: 700; border-color: transparent !important; }
	.cats__name:hover { border-color: var(--border) !important; }
	.cats__count { font-size: .84rem; color: var(--forest); font-weight: 700; }
	.slides__act { display: flex; gap: 2px; }
	.icon-btn { width: 2.125rem; height: 2.125rem; border-radius: .5rem; border: 0; background: none; display: inline-grid; place-items: center; color: var(--muted); cursor: pointer; }
	.icon-btn:hover { background: var(--pistachio-soft); color: var(--ink); }
	.icon-btn--danger:hover { background: #fdecea; color: var(--red); }
	.icon-btn:disabled { opacity: .35; cursor: default; background: none; }
	.tag-dot { width: 2.25rem; height: 2.25rem; display: grid; place-items: center; border-radius: .5rem; background: var(--pistachio-soft); color: var(--forest); }
	.wp-core-ui .button.inna-btn-ico { display: inline-flex; align-items: center; gap: .375rem; padding: .375rem 1rem; height: auto; }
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
		$logo = esc_url( inna_logo_url( 'logo-192.png' ) );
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

/* ---------- Inicio (igual que el panel de Sinter) ---------- */

/** Íconos de línea del panel de Sinter (js/admin.js). */
function inna_icono( $k, $w = 20 ) {
	$paths = array(
		'home'    => '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/>',
		'box'     => '<path d="M3 7l9-4 9 4-9 4-9-4z"/><path d="M3 7v10l9 4 9-4V7"/><path d="M12 11v10"/>',
		'trend'   => '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
		'tag'     => '<path d="M3 12V4h8l10 10-8 8L3 12z"/><circle cx="7.5" cy="8.5" r="1.3"/>',
		'bag'     => '<path d="M5 8h14l-1 12H6L5 8z"/><path d="M9 8V6a3 3 0 0 1 6 0v2"/>',
		'grid'    => '<rect x="4" y="4" width="7" height="7" rx="1"/><rect x="13" y="4" width="7" height="7" rx="1"/><rect x="4" y="13" width="7" height="7" rx="1"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
		'image'   => '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 8"/>',
		'star'    => '<path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
		'gear'    => '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14 3h-4l-.5 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6A7 7 0 0 0 5 12c0 .4 0 .8.1 1.2l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2L10 21h4l.5-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z"/>',
		'store'   => '<path d="M4 10v10h16V10"/><path d="M3 10l2-6h14l2 6"/><path d="M3 10h18"/><path d="M10 20v-5h4v5"/>',
		'users'   => '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c1-3.6 3.6-5.5 6.5-5.5s5.5 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8"/><path d="M18 14.8c1.8.7 3 2.4 3.5 5.2"/>',
		'alert'   => '<path d="M12 4l9 16H3l9-16z"/><path d="M12 10v4"/><circle cx="12" cy="17" r=".6"/>',
		'clock'   => '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
		'cash'    => '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
		'receipt' => '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2V3z"/><path d="M9 8h6M9 12h6"/>',
		'arrow'   => '<path d="M5 12h14M13 6l6 6-6 6"/>',
		'up'      => '<path d="M6 15l6-6 6 6"/>',
		'down'    => '<path d="M6 9l6 6 6-6"/>',
		'trash'   => '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
		'plus'    => '<path d="M12 5v14M5 12h14"/>',
	);
	return '<svg width="' . (int) $w . '" height="' . (int) $w . '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' . ( $paths[ $k ] ?? '' ) . '</svg>';
}

/** Chip de estado como en el panel de Sinter. */
function inna_chip_estado( $estado ) {
	$clases = array( 'on-hold' => 'st--pending', 'processing' => 'st--prep', 'completed' => 'st--done', 'cancelled' => 'st--cancel', 'failed' => 'st--cancel', 'refunded' => 'st--cancel', 'pending' => 'st--pending' );
	return '<span class="st ' . esc_attr( $clases[ $estado ] ?? '' ) . '">' . esc_html( wc_get_order_status_name( $estado ) ) . '</span>';
}

function inna_kpi( $ico, $etiqueta, $valor, $sub, $tono = '' ) {
	return '<div class="kpi ' . ( $tono ? 'kpi--' . $tono : '' ) . '"><span class="kpi__ico">' . inna_icono( $ico ) . '</span><div><span class="kpi__label">' . esc_html( $etiqueta ) . '</span><b class="kpi__value">' . esc_html( $valor ) . '</b><span class="kpi__sub">' . $sub . '</span></div></div>';
}

function inna_panel_inicio() {
	$ahora   = current_time( 'timestamp' );
	$dia     = DAY_IN_SECONDS;
	$hoy0    = strtotime( 'today', $ahora );
	$ts      = fn( $o ) => $o->get_date_created() ? $o->get_date_created()->getTimestamp() + wc_timezone_offset() : 0; // hora local
	$suma    = fn( $lista ) => array_sum( array_map( fn( $o ) => (float) $o->get_total(), $lista ) );
	$recientes = wc_get_orders( array( 'limit' => -1, 'status' => array_keys( wc_get_order_statuses() ), 'date_created' => '>=' . ( time() - 60 * $dia ), 'orderby' => 'date', 'order' => 'DESC' ) );
	$validos = array_filter( $recientes, fn( $o ) => in_array( $o->get_status(), array( 'processing', 'completed' ), true ) );
	$sin_conf = wc_get_orders( array( 'status' => 'on-hold', 'limit' => -1, 'return' => 'ids' ) );
	$pendientes = wc_get_orders( array( 'status' => array( 'on-hold', 'processing' ), 'limit' => -1, 'return' => 'ids' ) );
	$de_hoy  = array_filter( $validos, fn( $o ) => $ts( $o ) >= $hoy0 );
	$ult30   = array_filter( $validos, fn( $o ) => $ahora - $ts( $o ) < 30 * $dia );
	$prev30  = array_filter( $validos, fn( $o ) => $ahora - $ts( $o ) >= 30 * $dia && $ahora - $ts( $o ) < 60 * $dia );
	$promedio = $ult30 ? $suma( $ult30 ) / count( $ult30 ) : 0;

	// Ventas por día (últimos 14 días)
	$serie = array();
	for ( $i = 13; $i >= 0; $i-- ) {
		$desde = $hoy0 - $i * $dia;
		$lista = array_filter( $validos, fn( $o ) => $ts( $o ) >= $desde && $ts( $o ) < $desde + $dia );
		$serie[] = array( 'd' => wp_date( 'Y-m-d', $desde - wc_timezone_offset() ), 'total' => $suma( $lista ), 'n' => count( $lista ) );
	}
	// Más vendidos (unidades, últimos 30 días)
	$unidades = array();
	foreach ( $ult30 as $o ) {
		foreach ( $o->get_items() as $it ) {
			$pr     = $it->get_product();
			$nombre = $pr && $pr->get_parent_id() ? get_the_title( $pr->get_parent_id() ) : $it->get_name();
			$unidades[ $nombre ] = ( $unidades[ $nombre ] ?? 0 ) + $it->get_quantity();
		}
	}
	arsort( $unidades );
	$top     = array_slice( $unidades, 0, 5, true );
	$top_max = $top ? max( $top ) : 1;
	// Stock a revisar
	$productos = array_filter( wc_get_products( array( 'status' => 'publish', 'limit' => -1 ) ), fn( $p ) => $p->managing_stock() );
	$sin_stock = array_filter( $productos, fn( $p ) => (int) $p->get_stock_quantity() <= 0 );
	$poco      = array_filter( $productos, fn( $p ) => (int) $p->get_stock_quantity() > 0 && (int) $p->get_stock_quantity() < 20 );
	usort( $poco, fn( $a, $b ) => $a->get_stock_quantity() <=> $b->get_stock_quantity() );

	$hora   = (int) wp_date( 'G' );
	$saludo = $hora < 12 ? 'Buen día' : ( $hora < 20 ? 'Buenas tardes' : 'Buenas noches' );
	$tend   = '';
	if ( $suma( $prev30 ) > 0 ) {
		$pct  = round( ( $suma( $ult30 ) - $suma( $prev30 ) ) / $suma( $prev30 ) * 100 );
		$tend = '<span class="' . ( $pct >= 0 ? 'up' : 'down' ) . '">' . ( $pct >= 0 ? '▲' : '▼' ) . ' ' . abs( $pct ) . '%</span> vs. 30 días anteriores';
	}
	$pedidos_url = admin_url( inna_panel_pedidos_slug() );
	?>
	<div class="wrap inna-dash">
		<div class="dash-head">
			<div><h2><?php echo esc_html( $saludo ); ?></h2><p><?php echo esc_html( wp_date( 'l j \d\e F' ) . ' · así va ' . get_bloginfo( 'name' ) ); ?></p></div>
			<a class="btn btn--primary" href="<?php echo esc_url( home_url( '/' ) ); ?>" target="_blank" rel="noopener"><?php echo inna_icono( 'store', 18 ); // phpcs:ignore ?> Ver tienda</a>
		</div>
		<?php if ( $sin_conf ) : ?>
			<a class="alert-unconf" href="<?php echo esc_url( add_query_arg( 'status', 'wc-on-hold', $pedidos_url ) ); ?>"><?php echo inna_icono( 'clock' ); // phpcs:ignore ?><span><b><?php echo esc_html( count( $sin_conf ) . ( 1 === count( $sin_conf ) ? ' pedido sin confirmar.' : ' pedidos sin confirmar.' ) ); ?></b> Confirmalos cuando te llegue el WhatsApp del cliente con el código.</span><em>Ver <?php echo inna_icono( 'arrow', 14 ); // phpcs:ignore ?></em></a>
		<?php endif; ?>
		<section class="kpis">
			<?php
			echo inna_kpi( 'cash', 'Ventas de hoy', inna_plata_panel( $suma( $de_hoy ) ), count( $de_hoy ) . ( 1 === count( $de_hoy ) ? ' pedido' : ' pedidos' ) ); // phpcs:ignore
			echo inna_kpi( 'trend', 'Últimos 30 días', inna_plata_panel( $suma( $ult30 ) ), $tend ?: count( $ult30 ) . ' pedidos' ); // phpcs:ignore
			echo inna_kpi( 'clock', 'Pedidos pendientes', (string) count( $pendientes ), $pendientes ? 'Para preparar o entregar' : 'Todo al día', $pendientes ? 'warn' : '' ); // phpcs:ignore
			echo inna_kpi( 'receipt', 'Ticket promedio', inna_plata_panel( $promedio ), 'Por pedido, últimos 30 días' ); // phpcs:ignore
			?>
		</section>

		<section class="card chart-card">
			<div class="card__head"><h3>Ventas de los últimos 14 días</h3><span class="muted"><?php echo esc_html( inna_plata_panel( array_sum( array_column( $serie, 'total' ) ) ) ); ?> en total</span></div>
			<div class="chart" id="salesChart"></div>
			<details class="chart-table"><summary>Ver como tabla</summary>
				<table><thead><tr><th>Día</th><th>Pedidos</th><th>Ventas</th></tr></thead><tbody>
				<?php foreach ( $serie as $s ) : ?>
					<tr><td><?php echo esc_html( wp_date( 'D j M', strtotime( $s['d'] . ' 12:00' ) ) ); ?></td><td><?php echo (int) $s['n']; ?></td><td><?php echo esc_html( inna_plata_panel( $s['total'] ) ); ?></td></tr>
				<?php endforeach; ?>
				</tbody></table></details>
		</section>

		<div class="dash-cols">
			<section class="card">
				<div class="card__head"><h3>Pedidos recientes</h3><a class="link" href="<?php echo esc_url( $pedidos_url ); ?>">Ver todos <?php echo inna_icono( 'arrow', 14 ); // phpcs:ignore ?></a></div>
				<div class="table-wrap"><table class="tbl">
					<thead><tr><th>Pedido</th><th>Cliente</th><th class="col-date">Fecha</th><th class="num">Total</th><th>Estado</th></tr></thead>
					<tbody>
					<?php
					$ultimos = wc_get_orders( array( 'limit' => 7, 'orderby' => 'date', 'order' => 'DESC', 'status' => array_keys( wc_get_order_statuses() ) ) );
					foreach ( $ultimos as $o ) :
						$url = $o->get_edit_order_url();
						?>
						<tr class="row-link" onclick="location.href='<?php echo esc_js( $url ); ?>'">
							<td><a href="<?php echo esc_url( $url ); ?>"><b>#<?php echo esc_html( $o->get_order_number() ); ?></b></a></td>
							<td><?php echo esc_html( trim( $o->get_formatted_billing_full_name() ) ); ?></td>
							<td class="muted col-date"><?php echo esc_html( $o->get_date_created() ? wp_date( 'd/m, H:i', $o->get_date_created()->getTimestamp() ) : '' ); ?></td>
							<td class="num"><?php echo esc_html( inna_plata_panel( $o->get_total() ) ); ?></td>
							<td><?php echo inna_chip_estado( $o->get_status() ); // phpcs:ignore ?></td>
						</tr>
					<?php endforeach; ?>
					<?php if ( ! $ultimos ) : ?>
						<tr><td colspan="5" class="muted">Todavía no hay pedidos.</td></tr>
					<?php endif; ?>
					</tbody>
				</table></div>
			</section>

			<div class="dash-side">
				<section class="card">
					<div class="card__head"><h3>Stock a revisar</h3><a class="link" href="<?php echo esc_url( admin_url( 'edit.php?post_type=product' ) ); ?>">Productos <?php echo inna_icono( 'arrow', 14 ); // phpcs:ignore ?></a></div>
					<?php if ( ! $sin_stock && ! $poco ) : ?>
						<p class="muted">Todo el stock está bien.</p>
					<?php else : ?>
						<ul class="stock-list">
							<?php foreach ( $sin_stock as $p ) : ?>
								<li><a href="<?php echo esc_url( get_edit_post_link( $p->get_id() ) ); ?>"><?php echo esc_html( $p->get_name() ); ?></a><span class="st st--cancel">Sin stock</span></li>
							<?php endforeach; ?>
							<?php foreach ( array_slice( $poco, 0, 6 ) as $p ) : ?>
								<li><a href="<?php echo esc_url( get_edit_post_link( $p->get_id() ) ); ?>"><?php echo esc_html( $p->get_name() ); ?></a><span class="st st--prep">Quedan <?php echo (int) $p->get_stock_quantity(); ?></span></li>
							<?php endforeach; ?>
						</ul>
					<?php endif; ?>
				</section>
				<section class="card">
					<div class="card__head"><h3>Más vendidos</h3><span class="muted">30 días</span></div>
					<?php if ( ! $top ) : ?>
						<p class="muted">Todavía no hay ventas confirmadas.</p>
					<?php endif; ?>
					<ol class="top-list">
						<?php foreach ( $top as $nombre => $cant ) : ?>
							<li><div class="top-list__row"><span><?php echo esc_html( $nombre ); ?></span><b><?php echo (int) $cant; ?> u.</b></div>
							<div class="top-list__bar"><span style="width:<?php echo esc_attr( max( 6, $cant / $top_max * 100 ) ); ?>%"></span></div></li>
						<?php endforeach; ?>
					</ol>
				</section>
			</div>
		</div>
	</div>
	<script>
	/* Gráfico de barras con tooltip: el mismo de js/admin.js */
	(() => {
		const series = <?php echo wp_json_encode( $serie ); ?>.map((s) => ({ ...s, d: new Date(s.d + "T12:00:00") }));
		const money = (n) => "$" + Math.round(n).toLocaleString("es-AR");
		const $$ = (sel, el) => [...el.querySelectorAll(sel)];
		function drawChart(el) {
			const W = Math.max(320, Math.round(el.clientWidth || 760)), H = W < 520 ? 200 : 240, pad = { l: 48, r: 8, t: 12, b: 28 };
			const iw = W - pad.l - pad.r, ih = H - pad.t - pad.b;
			const max = Math.max(1, ...series.map((s) => s.total));
			const stepRaw = max / 4; const mag = Math.pow(10, Math.floor(Math.log10(stepRaw)));
			const step = Math.ceil(stepRaw / mag) * mag; const top = step * 4;
			const bw = iw / series.length; const barW = Math.min(36, bw - 8);
			const y = (v) => pad.t + ih - (v / top) * ih;
			const short = (v) => v >= 1000 ? `$${Math.round(v / 1000)}k` : `$${v}`;
			let g = "";
			for (let i = 0; i <= 4; i++) {
				const v = step * i, yy = y(v);
				g += `<line x1="${pad.l}" x2="${W - pad.r}" y1="${yy}" y2="${yy}" class="grid${i === 0 ? " base" : ""}"/><text x="${pad.l - 8}" y="${yy + 4}" class="ax" text-anchor="end">${short(v)}</text>`;
			}
			series.forEach((s, i) => {
				const x = pad.l + bw * i + (bw - barW) / 2; const h = Math.max(0, (s.total / top) * ih);
				const r = Math.min(4, h); const yy = pad.t + ih - h;
				const path = h > 0 ? `M${x},${pad.t + ih} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + barW - r} Q${x + barW},${yy} ${x + barW},${yy + r} V${pad.t + ih} Z` : "";
				g += `<g class="bar${i === series.length - 1 ? " today" : ""}" data-i="${i}"><rect x="${pad.l + bw * i}" y="${pad.t}" width="${bw}" height="${ih}" class="hit"/>${path ? `<path d="${path}"/>` : ""}</g>`;
				if ((series.length - 1 - i) % (W < 520 ? 3 : 2) === 0) g += `<text x="${x + barW / 2}" y="${H - 8}" class="ax" text-anchor="middle">${s.d.getDate()}/${s.d.getMonth() + 1}</text>`;
			});
			el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Ventas diarias de los últimos 14 días">${g}</svg><div class="tip" hidden></div>`;
			const tip = el.querySelector(".tip");
			$$(".bar", el).forEach((b) => {
				const show = () => {
					const s = series[Number(b.dataset.i)];
					$$(".bar", el).forEach((o) => o.classList.toggle("on", o === b));
					tip.innerHTML = `<b>${money(s.total)}</b><span>${s.d.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "short" })}</span><span>${s.n} pedido${s.n === 1 ? "" : "s"}</span>`;
					tip.hidden = false;
					const rb = b.getBoundingClientRect(), re = el.getBoundingClientRect();
					let left = rb.left - re.left + rb.width / 2 - tip.offsetWidth / 2;
					left = Math.max(0, Math.min(left, re.width - tip.offsetWidth));
					tip.style.left = left + "px"; tip.style.top = "0px";
				};
				b.addEventListener("mouseenter", show); b.addEventListener("click", show);
			});
			el.addEventListener("mouseleave", () => { tip.hidden = true; $$(".bar", el).forEach((o) => o.classList.remove("on")); });
		}
		const el = document.getElementById("salesChart");
		drawChart(el);
		let t; window.addEventListener("resize", () => { clearTimeout(t); t = setTimeout(() => drawChart(el), 150); });
	})();
	</script>
	<?php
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


/* ---------- Categorías y Etiquetas (lista ordenable, como en el panel de Sinter) ---------- */

/** Términos de una taxonomía en el orden de la tienda (meta "order"). */
function inna_panel_terminos( $tax ) {
	$lista = inna_terminos_ordenados( $tax );
	return array_values( array_filter( $lista, fn( $t ) => ! in_array( $t->slug, array( 'uncategorized', 'sin-categorizar' ), true ) ) );
}

add_action(
	'admin_post_inna_terminos',
	function () {
		check_admin_referer( 'inna_terminos' );
		$tax  = 'pa_caracteristicas' === ( $_POST['tax'] ?? '' ) ? 'pa_caracteristicas' : 'product_cat';
		$slug = 'pa_caracteristicas' === $tax ? 'inna-etiquetas' : 'inna-categorias';
		$d    = wp_unslash( $_POST );
		$que  = 'pa_caracteristicas' === $tax ? 'Etiqueta' : 'Categoría';
		$lista = inna_panel_terminos( $tax );
		$msg   = 'Cambios guardados.';

		// Nombres y colores
		foreach ( $lista as $t ) {
			$nombre = trim( sanitize_text_field( $d['nombre'][ $t->term_id ] ?? '' ) );
			if ( $nombre && $nombre !== $t->name ) {
				wp_update_term( $t->term_id, $tax, array( 'name' => $nombre ) );
			}
			if ( isset( $d['color'][ $t->term_id ] ) && sanitize_hex_color( $d['color'][ $t->term_id ] ) ) {
				update_term_meta( $t->term_id, 'inna_color', sanitize_hex_color( $d['color'][ $t->term_id ] ) );
			}
		}
		// Acción de un botón: agregar, subir, bajar o eliminar
		$accion = (string) ( $d['accion'] ?? '' );
		$ids    = wp_list_pluck( $lista, 'term_id' );
		if ( 'agregar' === $accion ) {
			$nuevo = trim( sanitize_text_field( $d['nuevo'] ?? '' ) );
			if ( $nuevo ) {
				$r = wp_insert_term( $nuevo, $tax );
				if ( is_wp_error( $r ) ) {
					inna_panel_volver( $slug, 'Ya existe "' . $nuevo . '".' );
				}
				$ids[] = $r['term_id'];
				if ( 'product_cat' === $tax ) {
					update_term_meta( $r['term_id'], 'inna_color', '#c9d58b' );
				}
				$msg = $que . ' "' . $nuevo . '" creada.';
			}
		} elseif ( preg_match( '/^(subir|bajar|borrar):(\d+)$/', $accion, $m ) ) {
			$i = array_search( (int) $m[2], $ids, true );
			if ( false !== $i && 'borrar' === $m[1] ) {
				$t = get_term( (int) $m[2], $tax );
				if ( 'product_cat' === $tax && $t->count > 0 ) {
					inna_panel_volver( $slug, 'Tiene productos: movelos a otra categoría antes de borrarla.' );
				}
				wp_delete_term( $t->term_id, $tax );
				array_splice( $ids, $i, 1 );
				$msg = $que . ' "' . $t->name . '" eliminada.';
			} elseif ( false !== $i ) {
				$j = 'subir' === $m[1] ? $i - 1 : $i + 1;
				if ( isset( $ids[ $j ] ) ) {
					list( $ids[ $i ], $ids[ $j ] ) = array( $ids[ $j ], $ids[ $i ] );
				}
				$msg = 'Orden guardado.';
			}
		}
		foreach ( array_values( $ids ) as $orden => $id ) {
			update_term_meta( $id, 'order', $orden );
		}
		inna_panel_volver( $slug, $msg );
	}
);

function inna_panel_lista_terminos( $tax, $titulo, $texto, $ejemplo ) {
	$lista = inna_panel_terminos( $tax );
	$n     = count( $lista );
	inna_panel_cabecera( $titulo, $texto );
	echo '<form class="inna-card" method="post" action="' . esc_url( admin_url( 'admin-post.php' ) ) . '">';
	wp_nonce_field( 'inna_terminos' );
	echo '<input type="hidden" name="action" value="inna_terminos"><input type="hidden" name="tax" value="' . esc_attr( $tax ) . '">';
	echo '<div class="add-row"><input class="input" name="nuevo" placeholder="' . esc_attr( $ejemplo ) . '" autocomplete="off"><button class="button button-primary inna-btn-ico" name="accion" value="agregar">' . inna_icono( 'plus', 18 ) . ' Agregar</button></div>'; // phpcs:ignore
	if ( ! $lista ) {
		echo '<p class="inna-muted">Todavía no hay ninguna.</p>';
	}
	echo '<ul class="cats">';
	foreach ( $lista as $i => $t ) {
		$cant = (int) $t->count;
		echo '<li>';
		if ( 'product_cat' === $tax ) {
			printf( '<input type="color" class="cats__color" name="color[%d]" value="%s" title="Color del ícono" onchange="this.form.requestSubmit()">', (int) $t->term_id, esc_attr( get_term_meta( $t->term_id, 'inna_color', true ) ?: '#c9d58b' ) );
		} else {
			echo '<span class="tag-dot">' . inna_icono( 'tag', 18 ) . '</span>'; // phpcs:ignore
		}
		printf( '<input class="cats__name input" name="nombre[%d]" value="%s" aria-label="Nombre" onchange="this.form.requestSubmit()">', (int) $t->term_id, esc_attr( html_entity_decode( $t->name ) ) );
		printf( '<span class="cats__count">%d producto%s</span>', $cant, 1 === $cant ? '' : 's' );
		echo '<div class="slides__act">';
		printf( '<button class="icon-btn" name="accion" value="subir:%d" %s aria-label="Subir">%s</button>', (int) $t->term_id, 0 === $i ? 'disabled' : '', inna_icono( 'up', 18 ) ); // phpcs:ignore
		printf( '<button class="icon-btn" name="accion" value="bajar:%d" %s aria-label="Bajar">%s</button>', (int) $t->term_id, $n - 1 === $i ? 'disabled' : '', inna_icono( 'down', 18 ) ); // phpcs:ignore
		$bloq = 'product_cat' === $tax && $cant > 0;
		printf( '<button class="icon-btn icon-btn--danger" name="accion" value="borrar:%d" %s aria-label="Eliminar" onclick="return confirm(\'¿Eliminar &quot;%s&quot;?\')">%s</button>', (int) $t->term_id, $bloq ? 'disabled title="Tiene productos: movelos a otra categoría antes de borrarla"' : '', esc_attr( $t->name ), inna_icono( 'trash', 18 ) ); // phpcs:ignore
		echo '</div></li>';
	}
	echo '</ul></form></div>';
}

function inna_panel_categorias() {
	inna_panel_lista_terminos( 'product_cat', 'Categorías', 'El orden de esta lista es el de la barra de categorías y los menús de la tienda.', 'Nueva categoría (ej: Snacks saludables)' );
}

function inna_panel_etiquetas() {
	inna_panel_lista_terminos( 'pa_caracteristicas', 'Etiquetas', 'Sirven para marcar productos (por ejemplo Sin TACC, Vegano u Orgánico). Se muestran en la ficha del producto y se usan como filtro en el catálogo.', 'Nueva etiqueta (ej: Sin lactosa)' );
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
			inna_guardar_envio( $envio['domicilio'], 'cost', (string) (float) ( $d['costo_envio'] ?? 0 ) );
		}
		if ( $envio['gratis'] ) {
			inna_guardar_envio( $envio['gratis'], 'min_amount', (string) (float) ( $d['envio_gratis'] ?? 0 ) );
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

/**
 * Cambia un campo de un método de envío con el mismo guardado que usa WooCommerce en
 * su pantalla (validación, filtros y hooks incluidos), sin escribir sus opciones a mano.
 */
function inna_guardar_envio( WC_Shipping_Method $metodo, $campo, $valor ) {
	$datos = array();
	foreach ( $metodo->get_instance_form_fields() as $clave => $definicion ) {
		$actual = $metodo->get_option( $clave );
		// Las casillas solo se mandan si están tildadas (igual que un formulario)
		if ( 'checkbox' === ( $definicion['type'] ?? '' ) && 'yes' !== $actual ) {
			continue;
		}
		$datos[ $metodo->get_field_key( $clave ) ] = $actual;
	}
	$datos[ $metodo->get_field_key( $campo ) ] = $valor;
	$metodo->set_post_data( $datos );
	// WooCommerce guarda solo si el pedido dice qué instancia es (como en su pantalla de envíos)
	$antes                  = $_REQUEST['instance_id'] ?? null; // phpcs:ignore WordPress.Security
	$_REQUEST['instance_id'] = $metodo->get_instance_id();
	$metodo->process_admin_options();
	if ( null === $antes ) {
		unset( $_REQUEST['instance_id'] );
	} else {
		$_REQUEST['instance_id'] = $antes;
	}
}

