import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ mode }) => {
  // Social previews (WhatsApp, Google) need full image links: set VITE_SITE_URL, e.g. https://yapaaram.com
  const siteUrl = (loadEnv(mode, process.cwd(), 'VITE_').VITE_SITE_URL ?? '').replace(/\/$/, '');
  return {
    plugins: [
      react(),
      {
        name: 'site-url',
        transformIndexHtml: (html: string) => html.replaceAll('%SITE_URL%', siteUrl),
      },
    ],
    server: { port: 5175, strictPort: false },
    build: { outDir: 'dist', sourcemap: false },
  };
});
