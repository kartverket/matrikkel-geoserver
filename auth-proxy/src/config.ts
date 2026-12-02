import { z } from "zod";

const envSchema = z
  .object({
    KEYCLOAK_ISSUER_URL: z.url(),
    KEYCLOAK_CLIENT_ID: z.string().min(1),
    ACCEPTED_AUDIENCES: z.string().min(1),
    MASKINPORTEN_ISSUER_URL: z.url().optional(),
    MASKINPORTEN_ACCEPTED_AUDIENCES: z.string().min(1).optional(),
    MASKINPORTEN_SCOPE: z.string().min(1).optional(),
    GEOSERVER_URL: z.url(),
    HEALTH_ENDPOINT: z.string().min(1),
    PORT: z.coerce.number().int().positive(),
  })
  .refine((e) => !e.MASKINPORTEN_ISSUER_URL || e.MASKINPORTEN_ACCEPTED_AUDIENCES, {
    path: ["MASKINPORTEN_ACCEPTED_AUDIENCES"],
    message: "required when MASKINPORTEN_ISSUER_URL is set",
  });

const env = envSchema.parse(process.env);

const parseList = (s: string) => s.split(",").map((a) => a.trim());

export const config = {
  keycloakIssuerUrl: env.KEYCLOAK_ISSUER_URL,
  keycloakClientId: env.KEYCLOAK_CLIENT_ID,
  acceptedAudiences: parseList(env.ACCEPTED_AUDIENCES),
  maskinportenIssuerUrl: env.MASKINPORTEN_ISSUER_URL,
  maskinportenAcceptedAudiences: env.MASKINPORTEN_ACCEPTED_AUDIENCES
    ? parseList(env.MASKINPORTEN_ACCEPTED_AUDIENCES)
    : [],
  maskinportenScope: env.MASKINPORTEN_SCOPE,
  geoserverUrl: env.GEOSERVER_URL,
  healthEndpoint: env.HEALTH_ENDPOINT,
  port: env.PORT,
} as const;
