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
  issuerUrlString: string,
  audiences: string[],
  scope?: string,
): Promise<IdentityProvider> {
  const issuerUrl = new URL(issuerUrlString);
  const metadataUrl = new URL(`/.well-known/oauth-authorization-server`, issuerUrl.origin);

  const response = await fetch(metadataUrl);
  if (!response.ok) {
    throw new Error(`OAuth metadata request failed: ${response.status} ${metadataUrl}`);
  }

  const metadata: unknown = await response.json();
  if (!metadata || typeof metadata !== "object") {
    throw new Error("OAuth metadata response is not an object");
  }

  const { issuer, jwks_uri: jwksUri } = metadata as Record<string, string>;
  if (!jwksUri)
    throw new Error(`OAuth metadata response for ${issuerUrlString} returned no jwks_uri`);

  return {
    issuer,
    jwks: createRemoteJWKSet(new URL(jwksUri)),
    audiences,
    scope,
  };
}

export async function discoverPasswordGrantIssuer(
  issuerUrl: string,
  audiences: string[],
  clientId: string,
) {
  const { oidcConfig, issuer, jwks } = await discover(issuerUrl, clientId);
  return { oidcConfig, provider: { issuer, jwks, audiences } satisfies IdentityProvider };
}
