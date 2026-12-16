import { afterEach, beforeAll, describe, expect, it, mock, spyOn } from "bun:test";
import type { KeyLike } from "jose";
import { generateKeyPair, SignJWT } from "jose";
import * as oidc from "openid-client";
import { createApp } from "../src/app.ts";
import { TokenCache } from "../src/tokenCache.ts";

let privateKey: KeyLike;
let publicKey: KeyLike;

async function signToken(claims: Record<string, unknown>): Promise<string> {
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer("http://mock-keycloak")
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(privateKey);
}

function makeMockOidcConfig(accessToken: string | null): oidc.Configuration {
  const config = new oidc.Configuration(
    {
      issuer: "http://mock-keycloak",
      token_endpoint: "http://mock-keycloak/token",
      jwks_uri: "http://mock-keycloak/certs",
    },
    "test-client",
  );
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  oidc.allowInsecureRequests(config);
  config[oidc.customFetch] = async () => {
    if (!accessToken) return Response.json({ error: "invalid_grant" }, { status: 401 });
    return Response.json({ access_token: accessToken, token_type: "Bearer" });
  };
  return config;
}

beforeAll(async () => {
  const kp = await generateKeyPair("RS256");
  privateKey = kp.privateKey;
  publicKey = kp.publicKey;
});

function makeApp(keycloakToken: string | null = null, isShuttingDown = () => false) {
  return createApp({
    keycloak: {
      issuer: "http://mock-keycloak",
      jwks: async () => publicKey,
      audiences: ["matrikkel-geoserver"],
    },
    maskinporten: {
      issuer: "http://mock-maskinporten",
      jwks: async () => publicKey,
      audiences: ["matrikkel-geoserver"],
      scope: "kartverket:matrikkel",
    },
    geoserverUrl: "http://mock-geoserver",
    healthEndpoint: "/mock-health",
    oidcConfig: makeMockOidcConfig(keycloakToken),
    tokenCache: new TokenCache(),
    isShuttingDown,
  });
}

describe("Bearer token auth", () => {
  it("forwards request to GeoServer with valid token", async () => {
    const fetchSpy = spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("ok", { status: 200 }),
    );
    const token = await signToken({
      sub: "u1",
      preferred_username: "alice",
      aud: "matrikkel-geoserver",
    });
    const res = await makeApp().request("/geoserver/wms", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(200);
    fetchSpy.mockRestore();
  });

  it("returns 401 with no Authorization header", async () => {
    const res = await makeApp().request("/geoserver/wms");
    expect(res.status).toBe(401);
    expect(res.headers.get("WWW-Authenticate")).toContain("Bearer");
  });

  it("returns 401 for expired token", async () => {
    const expired = await new SignJWT({ sub: "u1", aud: "matrikkel-geoserver" })
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer("http://mock-keycloak")
      .setIssuedAt(Math.floor(Date.now() / 1000) - 7200)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 3600)
      .sign(privateKey);
    const res = await makeApp().request("/geoserver/wms", {
      headers: { Authorization: `Bearer ${expired}` },
    });
    expect(res.status).toBe(401);
  });

  it("returns 403 when token audience does not match", async () => {
    const token = await signToken({ sub: "u1", aud: "other-service" });
    const res = await makeApp().request("/geoserver/wms", {
      headers: { Authorization: `Bearer ${token}` },
    });
    expect(res.status).toBe(403);
  });
});

describe("X-Request-ID", () => {
  async function forwardedRequestId(header: string | undefined): Promise<string | null> {
    const fetchSpy = spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("ok", { status: 200 }),
    );
    const token = await signToken({
      sub: "u1",
      preferred_username: "alice",
      aud: "matrikkel-geoserver",
    });
    const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
    if (header !== undefined) headers["X-Request-ID"] = header;
    await makeApp().request("/geoserver/wms", { headers });
    const [input, init] = fetchSpy.mock.calls[0] as [RequestInfo | URL, RequestInit | undefined];
    fetchSpy.mockRestore();
    return new Headers(init?.headers ?? (input as Request).headers).get("X-Request-ID");
  }

  it("forwards a valid request id", async () => {
    expect(await forwardedRequestId("abc-123")).toBe("abc-123");
  });

  it("generates a request id when missing or invalid", async () => {
    for (const header of [undefined, "bad value", `${"a".repeat(129)}`]) {
      const id = await forwardedRequestId(header);
      expect(id).not.toBe(header ?? null);
      expect(id).toMatch(/^[0-9a-f-]{36}$/);
    }
  });
});

