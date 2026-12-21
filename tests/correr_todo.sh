#!/usr/bin/env bash
# Corre todas las pruebas del molde. Requiere PostgreSQL local (PGHOST/PGPORT/PGUSER),
# Node 22+ y, para la regresión de la demo, Python con playwright + Chrome.
#   PGHOST=... PGPORT=... PGUSER=postgres tests/correr_todo.sh [--chrome /ruta/a/chrome]
set -euo pipefail
cd "$(dirname "$0")/.."
echo "### SQL: migraciones, seed y fases";           supabase/tests/run_local.sh
echo "### Adaptador Supabase (js/db.js)";            node tests/adaptador_supabase.mjs
echo "### Firma de Mercado Pago";                    node --experimental-strip-types --no-warnings tests/firma_mp.test.mjs
echo "### Regresión de la demo en el navegador"
python3 -m http.server 8000 >/dev/null 2>&1 & SRV=$!
trap 'kill $SRV' EXIT
sleep 1
python3 tests/regresion_demo.py "$@"
