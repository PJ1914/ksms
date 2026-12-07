/** The parts of React Native's AlertButton this uses (kept local so the Node tests need no react-native). */
export interface DialogButton {
  text?: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
}

/** The browser dialogs the web version uses (injected so tests can fake them). */
export interface BrowserDialogs {
  alert: (text: string) => void;
  confirm: (text: string) => boolean;
}

/**
 * Web version of Alert.alert. React Native Web's Alert.alert does nothing at all, so on the counter
 * computer every "Are you sure?" button silently did nothing. Uses the browser's own dialogs:
 * - no buttons or one: a message, then that button's action;
 * - a cancel button and an action: OK runs the action, Cancel runs the cancel button's action.
 */
export function browserAlert(
  dialogs: BrowserDialogs,
  title: string,
  message?: string,
  buttons?: DialogButton[],
): void {
  const text = message ? `${title}\n\n${message}` : title;
  const list = buttons ?? [];
  if (list.length <= 1) {
    dialogs.alert(text);
    list[0]?.onPress?.();
    return;
  }
  const cancel = list.find((b) => b.style === 'cancel');
  // the action is the last button that is not "cancel" (RN lists cancel first, the action last)
  const action = [...list].reverse().find((b) => b !== cancel);
  if (dialogs.confirm(action?.text ? `${text}\n\nOK = ${action.text}` : text)) action?.onPress?.();
  else cancel?.onPress?.();
}
