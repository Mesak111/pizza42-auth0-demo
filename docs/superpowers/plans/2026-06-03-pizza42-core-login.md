# Pizza 42 Core Login Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A vanilla-JS single-page app where Pizza 42 customers log in via Auth0 (email/password + Google) and can only "place an order" after verifying their email, hosted on AWS S3 + CloudFront.

**Architecture:** Three static files (`config.js`, `index.html`, `app.js`) using the `@auth0/auth0-spa-js` SDK loaded from a CDN — no build step. Auth0 Universal Login handles authentication; the app reads the `email_verified` claim to gate ordering. Static files are stored privately in S3 and served over HTTPS via CloudFront.

**Tech Stack:** Vanilla JavaScript, `@auth0/auth0-spa-js` v2 (CDN), Auth0 (existing tenant), AWS S3, AWS CloudFront, AWS CLI.

> **Testing note:** No automated test framework — this is a static CDN-based SPA and adding a bundler/test runner would contradict the design. Each task ends with a manual browser or CLI verification step stating the exact expected result. Treat those as the "test passes" gate before committing/continuing.

> **Project root for all paths:** `/Users/daniel/okta-test/pizza42-js-aws`

---

## File Structure

| File | Responsibility |
|---|---|
| `src/config.js` | Public Auth0 identifiers (`domain`, `clientId`). |
| `src/index.html` | UI markup + loads Auth0 SDK from CDN + loads `config.js` and `app.js`. |
| `src/app.js` | Auth logic: init client, handle redirect callback, render profile, enforce email gate, logout. |

Static site files live under `src/` so deployment uploads exactly that folder.

---

## Task 1: Auth0 — create and configure the SPA Application

This task is done in the **Auth0 Dashboard** (browser), not in code. Record the two values it produces; Task 2 needs them.

**Files:** none (console configuration).

- [ ] **Step 1: Create the Application**

In the Auth0 Dashboard → **Applications → Applications → Create Application**.
- Name: `Pizza 42 SPA`
- Type: **Single Page Web Applications**
- Click Create.

- [ ] **Step 2: Record the identifiers**

On the application's **Settings** tab, copy:
- **Domain** (e.g. `your-tenant.us.auth0.com`)
- **Client ID** (e.g. `abc123...`)

Keep these for Task 2. (They are public values — safe to put in front-end code.)

- [ ] **Step 3: Set the allowed URLs (local testing)**

Still on **Settings**, set all three of these to `http://localhost:8080`:
- Allowed Callback URLs
- Allowed Logout URLs
- Allowed Web Origins

Click **Save Changes** at the bottom.

- [ ] **Step 4: Enable Google social login**

Dashboard → **Authentication → Social → Create Connection → Google**. Use the default Auth0 developer keys (fine for a demo). On the connection's **Applications** tab, toggle **Pizza 42 SPA** ON. Save.

- [ ] **Step 5: Verify**

Dashboard → **Authentication → Database** shows a default `Username-Password-Authentication` connection enabled for the app, and **Authentication → Social** shows `google-oauth2` enabled for the app.
Expected: both connections present and toggled ON for `Pizza 42 SPA`.

---

## Task 2: Create `config.js`

**Files:**
- Create: `src/config.js`

- [ ] **Step 1: Write the config file**

Replace the two placeholder values with the Domain and Client ID from Task 1, Step 2.

```javascript
// Public Auth0 identifiers for the Pizza 42 SPA.
// These are NOT secrets — SPA client IDs and domains are meant to be public.
window.PIZZA42_CONFIG = {
  domain: "YOUR_TENANT.us.auth0.com",
  clientId: "YOUR_SPA_CLIENT_ID",
};
```

- [ ] **Step 2: Verify**

Run: `cat src/config.js`
Expected: file prints with your real `domain` and `clientId` (no `YOUR_` placeholders remaining).

- [ ] **Step 3: Commit**

```bash
git add src/config.js
git commit -m "feat: add Auth0 SPA config"
```

---

## Task 3: Create `index.html`

**Files:**
- Create: `src/index.html`

- [ ] **Step 1: Write the HTML**

