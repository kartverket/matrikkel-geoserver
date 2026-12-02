import type { logger } from "./logger.ts";

export interface TokenClaims {
  sub?: string;
  aud?: string | string[];
  preferred_username?: string;
  email?: string;
  client_id?: string;
  consumer?: { authority?: string; ID?: string };
  realm_access?: {
    roles?: string[];
  };
  [key: string]: unknown;
}

export interface AuthContext {
  claims: TokenClaims;
  method: "keycloak" | "maskinporten" | "basic";
  user: string;
}

export type AppEnv = {
  Variables: {
    auth: AuthContext;
    log: typeof logger;
    requestId: string;
  };
};

export class InvalidCredentialsError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "InvalidCredentialsError";
  }
}

export class UpstreamAuthError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "UpstreamAuthError";
  }
}

export class TokenAudienceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TokenAudienceError";
  }
}

export class TokenVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "TokenVerificationError";
  }
}
