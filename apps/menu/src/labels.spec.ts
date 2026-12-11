import { ORDER_STATES_FOR_TEST } from './labels.test-support';
import { NO_MENU, STATE_TEXT, errorText, isFinal, stateText } from './labels';

describe('state labels', () => {
  it('has words for every state the server can send', () => {
    for (const s of ORDER_STATES_FOR_TEST) expect(STATE_TEXT[s]).toBeTruthy();
  });

  it('reads as the issue says', () => {
    expect(stateText('AWAITING_ACCEPT')).toBe('Waiting for the counter to confirm');
    expect(stateText('READY')).toBe('Ready! It is coming to your table');
    expect(stateText('SERVED')).toBe('Served. Enjoy!');
  });

  it('falls back to a plain sentence for an unknown state', () => {
    expect(stateText('SOMETHING_NEW')).toBe('Please ask at the counter');
  });

  it('stops polling only on the final states', () => {
    expect(['SERVED', 'CANCELLED', 'EXPIRED'].every(isFinal)).toBe(true);
    expect(['AWAITING_ACCEPT', 'IN_KITCHEN', 'PREPARING', 'READY'].some(isFinal)).toBe(false);
  });

  it('never shows a technical error', () => {
    for (const code of ['SOLD_OUT', 'RATE_LIMITED', 'SHOP_CLOSED', 'WHATEVER', undefined]) {
      expect(errorText(code)).not.toMatch(/error|exception|undefined|\d{3}/i);
    }
    expect(NO_MENU).toContain('ask at the counter');
  });
});
