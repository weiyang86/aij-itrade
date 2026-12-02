# Supply a reviewed Node 24 Debian image pinned by digest for the SERVER architecture.
# The build context is exported from a clean committed HEAD by prepare-context.mjs.
ARG NODE_IMAGE
FROM ${NODE_IMAGE} AS base
RUN node -e 'if(process.versions.node.split(".")[0]!=="24")process.exit(1)'
RUN apt-get update && apt-get install --yes --no-install-recommends ca-certificates openssl && rm -rf /var/lib/apt/lists/*

FROM base AS toolchain
RUN npm install --global pnpm@10.0.0

FROM toolchain AS builder
WORKDIR /opt/ai-itrade
COPY . .
ARG SOURCE_SHA
RUN node ops/ai-itrade-release/verify-context.mjs ${SOURCE_SHA}
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @aij/api prisma:generate
ENV NODE_ENV=production RUNTIME_PROFILE=project PROJECT_ID=ai-itrade APP_ENV=production \
    WEB_PORT=4775 API_PORT=4776 WEB_URL=http://127.0.0.1:4775 NEXT_PUBLIC_API_URL=http://127.0.0.1:4776/api \
    AIJ_PUBLIC_ORIGIN=https://build.ai-itrade.invalid TRUST_PROXY_HOPS=1 \
    JWT_ISSUER=urn:aij:ai-itrade:production:api COOKIE_PREFIX=ai_itrade_production \
    LOCAL_STORAGE_ROOT=.local-data/ai-itrade/production/storage ENABLED_PLUGINS=ai-itrade,aij-ai,aij-notification \
    AUTH_ENABLED=false CLIENT_AUTH_ENABLED=false DATABASE_ENABLED=false STORAGE_ENABLED=false ASYNC_RUNTIME_ENABLED=false
RUN pnpm -r build
RUN node ops/ai-itrade-release/package-runtime.mjs /runtime ${SOURCE_SHA}

FROM base AS runtime
ARG SOURCE_SHA
LABEL org.opencontainers.image.revision=${SOURCE_SHA}
ENV NODE_ENV=production
WORKDIR /opt/ai-itrade
COPY --from=builder --chown=node:node /runtime/ ./
USER node
ENTRYPOINT ["node", "ops/ai-itrade-release/entrypoint.mjs"]
CMD ["api"]
