# Imagen de la tienda: servidor Node (backend/) + la tienda y el panel (index.html, admin.html, css, js, img).
# Se construye desde la raíz del repo (ver backend/docker-compose.yml).
FROM node:22-alpine

WORKDIR /app

# Dependencias primero (se reutilizan si solo cambia el código)
COPY backend/package.json backend/package-lock.json backend/
RUN cd backend && npm ci --omit=dev && npm cache clean --force

# Tienda, panel y servidor
COPY index.html admin.html ./
COPY css css
COPY js js
COPY img img
COPY backend/src backend/src
COPY backend/migrations backend/migrations

ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    UPLOADS_DIR=/data/uploads

# Corre sin permisos de administrador; las fotos subidas van a un volumen
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node

EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=5s --retries=6 CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1
CMD ["node", "backend/src/server.js"]
