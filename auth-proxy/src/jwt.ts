import { errors, type JWTVerifyGetKey, jwtVerify, type KeyLike } from "jose";
import type { TokenClaims } from "./types.ts";
import { TokenAudienceError, TokenVerificationError } from "./types.ts";

export type JwksParam = KeyLike | JWTVerifyGetKey;

export async function verifyJwt(
  token: string,
  jwks: JwksParam,
  audiences: string[],
): Promise<TokenClaims> {
  try {
    const { payload } = await jwtVerify(token, jwks as KeyLike, {
      algorithms: ["RS256"],
      audience: audiences,
    });
    return payload as unknown as TokenClaims;
  } catch (error) {
    if (error instanceof errors.JWTClaimValidationFailed && error.claim === "aud") {
      throw new TokenAudienceError("token audience mismatch");
    }
    const message = error instanceof Error ? error.message : "token verification failed";
    throw new TokenVerificationError(message);
  }
}
