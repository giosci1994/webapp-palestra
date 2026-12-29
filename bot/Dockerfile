# ============================================
# GymMaster Telegram Bot — Dockerfile
# Context: project root (docker-compose)
# ============================================

FROM node:26-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e

WORKDIR /app

# Dependencies: exactly the versions of package-lock.json
COPY bot/package*.json ./
RUN npm ci --omit=dev \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/lib/node_modules/corepack \
    /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack \
    /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg

# Bot code
COPY bot/ .

# Non-root user for security
USER node

CMD ["node", "bot.js"]
