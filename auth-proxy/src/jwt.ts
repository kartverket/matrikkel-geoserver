import { errors, type JWTPayload, type JWTVerifyGetKey, jwtVerify } from "jose";
import type { TokenClaims } from "./types.ts";
import { TokenAudienceError, TokenVerificationError } from "./types.ts";

export interface IdentityProvider {
  issuer: string;
  jwks: JWTVerifyGetKey;
  audiences: string[];
  scope?: string;
}

export async function verifyJwt(
  token: string,
  identityProvider: IdentityProvider,
): Promise<TokenClaims> {
  try {
    const { payload } = await jwtVerify(token, identityProvider.jwks, {
      algorithms: ["RS256"],
      issuer: identityProvider.issuer,
      audience: identityProvider.audiences,
    });
    if (identityProvider.scope) {
      validateScope(identityProvider.scope, payload);
    }

    return payload as unknown as TokenClaims;
  } catch (error) {
    if (error instanceof errors.JWTClaimValidationFailed && error.claim === "aud") {
      throw new TokenAudienceError("token audience mismatch");
    }
    if (error instanceof TokenVerificationError) throw error;
    const message = error instanceof Error ? error.message : "token verification failed";
    throw new TokenVerificationError(message);
  }
}

function validateScope(trustedScope: string, payload: JWTPayload) {
  const scopes = typeof payload.scope === "string" ? payload.scope.split(" ") : [];
  if (!scopes.includes(trustedScope)) {
    throw new TokenVerificationError("missing required scope");
  }
}
