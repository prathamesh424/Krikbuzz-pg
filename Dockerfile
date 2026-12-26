FROM node:22-bookworm-slim AS inference
WORKDIR /srv
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates
COPY scripts/model.js ./scripts/model.mjs
RUN node scripts/model.mjs

FROM node:22-bookworm-slim AS build
WORKDIR /srv
ENV NODE_LLAMA_CPP_SKIP_DOWNLOAD=true
COPY package.json package-lock.json ./
RUN npm ci --no-fund --no-audit
COPY . .
RUN npm run build && npm prune --omit=dev --no-fund --no-audit

FROM node:22-bookworm-slim
WORKDIR /srv
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates libgomp1 util-linux \
    && mkdir data && chown node:node data
COPY --from=inference /srv/data/verified.gguf /srv/models/verified.gguf
ENV MODEL_FILE=/srv/models/verified.gguf
COPY --from=build /srv/dist ./dist
COPY --from=build /srv/node_modules ./node_modules
COPY package.json .
COPY server ./server
COPY scripts ./scripts

EXPOSE 3000
HEALTHCHECK --interval=15s --timeout=4s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["sh","-c","chown node:node /srv/data && exec setpriv --reuid=node --regid=node --init-groups node server/index.js"]

