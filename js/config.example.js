/* =========================================================================
   Configuración de la capa de datos (js/db.js)
   -------------------------------------------------------------------------
   Copiá este archivo como js/config.js y completalo.

   mode: "demo"      Todo en el navegador (localStorage). No llama a ningún
                     servidor. Es el valor por defecto del molde.
   mode: "supabase"  Catálogo, pedidos, stock y login reales en Supabase.
                     Si falta la URL, la clave o el comercio, se vuelve solo
                     a "demo" (con un aviso en la consola).

   SEGURIDAD: acá va SOLO la clave pública "anon" (o "publishable").
   NUNCA la "service_role" (ni "sb_secret_..."): esa clave saltea RLS y da
   acceso total a la base. Si se carga por error, js/db.js la rechaza y
   vuelve a modo demo.
   Dónde están: Supabase > Project Settings > API.
   ========================================================================= */
window.INNA_CONFIG = {
  mode: "supabase",

  // Project URL, ej: "https://abcdefghijklmno.supabase.co"
  supabaseUrl: "https://TU-PROYECTO.supabase.co",

  // anon public key (empieza con "eyJ...") o publishable key ("sb_publishable_...")
  supabaseAnonKey: "PEGAR-ACA-LA-ANON-KEY",

  // Comercio que muestra esta tienda. El seed piloto usa este id.
  comercioId: "11111111-1111-4111-8111-111111111111",

  // Bucket de Storage para fotos (lo crea la migración 0002)
  storageBucket: "catalogo",

  // Librería supabase-js (se carga sola, solo en modo "supabase")
  supabaseJsUrl: "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.min.js"
};
