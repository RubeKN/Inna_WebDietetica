# Mejoras posibles para el backend de las tiendas

Estado al 8 de diciembre de 2026. Analizado sobre el código de `dev` (backend Node 22 + Fastify 5 + PostgreSQL 16,
una instalación por tienda en la VM, publicada con Cloudflare Tunnel).

Cada mejora tiene: **el problema** (por qué hace falta), **las opciones** que evalué y **la decisión**, con el motivo.
Al final hay un orden recomendado.

**Esfuerzo:** S = unas horas · M = uno o dos días · L = una semana o más.

---

## Resumen

| # | Mejora | Prioridad | Esfuerzo | Estado |
|---|---|---|---|---|
| 1 | Backups automáticos fuera de la VM (base + fotos) | 🔴 Alta | S | `make backup` ya guarda las fotos · falta automatizar y sacar afuera |
| 2 | Backup automático antes de cada actualización | 🔴 Alta | S | Pendiente |
| 3 | Protección extra del panel (`/admin`) | 🔴 Alta | S | Pendiente (configuración en Cloudflare) |
| 4 | Bloqueo de login que no deje afuera al dueño | 🟡 Media | S | Pendiente |
| 5 | Cambiar la contraseña desde el panel | 🟡 Media | M | Pendiente |
| 6 | Defensa contra pedidos falsos (bots) | 🟡 Media | M | Pendiente |
| 7 | Aviso de pedido nuevo al celular del dueño | 🟡 Media | M | Pendiente |
| 8 | Fotos livianas (achicar al subir) | 🟡 Media | M | Pendiente |
| 9 | Límite de logs y de memoria por tienda | 🟡 Media | S | Pendiente |
| 10 | Monitoreo: aviso si una tienda se cae | 🟡 Media | S | Pendiente |
| 11 | Pruebas automáticas + regla en `prod` | 🟢 Hecho en parte | S | Workflow hecho · falta activar Actions y la regla |
| 12 | Actualizar todas las tiendas con un comando (y volver atrás si falla) | 🟢 Baja | M | Pendiente |
| 13 | Actualizaciones de dependencias automáticas | 🟢 Baja | S | Pendiente |
| 14 | ¿Un backend por tienda o uno para todas? | 🔵 Decisión a futuro | L | Por ahora uno por tienda |
| 15 | Pagos online (Mercado Pago) | 🔵 Producto | L | Pendiente |
| 16 | Datos personales: privacidad y retención | 🟡 Media | S | Pendiente |

---

## 1. Backups automáticos fuera de la VM

**Problema.** Todo vive en un disco, en una VM, en una casa. Un disco roto, un `docker compose down -v` por error o un
ransomware se llevan los pedidos, productos y clientes de todas las tiendas. Hoy `make backup` ya guarda la base y las fotos,
pero hay que correrlo a mano y el archivo queda en la misma VM.

**Opciones.**

| Opción | A favor | En contra |
|---|---|---|
| **A. `pg_dump` diario + `rclone` cifrado a Google Drive** | Gratis, simple, ya planificado, cifrado del lado nuestro | Depende de una cuenta de Google; restaurar es manual |
| B. `restic` / `borg` a Backblaze B2 o S3 | Deduplicación, versiones, muy robusto | Otra cuenta y otra herramienta para aprender; centavos de costo |
| C. Backup de la VM entera desde Proxmox (`vzdump`) a un disco externo | Restaura todo de una (sistema incluido) | Queda en la misma casa; archivos grandes |
| D. Base de datos administrada (Neon, Supabase, RDS) | Backups y PITR incluidos | Costo mensual, latencia desde la casa, cambia la arquitectura |

**Decisión: A ahora, C como complemento semanal.** A cubre lo que importa (los datos de las tiendas) con cero costo, y con la
pasada de cifrado de rclone Google nunca ve los datos de clientes. C suma una copia de la VM completa para reconstruir el servidor
rápido, pero no reemplaza a A porque queda en el mismo lugar físico. B es mejor técnicamente, pero hoy no se justifica otra cuenta
ni otra herramienta. D cambia la arquitectura para resolver algo que A resuelve gratis.

