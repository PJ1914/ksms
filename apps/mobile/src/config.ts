import Constants from 'expo-constants';

const DEFAULT_API_URL = 'http://localhost:3000/api/v1';

/**
 * Resolve the API base URL.
 *
 * Priority:
 * 1. Explicit `EXPO_PUBLIC_API_URL` (staging/production builds, tunnels, or manual override).
 * 2. Metro bundler host from `Constants.expoConfig.hostUri` (auto-detects the PC's LAN IP in dev).
 * 3. `http://localhost:3000/api/v1` fallback.
 */
export function resolveApiUrl(
  envUrl: string | undefined,
  hostUri: string | null | undefined,
): string {
  const explicit = envUrl?.trim();
  if (explicit) {
    return explicit.replace(/\/+$/, '');
  }

  const rawHost = hostUri?.trim();
  if (rawHost) {
    const withoutScheme = rawHost.replace(/^[a-z]+:\/\//i, '').split('/')[0] ?? '';
    const host = withoutScheme.startsWith('[')
      ? withoutScheme.replace(/\]:\d+$/, ']')
      : (withoutScheme.split(':')[0] ?? '');
    if (host) {
      return `http://${host}:3000/api/v1`;
    }
  }

  return DEFAULT_API_URL;
}

/**
 * Where the app finds the API.
 * In local dev, leave EXPO_PUBLIC_API_URL unset in apps/mobile/.env to auto-detect your PC's LAN IP
 * from Expo's Metro hostUri. Set EXPO_PUBLIC_API_URL explicitly for staging/production builds.
 * EXPO_PUBLIC_* values are bundled into the app and are public: never put secrets here.
 */
export const API_URL = resolveApiUrl(
  process.env.EXPO_PUBLIC_API_URL,
  Constants.expoConfig?.hostUri,
);
