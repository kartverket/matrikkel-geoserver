import { beforeAll, describe, expect, it } from "bun:test";
import type { KeyLike } from "jose";
import { generateKeyPair, SignJWT } from "jose";
import { type IdentityProvider, verifyJwt } from "../src/jwt.ts";
import { TokenVerificationError } from "../src/types.ts";

const ISSUER = "http://mock-maskinporten";
const AUDIENCE = "test-audience";
const SCOPE = "kartverket:matrikkel";

let privateKey: KeyLike;
let identityProvider: IdentityProvider;

const sign = (claims: Record<string, unknown>) =>
  new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(privateKey);

beforeAll(async () => {
  const kp = await generateKeyPair("RS256");
  privateKey = kp.privateKey;
  identityProvider = {
    issuer: ISSUER,
    jwks: async () => kp.publicKey,
    audiences: [AUDIENCE],
    scope: SCOPE,
  };
});

describe("verifyJwt scope", () => {
  it("accepts token containing the required scope", async () => {
    const token = await sign({ scope: `other ${SCOPE}` });
    const claims = await verifyJwt(token, identityProvider);
    expect(claims.iss).toBe(ISSUER);
  });

  it("rejects token missing the required scope", async () => {
    const token = await sign({ scope: "other:scope" });
    await expect(verifyJwt(token, identityProvider)).rejects.toThrow(TokenVerificationError);
  });

  it("rejects token without scope claim", async () => {
    const token = await sign({});
    await expect(verifyJwt(token, identityProvider)).rejects.toThrow("missing required scope");
  });

  it("does not match scope by substring", async () => {
    const token = await sign({ scope: `${SCOPE}:write` });
    await expect(verifyJwt(token, identityProvider)).rejects.toThrow(TokenVerificationError);
  });

  it("skips scope validation when no scope is configured", async () => {
    const noScope = { ...identityProvider, scope: undefined };
    const token = await sign({});
    await expect(verifyJwt(token, noScope)).resolves.toBeDefined();
  });
});
