# ============================================
# GymMaster Telegram Bot — Dockerfile
# Context: project root (docker-compose)
# ============================================

FROM node:22-slim@sha256:c88745c2d38bc82ba20d2bdfdb18423b1d2b8968dbcfc6dbae140044ed14b31e

WORKDIR /app

# Dependencies: exactly the versions of package-lock.json
COPY bot/package*.json ./
RUN npm ci --omit=dev

# Bot code
COPY bot/ .

# Non-root user for security
USER node

CMD ["node", "bot.js"]
