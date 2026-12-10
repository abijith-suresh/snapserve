FROM docker.io/oven/bun:1.4.1-alpine AS build

WORKDIR /app

# Dependencies first: this layer is reused until the lockfile changes.
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile

COPY . .
RUN bun run build

FROM docker.io/nginxinc/nginx-unprivileged:stable-alpine

# The image entrypoint renders templates/*.template into conf.d, substituting only defined env vars,
# so nginx variables such as $http_host are left alone. NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1 sets
# NGINX_LOCAL_RESOLVERS from the container's resolv.conf (127.0.0.11 on Docker, the gateway on Podman).
ENV NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
COPY deploy/default.conf.template /etc/nginx/templates/default.conf.template
COPY deploy/security-headers.conf /etc/nginx/snippets/security-headers.conf
COPY --from=build /app/dist /usr/share/nginx/html

EXPOSE 8080
