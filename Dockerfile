# ---- build the web UI -------------------------------------------------------------
FROM node:24-alpine AS web
WORKDIR /web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

# ---- runtime: Node API + built UI + MCP ---------------------------------------------
FROM node:24-alpine
ENV NODE_ENV=production DATA_DIR=/data PORT=8088 PUBLIC_DIR=/app/public
WORKDIR /app
# Claude Code CLI: lets Grove use a Claude subscription (`claude setup-token`) for AI features.
ARG CLAUDE_CODE_VERSION=2.1.333
RUN apk add --no-cache libgcc libstdc++ ripgrep \
 && npm install -g @anthropic-ai/claude-code@${CLAUDE_CODE_VERSION} \
 && npm cache clean --force
ENV DISABLE_AUTOUPDATER=1 USE_BUILTIN_RIPGREP=0
COPY server/package.json server/package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY server/src ./src
COPY --from=web /web/dist ./public
RUN mkdir -p /data && chown node:node /data
USER node
VOLUME /data
EXPOSE 8088
HEALTHCHECK --interval=30s --timeout=4s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:8088/healthz >/dev/null || exit 1
CMD ["node", "--no-warnings", "src/index.js"]
