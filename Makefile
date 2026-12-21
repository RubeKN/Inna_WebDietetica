# Tienda Dietética Raíces en el servidor: todo con un solo comando.
#
# Dos formas de correrla (usan el mismo puerto, 127.0.0.1:3002, al que apunta Cloudflare Tunnel):
#   make web        -> tienda ESTÁTICA con nginx (modo demo: sin base de datos, cada visitante guarda en su navegador)
#   make up         -> tienda REAL: backend propio (Node + PostgreSQL) con pedidos, stock y panel compartidos
# Para pasar de una a otra: make web-down && make up   (o al revés: make down && make web)
#
#   make help       -> lista de comandos
#
# Necesita Docker y make (en Ubuntu: sudo apt install -y make).

SHELL := /bin/bash
.DEFAULT_GOAL := up

ENV_FILE := backend/.env
DC       := docker compose -f backend/docker-compose.yml --env-file $(ENV_FILE)
-include $(ENV_FILE)
PORT     ?= 3002
DB_USER  ?= tienda
DB_NAME  ?= tienda
DOMINIO  ?= raices.inna.com.ar
# Solo para pruebas sin conexión: make up UP_FLAGS=--no-build
UP_FLAGS ?= --build
# Tienda estática (make web)
WEB_NAME ?= raices-app
WEB_CONF := $(CURDIR)/deploy/nginx.conf

.PHONY: up help config down restart update logs status admin backup web web-update web-down web-status

## up: prende la tienda REAL (configura, construye, espera a que esté sana y carga el catálogo si falta)
up: config
	@if docker ps -q -f name=^/$(WEB_NAME)$$ | grep -q .; then \
		echo "La tienda estática ($(WEB_NAME)) está usando el puerto $(PORT)."; \
		echo "Para pasar a la tienda real: make web-down && make up"; exit 1; fi
	@echo "==> Prendiendo la tienda (base de datos + app)..."
	@$(DC) up -d $(UP_FLAGS) --wait
	@echo "==> Catálogo"
	@$(DC) run --rm app node backend/src/seed.js
	@$(MAKE) --no-print-directory status
	@if [ "$$($(DC) exec -T db psql -U $(DB_USER) -d $(DB_NAME) -tAc 'SELECT count(*) FROM users')" = "0" ]; then \
		echo ""; echo "Falta crear la cuenta del panel: corré  make admin"; fi

## config: crea backend/.env con una clave de base de datos al azar (solo si no existe)
config:
	@if [ ! -f $(ENV_FILE) ] && docker volume ls -q | grep -qx raices_db_data; then \
		echo "Ojo: ya existe la base (volumen raices_db_data) pero falta backend/.env con su clave."; \
		echo "Si esa base nunca se usó: docker volume rm raices_db_data  y volvé a correr make up."; \
		echo "Si tiene datos: recuperá el backend/.env anterior antes de seguir."; exit 1; fi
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

## web: prende (o vuelve a armar) la tienda ESTÁTICA con nginx, sin base de datos
web:
	@if [ -f $(ENV_FILE) ] && $(DC) ps -q app 2>/dev/null | grep -q .; then \
		echo "La tienda real (make up) está usando el puerto $(PORT). Para pasar a la estática: make down && make web"; exit 1; fi
	@docker rm -f $(WEB_NAME) >/dev/null 2>&1 || true
	@docker run -d --name $(WEB_NAME) --restart unless-stopped -p 127.0.0.1:$(PORT):80 \
		-v $(CURDIR):/usr/share/nginx/html:ro -v $(WEB_CONF):/etc/nginx/conf.d/default.conf:ro nginx:alpine >/dev/null
	@sleep 1; $(MAKE) --no-print-directory web-status

## web-update: baja los últimos cambios del repo (la tienda estática los muestra al instante)
web-update:
	@git pull --ff-only
	@$(MAKE) --no-print-directory web-status

## web-down: apaga la tienda estática
web-down:
	@docker rm -f $(WEB_NAME) >/dev/null 2>&1 && echo "Tienda estática apagada" || echo "La tienda estática no estaba prendida"

## web-status: revisa la tienda estática, el panel y que no se vean archivos internos
web-status:
	@echo ""; docker ps -f name=^/$(WEB_NAME)$$ --format 'table {{.Names}}\t{{.Status}}\t{{.Ports}}'; echo ""
	@c=$$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$(PORT)/); a=$$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$(PORT)/admin); \
	g=$$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:$(PORT)/.git/config); \
	if [ "$$c" = 200 ] && [ "$$a" = 200 ]; then echo "Tienda:  OK (inicio y /admin) -> https://$(DOMINIO)"; else echo "Tienda:  NO responde bien (inicio $$c, /admin $$a)"; fi; \
	if [ "$$g" = 404 ]; then echo "Archivos internos: ocultos"; else echo "Ojo: archivos internos visibles ($$g)"; fi
	@echo "Rama:    $$(git rev-parse --abbrev-ref HEAD) ($$(git log -1 --format='%h %s' | cut -c1-70))"
	@if command -v systemctl >/dev/null && systemctl is-active --quiet cloudflared 2>/dev/null; then \
		echo "Túnel:   cloudflared activo"; \
	else echo "Túnel:   cloudflared no está corriendo (la tienda no se ve desde internet)"; fi

## backup: copia de la base de datos en backups/ (fotos: volumen "uploads")
backup:
	@mkdir -p backups
	@$(DC) exec -T db pg_dump -U $(DB_USER) $(DB_NAME) | gzip > backups/raices-$$(date +%F-%H%M).sql.gz
	@echo "==> Backup: $$(ls -t backups/*.sql.gz | head -1)"

## help: esta lista
help:
	@grep -E '^## ' $(MAKEFILE_LIST) | sed 's/^## /  make /'
