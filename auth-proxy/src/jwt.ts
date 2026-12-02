import { decodeJwt, errors, type JWTPayload, type JWTVerifyGetKey, jwtVerify } from "jose";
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
  identityProviders: IdentityProvider[],
): Promise<TokenClaims> {
  try {
    // `iss` leses uverifisert, og brukes kun til å velge hvilken utsteders nøkler,
    // issuer og audiences tokenet skal verifiseres mot.
    const trusted = identityProviders.find((i) => i.issuer === decodeJwt(token).iss);
    if (!trusted) throw new TokenVerificationError("untrusted issuer");

    const { payload } = await jwtVerify(token, trusted.jwks, {
      algorithms: ["RS256"],
      issuer: trusted.issuer,
      audience: trusted.audiences,
    });
    if (trusted.scope) {
      validateScope(trusted.scope, payload);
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
