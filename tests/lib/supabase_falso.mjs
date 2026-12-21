// =============================================================================
// Cliente Supabase FALSO para probar js/db.js contra un PostgreSQL local.
//
// Implementa solo lo que usa el adaptador (from/select/eq/order/limit/
// maybeSingle, rpc, auth, storage, channel) y lo traduce a SQL que corre con
// psql como "anon" o "authenticated", con los claims del JWT igual que
// Supabase. Así se prueban de verdad las RPC, RLS y permisos de las
// migraciones. No prueba la capa HTTP de PostgREST ni Realtime real.
// =============================================================================
import { execFileSync } from "node:child_process";

const lit = (v) => {
  if (v === null || v === undefined) return "NULL";
  if (typeof v === "number" || typeof v === "boolean") return String(v);
  if (typeof v === "object") return "'" + JSON.stringify(v).replace(/'/g, "''") + "'";
  return "'" + String(v).replace(/'/g, "''") + "'";
};
const ident = (s) => {
  if (!/^[a-z_][a-z0-9_]*$/.test(s)) throw new Error("identificador inválido: " + s);
  return s;
};

// Relaciones que usa el adaptador (lo que PostgREST deduce de las FK).
const REL = {
  "productos>variantes": { muchos: true, on: (p, c) => `${c}.producto_id = ${p}.id` },
  "ventas>clientes": { muchos: false, on: (p, c) => `${c}.id = ${p}.cliente_id` },
  "ventas>detalle_venta": { muchos: true, on: (p, c) => `${c}.venta_id = ${p}.id` },
  "detalle_venta>variantes": { muchos: false, on: (p, c) => `${c}.id = ${p}.variante_id` },
  "variantes>productos": { muchos: false, on: (p, c) => `${c}.id = ${p}.producto_id` },
  "pedidos_whatsapp>clientes": { muchos: false, on: (p, c) => `${c}.id = ${p}.cliente_id` }
};

// Parsea "a,b,alias:tabla(c,d,otra(e))" en un árbol simple.
function parseSelect(s) {
  let i = 0;
  function lista() {
    const out = [];
    while (i < s.length && s[i] !== ")") {
      let tok = "";
      while (i < s.length && !",()".includes(s[i])) tok += s[i++];
      tok = tok.trim();
      if (s[i] === "(") {
        i++;
        const hijos = lista();
        i++; // ")"
        const [alias, tabla] = tok.includes(":") ? tok.split(":") : [tok, tok];
        out.push({ alias: alias.trim(), tabla: tabla.trim(), hijos });
      } else if (tok) out.push({ col: tok });
      if (s[i] === ",") i++;
    }
    return out;
  }
  return lista();
}

let n = 0;
function selectSQL(tabla, nodos, alias) {
  const campos = nodos.map((x) => {
    if (x.col === "*") return `to_jsonb(${alias})`;
    if (x.col) return `jsonb_build_object(${lit(x.col)}, ${alias}.${ident(x.col)})`;
    const rel = REL[`${tabla}>${x.tabla}`];
    if (!rel) throw new Error(`relación no soportada en el falso: ${tabla}>${x.tabla}`);
    const a = "t" + (++n);
    const sub = selectSQL(x.tabla, x.hijos, a);
    const q = rel.muchos
      ? `(SELECT COALESCE(jsonb_agg(${sub}), '[]'::jsonb) FROM ${ident(x.tabla)} ${a} WHERE ${rel.on(alias, a)})`
      : `(SELECT ${sub} FROM ${ident(x.tabla)} ${a} WHERE ${rel.on(alias, a)})`;
    return `jsonb_build_object(${lit(x.alias)}, ${q})`;
  });
  return campos.length ? campos.join(" || ") : "'{}'::jsonb";
}

export function crearClienteFalso({ db, usuarios, psqlEnv = process.env }) {
  let session = null;
  const subidos = [];
  const canales = [];

  function correr(sql, crudo = false) {
    const claims = session
      ? { sub: session.user.id, role: "authenticated", email: session.user.email, user_metadata: session.user.user_metadata || {} }
      : { role: "anon" };
    const rol = session ? "authenticated" : "anon";
    try {
      const out = execFileSync("psql", ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-d", db,
        "-c", `BEGIN; SET LOCAL ROLE ${rol}; SELECT set_config('request.jwt.claims', ${lit(JSON.stringify(claims))}, true) IS NULL;`,
        "-c", crudo ? sql : `SELECT '@@' || COALESCE((${sql})::text, 'null');`,
        "-c", "COMMIT;"], { env: psqlEnv, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
      const line = out.split("\n").find((l) => l.startsWith("@@"));
      return { data: JSON.parse(line.slice(2)), error: null };
    } catch (e) {
      const msg = String(e.stderr || e.message).split("\n").find((l) => l.includes("ERROR:")) || String(e.stderr || e.message);
      return { data: null, error: { message: msg.replace(/^.*ERROR:\s*/, "") } };
    }
  }

  function from(tabla) {
    const st = { sel: "*", filtros: [], orden: null, limite: null, uno: false };
    const api = {
      select(s) { st.sel = s; return api; },
      eq(c, v) { st.filtros.push(`${ident(c)} = ${lit(v)}`); return api; },
      in(c, vs) { st.filtros.push(`${ident(c)}::text = ANY (ARRAY[${vs.map(lit).join(",") || "NULL"}]::text[])`); return api; },
      order(c, o = {}) { st.orden = `${ident(c)} ${o.ascending === false ? "DESC" : "ASC"}`; return api; },
      limit(k) { st.limite = k; return api; },
      maybeSingle() { st.uno = true; return api; },
      then(res, rej) {
        const nodos = parseSelect(st.sel.replace(/\s+/g, ""));
        const obj = selectSQL(tabla, nodos, "r");
        const where = st.filtros.length ? "WHERE " + st.filtros.join(" AND ") : "";
        const inner = `SELECT r.* FROM ${ident(tabla)} r ${where} ${st.orden ? "ORDER BY " + st.orden : ""} ${st.limite ? "LIMIT " + st.limite : ""}`;
        const sql = st.uno
          ? `(SELECT ${obj} FROM (${inner}) r LIMIT 1)`
          : `(SELECT COALESCE(jsonb_agg(${obj}${st.orden ? " ORDER BY r." + st.orden : ""}), '[]'::jsonb) FROM (${inner}) r)`;
        return Promise.resolve(correr(sql)).then(res, rej);
      }
    };
    return api;
  }

  return {
    _subidos: subidos,
    _canales: canales,
    _sql: correr,
    from,
    rpc(nombre, args = {}) {
      const params = Object.entries(args).map(([k, v]) => `${ident(k)} => ${lit(v)}`).join(", ");
      return Promise.resolve(correr(`to_jsonb(${ident(nombre)}(${params}))`));
    },
    auth: {
      async getSession() { return { data: { session } }; },
      async signInWithPassword({ email, password }) {
        const u = usuarios[String(email).toLowerCase()];
        if (!u || u.pass !== password) return { data: null, error: { message: "Invalid login credentials" } };
        session = { access_token: "falso", user: { id: u.id, email, user_metadata: { name: u.name } } };
        return { data: { session }, error: null };
      },
      async signOut() { session = null; return { error: null }; }
    },
    storage: {
      from(bucket) {
        return {
          async upload(path, blob, opts) {
            const r = correr(`INSERT INTO storage.objects (bucket_id, name, metadata) VALUES (${lit(bucket)}, ${lit(path)}, ${lit({ mimetype: opts && opts.contentType })}) RETURNING '@@' || to_jsonb(name)::text`, true);
            if (!r.error) subidos.push({ bucket, path, size: blob.size, type: opts && opts.contentType });
            return r.error ? { data: null, error: r.error } : { data: { path }, error: null };
          },
          getPublicUrl(path) { return { data: { publicUrl: `http://supabase.falso/storage/v1/object/public/${bucket}/${path}` } }; }
        };
      }
    },
    channel(nombre) {
      const c = { nombre, binds: [], on(tipo, filtro, cb) { this.binds.push({ tipo, filtro, cb }); return this; }, subscribe() { this.ok = true; return this; } };
      canales.push(c);
      return c;
    },
    removeChannel(c) { const i = canales.indexOf(c); if (i >= 0) canales.splice(i, 1); }
  };
}
