let auth0Client = null;
let cart = [];
let vegetarian = false;

const MENU = [
  { id: 1, name: "Margherita", price: 12.99, emoji: "🧑‍🍳", veg: true },
  { id: 2, name: "Pepperoni", price: 14.99, emoji: "🍕", veg: false },
  { id: 3, name: "Developer Special", price: 16.99, emoji: "💻", veg: true },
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
  document.getElementById("avatar").classList.toggle("hidden", !isAuthenticated);
  document.getElementById("shop").classList.toggle("hidden", !isAuthenticated);

  if (!isAuthenticated) {
    document.getElementById("profile-panel").classList.add("hidden");
    return;
  }

  const user = await auth0Client.getUser();
  document.getElementById("user-name").textContent = user.name || user.nickname || "Customer";
  document.getElementById("user-email").textContent = user.email || "";

  // Avatar: Google profile picture, else first initial
  const avatar = document.getElementById("avatar");
  if (user.picture) {
    avatar.style.backgroundImage = `url("${user.picture}")`;
    avatar.textContent = "";
  } else {
    avatar.style.backgroundImage = "none";
    avatar.textContent = (user.name || user.email || "U").trim().charAt(0).toUpperCase();
  }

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

  // Dietary preference from user_metadata (surfaced by the Action)
  vegetarian = user["https://pizza42.com/vegetarian"] === true;
  document.getElementById("veg-toggle").checked = vegetarian;
  renderMenu();

  renderOrders(user);
}

function renderMenu() {
  const menu = document.getElementById("menu");
  menu.innerHTML = "";
  MENU.filter((pizza) => !vegetarian || pizza.veg).forEach((pizza) => {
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

async function setVegetarian(value) {
  vegetarian = value;
  renderMenu();
  if (vegetarian) {
    // drop any meat items already in the cart
    cart = cart.filter((i) => i.veg);
    renderCart();
  }
  // Persist to user_metadata via the backend (writes only the caller's own profile)
  try {
    const token = await auth0Client.getTokenSilently();
    await fetch(`${window.PIZZA42_CONFIG.apiBaseUrl}/api/preferences`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ vegetarian }),
    });
  } catch (e) {
    console.error("Save preference failed:", e);
  }
}

document.getElementById("veg-toggle").addEventListener("change", (e) =>
  setVegetarian(e.target.checked)
);

// Avatar opens/closes the profile panel
document.getElementById("avatar").addEventListener("click", () => {
  document.getElementById("profile-panel").classList.toggle("hidden");
});

// Show/hide the decoded ID token inside the panel
document.getElementById("btn-token").addEventListener("click", async () => {
  const pre = document.getElementById("profile-token");
  if (!pre.classList.contains("hidden")) {
    pre.classList.add("hidden"); // toggle off if already shown
    return;
  }
  const claims = await auth0Client.getIdTokenClaims();
  const { __raw, ...readable } = claims; // drop the long raw JWT, show decoded claims
  pre.textContent = JSON.stringify(readable, null, 2);
  pre.classList.remove("hidden");
});

// Decode a JWT's payload (base64url) without verifying — for display only
function decodeJwtPayload(jwt) {
  let p = jwt.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
  p += "=".repeat((4 - (p.length % 4)) % 4);
  return JSON.parse(decodeURIComponent(escape(atob(p))));
}

// Show/hide the decoded ACCESS token (the API token, with permissions)
document.getElementById("btn-access").addEventListener("click", async () => {
  const pre = document.getElementById("access-token");
  if (!pre.classList.contains("hidden")) {
    pre.classList.add("hidden");
    return;
  }
  const token = await auth0Client.getTokenSilently();
  pre.textContent = JSON.stringify(decodeJwtPayload(token), null, 2);
  pre.classList.remove("hidden");
});

init();
