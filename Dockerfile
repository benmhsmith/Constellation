# Official Node.js image, pinned by version AND digest (from Ben's first build, 2026-11-23).
FROM node:24.22.3-bookworm-slim@sha256:dc26ae92c9fb15cf6b1d63e20f0944b2efe0f115b20e00be48fb23fceb061c54

WORKDIR /app
ENV NODE_ENV=production

# Dependencies first (cached between rebuilds). Exact versions come from package-lock.json.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY server ./server
COPY panels ./panels
COPY public ./public
COPY --chmod=755 entrypoint.sh /usr/local/bin/entrypoint.sh
USER root
RUN sed -i "s/\r$//" /usr/local/bin/entrypoint.sh

# The image never contains a login, token, or config. Those are mounted at run time.
USER node
EXPOSE 8080
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["node", "server/index.js"]