**Lo que importa además:** una prueba de restauración por mes (levantar una tienda de prueba con el último backup).
Un backup que nunca se restauró no es un backup.

---

## 2. Backup automático antes de cada actualización

**Problema.** `make update` baja código nuevo y corre las migraciones de la base al prender. Si una migración sale mal,
no hay vuelta atrás salvo el último backup, que puede ser de ayer.

**Opciones.** (A) que `make update` haga `make backup` antes de bajar el código; (B) migraciones con "deshacer" (`down`);
(C) confiar en el backup diario.

**Decisión: A.** Es una línea en el Makefile y deja un punto de restauración justo antes del cambio. B suena bien, pero las
migraciones "down" casi nunca se prueban y suelen fallar justo cuando se necesitan; además, si la migración borró datos,
no los recupera. C pierde los pedidos del día.

---

## 3. Protección extra del panel

**Problema.** El panel se protege solo con email y contraseña. Si el dueño usa una clave débil o repetida, alguien puede
cambiar precios o el WhatsApp adonde llegan los pedidos.

**Opciones.**

| Opción | A favor | En contra |
|---|---|---|
| **A. Cloudflare Access** delante de `/admin`, `/api/admin/*` y `/api/auth/*` (código por mail) | Cero código; gratis hasta 50 usuarios; frena a los bots antes de llegar al servidor | Depende de Cloudflare; el dueño necesita su mail a mano |
| B. 2FA propio en el panel (TOTP con app de códigos) | Independiente de Cloudflare; es lo estándar | Hay que programarlo y darle soporte al dueño (perder el celular, recuperar acceso) |
| C. Permitir el panel solo desde ciertas IP | Muy fuerte | Los dueños entran desde el celular con IP cambiante: impracticable |

**Decisión: A ahora; B cuando haya muchas tiendas.** A da el 90% de la protección hoy mismo, sin tocar código. Además
protege también la API del panel, no solo la página. Con más de 50 usuarios, o si se quiere dejar Cloudflare, se suma B.

---

## 4. Bloqueo de login que no deje afuera al dueño

**Problema.** Hoy, 5 intentos fallidos en 15 minutos **para un email** lo bloquean (`backend/src/auth.js`). Protege contra
adivinar la clave, pero cualquiera que sepa el email del dueño puede dejarlo sin entrar a su panel equivocándose 5 veces.

**Opciones.** (A) contar los intentos por email **e IP**, con un tope más alto solo por email; (B) demora creciente
(1 s, 2 s, 4 s…) en vez de bloqueo; (C) captcha después de 3 fallos.

**Decisión: A + B.** Con A, un atacante desde su IP se bloquea a sí mismo y el dueño desde la suya sigue entrando. El tope
por email, más alto (por ejemplo 50 por hora), frena un ataque desde muchas IP. La demora de B vuelve inútil la fuerza bruta
sin bloquear a nadie. C agrega fricción y una dependencia externa para un caso que A y B ya cubren (y Access, del punto 3,
frena antes).

---

## 5. Cambiar la contraseña desde el panel

**Problema.** Hoy la clave solo se cambia desde la terminal del servidor (`make admin`). Si un dueño sospecha que alguien la
sabe, depende de nosotros. Además, al cambiarla, las sesiones abiertas siguen válidas hasta 7 días.

**Opciones.** (A) pantalla "Cambiar contraseña" en el panel (pide la actual) que además cierra las demás sesiones;
(B) "Olvidé mi contraseña" con link por mail; (C) seguir por terminal.

**Decisión: A ahora, B cuando exista envío de mails (punto 7).** A es chico: un endpoint, que ya tiene sesiones, CSRF y
hash con scrypt. B necesita un proveedor de mail y un flujo de tokens de un solo uso. Bien hecho es más trabajo, y mal hecho
es la puerta de entrada más común para robar cuentas.

---

## 6. Defensa contra pedidos falsos

