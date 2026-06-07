# Pizza 42 Backend Ordering Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make "Place Order" real and secure — the SPA gets a scoped access token, an Express API (reused from yesterday, hosted on AWS Lambda) validates it server-side and writes the order to Auth0 `app_metadata`, and the SPA shows order history.

**Architecture:** Reuse `pizza42-auth0/api/server.js` (JWT validation via `express-oauth2-jwt-bearer`, scope `place:order`, server-side `email_verified` re-check, Management API write). Run it locally for testing, then deploy as a single Lambda with an HTTPS Function URL. The vanilla SPA requests audience `https://api.pizza42.com` + scope `place:order`, calls the API, and renders the `https://pizza42.com/orders` ID-token claim.

**Tech Stack:** Node.js/Express, `express-oauth2-jwt-bearer`, `auth0` (Management API), `serverless-http`, AWS Lambda + Function URL, AWS CLI, vanilla JS, `@auth0/auth0-spa-js`.

> **Testing note:** No unit-test runner — this is a reused Express app wired to live Auth0 + AWS. Each task ends with a concrete curl/browser verification with expected output. That's the "pass" gate before committing/continuing.

> **Project root:** `/Users/daniel/okta-test/pizza42-js-aws` · **Reuse source:** `/Users/daniel/okta-test/pizza42-auth0`

---

## File Structure

| File | Responsibility |
|---|---|
| `api/server.js` | Express app (reused + exports app, conditional listen). |
| `api/lambda.js` | `serverless-http` wrapper exporting Lambda `handler`. |
| `api/package.json` | Backend dependencies. |
| `api/.env` | Local secrets (copied from yesterday). Gitignored. |
| `src/config.js` | Adds `audience`, `scope`, `apiBaseUrl` (auto local/prod). |
| `src/index.html` | Menu + cart + order-history markup. |
| `src/app.js` | Scoped client, menu/cart, real order POST, history render. |

---

## Task 1: Verify Auth0 prerequisites

Console verification only — yesterday's setup almost certainly created these (the M2M client ID in `pizza42-auth0/.env` matches the live "Pizza 42 Orders AP (Test Application)", and yesterday's order write succeeded).

**Files:** none.

- [ ] **Step 1: Confirm the Custom API**

Auth0 Dashboard → **Applications → APIs** → open **Pizza 42 Orders API**.
Expected: **Identifier** = `https://api.pizza42.com`; **Permissions** tab lists `place:order`; signing alg RS256.

- [ ] **Step 2: Confirm the M2M app is authorized for the Management API**

Dashboard → **Applications → Applications** → **Pizza 42 Orders AP (Test Application)** → **APIs** tab.
Expected: **Auth0 Management API** is toggled ON with scopes including `read:users`, `update:users`, `read:users_app_metadata`, `update:users_app_metadata`.
(If any are missing, enable them and Save — but yesterday's successful write implies they're present.)

- [ ] **Step 3: Confirm the Action is live**

Dashboard → **Actions → Triggers → post-login**. Expected: the "Enrich Pizza 42 Tokens" action is in the flow. (No change needed.)

---

## Task 2: Scaffold the `api/` backend

**Files:**
- Create: `api/server.js`, `api/lambda.js`, `api/package.json`, `api/.env`

- [ ] **Step 1: Create `api/` and copy the server**

```bash
cd /Users/daniel/okta-test/pizza42-js-aws
mkdir -p api
cp /Users/daniel/okta-test/pizza42-auth0/api/server.js api/server.js
```

- [ ] **Step 2: Make `server.js` export the app + only listen when run directly**

Open `api/server.js`. Replace the final block (currently):

```javascript
// ── Start server ──
const PORT = process.env.API_PORT || 3001;
app.listen(PORT, () => {
  console.log(`Pizza 42 API running on port ${PORT}`);
});
```

with:

```javascript
// ── Start server only when run directly (local dev) ──
if (require.main === module) {
  const PORT = process.env.API_PORT || 3001;
  app.listen(PORT, () => {
    console.log(`Pizza 42 API running on port ${PORT}`);
  });
}

// Export the Express app so Lambda (serverless-http) can wrap it.
module.exports = app;
```

