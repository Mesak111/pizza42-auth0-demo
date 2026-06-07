// Public Auth0 identifiers for the Pizza 42 SPA.
// These are NOT secrets — SPA client IDs and domains are meant to be public.
const PIZZA42_IS_LOCAL = location.hostname === "localhost";

window.PIZZA42_CONFIG = {
  domain: "dev-zaxlbhz8mclnvhnw.us.auth0.com",
  clientId: "MouObuJo3oC1LS8xNSYkc4uzFQb5c6t3",
  // Custom API the access token is minted for, + the scope the API requires.
  audience: "https://api.pizza42.com",
  scope: "openid profile email place:order",
  // Local dev hits the local API; production URL is filled in at deploy time (later task).
  apiBaseUrl: PIZZA42_IS_LOCAL
    ? "http://localhost:3001"
    : "https://5u1989a8hl.execute-api.us-east-1.amazonaws.com",
};
