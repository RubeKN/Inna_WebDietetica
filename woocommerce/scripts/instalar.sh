#!/bin/sh
# Instala y configura la tienda plantilla desde cero. Se puede correr varias veces.
# Uso (desde la carpeta woocommerce/):  ./scripts/instalar.sh
#
# Si se corre desde la compu (no desde el contenedor), se llama a sí mismo dentro
# del contenedor de WP-CLI, que tiene acceso a WordPress y a la base de datos.
set -eu

if [ ! -f /.dockerenv ] || ! command -v wp >/dev/null 2>&1; then
  cd "$(dirname "$0")/.."
  docker compose up -d --wait
  exec docker compose run --rm --entrypoint sh cli /scripts/instalar.sh
fi

paso() { printf '\n==> %s\n' "$1"; }

paso "Esperando a WordPress"
i=0
until [ -f /var/www/html/wp-config.php ] && wp db check >/dev/null 2>&1; do
  i=$((i + 1)); [ "$i" -gt 60 ] && { echo "WordPress no respondió"; exit 1; }
  sleep 2
done

paso "Instalando WordPress"
if ! wp core is-installed 2>/dev/null; then
  wp core install --url="$WP_URL" --title="Sinter Natural" \
    --admin_user="$WP_ADMIN_USER" --admin_password="$WP_ADMIN_PASSWORD" \
    --admin_email="$WP_ADMIN_EMAIL" --skip-email
fi
wp language core is-installed es_AR || wp language core install es_AR || echo "Aviso: no se pudo bajar el idioma es_AR"
wp site switch-language es_AR 2>/dev/null || true
wp option update timezone_string "America/Argentina/Buenos_Aires"
wp option update users_can_register 0
wp option update default_comment_status closed
wp rewrite structure '/%postname%/' --hard
wp plugin delete hello akismet 2>/dev/null || true

paso "Instalando tema y plugins (regla de oro: menos de 8 plugins)"
wp theme is-installed kadence || wp theme install kadence
wp theme activate inna-tema
# WC_VERSION (en .env) fija la versión probada; vacío = la última
wp plugin is-installed woocommerce || wp plugin install woocommerce ${WC_VERSION:+--version="$WC_VERSION"}
wp plugin activate woocommerce
wp language plugin install woocommerce es_AR || true
wp theme delete twentytwentythree twentytwentyfour 2>/dev/null || true

paso "Configurando WooCommerce"
wp eval-file /scripts/configurar_woocommerce.php

paso "Cargando el catálogo de Sinter"
wp eval-file /scripts/cargar_catalogo.php /datos/sinter.json

wp cache flush >/dev/null
paso "Listo. Tienda: $WP_URL  ·  Panel: $WP_URL/wp-admin  (usuario: $WP_ADMIN_USER)"
