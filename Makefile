# Tienda Tandiet Dietéticas en el servidor: todo con un solo comando.
#
#   make            -> prende todo (la primera vez también configura y carga el catálogo)
#   make help       -> lista de comandos
#
# Necesita Docker y make (en Ubuntu: sudo apt install -y make).

SHELL := /bin/bash
.DEFAULT_GOAL := up

ENV_FILE := backend/.env
DC       := docker compose -f backend/docker-compose.yml --env-file $(ENV_FILE)
-include $(ENV_FILE)
PORT     ?= 3003
DB_USER  ?= tienda
DB_NAME  ?= tienda
DOMINIO  ?= tandiet.inna.com.ar
# Solo para pruebas sin conexión: make up UP_FLAGS=--no-build
UP_FLAGS ?= --build

.PHONY: up help config down restart update logs status admin backup

## up: prende todo (configura, construye, espera a que esté sano y carga el catálogo si falta)
up: config
	@echo "==> Prendiendo la tienda (base de datos + app)..."
	@$(DC) up -d $(UP_FLAGS) --wait
	@echo "==> Catálogo"
	@$(DC) run --rm app node backend/src/seed.js
	@$(MAKE) --no-print-directory status
	@if [ "$$($(DC) exec -T db psql -U $(DB_USER) -d $(DB_NAME) -tAc 'SELECT count(*) FROM users')" = "0" ]; then \
		echo ""; echo "Falta crear la cuenta del panel: corré  make admin"; fi

## config: crea backend/.env con una clave de base de datos al azar (solo si no existe)
config:
	@if [ ! -f $(ENV_FILE) ]; then \
		cp backend/.env.docker.example $(ENV_FILE); \
		sed -i.bak "s/^DB_PASSWORD=.*/DB_PASSWORD=$$(openssl rand -hex 24)/" $(ENV_FILE) && rm -f $(ENV_FILE).bak; \
		echo "==> Creado $(ENV_FILE) con una clave de base de datos al azar"; \
	fi

## down: apaga todo (los datos quedan guardados)
down:
	@$(DC) stop

## restart: reinicia la app
restart:
	@$(DC) restart app

## update: baja los últimos cambios del repo y vuelve a prender
update:
	@git pull --ff-only
	@$(MAKE) --no-print-directory up

## logs: muestra lo que pasa en la app (Ctrl+C para salir)
logs:
	@$(DC) logs -f --tail 100 app

## status: estado de los contenedores, de la tienda y del túnel de Cloudflare
status:
	@echo ""; $(DC) ps --format 'table {{.Service}}\t{{.Status}}'
	@echo ""
	@if curl -fsS -o /dev/null http://127.0.0.1:$(PORT)/api/health; then \
		echo "Tienda:  OK en http://127.0.0.1:$(PORT)  ->  https://$(DOMINIO)"; \
	else echo "Tienda:  NO responde (mirá: make logs)"; fi
	@if command -v systemctl >/dev/null && systemctl is-active --quiet cloudflared 2>/dev/null; then \
		echo "Túnel:   cloudflared activo"; \
	else echo "Túnel:   cloudflared no está corriendo (la tienda no se ve desde internet)"; fi

## admin: crea la cuenta del panel o le cambia la contraseña (pregunta los datos)
admin:
	@read -rp "Email: " email; read -rp "Nombre: " nombre; \
	read -rsp "Contraseña (mínimo 10 caracteres): " clave; echo; \
	ADMIN_PASSWORD="$$clave" $(DC) run --rm -e ADMIN_PASSWORD app node backend/src/create-admin.js "$$email" "$$nombre"

## backup: copia de la base de datos en backups/ (fotos: volumen "uploads")
backup:
	@mkdir -p backups
	@$(DC) exec -T db pg_dump -U $(DB_USER) $(DB_NAME) | gzip > backups/tandiet-$$(date +%F-%H%M).sql.gz
	@echo "==> Backup: $$(ls -t backups/*.sql.gz | head -1)"

## help: esta lista
help:
	@grep -E '^## ' $(MAKEFILE_LIST) | sed 's/^## /  make /'
