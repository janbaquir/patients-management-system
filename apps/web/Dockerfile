# Build from the repo root: docker build -f apps/web/Dockerfile .
# The base image is written out in each FROM line, so Dependabot can see and bump it.
FROM node:26.14.0-alpine AS base
ENV CI=true HUSKY=0 NEXT_TELEMETRY_DISABLED=1
RUN npm i -g pnpm@12.29.0
WORKDIR /repo

# Manifests first: a source change reuses the dependency layer.
FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/web/package.json apps/web/
COPY packages/contracts/package.json packages/contracts/
RUN pnpm install --frozen-lockfile --filter @pms/web...
COPY packages/contracts packages/contracts
COPY apps/web apps/web
RUN pnpm -F @pms/contracts build && pnpm -F @pms/web build

# Next's standalone output: server.js plus only the traced node_modules.
FROM node:26.14.0-alpine AS runtime
ARG GIT_SHA=dev
LABEL org.opencontainers.image.source="https://github.com/janbaquir/patients-management-system" \
      org.opencontainers.image.revision="${GIT_SHA}"
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=0.0.0.0 PORT=9300 GIT_SHA=${GIT_SHA}
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.next/standalone ./
COPY --from=build --chown=node:node /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=node:node /repo/apps/web/public ./apps/web/public
USER node
EXPOSE 9300
CMD ["node", "apps/web/server.js"]
