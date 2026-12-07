FROM node:24-alpine AS base
ENV PNPM_HOME="/pnpm"
ENV PATH="$PNPM_HOME:$PATH"
RUN npm install -g pnpm@12.25.1
WORKDIR /app

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY apps/api/package.json ./apps/api/
COPY packages/shared/package.json ./packages/shared/
COPY packages/db/package.json ./packages/db/
COPY packages/ai/package.json ./packages/ai/
RUN pnpm install --frozen-lockfile --filter @tool-school/api...

FROM deps AS runner
ENV NODE_ENV=production
COPY packages/shared ./packages/shared
COPY packages/db ./packages/db
COPY packages/ai ./packages/ai
COPY apps/api ./apps/api

RUN addgroup -S appgroup && adduser -S appuser -G appgroup \
  && chown -R appuser:appgroup /app
USER appuser

EXPOSE 4000
CMD ["pnpm", "--filter", "@tool-school/api", "start"]