```html
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Pizza 42</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 640px; margin: 40px auto; padding: 0 16px; }
    h1 { font-size: 2rem; }
    button { font-size: 1rem; padding: 8px 16px; margin-right: 8px; cursor: pointer; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    #profile { margin: 16px 0; }
    .hidden { display: none; }
    .warn { color: #b00; }
    .ok { color: #080; }
  </style>
</head>
<body>
  <h1>🍕 Pizza 42</h1>

  <div id="auth-buttons">
    <button id="btn-login">Log in</button>
    <button id="btn-logout" class="hidden">Log out</button>
  </div>

  <div id="profile" class="hidden">
    <p>Signed in as <strong id="user-name"></strong> (<span id="user-email"></span>)</p>
    <p id="gate-message"></p>
    <button id="btn-order" disabled>Place Order</button>
    <p id="order-result"></p>
  </div>

  <!-- Auth0 SPA SDK v2 from CDN -->
  <script src="https://cdn.auth0.com/js/auth0-spa-js/2.1/auth0-spa-js.production.js"></script>
  <script src="config.js"></script>
  <script src="app.js"></script>
</body>
</html>
```

- [ ] **Step 2: Verify**

Run: `grep -c "auth0-spa-js" src/index.html`
Expected: `1` (the CDN script tag is present).

- [ ] **Step 3: Commit**

```bash
git add src/index.html
git commit -m "feat: add SPA markup and CDN script tags"
```

---

## Task 4: Create `app.js`

**Files:**
- Create: `src/app.js`

- [ ] **Step 1: Write the auth logic**

```javascript
let auth0Client = null;

async function init() {
  try {
    auth0Client = await auth0.createAuth0Client({
      domain: window.PIZZA42_CONFIG.domain,
      clientId: window.PIZZA42_CONFIG.clientId,
      authorizationParams: { redirect_uri: window.location.origin },
    });
  } catch (e) {
    console.error("Auth0 init failed:", e);
    document.body.insertAdjacentHTML(
      "beforeend",
      '<p class="warn">Auth0 failed to initialize. Check config.js.</p>'
    );
    return;
  }

  // Handle the redirect back from Auth0 Universal Login.
  if (location.search.includes("code=") && location.search.includes("state=")) {
    try {
      await auth0Client.handleRedirectCallback();
    } catch (e) {
      console.error("Login callback failed:", e);
      document.getElementById("order-result").textContent =
        "Login failed, please try again.";
    }
    // Remove ?code=...&state=... from the URL bar.
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  await render();
}

async function render() {
  const isAuthenticated = await auth0Client.isAuthenticated();

  document.getElementById("btn-login").classList.toggle("hidden", isAuthenticated);
  document.getElementById("btn-logout").classList.toggle("hidden", !isAuthenticated);
  document.getElementById("profile").classList.toggle("hidden", !isAuthenticated);

  if (!isAuthenticated) return;

  const user = await auth0Client.getUser();
  document.getElementById("user-name").textContent = user.name || user.nickname || "Customer";
  document.getElementById("user-email").textContent = user.email || "";

  const gateMsg = document.getElementById("gate-message");
  const orderBtn = document.getElementById("btn-order");

  if (user.email_verified) {
    gateMsg.textContent = "✅ Email verified — you can place an order.";
    gateMsg.className = "ok";
    orderBtn.disabled = false;
  } else {
    gateMsg.textContent = "⚠️ Please verify your email before ordering.";
    gateMsg.className = "warn";
    orderBtn.disabled = true;
  }
}

// Wire up buttons.
document.getElementById("btn-login").addEventListener("click", () =>
  auth0Client.loginWithRedirect()
);

document.getElementById("btn-logout").addEventListener("click", () =>
  auth0Client.logout({ logoutParams: { returnTo: window.location.origin } })
);

document.getElementById("btn-order").addEventListener("click", () => {
  document.getElementById("order-result").textContent =
    "✅ Order placed! (demo — no backend yet)";
});

init();
```

- [ ] **Step 2: Verify**

Run: `grep -E "loginWithRedirect|email_verified|logout" src/app.js`
Expected: all three strings appear (login, gate, and logout logic are present).

- [ ] **Step 3: Commit**

```bash
git add src/app.js
git commit -m "feat: add login, email-verification gate, and logout logic"
```

---

## Task 5: Local end-to-end test

**Files:** none.

- [ ] **Step 1: Serve the site locally**

```bash
cd src && python3 -m http.server 8080
```
Leave it running; open a browser at `http://localhost:8080`.

> Note: `redirect_uri` is `window.location.origin`, which is `http://localhost:8080` here — matching the Allowed URLs from Task 1, Step 3.

- [ ] **Step 2: Test email/password login + gate (unverified)**

Click **Log in** → on Auth0 Universal Login, **Sign up** with a fresh email/password. After redirect back:
Expected: profile shows; gate message reads "⚠️ Please verify your email before ordering."; **Place Order is disabled**.

- [ ] **Step 3: Test the gate (verified)**

