import * as SecureStore from 'expo-secure-store';
import { reloadAppAsync } from 'expo';
import { Platform } from 'react-native';
import { useAgriPalette, useMedicalPalette } from './colors';

/**
 * Picks the colours before any screen exists. Screens build their styles once, when their file is first loaded, so
 * a theme can only be chosen at start-up. The last shop type is remembered on the device; after sign-in the app
 * compares it with the shop's real type and restarts once if they differ.
 */
const KEY = 'ksms.theme';
export type ThemeName = 'MEDICAL' | 'AGRI' | 'DEFAULT';

function read(): ThemeName {
  try {
    const v =
      Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) : SecureStore.getItem(KEY);
    return v === 'MEDICAL' ? 'MEDICAL' : v === 'AGRI' ? 'AGRI' : 'DEFAULT';
  } catch {
    return 'DEFAULT';
  }
}

export const appliedTheme: ThemeName = read();
if (appliedTheme === 'MEDICAL') useMedicalPalette();
if (appliedTheme === 'AGRI') useAgriPalette();

export function saveTheme(t: ThemeName): void {
  try {
    if (Platform.OS === 'web') globalThis.localStorage?.setItem(KEY, t);
    else SecureStore.setItem(KEY, t);
  } catch {
    // a failed save only means the colours stay as they are until the next start
  }
}

/** Starts the app over so every screen is created with the new colours. */
export function restartApp(): void {
  if (Platform.OS === 'web') globalThis.location?.reload();
  else void reloadAppAsync();
}
