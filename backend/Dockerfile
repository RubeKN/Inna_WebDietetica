# Imagen de la tienda: servidor Node (backend/) + la tienda y el panel armados para una marca.
# Se construye desde la raíz del repo (ver backend/docker-compose.yml), con MARCA=<carpeta de marcas/>.
FROM node:22-alpine
ARG MARCA

WORKDIR /app

# Dependencias primero (se reutilizan si solo cambia el código)
COPY backend/package.json backend/package-lock.json backend/
RUN cd backend && npm ci --omit=dev && npm cache clean --force

# Tienda y panel: lo compartido + lo de la marca, armado en /app/sitio
COPY index.html admin.html ./
COPY css css
COPY js js
COPY img img
COPY marcas marcas
COPY scripts scripts
RUN test -n "$MARCA" || (echo "Falta MARCA (ej: MARCA=vital en backend/.env)" && exit 1); \
    node scripts/armar-tienda.mjs "$MARCA" /app/sitio

# Servidor
COPY backend/src backend/src
COPY backend/migrations backend/migrations

ENV NODE_ENV=production \
    MARCA=$MARCA \
    SITE_ROOT=/app/sitio \
    HOST=0.0.0.0 \
    PORT=3000 \
    UPLOADS_DIR=/data/uploads

# Corre sin permisos de administrador; las fotos subidas van a un volumen
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node

EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --retries=6 CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "backend/src/server.js"]
