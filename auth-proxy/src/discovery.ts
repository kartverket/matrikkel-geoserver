import { createRemoteJWKSet } from "jose";
import * as oidc from "openid-client";
import type { IdentityProvider } from "./jwt.ts";

export async function discover(issuerUrlString: string, clientId: string) {
  const issuerUrl = new URL(issuerUrlString);
  // openid-client nekter HTTP-requests by default. I produksjon kjøres Keycloak alltid
  // bak HTTPS, men lokalt brukes HTTP. Vi skrur av sjekken kun når URL-en er HTTP.
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  const discoveryOptions =
    issuerUrl.protocol === "http:" ? { execute: [oidc.allowInsecureRequests] } : undefined;
  const oidcConfig = await oidc.discovery(
    issuerUrl,
    clientId,
    undefined,
    undefined,
    discoveryOptions,
  );
  const { issuer, jwks_uri: jwksUri } = oidcConfig.serverMetadata();
  if (!jwksUri) throw new Error(`OIDC discovery for ${issuerUrlString} returned no jwks_uri`);
  return { oidcConfig, issuer, jwks: createRemoteJWKSet(new URL(jwksUri)) };
}

export async function discoverValidationOnlyIssuer(
  issuerUrl: string,
  audiences: string[],
  scope?: string,
): Promise<IdentityProvider> {
  const { issuer, jwks } = await discover(issuerUrl, "unused-validation-only");
  return { issuer, jwks, audiences, scope };
}

export async function discoverPasswordGrantIssuer(
  issuerUrl: string,
  audiences: string[],
  clientId: string,
) {
  const { oidcConfig, issuer, jwks } = await discover(issuerUrl, clientId);
  return { oidcConfig, provider: { issuer, jwks, audiences } satisfies IdentityProvider };
}
