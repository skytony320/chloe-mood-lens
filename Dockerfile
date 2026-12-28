# Multi-stage Dockerfile for Google Cloud Run (Chloe Mood Lens)
FROM node:22-slim AS builder

WORKDIR /app

# Copy root scripts & client manifests
COPY package.json ./
COPY scripts ./scripts
COPY client/package*.json ./client/

# Install client dependencies
RUN if [ -f client/package-lock.json ]; then npm ci --prefix client; else npm install --prefix client; fi

# Copy client source and fetch local MediaPipe WASM + face_landmarker.task
COPY client ./client
RUN npm run setup:assets && npm run build --prefix client

# Production runtime image
FROM node:22-slim AS runner

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=8080

COPY server/package*.json ./server/
RUN if [ -f server/package-lock.json ]; then npm ci --omit=dev --prefix server; else npm install --omit=dev --prefix server; fi

COPY server/src ./server/src
COPY --from=builder /app/client/dist ./client/dist

EXPOSE 8080
CMD ["node", "server/src/index.js"]
