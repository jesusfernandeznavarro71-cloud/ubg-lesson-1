# syntax=docker/dockerfile:1
FROM node:20-alpine

# Small, non-root runtime user
RUN addgroup -S app && adduser -S app -G app

WORKDIR /app

# Install production deps first for better layer caching
COPY package*.json ./
RUN npm ci --omit=dev || npm install --omit=dev

# Copy source
COPY --chown=app:app . .

USER app

ENV NODE_ENV=production
# Render/Railway/Fly set PORT; default for local Docker runs
ENV PORT=3000
EXPOSE 3000

CMD ["node", "src/index.js"]