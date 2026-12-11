export type OrderState =
  | 'AWAITING_ACCEPT'
  | 'AWAITING_PAYMENT'
  | 'IN_KITCHEN'
  | 'PREPARING'
  | 'READY'
  | 'SERVED'
  | 'CANCELLED'
  | 'EXPIRED';

export const STATE_TEXT: Record<OrderState, string> = {
  AWAITING_ACCEPT: 'Waiting for the counter to confirm',
  AWAITING_PAYMENT: 'Complete your payment',
  IN_KITCHEN: 'Sent to the kitchen',
  PREPARING: 'Being prepared',
  READY: 'Ready! It is coming to your table',
  SERVED: 'Served. Enjoy!',
  CANCELLED: 'Cancelled. Please ask at the counter.',
  EXPIRED: 'Payment not completed. Please order again.',
};

export const FINAL_STATES: readonly string[] = ['SERVED', 'CANCELLED', 'EXPIRED'];
export const isFinal = (state: string): boolean => FINAL_STATES.includes(state);

export const stateText = (state: string): string =>
  (STATE_TEXT as Record<string, string>)[state] ?? 'Please ask at the counter';

/** Plain words for what the API can answer. Never a technical message. */
export function errorText(code: string | undefined): string {
  switch (code) {
    case 'SOLD_OUT':
      return 'Sorry, that item just sold out. We removed it from your order.';
    case 'NOT_ON_MENU':
      return 'That item is no longer on the menu. We removed it from your order.';
    case 'RATE_LIMITED':
      return 'Too many orders from this table. Please ask at the counter.';
    case 'SHOP_CLOSED':
      return 'The shop is not taking orders right now. Please ask at the counter.';
    case 'TOO_MANY_LINES':
    case 'TOO_MANY_OF_ONE_ITEM':
      return 'That is too much for one order. Please reduce it, or ask at the counter.';
    default:
      return 'Something went wrong. Please try again, or ask at the counter.';
  }
}

export const NO_MENU = "This table's menu is not available. Please ask at the counter.";
export const OFFLINE = 'No internet. Please check your connection and try again.';
