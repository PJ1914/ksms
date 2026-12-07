import { Alert, Platform, type AlertButton } from 'react-native';
import { browserAlert } from './browser-alert';

/** Drop-in for Alert.alert that also works in the web version (counter computer). */
export function showAlert(title: string, message?: string, buttons?: AlertButton[]): void {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    browserAlert(
      { alert: (t) => window.alert(t), confirm: (t) => window.confirm(t) },
      title,
      message,
      buttons?.map((b) => ({
        text: b.text,
        style: b.style,
        onPress: b.onPress ? () => void (b.onPress as () => unknown)() : undefined,
      })),
    );
    return;
  }
  Alert.alert(title, message, buttons);
}
