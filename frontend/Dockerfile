# The web container: the built frontend served by Caddy, which also proxies
# /api to the API container and gets HTTPS certificates automatically.
# Build from this folder:
#   docker build -t nobacklog-web frontend

FROM node:24-alpine AS build
WORKDIR /app
RUN corepack enable
# patches/ holds the pnpm patchedDependencies the install applies.
COPY package.json pnpm-lock.yaml ./
COPY patches ./patches
RUN pnpm install --frozen-lockfile
COPY . ./
# Empty: the frontend calls the API on its own origin (/api/...), through Caddy.
ARG VITE_API_BASE_URL=""
ENV VITE_API_BASE_URL=$VITE_API_BASE_URL
RUN pnpm build

FROM caddy:2-alpine
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist /srv