describe("Basic auth", () => {
  it("forwards request to GeoServer with valid credentials", async () => {
    const fetchSpy = spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("ok", { status: 200 }),
    );
    const token = await signToken({
      sub: "u1",
      preferred_username: "alice",
      aud: "matrikkel-geoserver",
    });
    const res = await makeApp(token).request("/geoserver/wms", {
      headers: { Authorization: `Basic ${btoa("alice:secret")}` },
    });
    expect(res.status).toBe(200);
    fetchSpy.mockRestore();
  });

  it("returns 401 when Keycloak rejects credentials", async () => {
    const res = await makeApp(null).request("/geoserver/wms", {
      headers: { Authorization: `Basic ${btoa("wrong:password")}` },
    });
    expect(res.status).toBe(401);
  });
});

describe("Maskinporten bearer auth", () => {
  const sign = (claims: Record<string, unknown>) =>
    new SignJWT(claims)
      .setProtectedHeader({ alg: "RS256" })
      .setIssuer("http://mock-maskinporten")
      .setIssuedAt()
      .setExpirationTime("1h")
      .sign(privateKey);

  const bearer = (token: string) => ({ Authorization: ["Bearer", token].join(" ") });

  it("forwards a valid Maskinporten token without sub", async () => {
    const fetchSpy = spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("ok", { status: 200 }),
    );
    const token = await sign({
      aud: "matrikkel-geoserver",
      scope: "kartverket:matrikkel",
      consumer: { authority: "iso6523-actorid-upis", ID: "0192:991825827" },
    });
    const res = await makeApp(null).request("/geoserver/wms", { headers: bearer(token) });
    expect(res.status).toBe(200);
    fetchSpy.mockRestore();
  });

  it("returns 401 when the required scope is missing", async () => {
    const token = await sign({ aud: "matrikkel-geoserver", scope: "other:scope", client_id: "c1" });
    const res = await makeApp(null).request("/geoserver/wms", { headers: bearer(token) });
    expect(res.status).toBe(401);
  });

  it("returns 401 for a malformed bearer token", async () => {
    const res = await makeApp(null).request("/geoserver/wms", {
      headers: bearer("not-a-jwt"),
    });
    expect(res.status).toBe(401);
  });
});

describe("upstream failures and shutdown", () => {
  afterEach(() => mock.restore());

  const connError = (code: string) => Object.assign(new TypeError(code), { code });

  it("returns 503 from /health when GeoServer refuses connections", async () => {
    spyOn(global, "fetch").mockRejectedValueOnce(connError("ECONNREFUSED"));
    const res = await makeApp().request("/health");
    expect(res.status).toBe(503);
  });

  it("returns 503 from /health during shutdown without calling GeoServer", async () => {
    const fetchSpy = spyOn(global, "fetch");
    const res = await makeApp(null, () => true).request("/health");
    expect(res.status).toBe(503);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it.each([
    ["ECONNREFUSED", 503],
    ["ECONNRESET", 502],
  ])("maps %s from GeoServer to %d", async (code, status) => {
    spyOn(global, "fetch").mockRejectedValueOnce(connError(code));
    const token = await signToken({
      sub: "u1",
      preferred_username: "a",
      aud: "matrikkel-geoserver",
    });
    const res = await makeApp().request("/geoserver/wms", {
      headers: { Authorization: ["Bearer", token].join(" ") },
    });
    expect(res.status).toBe(status);
  });
});
