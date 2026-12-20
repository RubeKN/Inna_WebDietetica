// =============================================================================
// generar_seed.mjs
// Genera supabase/seed.sql a partir del catálogo de la demo (js/data.js).
//
// Uso:  node supabase/tools/generar_seed.mjs > supabase/seed.sql
//
// Carga js/data.js y js/db.js tal cual (con un window falso) para usar las
// mismas reglas de precios que la tienda (window.Bulk) y el mismo mapeo
// demo -> Núcleo que usa el adaptador Supabase (window.NucleoMap, si existe).
// Así el seed y el adaptador no pueden divergir.
// =============================================================================

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import vm from "node:vm";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

// Comercio piloto: id fijo para que js/config.js lo pueda referenciar.
const COMERCIO_ID = process.env.COMERCIO_ID || "11111111-1111-4111-8111-111111111111";

function cargarDemo() {
  const mem = new Map();
  const window = {
    addEventListener() {},
    location: { reload() {} },
    localStorage: {
      getItem: (k) => (mem.has(k) ? mem.get(k) : null),
      setItem: (k, v) => mem.set(k, String(v)),
      removeItem: (k) => mem.delete(k)
    },
    sessionStorage: { getItem: () => null, setItem() {} }
  };
  window.window = window;
  const ctx = vm.createContext({ window, localStorage: window.localStorage, sessionStorage: window.sessionStorage, document: {}, console, setTimeout, Promise, JSON, Math, Date, Map, Number, String, Object, Array });
  for (const f of ["js/data.js", "js/db.js"]) {
    vm.runInContext(readFileSync(join(root, f), "utf8"), ctx, { filename: f });
  }
  return window;
}

const w = cargarDemo();
const { Bulk } = w;

// Mapeo demo -> Núcleo. Si js/db.js ya trae NucleoMap (Fase 2), se usa ese.
const mapear = w.NucleoMap ? (p) => w.NucleoMap.productoANucleo(p) : (p) => productoANucleoLocal(p);

function productoANucleoLocal(p) {
  const vs = p.variants && p.variants.length ? p.variants : [{ label: "Unidad", mult: 1 }];
  const enGramos = vs.every((v) => Bulk.grams(v.label));
  const suelto = !!p.bulk && enGramos && Bulk.kgPrice(p) > 0;
  const variantes = vs.map((v, i) => ({
    clave: "p" + i,
    nombre: v.label,
    orden: i,
    precio_venta: Number(Bulk.unit(p, i)) || 0,
    precio_anterior: Number(Bulk.unit(p, i, true)) || null,
    factor_stock: enGramos ? Bulk.grams(v.label) : Math.max(1, Math.round(v.mult || 1)),
    es_suelto: false,
    activo: true,
    stock_de: i === 0 ? null : "p0"
  }));
  if (suelto) {
    const kgOld = Bulk.price(p, 1000, true);
    variantes.push({
      clave: "suelto",
      nombre: "Suelto",
      orden: variantes.length,
      precio_venta: Math.round(Bulk.kgPrice(p) * 100 / 1000) / 100,
      precio_anterior: kgOld ? Math.round(kgOld * 100 / 1000) / 100 : null,
      factor_stock: 1,
      es_suelto: true,
      activo: true,
      stock_de: "p0"
    });
  }
  const { id, name, desc, cat, image, stock, paused, ...ui } = p;
  return {
    numero: id,
    nombre: name,
    descripcion: desc || null,
    categoria: cat || null,
    imagen_url: image || null,
    venta_fraccionable: suelto,
    unidad_stock: enGramos ? "g" : "unidad",
    activo: !paused,
    atributos: { ui },
    variantes,
    stock_inicial: (Number(stock) || 0) * variantes[0].factor_stock
  };
}

// ---------------------------------------------------------------------------