**Problema.** `POST /api/orders` acepta 10 pedidos cada 10 minutos por IP. Un bot con muchas IP puede llenar el panel de
pedidos falsos. El stock no se bloquea, porque los pedidos sin confirmar no lo reservan y se cancelan solos, pero el dueño
pierde tiempo y los pedidos reales se mezclan.

**Opciones.**

| Opción | A favor | En contra |
|---|---|---|
| **A. Cloudflare Turnstile** (captcha invisible) en el checkout, verificado en el servidor | Gratis, invisible para la gente, frena bots en serio | Hay que programarlo (front + back) y guardar una clave secreta |
| **B. Campo trampa (honeypot)** oculto en el formulario | Trivial, cero fricción | Solo frena bots tontos |
| **C. Regla de Cloudflare** (límite por IP en `/api/orders`) | Configuración, sin código; frena antes del servidor | Con el plan gratis la regla es básica |
| D. Pedir código por SMS | Muy efectivo | Cuesta por mensaje y agrega fricción a clientes reales |

**Decisión: C ya (es configuración), después A + B juntos.** C sale gratis hoy. A es la barrera real contra bots y B
complementa sin costo. D tiene un costo y una fricción que una dietética no necesita: el WhatsApp con código que ya existe
cumple ese rol.

---

## 7. Aviso de pedido nuevo al celular del dueño

**Problema.** El dueño se entera de un pedido si tiene el panel abierto o si el cliente le escribe. Un pedido que nadie ve es
una venta perdida.

**Opciones.**

| Opción | A favor | En contra |
|---|---|---|
| **A. Bot de Telegram** | Gratis, instantáneo, una llamada HTTP desde el servidor; el dueño solo escribe "/start" al bot | El dueño tiene que usar Telegram |
| B. Mail (Resend, Brevo, SMTP) | Todos tienen mail | Llega tarde o a spam; hay que configurar el dominio (SPF/DKIM) |
| C. WhatsApp Business API | Es donde ya está el dueño | Aprobación de Meta, costo por mensaje, plantillas aprobadas: mucho para el MVP |
| D. Notificaciones push del navegador (PWA) | Sin terceros | Poco confiable en iPhone; el dueño tiene que "instalar" el panel |

**Decisión: A primero, B después.** A es lo más rápido y confiable para el costo. B suma un segundo canal y habilita
"olvidé mi contraseña" (punto 5). C se reevalúa cuando haya facturación que lo justifique. El envío va en segundo plano
(como `expireUnconfirmed`), para que un Telegram caído nunca frene un pedido.

---

## 8. Fotos livianas

**Problema.** Las fotos se guardan como llegan, hasta 3 MB cada una (`backend/src/uploads.js`). Una foto de celular de 3 MB
en la grilla vuelve lenta la tienda con datos móviles, y eso se traduce en ventas perdidas.

**Opciones.**

| Opción | A favor | En contra |
|---|---|---|
| **A. Achicar en el navegador del panel antes de subir** (canvas → WEBP, máx. 1600 px) | Cero dependencias en el servidor; sube más rápido | Depende del navegador del dueño (todos los modernos lo hacen bien) |
| B. `sharp` en el servidor | Control total; genera varios tamaños | Dependencia nativa pesada (más imagen de Docker, más superficie de ataque) |
| C. Cloudflare Images / Polish | Automático | Pago (Polish requiere plan Pro) |

**Decisión: A, y bajar el límite del servidor a 1 MB.** El proyecto apuesta por pocas dependencias (hoy 0 vulnerabilidades)
y A logra el 95% del beneficio sin sumar ninguna. El servidor sigue validando tipo y firma real de cada archivo como hoy.
Si más adelante hacen falta varios tamaños por foto, se reevalúa B.

---

## 9. Límite de logs y de memoria por tienda

**Problema.** Los logs de Docker crecen sin tope y algún día llenan el disco de la VM, con todas las tiendas adentro. Y una
tienda con un problema (un bucle, un pico de tráfico) puede comerse la memoria de las demás.