- [ ] **Step 3: Create `api/lambda.js`**

```javascript
const serverless = require("serverless-http");
const app = require("./server");

module.exports.handler = serverless(app);
```

- [ ] **Step 4: Create `api/package.json`**

```json
{
  "name": "pizza42-api",
  "version": "1.0.0",
  "private": true,
  "main": "server.js",
  "scripts": {
    "start": "node server.js"
  },
  "dependencies": {
    "auth0": "^4.3.1",
    "cors": "^2.8.5",
    "dotenv": "^16.4.5",
    "express": "^4.18.2",
    "express-oauth2-jwt-bearer": "^1.6.0",
    "serverless-http": "^3.2.0"
  }
}
```

- [ ] **Step 5: Reuse yesterday's secrets (no printing)**

```bash
cp /Users/daniel/okta-test/pizza42-auth0/.env /Users/daniel/okta-test/pizza42-js-aws/api/.env
```
This brings over `AUTH0_DOMAIN`, `AUTH0_AUDIENCE`, `AUTH0_M2M_CLIENT_ID`, `AUTH0_M2M_CLIENT_SECRET`.

- [ ] **Step 6: Install dependencies**

```bash
cd /Users/daniel/okta-test/pizza42-js-aws/api && npm install
```
Expected: `node_modules/` created; no errors. (`.gitignore` already excludes `api/.env` and `api/node_modules/`.)

- [ ] **Step 7: Commit**

```bash
cd /Users/daniel/okta-test/pizza42-js-aws
git add api/server.js api/lambda.js api/package.json package-lock.json api/package-lock.json
git commit -m "feat(api): add reused Express order API + lambda wrapper"
```
(Note: `api/.env` and `api/node_modules/` are gitignored and will not be staged — verify with `git status` that neither appears.)

---

## Task 3: Local API smoke test

**Files:** none.

- [ ] **Step 1: Start the API**

```bash
cd /Users/daniel/okta-test/pizza42-js-aws/api && npm start
```
Expected: `Pizza 42 API running on port 3001`. Leave it running.

- [ ] **Step 2: Health check (new terminal)**

```bash
curl -s http://localhost:3001/api/health
```
Expected: JSON like `{"status":"ok","timestamp":"..."}`.

- [ ] **Step 3: Confirm the gate rejects unauthenticated calls**

```bash
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://localhost:3001/api/orders \
  -H "Content-Type: application/json" -d '{"items":[],"total":"0"}'
```
Expected: `401` (no token → `express-oauth2-jwt-bearer` rejects). This proves the server-side guard is active. No commit (no file change).

---

## Task 4: Wire SPA config (`config.js`)

**Files:**
- Modify: `src/config.js`

- [ ] **Step 1: Replace `src/config.js` with the scoped config**

```javascript
// Public Auth0 identifiers for the Pizza 42 SPA.
// These are NOT secrets — SPA client IDs and domains are meant to be public.
const PIZZA42_IS_LOCAL = location.hostname === "localhost";

window.PIZZA42_CONFIG = {
  domain: "dev-zaxlbhz8mclnvhnw.us.auth0.com",
  clientId: "MouObuJo3oC1LS8xNSYkc4uzFQb5c6t3",
  // Custom API the access token is minted for, + the scope the API requires.
  audience: "https://api.pizza42.com",
  scope: "openid profile email place:order",
  // Local dev hits the local API; production URL is filled in at deploy time (Task 9).
  apiBaseUrl: PIZZA42_IS_LOCAL ? "http://localhost:3001" : "http://localhost:3001",
};
```

- [ ] **Step 2: Verify**

Run: `grep -E "audience|place:order|apiBaseUrl" src/config.js`
Expected: all three present. (Both `apiBaseUrl` branches are localhost for now; the prod branch is set in Task 9.)

- [ ] **Step 3: Commit**

