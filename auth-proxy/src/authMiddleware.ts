import type { ErrorHandler } from "hono";
import { createMiddleware } from "hono/factory";
import type * as oidc from "openid-client";
import { verifyBasicAuth, verifyBearerToken } from "./auth.ts";
import type { JwksParam } from "./jwt.ts";
import { logger } from "./logger.ts";
import type { TokenCache } from "./tokenCache.ts";
import type { AppEnv, AuthContext, TokenClaims } from "./types.ts";
import {
  InvalidCredentialsError,
  TokenAudienceError,
  TokenVerificationError,
  UpstreamAuthError,
} from "./types.ts";

export interface BearerDeps {
  jwks: JwksParam;
  acceptedAudiences: string[];
}

export interface BasicDeps extends BearerDeps {
  oidcConfig: oidc.Configuration;
  tokenCache: TokenCache;
}

function jsonError(status: number, error: string, detail: string, headers?: HeadersInit) {
  return new Response(JSON.stringify({ error, detail }), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function unauthorized(detail: string): Response {
  return jsonError(401, "unauthorized", detail, {
    "WWW-Authenticate": 'Basic realm="matrikkel", Bearer realm="matrikkel"',
  });
}

/**
 * One link in the auth chain. Passes through if the request is already authenticated or
 * `matches` says the header isn't meant for this strategy; otherwise verifies and sets
 * `auth`. Failures throw and are mapped by `authErrorHandler`.
 */
function strategy(
  method: AuthContext["method"],
  matches: (header: string) => boolean,
  verify: (header: string) => Promise<TokenClaims>,
) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const header = c.req.header("Authorization") ?? "";
    if (c.get("auth") || !matches(header)) return next();

    const claims = await verify(header);
    const user = claims.preferred_username ?? claims.sub;
    if (!user) throw new TokenVerificationError("token has no usable subject");

    c.set("auth", { claims, method, user });
    await next();
  });
}

export const bearerAuth = (deps: BearerDeps) =>
  strategy(
    "bearer",
    (header) => header.toLowerCase().startsWith("bearer "),
    (header) => verifyBearerToken(header, deps.jwks, deps.acceptedAudiences),
  );

export const basicAuth = (deps: BasicDeps) =>
  strategy(
    "basic",
    (header) => header.toLowerCase().startsWith("basic "),
    (header) =>
      verifyBasicAuth(header, deps.oidcConfig, deps.tokenCache, deps.jwks, deps.acceptedAudiences),
  );

/** Rejects the request unless one of the preceding strategies authenticated it. */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get("auth")) {
    c.get("log").info({ status: 401 }, "missing or unsupported Authorization header");
    return unauthorized("missing Authorization header");
  }
  await next();
});

export const authErrorHandler: ErrorHandler<AppEnv> = (error, c) => {
  const log = c.get("log") ?? logger;

  if (error instanceof UpstreamAuthError) {
    log.error({ status: 502, err: error }, "upstream auth error");
    return jsonError(502, "bad_gateway", error.message);
  }
  if (error instanceof TokenAudienceError) {
    log.warn({ status: 403, err: error }, "token audience rejected");
    return jsonError(403, "forbidden", error.message);
  }
  if (error instanceof InvalidCredentialsError || error instanceof TokenVerificationError) {
    log.info({ status: 401, err: error }, "authentication failed");
    return unauthorized(error.message);
  }

  log.error({ status: 500, err: error }, "unhandled error");
  return jsonError(500, "server_error", "Internal server error");
};
