# ============================================
# GymMaster Telegram Bot — Dockerfile
# Context: project root (docker-compose)
# ============================================

FROM node:25-slim@sha256:81db02c4b671288a03915da9534dbd54f96d0e7c24d80ccc54f5b36b2e684370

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