**Opciones.** (A) en `docker-compose.yml`: `logging` con `max-size: 10m` y `max-file: 3`, y `mem_limit` por servicio;
(B) mandar los logs a journald; (C) un stack de logs (Loki/Grafana).

**Decisión: A.** Son unas líneas y protegen a todas las tiendas a la vez. B no limita la memoria. C es un servidor más para
mantener, desproporcionado para tres tiendas. Valores iniciales: app 256 MB, db 384 MB. Hoy cada tienda usa bastante menos.

---

## 10. Monitoreo: aviso si una tienda se cae

**Problema.** Si una tienda se cae (la VM se reinicia mal, se corta la luz, el túnel falla), nos enteramos cuando se queja el
dueño. Lo mismo si el backup nocturno deja de funcionar.

**Opciones.** (A) UptimeRobot o Better Stack (gratis), que consultan `/api/health` de cada tienda desde afuera;
(B) Uptime Kuma instalado en la misma VM; (C) Healthchecks.io para el backup (el script avisa "terminé" y, si no avisa,
llega un mail).

**Decisión: A + C.** El monitoreo tiene que estar **afuera**: B se cae junto con lo que vigila (misma VM, misma luz, misma
conexión). C cubre el error silencioso más peligroso, el backup que dejó de correr hace semanas.

---

## 11. Pruebas automáticas y regla en `prod`

**Problema.** Sin control automático, un cambio roto llega a las tres tiendas a la vez, porque ahora comparten código.

**Hecho.** `.github/workflows/pruebas.yml` corre en cada PR: arma todas las marcas, prueba la API con cada una
(23 pruebas de negocio y seguridad, con cada marca) y construye la imagen de Docker de cada marca.

**Falta (configuración, lo hace el dueño del repo):**
- Revisar que **Actions esté activado** (Settings → Actions → General → *Allow all actions*). Al subir el workflow no corrió
  ninguna ejecución, así que probablemente está desactivado.
- Una **regla en `prod`** (Settings → Rules → Rulesets): exigir PR, y que *Pruebas* esté en verde para poder mergear.

**Opciones evaluadas:** GitHub Actions (elegido: gratis en repos públicos y vive con el código) frente a otro CI (CircleCI,
Jenkins), que suma otra cuenta o servidor sin ninguna ventaja para este tamaño.

---

## 12. Actualizar todas las tiendas con un comando (y volver atrás si falla)

**Problema.** Hoy se hace `make update` en cada carpeta. Con 3 tiendas es poco trabajo; con 10 es fácil olvidarse de una.
Y si una actualización rompe una tienda, volver atrás es manual.

**Opciones.**

| Opción | A favor | En contra |
|---|---|---|
| **A. Script en la VM** que recorre las carpetas: backup → `git pull` → prende → revisa `/api/health`; si falla, vuelve al commit anterior | Simple, sin servicios nuevos, con vuelta atrás | Sigue siendo un paso manual (uno solo) |
| B. Deploy automático desde GitHub Actions (por Tailscale SSH al mergear a `prod`) | Totalmente automático | Hay que darle a GitHub acceso a la VM: más superficie de ataque |
| C. Imágenes en un registro (GHCR) + Watchtower en la VM | Estándar de la industria | Más piezas; Watchtower actualiza sin control de salud |

**Decisión: A ahora.** Agrega la vuelta atrás, que es lo que más importa, y no abre la VM a nadie. B vale la pena cuando el
volumen de cambios lo pida. Si se hace, con una llave de Tailscale limitada a un solo comando.

---

## 13. Actualizaciones de dependencias

**Problema.** Hoy hay 0 vulnerabilidades conocidas, pero eso cambia con el tiempo. Nadie revisa `npm audit` ni las imágenes
de Node y Postgres todas las semanas.

**Opciones.** (A) Dependabot (viene con GitHub); (B) Renovate (más configurable); (C) revisarlo a mano.

**Decisión: A**, semanal y agrupado (un PR por semana, no uno por paquete). Con las pruebas automáticas del punto 11, cada PR
llega ya probado. Renovate es mejor para monorepos grandes: acá no hace falta.

---