```bash
git add src/config.js
git commit -m "feat(spa): add API audience, place:order scope, apiBaseUrl"
```

---

## Task 5: Order UI markup (`index.html`)

**Files:**
- Modify: `src/index.html`

- [ ] **Step 1: Replace the `<style>` block** (add menu/cart styles)

Replace the existing `<style>...</style>` with:

```html
  <style>
    body { font-family: system-ui, sans-serif; max-width: 640px; margin: 40px auto; padding: 0 16px; }
    h1 { font-size: 2rem; }
    h3 { margin-top: 24px; }
    button { font-size: 1rem; padding: 8px 16px; margin-right: 8px; cursor: pointer; }
    button:disabled { opacity: 0.5; cursor: not-allowed; }
    #profile { margin: 16px 0; }
    .hidden { display: none; }
    .warn { color: #b00; }
    .ok { color: #080; }
    .menu-item { border: 1px solid #ddd; border-radius: 8px; padding: 10px 14px; margin: 8px 0; display: flex; justify-content: space-between; align-items: center; }
    .menu-item .meta { font-size: 0.95rem; }
    #cart, #orders { list-style: none; padding-left: 0; }
    #cart li, #orders li { padding: 4px 0; border-bottom: 1px solid #eee; }
    #cart-total { font-weight: bold; }
  </style>
```

- [ ] **Step 2: Replace the `#profile` block** with menu + cart + history

Replace the existing `<div id="profile" ...> ... </div>` with:

```html
  <div id="profile" class="hidden">
    <p>Signed in as <strong id="user-name"></strong> (<span id="user-email"></span>)</p>
    <p id="gate-message"></p>

    <h3>Menu</h3>
    <div id="menu"></div>

    <h3>Cart</h3>
    <ul id="cart"></ul>
    <p id="cart-total">Cart is empty.</p>
    <button id="btn-order" disabled>Place Order</button>
    <p id="order-result"></p>

    <h3>Your order history</h3>
    <ul id="orders"></ul>
  </div>
```

- [ ] **Step 3: Verify**

Run: `grep -E "id=\"menu\"|id=\"cart\"|id=\"orders\"" src/index.html`
Expected: all three IDs present.

- [ ] **Step 4: Commit**

```bash
git add src/index.html
git commit -m "feat(spa): add menu, cart, and order-history markup"
```

---

## Task 6: Order logic (`app.js`)

**Files:**
- Modify: `src/app.js` (full rewrite)

- [ ] **Step 1: Replace `src/app.js` entirely**

