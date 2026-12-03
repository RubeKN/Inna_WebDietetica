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
