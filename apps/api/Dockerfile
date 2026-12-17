# Build from the repo root: docker build -f apps/api/Dockerfile .
# The base image is written out in each FROM line, so Dependabot can see and bump it.
FROM node:24.24.0-alpine AS base
ENV CI=true HUSKY=0
RUN npm i -g pnpm@12.29.0
WORKDIR /repo

# Manifests first: a source change reuses the dependency layer.
FROM base AS build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json apps/api/
COPY packages/contracts/package.json packages/contracts/
RUN pnpm install --frozen-lockfile --filter @pms/api...
COPY packages/contracts packages/contracts
COPY apps/api apps/api
# prisma generate loads prisma.config.ts, which reads DATABASE_URL; nothing connects at build time.
RUN pnpm -F @pms/contracts build \
  && DATABASE_URL=postgresql://build:build@localhost:5432/build pnpm -F @pms/api build
# A self-contained copy of the api with production dependencies only.
RUN pnpm --filter @pms/api deploy --prod /out

FROM node:24.24.0-alpine AS runtime
ARG GIT_SHA=dev
LABEL org.opencontainers.image.source="https://github.com/janbaquir/patients-management-system" \
      org.opencontainers.image.revision="${GIT_SHA}"
ENV NODE_ENV=production PORT=9301 GIT_SHA=${GIT_SHA}
WORKDIR /app
# package.json "files": dist, plus the schema, migrations and prisma.config.ts for the migrate service.
COPY --from=build --chown=node:node /out ./
USER node
EXPOSE 9301
CMD ["node", "dist/main.js"]
