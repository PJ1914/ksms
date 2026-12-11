import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

/**
 * The customer QR menu (Food F3). Served at /m/ on the main site. Build-time settings:
 *   VITE_API_URL     the API's https URL ending in /api/v1 (required for a real build)
 *   VITE_ONLINE_PAY  "true" once online payment (Food F6) is ready: shows the Pay now button
 */
export default defineConfig(({ mode }) => {
  const apiUrl = (loadEnv(mode, process.cwd(), 'VITE_').VITE_API_URL ?? '').replace(/\/$/, '');
  let origin = "'self'";
  try {
    if (apiUrl) origin = new URL(apiUrl).origin;
  } catch {
    // a bad URL is caught at run time with a plain message; the page then has no API to call
  }
  return {
    base: '/m/',
    plugins: [
      react(),
      {
        name: 'csp-api-origin',
        transformIndexHtml: (html: string) => html.replaceAll('%API_ORIGIN%', origin),
      },
    ],
    server: { port: 5176, strictPort: false },
    build: { outDir: 'dist', sourcemap: false, target: 'es2020' },
  };
});
