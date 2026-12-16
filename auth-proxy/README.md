# proxy-ts

Autentiseringsproxy for GeoServer skrevet i TypeScript (Bun + Hono). Proxyen sitter foran GeoServer og krever at alle klienter er autentisert via Keycloak. Den støtter to autentiseringsmetoder: Bearer-tokens (JWT) og Basic auth.

## Autentiseringsflyt

### Bearer token

Klienten henter et JWT fra Keycloak selv (f.eks. via authorization code flow), og sender det som `Authorization: Bearer <token>`.

```mermaid
sequenceDiagram
    participant K as Klient
    participant P as proxy-ts
    participant KC as Keycloak
    participant GS as GeoServer

    K->>P: GET /geoserver/wms<br/>Authorization: Bearer <token>
    P->>KC: Hent JWKS (cachet)
    KC-->>P: Offentlige nøkler
    P->>P: Verifiser signatur, exp, audience
    P->>GS: GET /geoserver/wms<br/>X-Forwarded-User: alice<br/>X-Request-ID: <uuid>
    GS-->>P: 200 OK
    P-->>K: 200 OK
```

### Basic auth

Klienten sender brukernavn og passord som `Authorization: Basic <base64>`. Proxyen gjør en ROPC-utveksling mot Keycloak for å hente et JWT, verifiserer det, og cacher tokenet for gjenbruk.

```mermaid
sequenceDiagram
    participant K as Klient
    participant P as proxy-ts
    participant KC as Keycloak
    participant GS as GeoServer

    K->>P: GET /geoserver/wms<br/>Authorization: Basic <base64>
    P->>P: Sjekk token-cache (miss)
    P->>KC: POST /token<br/>grant_type=password<br/>username=alice&password=***
    KC-->>P: { access_token, expires_in }
    P->>P: Verifiser signatur, exp, audience<br/>Cache token (TTL = expires_in)
    P->>GS: GET /geoserver/wms<br/>X-Forwarded-User: alice<br/>X-Request-ID: <uuid>
    GS-->>P: 200 OK
    P-->>K: 200 OK
```

Ved neste forespørsel med samme credentials: cache-treff → ingen ny Keycloak-forespørsel.

## Oppstrøms-headere

Proxyen rydder opp i `Authorization`-headeren og setter disse mot GeoServer:

| Header | Verdi |
|---|---|
| `X-Forwarded-User` | `preferred_username` fra tokenet, fallback til `sub` |
| `X-Request-ID` | Videresendes hvis allerede satt, ellers generert UUID |

`Authorization`-headeren **slettes** alltid — GeoServer ser aldri klient-credentials.

## Helse-endepunkt

`GET /health` proxyes direkte til GeoServer uten autentisering. Brukes av Kubernetes liveness/readiness-probes og load balancers.

## Miljøvariabler

Alle variabler er påkrevd — proxyen starter ikke uten dem.

| Variabel | Beskrivelse |
|---|---|
| `KEYCLOAK_ISSUER_URL` | Issuer-URL for Keycloak-realmet, f.eks. `https://kc.example.com/realms/matrikkel` |
| `KEYCLOAK_CLIENT_ID` | Klient-ID brukt i OIDC discovery og ROPC-forespørsler |
| `MASKINPORTEN_ISSUER_URL` | Ekstra godkjent utsteder. Kun Bearer-tokens; Basic auth går alltid mot Keycloak |
| `MASKINPORTEN_ACCEPTED_AUDIENCES` | Gyldige `aud`-verdier for den ekstra utstederen.  |
| `MASKINPORTEN_SCOPE` | Scope som må finnes i tokenets `scope`-claim for den ekstra utstederen |
| `ACCEPTED_AUDIENCES` | Komma-separert liste over gyldige `aud`-verdier i JWT, f.eks. `matrikkel-geoserver` |
| `GEOSERVER_URL` | Base-URL til GeoServer, f.eks. `http://localhost:8080` |
| `PORT` | Port proxyen lytter på |
| `SHUTDOWN_DRAIN_SECONDS` | Valgfri, default `15`. Ved SIGTERM svarer `/health` 503 og proxyen tar imot kall i så mange sekunder før den stopper |

Når GeoServer ikke svarer, returnerer proxyen 503 (`ECONNREFUSED`) eller 502 (andre tilkoblingsfeil, f.eks. `ECONNRESET`).
Ved oppstart gjør proxyen OIDC discovery mot `KEYCLOAK_ISSUER_URL/.well-known/openid-configuration` for å hente `token_endpoint` og `jwks_uri` automatisk.

## Kjør lokalt

```bash
bun install
bun --env-file ../.env.dev src/index.ts
```

Eller med eksplisitte variabler:

```bash
KEYCLOAK_ISSUER_URL=https://kc.example.com/realms/matrikkel \
KEYCLOAK_CLIENT_ID=matrikkel-geoserver \
ACCEPTED_AUDIENCES=matrikkel-geoserver \
GEOSERVER_URL=http://localhost:8681 \
PORT=8602 \
bun src/index.ts
```

## Test og lint

```bash
bun test          # kjør alle tester
bun run lint      # Biome linting
bun run lint:fix  # Biome linting med auto-fix
```

## Docker

```bash
docker build -t proxy-ts .
docker run -p 8602:80 \
  -e KEYCLOAK_ISSUER_URL=... \
  -e KEYCLOAK_CLIENT_ID=matrikkel-geoserver \
  -e ACCEPTED_AUDIENCES=matrikkel-geoserver \
  -e GEOSERVER_URL=http://geoserver:8080 \
  -e PORT=80 \
  proxy-ts
```

## Keycloak client
Hvis ikke client er satt opp, gjør følgende:
1. Login i admin panelet
2. Velg realm med brukere
3. Velg clients
4. Legg til client med riktig navn og Direct access grants
5. Velg client scopes og velg < navn >-dedicated og legg til mapper
6. Legg til audience mapper med "included custom audience" med verdi fra accepted audiences.