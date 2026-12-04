/**
 * app.json stays the source of truth. This only adds the web base path when the app is built into the one-site
 * bundle (EXPO_BASE_URL=/app), so the shop app can live under /app next to the landing page and the admin.
 */
module.exports = ({ config }) => ({
  ...config,
  experiments: {
    ...config.experiments,
    ...(process.env.EXPO_BASE_URL ? { baseUrl: process.env.EXPO_BASE_URL } : {}),
  },
});