```javascript
let auth0Client = null;
let cart = [];

const MENU = [
  { id: 1, name: "Margherita", price: 12.99, emoji: "🧑‍🍳" },
  { id: 2, name: "Pepperoni", price: 14.99, emoji: "🍕" },
  { id: 3, name: "Developer Special", price: 16.99, emoji: "💻" },
];

async function init() {
  try {
    auth0Client = await auth0.createAuth0Client({
      domain: window.PIZZA42_CONFIG.domain,
      clientId: window.PIZZA42_CONFIG.clientId,
      authorizationParams: {
        redirect_uri: window.location.origin,
        audience: window.PIZZA42_CONFIG.audience,
        scope: window.PIZZA42_CONFIG.scope,
      },
    });
  } catch (e) {
    console.error("Auth0 init failed:", e);
    document.body.insertAdjacentHTML(
      "beforeend",
      '<p class="warn">Auth0 failed to initialize. Check config.js.</p>'
    );
    return;
  }

  if (location.search.includes("code=") && location.search.includes("state=")) {
    try {
      await auth0Client.handleRedirectCallback();
    } catch (e) {
      console.error("Login callback failed:", e);
      document.getElementById("order-result").textContent = "Login failed, please try again.";
    }
    window.history.replaceState({}, document.title, window.location.pathname);
  }

  renderMenu();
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

  renderOrders(user);
}

function renderMenu() {
  const menu = document.getElementById("menu");
  menu.innerHTML = "";
  MENU.forEach((pizza) => {
    const row = document.createElement("div");
    row.className = "menu-item";
    row.innerHTML =
      `<span class="meta">${pizza.emoji} <strong>${pizza.name}</strong> — $${pizza.price.toFixed(2)}</span>`;
    const btn = document.createElement("button");
    btn.textContent = "Add to cart";
    btn.addEventListener("click", () => addToCart(pizza));
    row.appendChild(btn);
    menu.appendChild(row);
  });
}

function addToCart(pizza) {
  cart.push(pizza);
  renderCart();
}

function renderCart() {
  const list = document.getElementById("cart");
  const totalEl = document.getElementById("cart-total");
  list.innerHTML = "";
  if (cart.length === 0) {
    totalEl.textContent = "Cart is empty.";
    return;
  }
  cart.forEach((item, idx) => {
    const li = document.createElement("li");
    li.textContent = `${item.emoji} ${item.name} — $${item.price.toFixed(2)} `;
    const rm = document.createElement("button");
    rm.textContent = "Remove";
    rm.addEventListener("click", () => {
      cart.splice(idx, 1);
      renderCart();
    });
    li.appendChild(rm);
    list.appendChild(li);
  });
  const total = cart.reduce((s, i) => s + i.price, 0);
  totalEl.textContent = `Total: $${total.toFixed(2)}`;
}

function renderOrders(user) {
  const list = document.getElementById("orders");
  const orders = user["https://pizza42.com/orders"] || [];
  list.innerHTML = "";
  if (orders.length === 0) {
    list.innerHTML = "<li>No orders yet.</li>";
    return;
  }
  orders.slice().reverse().forEach((o) => {
    const names = (o.items || []).map((i) => i.name).join(", ");
    const li = document.createElement("li");
    const d = new Date(o.date).toLocaleDateString();
    li.textContent = `🍕 ${o.orderId} · ${d} · $${o.total} · ${names}`;
    list.appendChild(li);
  });
}

async function placeOrder() {
  const resultEl = document.getElementById("order-result");
  const user = await auth0Client.getUser();

  if (!user.email_verified) {
    resultEl.textContent = "⚠️ Please verify your email before ordering.";
    resultEl.className = "warn";
    return;
  }
  if (cart.length === 0) {
    resultEl.textContent = "Your cart is empty.";
    resultEl.className = "warn";
    return;
  }

  resultEl.textContent = "Placing order…";
  resultEl.className = "";
  try {
    const token = await auth0Client.getTokenSilently();
    const total = cart.reduce((s, i) => s + i.price, 0).toFixed(2);
    const res = await fetch(`${window.PIZZA42_CONFIG.apiBaseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({
        items: cart.map((i) => ({ id: i.id, name: i.name, price: i.price })),
        total,
        date: new Date().toISOString(),
      }),
    });
    const data = await res.json();
    if (res.ok) {
      resultEl.textContent = `✅ Order ${data.orderId} placed! It appears in history after your next login.`;
      resultEl.className = "ok";
      cart = [];
      renderCart();
    } else {
      resultEl.textContent = `❌ ${data.message || "Order failed."}`;
      resultEl.className = "warn";
    }
  } catch (e) {
    console.error("Order error:", e);
    resultEl.textContent = "❌ Network error placing order.";
    resultEl.className = "warn";
  }
}

document.getElementById("btn-login").addEventListener("click", () =>
  auth0Client.loginWithRedirect()
);
document.getElementById("btn-logout").addEventListener("click", () =>
  auth0Client.logout({ logoutParams: { returnTo: window.location.origin } })
);
document.getElementById("btn-order").addEventListener("click", placeOrder);

init();
```

- [ ] **Step 2: Verify**

Run: `grep -E "getTokenSilently|/api/orders|renderOrders|place:order" src/app.js src/config.js`
Expected: token call, API path, history render, and scope all present.

- [ ] **Step 3: Commit**

```bash
git add src/app.js
git commit -m "feat(spa): real order POST with scoped token + cart + history"
```

---

## Task 7: Local end-to-end test

**Files:** none. (API from Task 3 still running on `:3001`.)

- [ ] **Step 1: Serve the SPA locally**

```bash
cd /Users/daniel/okta-test/pizza42-js-aws/src && python3 -m http.server 8080
```
Open `http://localhost:8080`. (Origin `http://localhost:8080` is already in Auth0 Allowed URLs.)

