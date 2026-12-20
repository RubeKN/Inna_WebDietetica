#!/usr/bin/env bash
# Prueba las migraciones, el seed y las reglas del Núcleo en un PostgreSQL local
# (no en Supabase). Crea una base nueva, aplica el stub de Supabase, todas las
# migraciones en orden, el seed y las pruebas de supabase/tests/0[1-9]_*.sql.
#
# Uso:  PGHOST=... PGPORT=... PGUSER=postgres supabase/tests/run_local.sh
set -euo pipefail
cd "$(dirname "$0")/../.."

DB="${TEST_DB:-inna_test}"
dropdb --if-exists "$DB" >/dev/null
createdb "$DB"

# Corre un archivo; corta en el primer error. Oculta los NOTICE de psql.
run() { psql -X -q -v ON_ERROR_STOP=1 -d "$DB" -f "$1" 2> >(grep -v -E "NOTICE|wal_level|HINT:  Set wal_level" >&2); }

echo "== stub de Supabase"; run supabase/tests/00_supabase_stub.sql
for m in supabase/migrations/*.sql; do echo "== $m"; run "$m"; done
echo "== seed"; run supabase/seed.sql
for t in supabase/tests/0[1-9]_*.sql; do echo "== $t"; run "$t"; done
echo "OK: migraciones, seed y pruebas"
