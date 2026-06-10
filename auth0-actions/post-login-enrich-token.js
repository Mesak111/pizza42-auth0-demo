/**
 * Auth0 Post-Login Action: Enrich Tokens for Pizza 42
 *
 *  - Adds email_verified to the ACCESS token  → API enforces the order gate
 *  - Adds order history to the ID token        → SPA displays past orders
 *
 * Deploy: Auth0 Dashboard → Actions → Triggers → post-login →
 *         open "Enrich Pizza 42 Tokens" → paste → Deploy.
 */
exports.onExecutePostLogin = async (event, api) => {
  const namespace = "https://pizza42.com";

  // email_verified on the access token (the API checks this server-side)
  api.accessToken.setCustomClaim(
    `${namespace}/email_verified`,
    event.user.email_verified
  );

  // order history on the ID token (read from app_metadata)
  const orders = event.user.app_metadata?.orders || [];
  api.idToken.setCustomClaim(`${namespace}/orders`, orders);

  // dietary preference on the ID token (read from user_metadata)
  api.idToken.setCustomClaim(
    `${namespace}/vegetarian`,
    event.user.user_metadata?.vegetarian === true
  );
};
