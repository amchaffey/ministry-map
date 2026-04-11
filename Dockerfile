# syntax=docker/dockerfile:1

# ── Build stage: compile the React client ─────────────────────────────────────
FROM node:22-alpine AS build

WORKDIR /app

# Copy client source and install dependencies
COPY client/package*.json ./client/
RUN cd client && npm ci

COPY shared/ ./shared/
COPY client/ ./client/
RUN cd client && npm run build

# ── Runtime stage ─────────────────────────────────────────────────────────────
FROM node:22-alpine

WORKDIR /app

# Copy server source and install production dependencies only
COPY server/package*.json ./server/
RUN cd server && npm ci --omit=dev

COPY server/ ./server/

# Copy the compiled React app from the build stage
COPY --from=build /app/client/dist ./client/dist

# The /data directory is where Fly.io mounts the persistent volume.
# SQLite database lives here so it survives container restarts.
RUN mkdir -p /data

ENV NODE_ENV=production
ENV DATABASE_PATH=/data/ministry.db
ENV PORT=8080

EXPOSE 8080

CMD ["node", "server/index.js"]
