# Tiendas inna: una carpeta por tienda en el servidor, todo con un solo comando.
#
#   make MARCA=vital   -> la primera vez en una carpeta: la configura (backend/.env), construye, prende y carga el catálogo
#   make               -> después: prende o actualiza la tienda de esta carpeta (la marca quedó guardada en backend/.env)
#   make vista MARCA=raices -> ver la demo de una marca en tu compu, sin backend (http://localhost:8000)
#   make help          -> todos los comandos
#
# Necesita Docker y make (en Ubuntu: sudo apt install -y make).

SHELL := /bin/bash
.DEFAULT_GOAL := up

ENV_FILE  := backend/.env
MARCAS    := $(sort $(notdir $(patsubst %/marca.json,%,$(wildcard marcas/*/marca.json))))
ENV_MARCA := $(shell sed -n 's/^MARCA=//p' $(ENV_FILE) 2>/dev/null)
-include $(ENV_FILE)
# Puerto y dominio por defecto de la marca (backend/.env manda si los tiene)
-include marcas/$(MARCA)/despliegue.mk
DB_USER  ?= tienda
DB_NAME  ?= tienda
# Solo para pruebas sin conexión: make up UP_FLAGS=--no-build
UP_FLAGS ?= --build
DC := docker compose -f backend/docker-compose.yml --env-file $(ENV_FILE)

.PHONY: up help marca listo config down restart update logs status admin backup vista armar

## up: prende todo (configura, construye, espera a que esté sano y carga el catálogo si falta)
up: config
	@echo "==> Prendiendo la tienda $(MARCA) (base de datos + app)..."
	@$(DC) up -d $(UP_FLAGS) --wait
	@echo "==> Catálogo"
	@$(DC) run --rm app node backend/src/seed.js
	@$(MAKE) --no-print-directory status
	@if [ "$$($(DC) exec -T db psql -U $(DB_USER) -d $(DB_NAME) -tAc 'SELECT count(*) FROM users')" = "0" ]; then \
		echo ""; echo "Falta crear la cuenta del panel: corré  make admin"; fi

# Revisa que la marca exista y que no se mezcle con la de esta carpeta
marca:
	@if [ -z "$(MARCA)" ]; then \
		echo "Falta la marca. La primera vez en esta carpeta: make MARCA=<marca>   (marcas: $(MARCAS))"; exit 1; fi
	@if [ ! -f "marcas/$(MARCA)/marca.json" ]; then \
		echo "No existe la marca '$(MARCA)'. Marcas: $(MARCAS)"; exit 1; fi
	@if [ -n "$(ENV_MARCA)" ] && [ "$(ENV_MARCA)" != "$(MARCA)" ]; then \
		echo "Esta carpeta es de la tienda '$(ENV_MARCA)' (backend/.env) y pediste '$(MARCA)'. Usá otra carpeta."; exit 1; fi

# Para los comandos que necesitan la tienda configurada
listo: marca
	@if [ ! -f $(ENV_FILE) ]; then echo "Esta carpeta todavía no tiene tienda. Prendela con: make MARCA=<marca>"; exit 1; fi

## config: crea backend/.env (marca, puerto y una clave de base de datos al azar). No pisa uno que ya existe
config: marca
	@if [ ! -f $(ENV_FILE) ]; then \
		cp backend/.env.docker.example $(ENV_FILE); \
		sed -i.bak -e "s/^MARCA=.*/MARCA=$(MARCA)/" -e "s/^PORT=.*/PORT=$(PORT)/" \
			-e "s/^DB_PASSWORD=.*/DB_PASSWORD=$$(openssl rand -hex 24)/" $(ENV_FILE) && rm -f $(ENV_FILE).bak; \
		echo "==> Creado $(ENV_FILE): tienda $(MARCA), puerto $(PORT), clave de base de datos al azar"; \
	elif [ -z "$(ENV_MARCA)" ]; then \
		printf '\n# Qué tienda es esta carpeta (carpeta de marcas/)\nMARCA=$(MARCA)\n' >> $(ENV_FILE); \
		echo "==> Agregado MARCA=$(MARCA) a $(ENV_FILE)"; \
	fi
	@if ! grep -qE '^PORT=[0-9]+' $(ENV_FILE); then \
		if grep -qE '^PORT=' $(ENV_FILE); then sed -i.bak "s/^PORT=.*/PORT=$(PORT)/" $(ENV_FILE) && rm -f $(ENV_FILE).bak; \
		else echo "PORT=$(PORT)" >> $(ENV_FILE); fi; fi

## down: apaga todo (los datos quedan guardados)
down: listo
	@$(DC) stop

## restart: reinicia la app
restart: listo
	@$(DC) restart app

## update: baja los últimos cambios de la rama (en el servidor: prod) y vuelve a prender
update: listo
	@git pull --ff-only
	@$(MAKE) --no-print-directory up

## logs: muestra lo que pasa en la app (Ctrl+C para salir)
logs: listo
	@$(DC) logs -f --tail 100 app

## status: estado de los contenedores, de la tienda y del túnel de Cloudflare
status: listo
	@echo ""; $(DC) ps --format 'table {{.Service}}\t{{.Status}}'
	@echo ""
	@if curl -fsS -o /dev/null http://127.0.0.1:$(PORT)/api/health; then \
		echo "Tienda:  $(MARCA) OK en http://127.0.0.1:$(PORT)  ->  https://$(DOMINIO)"; \
	else echo "Tienda:  $(MARCA) NO responde (mirá: make logs)"; fi
	@if command -v systemctl >/dev/null && systemctl is-active --quiet cloudflared 2>/dev/null; then \
		echo "Túnel:   cloudflared activo"; \
	else echo "Túnel:   cloudflared no está corriendo (la tienda no se ve desde internet)"; fi

## admin: crea la cuenta del panel o le cambia la contraseña (pregunta los datos)
admin: listo
	@read -rp "Email: " email; read -rp "Nombre: " nombre; \
	read -rsp "Contraseña (mínimo 10 caracteres): " clave; echo; \
	ADMIN_PASSWORD="$$clave" $(DC) run --rm -e ADMIN_PASSWORD app node backend/src/create-admin.js "$$email" "$$nombre"

## backup: copia de la base de datos y de las fotos subidas en backups/
backup: listo
	@mkdir -p backups
	@set -o pipefail; f=backups/$(MARCA)-$$(date +%F-%H%M); \
	$(DC) exec -T db pg_dump -U $(DB_USER) $(DB_NAME) | gzip > $$f.sql.gz && \
	$(DC) exec -T app tar czf - -C /data/uploads . > $$f-fotos.tar.gz && \
	echo "==> Backup: $$f.sql.gz y $$f-fotos.tar.gz"

## vista: muestra la demo de una marca en tu compu, sin backend (make vista MARCA=raices -> http://localhost:8000)
vista: armar
	@echo "==> Demo de $(MARCA) en http://localhost:8000  (Ctrl+C para cortar)"
	@cd .sitio/$(MARCA) && python3 -m http.server 8000

## armar: arma la tienda de una marca en .sitio/<marca> (lo mismo que hacen Docker y Vercel)
armar: marca
	@if command -v node >/dev/null; then node scripts/armar-tienda.mjs $(MARCA); \
	else docker run --rm -u "$$(id -u):$$(id -g)" -v "$$PWD:/repo" -w /repo node:22-alpine node scripts/armar-tienda.mjs $(MARCA); fi

## help: esta lista
help:
	@grep -E '^## ' $(MAKEFILE_LIST) | sed 's/^## /  make /'
	@echo ""; echo "  Marcas: $(MARCAS)"
