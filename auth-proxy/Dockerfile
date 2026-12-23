FROM dhi.io/bun:1.4.5-alpine-dev@sha256:a4bd6a6b099cca641a98079962d8f5f8aee1a011555197f1161dff59d8acc89b AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM dhi.io/bun:1.4.5-alpine@sha256:fc95e2aed2deaf79cf3071fca2f4d6fdfc58325eea77d62bc793d9db05b8728e
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY src/ ./src/

EXPOSE 80

CMD ["bun", "src/index.ts"]