- [ ] **Step 2: Place an order as a verified user**

Log in (Google, or a verified email). Add 1–2 pizzas → **Place Order**.
Expected: "✅ Order ORD-… placed!"; the API terminal logs `Order ORD-… placed for user …`.

- [ ] **Step 3: Confirm it persisted**

Auth0 Dashboard → User Management → Users → your user → **app_metadata**.
Expected: an `orders` array now contains the new order.

- [ ] **Step 4: Confirm history renders after re-login**

Log out → log in again.
Expected: the order shows under **Your order history** (the Action surfaced it into the token).

- [ ] **Step 5: Prove the server-side gate (unverified)**

With an unverified email/password user logged in, in DevTools Console run:
```js
document.getElementById('btn-order').disabled = false;
await (async () => {
  const t = await auth0Client.getTokenSilently();
  const r = await fetch(window.PIZZA42_CONFIG.apiBaseUrl + '/api/orders', {
    method:'POST', headers:{'Content-Type':'application/json','Authorization':'Bearer '+t},
    body: JSON.stringify({ items:[{id:1,name:'Margherita',price:12.99}], total:'12.99', date:new Date().toISOString() })
  });
  console.log(r.status, await r.json());
})();
```
Expected: `403 {message: "Email verification required…", code: "EMAIL_NOT_VERIFIED"}`. This proves the gate is enforced server-side, not just in the UI.

- [ ] **Step 6: Stop both servers**

`Ctrl+C` the SPA server and the API server. No commit.

---

## Task 8: Deploy the API to AWS Lambda

**Files:** none (AWS infra). Region `us-east-1`, account `558410448301`.

- [ ] **Step 1: Create the Lambda execution role**

```bash
aws iam create-role --role-name pizza42-api-lambda-role \
  --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}'
aws iam attach-role-policy --role-name pizza42-api-lambda-role \
  --policy-arn arn:aws:iam::aws:policy/service-role/AWSLambdaBasicExecutionRole
aws iam get-role --role-name pizza42-api-lambda-role --query 'Role.Arn' --output text
```
Expected: prints the role ARN (e.g. `arn:aws:iam::558410448301:role/pizza42-api-lambda-role`).

- [ ] **Step 2: Zip the API (excluding the secret file)**

```bash
cd /Users/daniel/okta-test/pizza42-js-aws/api
rm -f ../pizza42-api.zip
zip -r ../pizza42-api.zip . -x '.env'
cd ..
```
Expected: `pizza42-api.zip` created, includes `server.js`, `lambda.js`, `package.json`, `node_modules/` — **not** `.env`. (`*.zip` is gitignored.)

- [ ] **Step 3: Create the Lambda function (env vars sourced from `.env`, never echoed)**

