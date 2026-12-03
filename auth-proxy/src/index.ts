import { createApp } from "./app.ts";
import { config } from "./config.ts";
import { discoverPasswordGrantIssuer, discoverValidationOnlyIssuer } from "./discovery.ts";
import { logger } from "./logger.ts";
import { TokenCache } from "./tokenCache.ts";

const keycloakProvider = await discoverPasswordGrantIssuer(
  config.keycloakIssuerUrl,
  config.acceptedAudiences,
  config.keycloakClientId,
);
const maskinportenProvider = config.maskinportenIssuerUrl
  ? await discoverValidationOnlyIssuer(
      config.maskinportenIssuerUrl,
      config.maskinportenAcceptedAudiences,
      config.maskinportenScope,
    )
  : undefined;

const app = createApp({
  keycloak: keycloakProvider.provider,
  maskinporten: maskinportenProvider,
  geoserverUrl: config.geoserverUrl,
  healthEndpoint: config.healthEndpoint,
  oidcConfig: keycloakProvider.oidcConfig,
  tokenCache: new TokenCache(),
});

logger.info({ port: config.port, geoserverUrl: config.geoserverUrl }, "proxy listening");

export default {
  port: config.port,
  fetch: app.fetch,
};
