FROM node:22-alpine

ENV NODE_ENV=production
ENV DB_PATH=/data/haiku.db
WORKDIR /app

# Dépendances d'abord, pour profiter du cache Docker
COPY server/package*.json ./server/
RUN cd server && npm install --omit=dev

COPY server ./server
COPY public ./public

ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION

# Dossier de la base SQLite : le volume Docker le remplit, l'utilisateur node doit pouvoir y écrire.
RUN mkdir -p /data && chown node:node /data

USER node
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -qO- http://127.0.0.1:3000/health || exit 1

CMD ["node", "--disable-warning=ExperimentalWarning", "server/src/index.js"]
