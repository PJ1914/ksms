// Builds the PUBLIC browser frontends into ONE static site, so a single deployment serves both:
//   /        the marketing landing page   (apps/web)
//   /app     the shop app, web version    (apps/mobile, Expo web export)
//   /m       the customer QR menu         (apps/menu; /m/{tableToken}, /m/o/{statusToken})
// The admin console (apps/admin) is deliberately NOT here: it is its own deployment on its own address, so a
// problem in the public pages can never reach the admin session. The API is a server and is deployed separately.
// Output: ./site
import { execSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const run = (cmd, env = {}) => {
  console.log(`\n> ${cmd}`);
  execSync(cmd, { cwd: root, stdio: 'inherit', env: { ...process.env, ...env } });
};
const need = (p) => {
  if (!existsSync(join(root, p))) throw new Error(`Build did not produce ${p}`);
};

run('pnpm -r --filter "./packages/*" build');
// the QR menu calls the API from the browser: VITE_API_URL (ending /api/v1) is baked in, and is the only origin its CSP allows
run('pnpm --filter @ksms/menu build');
// the landing page's "Open Web App" buttons point to the app on the same site
run('pnpm --filter @ksms/web build', { VITE_APP_URL: process.env.VITE_APP_URL || '/app/' });
run('pnpm --filter @ksms/mobile exec expo export --platform web', { EXPO_BASE_URL: '/app' });

need('apps/web/dist/index.html');
need('apps/mobile/dist/index.html');
need('apps/menu/dist/index.html');

const site = join(root, 'site');
rmSync(site, { recursive: true, force: true });
mkdirSync(site, { recursive: true });
cpSync(join(root, 'apps/web/dist'), site, { recursive: true });
cpSync(join(root, 'apps/mobile/dist'), join(site, 'app'), { recursive: true });
cpSync(join(root, 'apps/menu/dist'), join(site, 'm'), { recursive: true });

// a quick self-check: each page must load its files from its own folder, or the site would be blank
const has = (file, text) => readFileSync(join(site, file), 'utf8').includes(text);
if (!has('app/index.html', '/app/'))
  throw new Error('app/index.html does not use the /app base path');
if (!has('m/index.html', '/m/assets/'))
  throw new Error('m/index.html does not use the /m base path');
console.log('\nSite ready in ./site  (/ landing page, /app shop app, /m customer menu)');
