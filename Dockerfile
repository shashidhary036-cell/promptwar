# ==============================================================================
# ReclaimAI — Production Multi-Stage Dockerfile for Google Cloud Run
# Builds React+Vite SPA + Express+TypeScript API into a single lean container
# serving both UI and /api/* over HTTPS on $PORT (8080).
# ==============================================================================

# --- Stage 1: Build Frontend SPA ---
FROM node:20-alpine AS frontend-builder
WORKDIR /build/frontend
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# --- Stage 2: Build Backend TypeScript ---
FROM node:20-alpine AS backend-builder
WORKDIR /build/backend
COPY backend/package*.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build

# --- Stage 3: Minimal Production Runtime ---
FROM node:20-alpine AS runtime
WORKDIR /app

ENV NODE_ENV=production \
    PORT=8080 \
    HOST=0.0.0.0 \
    SERVE_FRONTEND=true \
    FRONTEND_DIST_DIR=/app/public \
    PG_DATA_DIR=/tmp/reclaimai-pgdata

# Install production-only backend dependencies
COPY backend/package*.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Copy compiled backend + schema.sql + compiled frontend SPA
COPY --from=backend-builder /build/backend/dist ./dist
COPY --from=frontend-builder /build/frontend/dist ./public

# Prepare writable ephemeral directories & switch to non-root user
RUN mkdir -p /app/uploads /tmp/reclaimai-pgdata && chown -R node:node /app /tmp/reclaimai-pgdata
USER node

EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://127.0.0.1:${PORT}/api/health/live || exit 1

CMD ["node", "dist/server.js"]