## 14. ¿Un backend por tienda o uno para todas?

**La pregunta grande a mediano plazo.** Hoy cada tienda es una instalación propia (app + base) en la VM.

| Modelo | A favor | En contra |
|---|---|---|
| **A. Una instalación por tienda (hoy)** | Aislamiento total: un problema o un backup afecta a una sola tienda; simple de razonar; los datos de un cliente nunca se mezclan con los de otro | Cada tienda usa unos 100–150 MB de RAM (Node + Postgres); actualizar es N veces |
| B. Un Postgres compartido (una base por tienda) + una app por tienda | Ahorra la mitad de la memoria; un solo Postgres para mantener y backupear | Un Postgres caído baja todas las tiendas |
| C. Multi-tenant total (una app y una base para todas; la tienda se elige por dominio) | Lo más eficiente; una sola actualización | Un error en un filtro muestra datos de una tienda en otra; migrar es un proyecto grande; cualquier bug afecta a todos |

**Decisión: A hasta unas 15 tiendas, después B. C solo si el negocio pasa a cientos de tiendas.** La VM actual aguanta
holgada 15 tiendas en el modelo A. El aislamiento de A vale mucho cuando se venden tiendas a comercios distintos:
"tu tienda no comparte nada con otra" es un argumento de venta y de seguridad. El código ya quedó preparado: es el mismo para
todas y cada instalación se diferencia solo por su `.env`, así que pasar a B no requiere rehacer nada.

---

## 15. Pagos online (Mercado Pago)

**Problema.** Hoy se paga en efectivo o por transferencia y se confirma por WhatsApp. Funciona, pero pierde ventas de quien
quiere pagar con tarjeta en el momento.

**Opciones.** (A) Mercado Pago **Checkout Pro**: se redirige al cliente a Mercado Pago y vuelve con el pago hecho;
(B) Checkout API o Bricks (tarjeta dentro de la tienda); (C) link de pago manual que manda el dueño.

**Decisión: A**, con la confirmación del pago **por webhook verificado en el servidor** (nunca confiar en que el navegador
diga "pagué"). B obliga a cumplir normas de seguridad de tarjetas (PCI) y suma riesgo sin ventaja real para una dietética.
C ya se puede hacer hoy sin código. El backend ya tiene la base: estados de pago en los pedidos y precios recalculados en el
servidor. Cada dueño conecta su propia cuenta de Mercado Pago.

---

## 16. Datos personales: privacidad y retención

**Problema.** Se guardan nombre, teléfono y dirección de clientes (Ley 25.326 de Protección de Datos Personales). No hay
política de privacidad publicada, ni regla de cuánto tiempo se guardan esos datos.

**Opciones.** (A) página de privacidad por tienda (desde `marca.json`) + anonimizar datos de pedidos viejos (por ejemplo,
más de 2 años) con una tarea programada; (B) solo la página; (C) no hacer nada.

**Decisión: A.** La página es obligatoria y sale fácil con el sistema de marcas. Anonimizar pedidos viejos mantiene las
estadísticas (montos, productos) y reduce lo que se expone si algún día hay una filtración. Los backups cifrados (punto 1)
completan el cuadro.

---

## Orden recomendado

1. **Esta semana (configuración, sin código):** Cloudflare Access (3), regla de pedidos en Cloudflare (6C), activar Actions y
   la regla en `prod` (11), monitoreo externo (10A).
2. **Siguiente PR a `dev`:** backup antes de actualizar (2), límites de logs y memoria (9), bloqueo de login por email + IP (4),
   Dependabot (13), script de backup diario con aviso (1 + 10C).
3. **Después:** cambiar contraseña desde el panel (5), fotos livianas (8), Turnstile + honeypot (6), aviso por Telegram (7),
   página de privacidad (16).
4. **Producto, cuando el negocio lo pida:** actualizar todas con vuelta atrás (12), Mercado Pago (15), Postgres compartido (14B).

Cada punto se puede hacer como un PR chico a `dev`, probado por las pruebas automáticas y con un solo `make update` en cada tienda.
