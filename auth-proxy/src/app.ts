import { Hono } from "hono";
import { proxy } from "hono/proxy";
import type * as oidc from "openid-client";
import {
  authErrorHandler,
  basicAuth,
  keycloakBearerAuth,
  maskinportenBearerAuth,
  requireAuth,
} from "./authMiddleware.ts";
import type { IdentityProvider } from "./jwt.ts";
import { logger } from "./logger.ts";
import type { TokenCache } from "./tokenCache.ts";
import type { AppEnv } from "./types.ts";

export interface AppDeps {
  keycloak: IdentityProvider;
  maskinporten: IdentityProvider;
  geoserverUrl: string;
  healthEndpoint: string;
  oidcConfig: oidc.Configuration;
  tokenCache: TokenCache;
}

function internalServerErrorResponse(): Response {
  return new Response(JSON.stringify({ error: "server_error", detail: "Internal server error" }), {
    status: 500,
    headers: { "Content-Type": "application/json" },
  });
}

const VALID_REQUEST_ID = /^[A-Za-z0-9._-]{1,128}$/;

export function resolveRequestId(header: string | undefined): string {
  return header !== undefined && VALID_REQUEST_ID.test(header) ? header : crypto.randomUUID();
}

export function createApp(deps: AppDeps): Hono<AppEnv> {
  const app = new Hono<AppEnv>();

  app.get("/health", () => proxy(`${deps.geoserverUrl.replace(/\/$/, "")}${deps.healthEndpoint}`));

  app.use("*", async (c, next) => {
    // Klientstyrt input som havner i loggene, så den valideres.
    const requestId = resolveRequestId(c.req.header("X-Request-ID"));
    const { pathname, search } = new URL(c.req.url);
    c.set("requestId", requestId);
    c.set(
      "log",
      logger.child({
        requestId,
        method: c.req.method,
        path: pathname + search,
        contentLength: c.req.header("Content-Length") ?? null,
        transferEncoding: c.req.header("Transfer-Encoding") ?? null,
        connection: c.req.header("Connection") ?? null,
        expect: c.req.header("Expect") ?? null,
        hasBody: c.req.raw.body !== null,
        userAgent: c.req.header("User-Agent") ?? null,
      }),
    );
    await next();
  });

  app.onError(authErrorHandler);

  app.use(
    "*",
    keycloakBearerAuth(deps.keycloak),
    maskinportenBearerAuth(deps.maskinporten),
    basicAuth(deps),
    requireAuth,
  );

  app.all("*", async (c) => {
    const start = Date.now();
    const log = c.get("log");
    const requestId = c.get("requestId");
    const { user, method: authMethod } = c.get("auth");
    const { pathname, search } = new URL(c.req.url);
    const upstreamUrl = deps.geoserverUrl.replace(/\/$/, "") + pathname + search;

    const headers = new Headers(c.req.raw.headers);
    headers.delete("Authorization");
    headers.delete("Content-Length");
    headers.delete("Transfer-Encoding");
    headers.set("X-Forwarded-User", user);
    headers.set("X-Request-ID", requestId);

    try {
      const response = await proxy(upstreamUrl, { raw: c.req.raw, headers });
      log.info(
        { status: response.status, authMethod, user, durationMs: Date.now() - start },
        "request proxied",
      );
      return response;
    } catch (error: unknown) {
      log.error(
        { status: 500, authMethod, user, durationMs: Date.now() - start, err: error },
        "proxy error",
      );
      return internalServerErrorResponse();
    }
  });

  return app;
}