```bash
cd /Users/daniel/okta-test/pizza42-js-aws
set -a; source api/.env; set +a
aws lambda create-function \
  --function-name pizza42-api \
  --runtime nodejs20.x \
  --handler lambda.handler \
  --role arn:aws:iam::558410448301:role/pizza42-api-lambda-role \
  --zip-file fileb://pizza42-api.zip \
  --timeout 15 --memory-size 256 \
  --environment "Variables={AUTH0_DOMAIN=$AUTH0_DOMAIN,AUTH0_AUDIENCE=$AUTH0_AUDIENCE,AUTH0_M2M_CLIENT_ID=$AUTH0_M2M_CLIENT_ID,AUTH0_M2M_CLIENT_SECRET=$AUTH0_M2M_CLIENT_SECRET}"
```
Expected: JSON with `"FunctionName": "pizza42-api"` and `"State": "Pending"` or `"Active"`.
(If it errors `The role defined for the function cannot be assumed by Lambda`, the IAM role hasn't propagated yet — re-run this same command after a few seconds.)

- [ ] **Step 4: Add a public Function URL (the API authorizes via bearer token itself)**

```bash
aws lambda create-function-url-config --function-name pizza42-api --auth-type NONE \
  --query 'FunctionUrl' --output text
aws lambda add-permission --function-name pizza42-api \
  --statement-id FunctionURLAllowPublicAccess \
  --action lambda:InvokeFunctionUrl --principal '*' --function-url-auth-type NONE
```
Expected: first command prints the HTTPS URL (e.g. `https://abc123.lambda-url.us-east-1.on.aws/`). **Record it** for Task 9.

- [ ] **Step 5: Smoke-test the deployed API**

```bash
curl -s https://<your-function-url-host>/api/health
```
(Use the URL from Step 4; it already ends in `/`, so use `.../api/health`.)
Expected: `{"status":"ok","timestamp":"..."}`. No commit (infra only).

---

## Task 9: Point the live SPA at Lambda + redeploy

**Files:**
- Modify: `src/config.js`

- [ ] **Step 1: Set the production `apiBaseUrl`**

In `src/config.js`, change the `apiBaseUrl` line's **prod branch** to your Function URL **without a trailing slash** (replace `<FUNCTION_URL_HOST>` with the host from Task 8 Step 4):

```javascript
  apiBaseUrl: PIZZA42_IS_LOCAL
    ? "http://localhost:3001"
    : "https://<FUNCTION_URL_HOST>",
```
Example prod value: `https://abc123.lambda-url.us-east-1.on.aws` (no trailing `/` — the code appends `/api/orders`).

- [ ] **Step 2: Re-sync the SPA to S3**

```bash
aws s3 sync /Users/daniel/okta-test/pizza42-js-aws/src/ s3://pizza42-js-aws-558410448301/
```
Expected: `upload:` lines for the changed files.

- [ ] **Step 3: Invalidate the CloudFront cache**

```bash
aws cloudfront create-invalidation --distribution-id E2CTKI61JWTWJW --paths '/*' \
  --query 'Invalidation.Status' --output text
```
Expected: `InProgress`. Wait ~1–2 min for it to complete.

- [ ] **Step 4: Final live test**

Open `https://d1butjxvkuwm0.cloudfront.net`, log in, add pizzas, **Place Order**.
Expected: "✅ Order ORD-… placed!"; after re-login the order shows in history. Unverified users get blocked (and a forced API call returns 403).

- [ ] **Step 5: Commit**

```bash
cd /Users/daniel/okta-test/pizza42-js-aws
git add src/config.js
git commit -m "feat(spa): point production apiBaseUrl at Lambda Function URL"
```

---

## Self-Review

- **Spec coverage:** scoped token (Task 4,6) ✓; server-side JWT validation + `place:order` + `email_verified` 403 (reused server.js, proven Task 3 & 7-5) ✓; Management API write (Task 7-3) ✓; menu/cart (Task 5,6) ✓; order-history display from claim (Task 6 `renderOrders`, Task 7-4) ✓; Auth0 prereqs (Task 1) ✓; Lambda + Function URL + env vars + CORS-via-Express (Task 8) ✓; live wire-up + invalidation (Task 9) ✓.
- **Placeholders:** only intentional user-supplied runtime values — the Lambda Function URL host (Task 9, output of Task 8) and the IAM role ARN (printed in Task 8-1). No `TBD`/`TODO`.
- **Consistency:** `window.PIZZA42_CONFIG` keys (`audience`, `scope`, `apiBaseUrl`) defined in Task 4 are used in Task 6; the claim key `https://pizza42.com/orders` matches the live Action and the token inspected earlier; `place:order` and `https://api.pizza42.com` match `server.js`; element IDs (`menu`, `cart`, `cart-total`, `btn-order`, `order-result`, `orders`) in Task 5 markup match every `getElementById` in Task 6.
- **CORS note:** the API uses `app.use(cors())` (all origins), so the CloudFront origin is allowed and the Function URL needs no separate CORS config.
```
