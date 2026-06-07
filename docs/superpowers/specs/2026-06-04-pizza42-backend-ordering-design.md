# Pizza 42 — Backend Ordering (Part B) — Design

**Date:** 2026-06-04
**Scope:** Add a secured order API so "Place Order" really persists an order, gated server-side. Reuses yesterday's Express API (`pizza42-auth0/api/server.js`). Hosted on AWS Lambda (HTTPS Function URL). Also finishes Part C's order-history *display*.

## Goal

Turn the mock "Place Order" button into a real, secured flow:

- The SPA requests an **access token** (JWT) with audience `https://api.pizza42.com` and scope `place:order`.
- A backend **validates** that token (signature via JWKS, audience, issuer), **requires the `place:order` scope**, and **re-checks `email_verified`** server-side — returning **403** otherwise.
- On success it **writes the order** to the user's Auth0 `app_metadata` via the **Management API**.
- The SPA **displays order history** from the `https://pizza42.com/orders` ID-token claim.

This moves the email-verification gate from cosmetic (client-side) to enforced (server-side), and demonstrates OAuth scopes + the Management API.

## Reuse

- **`pizza42-auth0/api/server.js`** is copied in essentially as-is. It already:
  - validates JWTs with `express-oauth2-jwt-bearer` (audience `AUTH0_AUDIENCE`, issuer `https://AUTH0_DOMAIN/`, RS256),
  - enforces the `place:order` scope,
  - re-checks the `https://pizza42.com/email_verified` access-token claim → 403 `EMAIL_NOT_VERIFIED`,
  - writes orders to `app_metadata` via `ManagementClient` (M2M creds), capped at last 10,
  - exposes `POST /api/orders`, `GET /api/orders`, `GET /api/health`.
- **The post-login Action is already live** in the tenant (adds `email_verified` to the access token and `orders` to the ID token). No Action change needed.

## Components

| File | Responsibility |
|---|---|
| `api/server.js` | The Express app (reused). Exports the app for both local listen and Lambda. |
| `api/lambda.js` | Thin `serverless-http` wrapper exporting a Lambda `handler`. |
| `api/package.json` | Deps: express, cors, express-oauth2-jwt-bearer, auth0, dotenv, serverless-http. |
| `api/.env` | Local-only secrets (M2M client id/secret, domain, audience). **Gitignored.** |
| `src/config.js` | Adds `audience`, `scope`, and `apiBaseUrl` (localhost in dev, Lambda URL in prod). |
| `src/app.js` | 3-pizza menu + cart, real `POST /api/orders`, order-history rendering. |
| `src/index.html` | Markup for menu, cart, order result, history list. |

> `server.js` will be adjusted so it **exports the Express `app`** and only calls `app.listen()` when run directly (so the same file works locally and in Lambda).

## The menu (reused from React `OrderPage`)

```
{ id: 1, name: "Margherita",        price: 12.99, emoji: "🧑‍🍳" }
{ id: 2, name: "Pepperoni",         price: 14.99, emoji: "🍕" }
{ id: 3, name: "Developer Special", price: 16.99, emoji: "💻" }
```

## Data flow — placing an order

```
SPA: click Add to cart (x N) → click Place Order
  → if !email_verified  → show banner, STOP (no API call)
  → getTokenSilently({ audience: https://api.pizza42.com, scope: place:order })
  → POST {apiBaseUrl}/api/orders   Authorization: Bearer <jwt>
       body { items:[{id,name,price}], total, date }
  → API: validate JWT (JWKS sig + audience + issuer)
       → require scope place:order            (else 403 INSUFFICIENT_SCOPE)
       → require https://pizza42.com/email_verified !== false  (else 403 EMAIL_NOT_VERIFIED)
       → ManagementClient: read app_metadata.orders, append, slice(-10), update
       → 200 { success, orderId }
  → SPA shows "Order #ORD-xxxx placed!"
```

## Data flow — order history display

- After login, read `user["https://pizza42.com/orders"]` from the ID token (provided by the Action).
- Render a list; if empty → "No orders yet."
- Newly placed orders appear after the next login (the Action re-reads `app_metadata`). A "refresh on next login" note is shown; optionally the SPA may also call `GET /api/orders` for an immediate view (kept optional to avoid scope creep).

## Auth0 configuration (confirm/create)

1. **Custom API**: identifier `https://api.pizza42.com`, signing RS256, permission **`place:order`**.
2. **M2M application** authorized for the **Auth0 Management API**, scopes: `read:users`, `update:users`, `read:users_app_metadata`, `update:users_app_metadata`. Client ID/Secret → `api/.env` (local) and Lambda env vars (prod).
3. **SPA**: already configured; allowed web origins include `http://localhost:8080` and the CloudFront URL.

> Yesterday's attempt likely created #1 and #2. The plan verifies they exist before relying on them; `pizza42-auth0/.env` may already hold the M2M credentials.

## AWS deployment (Lambda + Function URL)

- Package `api/` (with `node_modules`) into a zip; create a Node.js **Lambda** function with handler `lambda.handler`.
- Set **environment variables**: `AUTH0_DOMAIN`, `AUTH0_AUDIENCE`, `AUTH0_M2M_CLIENT_ID`, `AUTH0_M2M_CLIENT_SECRET`.
- Enable a **Function URL** (HTTPS, auth type NONE — the API authorizes via the bearer token itself).
- Configure Function URL **CORS** to allow the CloudFront origin.
- Update `src/config.js` `apiBaseUrl` to the Function URL; re-sync SPA to S3; **CloudFront invalidation**.

## Security notes

- The **real gate** is server-side: scope `place:order` + `email_verified` re-checked on a verified token. The client check remains only as UX.
- The **M2M secret** never leaves the backend — only in `api/.env` (gitignored) and Lambda env vars. Never in the SPA or git.
- The access token becomes a JWT only because the SPA now requests the API **audience**; without it Auth0 returns an opaque token (as observed earlier).

## Error handling

| Condition | Response |
|---|---|
| No/invalid token | 401 (from `express-oauth2-jwt-bearer`) |
| Missing `place:order` scope | 403 `INSUFFICIENT_SCOPE` |
| `email_verified` false | 403 `EMAIL_NOT_VERIFIED` |
| Empty cart | 400 |
| Management API failure | 500 |
| SPA fetch/network error | Inline error message, cart preserved |

## Testing

**Local (API `:3001`, SPA `:8080`):**
1. Verified user → add pizzas → Place Order → 200, "Order #…"; confirm `app_metadata.orders` updated in Auth0 dashboard.
2. Unverified user → Place Order → blocked client-side; and if forced via console, API returns **403 EMAIL_NOT_VERIFIED** (proves server-side gate).
3. Re-login → order history shows the new order.

**Deployed:** repeat against the live CloudFront SPA → Lambda Function URL.

## Step-by-step working order

1. Auth0: confirm/create Custom API + M2M app.
2. Create `api/` (server.js + lambda.js + package.json + .env), `npm install`.
3. Wire SPA (config, menu/cart, POST, history).
4. Local end-to-end test.
5. Deploy Lambda + Function URL; point SPA at it; redeploy SPA + invalidate.
6. Final live test.
