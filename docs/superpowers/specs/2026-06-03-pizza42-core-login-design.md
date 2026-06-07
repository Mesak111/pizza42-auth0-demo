# Pizza 42 — Core Login (Vanilla JS SPA on AWS) — Design

**Date:** 2026-06-03
**Scope:** First pass — "core login only." No backend API, no order history yet.

## Goal

A small, easy-to-explain single-page web app for the Pizza 42 challenge that:

- Logs users in via **Auth0 Universal Login** (hosted login page).
- Supports **email/password** and **Google social login**.
- Enforces an **email-verification gate**: a user can only "place an order" after their email is verified.
- Is hosted in the user's **AWS account** as a static site (S3 + CloudFront over HTTPS).

Deliberately **out of scope** for this pass (planned for a later pass): a secured Express/Lambda API, custom-scope access tokens, Auth0 Actions adding custom claims, and order history in `app_metadata` via the Management API.

## Why vanilla JS

No build step, no npm, no bundler. Three static files. Every auth concept (login redirect, token, claims, logout, gate) is visible in plain code — ideal for understanding and demoing. The OIDC login flow is identical to a React SPA; only the UI wrapper differs.

## Components

| File | Responsibility | Depends on |
|---|---|---|
| `config.js` | Holds public Auth0 identifiers: `domain`, `clientId`. | — |
| `index.html` | UI: Login button, Logout button, profile area, "Place Order" button, gate message. Loads Auth0 SDK from CDN. | Auth0 SPA SDK (`@auth0/auth0-spa-js` via CDN) |
| `app.js` | Auth logic: init client, handle login redirect callback, read user, enforce gate, logout. | `config.js`, Auth0 SDK |

## Data flow — login

1. User clicks **Login** → `auth0Client.loginWithRedirect()`.
2. Browser navigates to **Auth0 Universal Login**; user authenticates with email/password or Google.
3. Auth0 redirects back to the app URL with an authorization `code`.
4. SDK exchanges the code for tokens (`handleRedirectCallback()`), producing an **ID token** with user claims.
5. App calls `getUser()` and renders the profile.

## Data flow — email-verification gate

1. After login, read `user.email_verified` from the ID token claims.
2. If `false` → show "⚠️ Please verify your email before ordering" and **disable** the Place Order button.
3. If `true` → **enable** the Place Order button. Clicking it shows a mock "✅ Order placed!" confirmation (no backend in this scope).

> Note: client-side gating is sufficient for this demo. In production the gate would also be enforced server-side on the order API (later pass).

## Auth0 configuration (existing tenant)

- **Application**: type *Single Page Application*.
- **Allowed Callback URLs / Logout URLs / Web Origins**: `http://localhost:8080` (local testing) and later the CloudFront HTTPS URL.
- **Connections**: enable **Google** social connection (built-in dev keys acceptable for demo); keep the default database (email/password) connection enabled.

## AWS configuration

- **S3 bucket**: stores the three static files; bucket kept private (no public bucket policy).
- **CloudFront distribution**: serves the S3 content over **HTTPS** using Origin Access Control (OAC). Provides the public `https://<id>.cloudfront.net` URL.
- HTTPS matters because Auth0 redirect-based login should not run over plain HTTP in a hosted environment.

## Error handling

- If `handleRedirectCallback()` errors (e.g., stale code), clear the URL query string and show a generic "Login failed, please try again" message.
- If the Auth0 client fails to initialize (bad config), show a clear console + on-page error so misconfiguration is obvious.

## Testing approach

1. **Local**: serve files at `http://localhost:8080` (e.g., `python3 -m http.server 8080`). Verify: login with email/password, login with Google, gate disabled for unverified email, gate enabled after verification, logout.
2. **Deployed**: after S3+CloudFront deploy, add the CloudFront URL to Auth0 allowed URLs and repeat the verification checklist against the live URL.

## Step-by-step working order

1. Build the three files locally; test against the Auth0 tenant at `localhost:8080`.
2. Deploy files to S3 + CloudFront.
3. Add the CloudFront URL to Auth0 allowed URLs; final live test.
