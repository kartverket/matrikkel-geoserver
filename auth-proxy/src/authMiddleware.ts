import type { ErrorHandler } from "hono";
import { createMiddleware } from "hono/factory";
import { decodeJwt } from "jose";
import type * as oidc from "openid-client";
import { verifyBasicAuth, verifyBearerToken } from "./auth.ts";
import type { IdentityProvider } from "./jwt.ts";
import { logger } from "./logger.ts";
import type { TokenCache } from "./tokenCache.ts";
import type { AppEnv, AuthContext, TokenClaims } from "./types.ts";
import {
  InvalidCredentialsError,
  TokenAudienceError,
  TokenVerificationError,
  UpstreamAuthError,
} from "./types.ts";

export interface BasicDeps {
  keycloak: IdentityProvider;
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
    const user = claims.preferred_username ?? claims.consumer?.ID ?? claims.client_id ?? claims.sub;
    if (!user) throw new TokenVerificationError("token has no usable subject");

    c.set("auth", { claims, method, user });
    await next();
  });
}

// `iss` is read unverified and only picks which strategy handles the token; the
// signature is still verified against that strategy's own keys.
function isBearerFrom(issuer: string) {
  return (header: string) => {
    if (!header.toLowerCase().startsWith("bearer ")) return false;
    try {
      return decodeJwt(header.slice(7).trim()).iss === issuer;
    } catch {
      return false;
    }
  };
}

const bearer = (method: AuthContext["method"], provider?: IdentityProvider) =>
  strategy(
    method,
    (header) => !!provider && isBearerFrom(provider.issuer)(header),
    (header) => verifyBearerToken(header, [provider!]),
  );

export const keycloakBearerAuth = (provider: IdentityProvider) => bearer("keycloak", provider);

export const maskinportenBearerAuth = (provider?: IdentityProvider) =>
  bearer("maskinporten", provider);

export const basicAuth = (deps: BasicDeps) =>
  strategy(
    "basic",
    (header) => header.toLowerCase().startsWith("basic "),
    (header) => verifyBasicAuth(header, deps.oidcConfig, deps.tokenCache, [deps.keycloak]),
  );

/** Rejects the request unless one of the preceding strategies authenticated it. */
export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  if (!c.get("auth")) {
    c.get("log").info({ status: 401 }, "missing, unsupported or untrusted credentials");
    return unauthorized("missing or unsupported credentials");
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
