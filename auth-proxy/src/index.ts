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
const maskinportenProvider = await discoverValidationOnlyIssuer(
  config.maskinportenIssuerUrl,
  config.maskinportenAcceptedAudiences,
  config.maskinportenScope,
);

let terminating = false;

const app = createApp({
  keycloak: keycloakProvider.provider,
  maskinporten: maskinportenProvider,
  geoserverUrl: config.geoserverUrl,
  healthEndpoint: config.healthEndpoint,
  oidcConfig: keycloakProvider.oidcConfig,
  tokenCache: new TokenCache(),
  isShuttingDown: () => terminating,
});

logger.info({ port: config.port, geoserverUrl: config.geoserverUrl }, "proxy listening");

const server = Bun.serve({
  port: config.port,
  fetch: app.fetch,
});

// /health svarer 503 under nedstenging mens vi fortsatt proxyer, slik at
// endpoints/Istio rekker å fjerne poden før vi slutter å ta imot kall.
async function shutdown(signal: string): Promise<void> {
  if (terminating) return;
  terminating = true;
  logger.info({ signal, drainSeconds: config.shutdownDrainSeconds }, "shutdown started");
  await Bun.sleep(config.shutdownDrainSeconds * 1000);
  await server.stop();
  process.exit(0);
}

process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
