/**
 * Auth0 Post-Login Action: Enrich Tokens for Pizza 42
 *
 *  - Adds email_verified + place:order permission to the ACCESS token (API gate + scope)
 *  - Adds order history and dietary preference to the ID token (SPA display)
 *
 * Deploy: Auth0 Dashboard → Actions → Triggers → post-login →
 *         open "Enrich Pizza 42 Tokens" → paste → Deploy.
 */
exports.onExecutePostLogin = async (event, api) => {
  const namespace = "https://pizza42.com";

  api.accessToken.setCustomClaim(
    `${namespace}/email_verified`,
    event.user.email_verified
  );

  api.accessToken.setCustomClaim(`${namespace}/permissions`, ["place:order"]);

  const orders = event.user.app_metadata?.orders || [];
  api.idToken.setCustomClaim(`${namespace}/orders`, orders);

  // dietary preference from user_metadata
  api.idToken.setCustomClaim(
    `${namespace}/vegetarian`,
    event.user.user_metadata?.vegetarian === true
  );
};
