-- =========================================================================
-- Esquema inicial
-- Inspirado en WooCommerce (tablas de pedidos propias "HPOS", notas de pedido,
-- movimientos de stock, opciones de la tienda), adaptado a nuestra tienda.
-- Los importes son enteros en pesos (sin centavos), como en la tienda.
-- =========================================================================

-- Usuarios del panel (WooCommerce: administrador y "shop manager")
CREATE TABLE users (
  id          serial PRIMARY KEY,
  email       text NOT NULL UNIQUE CHECK (email = lower(email)),
  name        text NOT NULL,
  pass_hash   text NOT NULL,
  role        text NOT NULL DEFAULT 'shop_manager' CHECK (role IN ('admin', 'shop_manager')),
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Sesiones: se guarda solo el hash del token (si alguien lee la base, no puede entrar)
CREATE TABLE sessions (
  token_hash  text PRIMARY KEY,
  user_id     integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf        text NOT NULL,
  expires_at  timestamptz NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  ip          text,
  user_agent  text
);
CREATE INDEX sessions_user_idx ON sessions(user_id);

-- Intentos de ingreso (bloqueo ante fuerza bruta)
CREATE TABLE login_attempts (
  id          serial PRIMARY KEY,
  email       text NOT NULL,
  ip          text,
  ok          boolean NOT NULL,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX login_attempts_email_idx ON login_attempts(email, at);

-- Opciones de la tienda (WooCommerce: wp_options). Ej: 'store' = nombre, colores, envíos...
CREATE TABLE settings (
  key         text PRIMARY KEY,
  value       jsonb NOT NULL,
  updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE categories (
  id          text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]+$'),
  name        text NOT NULL,
  color       text,
  position    integer NOT NULL DEFAULT 0
);

CREATE TABLE tags (
  id          text PRIMARY KEY CHECK (id ~ '^[a-z0-9-]+$'),
  name        text NOT NULL,
  position    integer NOT NULL DEFAULT 0
);

CREATE TABLE products (
  id          serial PRIMARY KEY,
  name        text NOT NULL,
  cat_id      text REFERENCES categories(id) ON UPDATE CASCADE ON DELETE RESTRICT,
  description text NOT NULL DEFAULT '',
  image       text NOT NULL DEFAULT '',
  -- precio de la presentación principal (derivado, se mantiene coherente con las presentaciones)
  price       integer NOT NULL DEFAULT 0 CHECK (price >= 0),
  old_price   integer CHECK (old_price IS NULL OR old_price >= 0),
  -- cobro por kg (fraccionables) y venta suelta
  per_kg      boolean NOT NULL DEFAULT false,
  kg_price    integer CHECK (kg_price IS NULL OR kg_price >= 0),
  kg_old      integer CHECK (kg_old IS NULL OR kg_old >= 0),
  bulk        boolean NOT NULL DEFAULT false,
  bulk_min    integer,
  bulk_step   integer,
  -- stock en unidades de la primera presentación (nunca negativo)
  stock       integer NOT NULL DEFAULT 0 CHECK (stock >= 0),
  featured    boolean NOT NULL DEFAULT false,
  is_new      boolean NOT NULL DEFAULT false,
  paused      boolean NOT NULL DEFAULT false,
  created_at  timestamptz NOT NULL DEFAULT now(),
  updated_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX products_cat_idx ON products(cat_id);

-- Presentaciones (WooCommerce: variaciones)
CREATE TABLE product_variants (
  id          serial PRIMARY KEY,
  product_id  integer NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  position    integer NOT NULL,
  label       text NOT NULL,
  mult        numeric(12,4) NOT NULL DEFAULT 1,
  price       integer CHECK (price IS NULL OR price >= 0),   -- envasados: precio propio
  old_price   integer CHECK (old_price IS NULL OR old_price >= 0),
  UNIQUE (product_id, position)
);

CREATE TABLE product_tags (
  product_id  integer NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  tag_id      text NOT NULL REFERENCES tags(id) ON UPDATE CASCADE ON DELETE CASCADE,
  PRIMARY KEY (product_id, tag_id)
);

-- Movimientos de stock (auditoría: quién, cuánto, por qué)
CREATE TABLE stock_movements (
  id          serial PRIMARY KEY,
  product_id  integer NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  delta       integer NOT NULL,
  reason      text NOT NULL,
  ref         text NOT NULL DEFAULT '',
  stock_after integer NOT NULL,
  user_id     integer REFERENCES users(id) ON DELETE SET NULL,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX stock_movements_product_idx ON stock_movements(product_id, at DESC);

-- Pedidos (WooCommerce HPOS: wc_orders)
CREATE TABLE orders (
  id               text PRIMARY KEY CHECK (id ~ '^S[A-Z0-9]{6,10}$'),
  status           text NOT NULL DEFAULT 'sin_confirmar'
                   CHECK (status IN ('sin_confirmar', 'nuevo', 'preparando', 'listo', 'entregado', 'cancelado')),
  customer_name    text NOT NULL,
  customer_phone   text NOT NULL,
  customer_address text NOT NULL DEFAULT '',
  customer_ref     text NOT NULL DEFAULT '',
  delivery         text NOT NULL CHECK (delivery IN ('envio', 'retiro')),
  pay              text NOT NULL,
  notes            text NOT NULL DEFAULT '',
  subtotal         integer NOT NULL CHECK (subtotal >= 0),
  discount         integer NOT NULL DEFAULT 0 CHECK (discount >= 0),
  shipping         integer NOT NULL DEFAULT 0 CHECK (shipping >= 0),
  total            integer NOT NULL CHECK (total >= 0),
  -- WooCommerce: _order_stock_reduced. Evita descontar dos veces el mismo pedido.
  stock_applied    boolean NOT NULL DEFAULT false,
  paid_method      text CHECK (paid_method IS NULL OR paid_method IN ('Transferencia', 'Efectivo', 'Otro')),
  paid_at          timestamptz,
  internal_note    text NOT NULL DEFAULT '',
  packed           integer[] NOT NULL DEFAULT '{}',
  demo             boolean NOT NULL DEFAULT false,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  -- No se puede entregar sin pago registrado
  CONSTRAINT delivered_needs_payment CHECK (status <> 'entregado' OR paid_method IS NOT NULL)
);
CREATE INDEX orders_status_idx ON orders(status, created_at DESC);
CREATE INDEX orders_created_idx ON orders(created_at DESC);
CREATE INDEX orders_phone_idx ON orders(customer_phone);

-- Ítems del pedido: guardan nombre y precio del momento (si después cambia el producto, el pedido no cambia)
CREATE TABLE order_items (
  id          serial PRIMARY KEY,
  order_id    text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  position    integer NOT NULL,
  product_id  integer REFERENCES products(id) ON DELETE SET NULL,
  name        text NOT NULL,
  variant     text NOT NULL,
  qty         integer NOT NULL CHECK (qty > 0),
  grams       integer CHECK (grams IS NULL OR grams > 0),
  unit        integer NOT NULL CHECK (unit >= 0),
  UNIQUE (order_id, position)
);

-- Historial de estados (WooCommerce: notas del pedido)
CREATE TABLE order_history (
  id          serial PRIMARY KEY,
  order_id    text NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  status      text NOT NULL,
  auto        boolean NOT NULL DEFAULT false,
  user_id     integer REFERENCES users(id) ON DELETE SET NULL,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX order_history_order_idx ON order_history(order_id, at);

CREATE TABLE reviews (
  id          serial PRIMARY KEY,
  position    integer NOT NULL DEFAULT 0,
  name        text NOT NULL,
  source      text NOT NULL DEFAULT 'google',
  stars       integer NOT NULL DEFAULT 5 CHECK (stars BETWEEN 1 AND 5),
  title       text NOT NULL DEFAULT '',
  text        text NOT NULL,
  hidden      boolean NOT NULL DEFAULT false
);

-- Historial de aumentos masivos (para poder deshacer)
CREATE TABLE price_history (
  id          text PRIMARY KEY,
  data        jsonb NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

-- Datos propios de cada cliente (nota interna). Se identifica por teléfono.
CREATE TABLE customer_meta (
  key         text PRIMARY KEY,
  note        text NOT NULL DEFAULT '',
  updated_at  timestamptz NOT NULL DEFAULT now()
);

-- Registro de acciones del panel (quién hizo qué)
CREATE TABLE audit_log (
  id          serial PRIMARY KEY,
  user_id     integer REFERENCES users(id) ON DELETE SET NULL,
  action      text NOT NULL,
  ref         text NOT NULL DEFAULT '',
  data        jsonb,
  ip          text,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX audit_log_at_idx ON audit_log(at DESC);
