import { setAudioModeAsync, useAudioPlayer } from 'expo-audio';
import { useCallback, useEffect } from 'react';
import { Platform, Vibration } from 'react-native';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const SOUND = require('../../assets/sounds/new-order.wav') as number;

/**
 * The new-order alert: a short bundled sound plus vibration. The sound is asked to play even when the phone's
 * ring switch is on silent (where the system allows it); vibration is the fallback, so the shop should also keep
 * the phone's volume up. Never throws.
 */
export function useRinger(): () => void {
  const player = useAudioPlayer(SOUND);
  useEffect(() => {
    void setAudioModeAsync({ playsInSilentMode: true }).catch(() => undefined);
  }, []);
  return useCallback(() => {
    try {
      if (Platform.OS !== 'web') Vibration.vibrate([0, 400, 200, 400]);
      void player.seekTo(0);
      player.play();
    } catch {
      // the alert is a nicety on top of the visible badge; a failure must never break the screen
    }
  }, [player]);
}

/** Rings now and every few seconds while `on` is true (the kitchen: until someone taps the card). */
export function useRepeatingRinger(on: boolean, everyMs = 3000): void {
  const ring = useRinger();
  useEffect(() => {
    if (!on) return;
    ring();
    const t = setInterval(ring, everyMs);
    return () => clearInterval(t);
  }, [on, everyMs, ring]);
}
