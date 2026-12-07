import { browserAlert } from './browser-alert';

function fakeDialogs(answer: boolean) {
  const shown: string[] = [];
  return {
    shown,
    dialogs: {
      alert: (t: string) => void shown.push(`alert:${t}`),
      confirm: (t: string) => {
        shown.push(`confirm:${t}`);
        return answer;
      },
    },
  };
}

describe('browserAlert (web version of Alert.alert)', () => {
  it('shows a plain message when there are no buttons', () => {
    const f = fakeDialogs(true);
    browserAlert(f.dialogs, 'Password changed', 'Please sign in again.');
    expect(f.shown).toEqual(['alert:Password changed\n\nPlease sign in again.']);
  });

  it('runs the only button after the message', () => {
    const f = fakeDialogs(true);
    const onPress = jest.fn();
    browserAlert(f.dialogs, 'Done', undefined, [{ text: 'OK', onPress }]);
    expect(f.shown).toEqual(['alert:Done']);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('runs the action when the user presses OK', () => {
    const f = fakeDialogs(true);
    const del = jest.fn();
    const keep = jest.fn();
    browserAlert(f.dialogs, 'Delete category?', 'Remove "Rice"?', [
      { text: 'Keep', style: 'cancel', onPress: keep },
      { text: 'Delete', style: 'destructive', onPress: del },
    ]);
    expect(f.shown).toEqual(['confirm:Delete category?\n\nRemove "Rice"?\n\nOK = Delete']);
    expect(del).toHaveBeenCalledTimes(1);
    expect(keep).not.toHaveBeenCalled();
  });

  it('runs the cancel button (not the action) when the user presses Cancel', () => {
    const f = fakeDialogs(false);
    const del = jest.fn();
    const keep = jest.fn();
    browserAlert(f.dialogs, 'Delete?', undefined, [
      { text: 'Keep', style: 'cancel', onPress: keep },
      { text: 'Delete', style: 'destructive', onPress: del },
    ]);
    expect(del).not.toHaveBeenCalled();
    expect(keep).toHaveBeenCalledTimes(1);
  });
});
