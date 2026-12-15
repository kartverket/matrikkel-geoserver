FROM dhi.io/bun:1.4.5-alpine-dev@sha256:baf7a9817aa40383c4b1ce09d30d0f66ac009a0f33ad9d38b5a4c4a60c197446 AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM dhi.io/bun:1.4.5-alpine@sha256:fc95e2aed2deaf79cf3071fca2f4d6fdfc58325eea77d62bc793d9db05b8728e
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY src/ ./src/

EXPOSE 80

CMD ["bun", "src/index.ts"]
