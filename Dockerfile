# syntax=docker/dockerfile:1

FROM node:22-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY src ./src
COPY server ./server
RUN npm run build

FROM node:22-bookworm-slim AS runtime
ARG TYPST_VERSION=0.15.1
ARG TINYMIST_VERSION=0.15.14
ARG TARGETARCH=amd64

RUN set -eux; \
    case "${TARGETARCH}" in \
      amd64) ARCH=x86_64 ;; \
      arm64) ARCH=aarch64 ;; \
      *) echo "Unsupported architecture: ${TARGETARCH}" >&2; exit 1 ;; \
    esac; \
    apt-get update; \
    apt-get install -y --no-install-recommends ca-certificates curl xz-utils fonts-dejavu-core; \
    curl -fsSL "https://github.com/typst/typst/releases/download/v${TYPST_VERSION}/typst-${ARCH}-unknown-linux-musl.tar.xz" -o /tmp/typst.tar.xz; \
    mkdir -p /tmp/typst; \
    tar -xJf /tmp/typst.tar.xz -C /tmp/typst; \
    install -m 0755 "/tmp/typst/typst-${ARCH}-unknown-linux-musl/typst" /usr/local/bin/typst; \
    curl -fsSL "https://github.com/Myriad-Dreamin/tinymist/releases/download/v${TINYMIST_VERSION}/tinymist-${ARCH}-unknown-linux-musl.tar.gz" -o /tmp/tinymist.tar.gz; \
    mkdir -p /tmp/tinymist; \
    tar -xzf /tmp/tinymist.tar.gz -C /tmp/tinymist; \
    install -m 0755 "/tmp/tinymist/tinymist-${ARCH}-unknown-linux-musl/tinymist" /usr/local/bin/tinymist; \
    rm -rf /tmp/typst /tmp/tinymist /tmp/typst.tar.xz /tmp/tinymist.tar.gz; \
    apt-get purge -y curl xz-utils; \
    apt-get autoremove -y; \
    rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY --from=build --chown=node:node /app/dist ./dist
COPY --from=build --chown=node:node /app/server ./server
COPY --from=build --chown=node:node /app/node_modules/fflate ./node_modules/fflate
COPY --chown=node:node package.json ./

RUN mkdir -p /data && chown node:node /data
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000 \
    TYPST_WEB_DATA=/data
EXPOSE 3000
USER node
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 3000) + '/api/info').then((res) => process.exit(res.ok ? 0 : 1)).catch(() => process.exit(1))"
CMD ["node", "server/index.mjs"]
