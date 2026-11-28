# ---- build stage ----
FROM node:22-slim AS build
WORKDIR /app
COPY shared ./shared
COPY server/package*.json ./server/
COPY client/package*.json ./client/
RUN cd server && npm ci && cd ../client && npm ci
COPY server ./server
COPY client ./client
RUN cd client && npm run build && cd ../server && npm run build && npm prune --omit=dev

# ---- runtime stage ----
FROM node:22-slim
ENV NODE_ENV=production \
    PORT=8080 \
    DATABASE_PATH=/data/swarlekhak.db \
    CLIENT_DIST=/app/client/dist \
    LANGUAGES_FILE=/app/shared/languages.json
WORKDIR /app/server
COPY --from=build /app/shared /app/shared
COPY --from=build /app/client/dist /app/client/dist
COPY --from=build /app/server/node_modules ./node_modules
COPY --from=build /app/server/dist ./dist
COPY --from=build /app/server/package.json ./package.json
RUN mkdir -p /data && chown -R node:node /data
USER node
VOLUME ["/data"]
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s CMD node -e "fetch('http://localhost:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--disable-warning=ExperimentalWarning", "dist/index.js"]
