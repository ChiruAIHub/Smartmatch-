# Production Dockerfile for Google Cloud Run
FROM node:22-alpine AS base
WORKDIR /app

# Install dependencies cleanly
COPY package.json package-lock.json* ./
RUN npm ci --include=dev || npm install

# Copy application source and build Vite frontend
COPY . .
RUN npm run build

# Cloud Run sets PORT=8080 dynamically; fallback to 8080 in container
ENV NODE_ENV=production
ENV PORT=8080
EXPOSE 8080

# Start Express + static dist server
CMD ["node", "server.ts"]
