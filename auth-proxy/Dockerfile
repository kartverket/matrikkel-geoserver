FROM dhi.io/bun:1.4.5-alpine-dev@sha256:322a3fc98ebbfe220a7398b935b9eaea235beb835480678841002c96a0ea58fb AS deps
WORKDIR /app
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

FROM dhi.io/bun:1.4.5-alpine@sha256:fc95e2aed2deaf79cf3071fca2f4d6fdfc58325eea77d62bc793d9db05b8728e
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY src/ ./src/

EXPOSE 80

CMD ["bun", "src/index.ts"]
