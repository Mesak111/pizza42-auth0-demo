require("dotenv").config();
const express = require("express");
const cors = require("cors");
const { auth, requiredScopes, InsufficientScopeError } = require("express-oauth2-jwt-bearer");
const { ManagementClient } = require("auth0");

const app = express();

// ── Middleware ──
app.use(cors());
app.use(express.json());

// ── Auth0 JWT validation (Step 8) ──
const jwtCheck = auth({
  audience: process.env.AUTH0_AUDIENCE,
  issuerBaseURL: `https://${process.env.AUTH0_DOMAIN}/`,
  tokenSigningAlg: "RS256",
});

// ── Auth0 Management API client (Step 9) ──
const management = new ManagementClient({
  domain: process.env.AUTH0_DOMAIN,
  clientId: process.env.AUTH0_M2M_CLIENT_ID,
  clientSecret: process.env.AUTH0_M2M_CLIENT_SECRET,
});

// ── Health check ──
app.get("/api/health", (req, res) => {
  res.json({ status: "ok", timestamp: new Date().toISOString() });
});

// ── Scope check middleware that returns JSON errors ──
const checkScope = (scope) => (req, res, next) => {
  const tokenScopes = req.auth?.payload?.scope?.split(" ") || [];
  const tokenPermissions = req.auth?.payload?.permissions || [];
  const customPermissions = req.auth?.payload?.["https://pizza42.com/permissions"] || [];
  if (tokenScopes.includes(scope) || tokenPermissions.includes(scope) || customPermissions.includes(scope)) {
    return next();
  }
  return res.status(403).json({
    message: `Missing required scope: ${scope}`,
    code: "INSUFFICIENT_SCOPE",
  });
};

// ── Place an order (Step 5, 7, 8, 9) ──
app.post(
  "/api/orders",
  jwtCheck,
  checkScope("place:order"),
  async (req, res) => {
    try {
      const userId = req.auth.payload.sub;
      const { items, total, date } = req.body;

      if (!items || items.length === 0) {
        return res.status(400).json({ message: "Order must contain at least one item." });
      }

      // Step 7: Check email_verified claim in the access token
      const emailVerified = req.auth.payload["https://pizza42.com/email_verified"];
      if (emailVerified === false) {
        return res.status(403).json({
          message: "Email verification required before placing an order.",
          code: "EMAIL_NOT_VERIFIED",
        });
      }

      // Build the order record
      const orderId = `ORD-${Date.now().toString(36).toUpperCase()}`;
      const order = {
        orderId,
        items,
        total,
        date: date || new Date().toISOString(),
      };

      // Step 9: Save order to Auth0 user profile (app_metadata)
      const user = await management.users.get({ id: userId });
      const existingOrders = user?.data?.app_metadata?.orders || [];
      const updatedOrders = [...existingOrders, order].slice(-10);

      await management.users.update(
        { id: userId },
        {
          app_metadata: {
            orders: updatedOrders,
            lastOrderDate: order.date,
          },
        }
      );

      console.log(`Order ${orderId} placed for user ${userId}`);

      res.json({
        success: true,
        orderId,
        message: "Order placed successfully!",
      });
    } catch (err) {
      console.error("Order error:", err);
      res.status(500).json({ message: "Failed to place order. Please try again." });
    }
  }
);

// ── Get order history (fallback endpoint) ──
app.get("/api/orders", jwtCheck, async (req, res) => {
  try {
    const userId = req.auth.payload.sub;
    const user = await management.users.get({ id: userId });
    const orders = user?.data?.app_metadata?.orders || [];

    res.json({ orders });
  } catch (err) {
    console.error("Fetch orders error:", err);
    res.status(500).json({ message: "Failed to fetch order history." });
  }
});

// ── Save dietary preference to user_metadata ──
// Any valid token may call this; it writes ONLY the caller's own profile.
app.post("/api/preferences", jwtCheck, async (req, res) => {
  try {
    const userId = req.auth.payload.sub;
    const vegetarian = Boolean(req.body.vegetarian);
    await management.users.update(
      { id: userId },
      { user_metadata: { vegetarian } }
    );
    console.log(`Preference saved for ${userId}: vegetarian=${vegetarian}`);
    res.json({ success: true, vegetarian });
  } catch (err) {
    console.error("Save preference error:", err);
    res.status(500).json({ message: "Failed to save preference." });
  }
});

// ── Global error handler — always return JSON ──
app.use((err, req, res, next) => {
  console.error("API Error:", err.message);
  res.status(err.status || 500).json({
    message: err.message || "Internal server error",
    code: err.code || "SERVER_ERROR",
  });
});

// ── Start server only when run directly (local dev) ──
if (require.main === module) {
  const PORT = process.env.API_PORT || 3001;
  app.listen(PORT, () => {
    console.log(`Pizza 42 API running on port ${PORT}`);
  });
}

// Export the Express app so Lambda (serverless-http) can wrap it.
module.exports = app;