const lit = (v) => {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number") return Number.isFinite(v) ? String(v) : "NULL";
  if (typeof v === "boolean") return v ? "true" : "false";
  return "'" + String(v).replace(/'/g, "''") + "'";
};
const json = (v) => lit(JSON.stringify(v)) + "::jsonb";

const catalogo = await w.DB.loadCatalog();
const tienda = { ...w.DB.storeDefaults, ...catalogo.STORE };

const configuracion = {
  tienda,
  categorias: catalogo.CATEGORIES,
  etiquetas: catalogo.TAGS,
  resenas: catalogo.REVIEWS,
  historial_precios: [],
  clientes_notas: {},
  reservar_stock_whatsapp: true
};

const out = [];
const p = (s = "") => out.push(s);

p("-- =============================================================================");
p("-- seed.sql  (Fase 1)  GENERADO: no editar a mano.");
p("-- Regenerar con:  node supabase/tools/generar_seed.mjs > supabase/seed.sql");
p("--");
p("-- Comercio piloto (dietética de ejemplo) con el catálogo de js/data.js mapeado");
p("-- al Núcleo: productos + variantes, precio y stock en las variantes.");
p("-- Correr DESPUÉS de las migraciones 0001 y 0002, con un usuario con permisos de");
p("-- dueño de la base (SQL Editor de Supabase o psql con la conexión directa).");
p("--");
p("-- El stock inicial entra por el ledger (movimientos_stock, tipo entrada), igual");
p("-- que cualquier reposición: nunca con UPDATE directo de stock_actual.");
p("-- Si el comercio ya existe, el seed no hace nada (se puede correr dos veces).");
p("-- =============================================================================");
p();
p("DO $seed$");
p("DECLARE");
p(`  v_comercio uuid := '${COMERCIO_ID}';`);
p("  v_producto uuid;");
p("  v_pool uuid;");
p("  v_var uuid;");
p("BEGIN");
p("  IF EXISTS (SELECT 1 FROM comercios WHERE id = v_comercio) THEN");
p("    RAISE NOTICE 'seed: el comercio % ya existe, no se hace nada', v_comercio;");
p("    RETURN;");
p("  END IF;");
p();
p("  INSERT INTO comercios (id, razon_social, condicion_iva, modulos_activos, configuracion)");
p("  VALUES (");
p("    v_comercio,");
p(`    ${lit(tienda.name || "Comercio piloto")},`);
p("    'monotributo',");
p(`    ${json({ ventas_mostrador: false, checkout_whatsapp: true, pagos_online: false, facturacion_arca: false })},`);
p(`    ${json(configuracion)}`);
p("  );");

for (const prod of catalogo.PRODUCTS) {
  const n = mapear(prod);
  p();
  p(`  -- ${n.numero}. ${n.nombre}`);
  p("  INSERT INTO productos (comercio_id, numero, nombre, descripcion, categoria, imagen_url, venta_fraccionable, unidad_stock, activo, atributos)");
  p(`  VALUES (v_comercio, ${n.numero}, ${lit(n.nombre)}, ${lit(n.descripcion)}, ${lit(n.categoria)}, ${lit(n.imagen_url)}, ${lit(n.venta_fraccionable)}, ${lit(n.unidad_stock)}, ${lit(n.activo)}, ${json(n.atributos)})`);
  p("  RETURNING id INTO v_producto;");
  n.variantes.forEach((v, i) => {
    const deps = v.stock_de ? "v_pool" : "NULL";
    p("  INSERT INTO variantes (comercio_id, producto_id, nombre, precio_venta, precio_anterior, alicuota_iva, factor_stock, es_suelto, orden, activo, stock_de)");
    p(`  VALUES (v_comercio, v_producto, ${lit(v.nombre)}, ${lit(v.precio_venta)}, ${lit(v.precio_anterior)}, 21, ${lit(v.factor_stock)}, ${lit(v.es_suelto)}, ${v.orden}, ${lit(v.activo)}, ${deps})`);
    p(`  RETURNING id INTO ${i === 0 ? "v_pool" : "v_var"};`);
  });
  if (n.stock_inicial > 0) {
    p(`  PERFORM nucleo_aplicar_movimiento(v_comercio, v_pool, 'entrada', ${n.stock_inicial}, 'reposicion', NULL, 'Stock inicial (seed)');`);
  }
}

p();
p("  -- El próximo producto creado desde el panel sigue la numeración.");
p("  PERFORM setval('productos_numero_seq', GREATEST((SELECT max(numero) FROM productos), 1));");
p();
p("  RAISE NOTICE 'seed: comercio % creado con % productos', v_comercio, (SELECT count(*) FROM productos WHERE comercio_id = v_comercio);");
p("END");
p("$seed$;");
p();
p("-- Paso siguiente (manual, una sola vez): crear el usuario dueño en");
p("-- Authentication > Users y vincularlo al comercio:");
p(`--   SELECT vincular_usuario_comercio('tu-email@ejemplo.com', '${COMERCIO_ID}', 'dueno');`);

process.stdout.write(out.join("\n") + "\n");