Verify the email (click the link in the Auth0 verification email), then **Log out** and **Log in** again.
Expected: gate message reads "✅ Email verified…"; **Place Order is enabled**; clicking it shows "✅ Order placed! (demo — no backend yet)".

- [ ] **Step 4: Test Google login**

Log out, click **Log in**, choose **Continue with Google**.
Expected: redirect back signed in; because Google emails are pre-verified, the Place Order button is enabled.

- [ ] **Step 5: Stop the server**

Press `Ctrl+C` in the terminal running `http.server`. No commit (no file changes).

---

## Task 6: Deploy static files to S3

**Files:** none (AWS infra). Requires AWS CLI configured (`aws sts get-caller-identity` succeeds).

Pick a globally-unique bucket name; this plan uses `pizza42-js-aws-demo` — substitute your own if taken.

- [ ] **Step 1: Create a private S3 bucket**

```bash
aws s3 mb s3://pizza42-js-aws-demo --region us-east-1
```
Expected: `make_bucket: pizza42-js-aws-demo`.

- [ ] **Step 2: Upload the site**

```bash
aws s3 sync src/ s3://pizza42-js-aws-demo/
```
Expected: three `upload:` lines for `config.js`, `index.html`, `app.js`.

- [ ] **Step 3: Verify**

```bash
aws s3 ls s3://pizza42-js-aws-demo/
```
Expected: lists `app.js`, `config.js`, `index.html`. (Bucket stays private — CloudFront will read it in Task 7.)

---

## Task 7: Put CloudFront in front (HTTPS)

**Files:** none (AWS infra).

- [ ] **Step 1: Create a CloudFront distribution with Origin Access Control**

In the **CloudFront console → Create distribution**:
- Origin domain: select the `pizza42-js-aws-demo` S3 bucket.
- Origin access: **Origin access control settings (recommended)** → create a new OAC → use it.
- Default root object: `index.html`
- Viewer protocol policy: **Redirect HTTP to HTTPS**
- Create distribution.

- [ ] **Step 2: Apply the S3 bucket policy CloudFront generates**

After creation, CloudFront shows a banner: **copy the generated S3 bucket policy** and paste it into the bucket (S3 console → bucket → Permissions → Bucket policy → Edit → paste → Save). This lets only this CloudFront distribution read the private bucket.

- [ ] **Step 3: Wait for deploy and get the URL**

Wait until the distribution status is **Deployed** (a few minutes). Copy its domain name, e.g. `https://d1234abcd.cloudfront.net`.

- [ ] **Step 4: Verify**

Open `https://<your-id>.cloudfront.net` in a browser.
Expected: the Pizza 42 page loads over HTTPS with the **Log in** button. (Login will fail until Task 8 — that's expected.)

---

## Task 8: Wire the live URL into Auth0 and final test

**Files:** none (Auth0 console).

- [ ] **Step 1: Add the CloudFront URL to Auth0 allowed URLs**

In the Auth0 Dashboard → **Applications → Pizza 42 SPA → Settings**, append your CloudFront URL (e.g. `https://d1234abcd.cloudfront.net`) — comma-separated — to all three:
- Allowed Callback URLs
- Allowed Logout URLs
- Allowed Web Origins

**Save Changes.**

- [ ] **Step 2: Final live test**

Open `https://<your-id>.cloudfront.net`, then repeat Task 5's checks against the live site:
Expected: email/password login works; unverified email disables Place Order; verified email (or Google) enables it and "Order placed!" shows.

- [ ] **Step 3: Done**

Core login challenge complete and hosted on AWS. No code commit needed (infra only).

---

## Self-Review

- **Spec coverage:** Universal Login (Task 1,4) ✓; email/password + Google (Task 1,5) ✓; email-verification gate (Task 4 `email_verified`, Task 5 tests) ✓; S3 private + CloudFront HTTPS (Task 6,7) ✓; local-then-deploy working order (Task 5 → 6 → 8) ✓; out-of-scope items (API, Actions, order history) correctly absent ✓.
- **Placeholders:** Only intentional user-supplied values remain (`YOUR_TENANT`, `YOUR_SPA_CLIENT_ID`, bucket name, CloudFront id) — each with explicit instructions to substitute. No `TBD`/`TODO`.
- **Consistency:** `window.PIZZA42_CONFIG` defined in Task 2 and consumed in Task 4; `redirect_uri: window.location.origin` matches the Allowed URLs set in Task 1/8; element IDs in `index.html` (Task 3) match every `getElementById` in `app.js` (Task 4).
