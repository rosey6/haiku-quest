FROM node:22-alpine

ENV NODE_ENV=production
WORKDIR /app

# Dépendances d'abord, pour profiter du cache Docker
COPY server/package*.json ./server/
RUN cd server && npm install --omit=dev

COPY server ./server
COPY public ./public

ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

CMD ["node", "server/src/index.js"]
