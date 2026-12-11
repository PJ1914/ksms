/**
 * Small pure rules for the agri screens, kept free of React so they are unit tested. The server enforces the
 * same rules; these only give the cashier the message before the bill is sent.
 */

/** A 12-digit number (spaces or dashes allowed) is what an Aadhaar number looks like. */
export function looksLikeAadhaar(value: string): boolean {
  return /^\d{12}$/.test(value.replace(/[\s-]/g, ''));
}

/** A message when the typed PoS receipt number cannot be used, else null. Empty is fine. */
export function posReceiptProblem(value: string): string | null {
  const v = value.trim();
  if (!v) return null;
  if (looksLikeAadhaar(v)) return 'Do not type an Aadhaar number. Enter the PoS receipt number.';
  if (!/^[A-Za-z0-9][A-Za-z0-9/-]{2,39}$/.test(v)) {
    return 'The receipt number is 3 to 40 letters, digits, "/" or "-".';
  }
  return null;
}

/** The unit a village is shown under when a farmer has none. */
export const NO_VILLAGE = 'No village';

/** "3 farmers" / "1 farmer". */
export const farmersLabel = (n: number) => `${n} ${n === 1 ? 'farmer' : 'farmers'}`;

/** Days from `today` to `date` (both YYYY-MM-DD): negative when the date has passed. */
export function daysUntil(date: string, today: string): number {
  return Math.round(
    (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000,
  );
}

/** "Overdue by 5 days", "Due today", "Due in 12 days". */
export function dueLabel(date: string | null, today: string): string {
  if (!date) return 'No due date';
  const d = daysUntil(date, today);
  if (d < 0) return `Overdue by ${-d} ${-d === 1 ? 'day' : 'days'}`;
  if (d === 0) return 'Due today';
  return `Due in ${d} ${d === 1 ? 'day' : 'days'}`;
}

/** The toxicity colour of a pesticide as a label and tone for a badge. */
export function toxicityTone(label: string | null | undefined): {
  text: string;
  tone: 'bad' | 'warn' | 'good' | 'neutral';
} {
  switch (label) {
    case 'RED':
      return { text: 'Red: extremely toxic', tone: 'bad' };
    case 'YELLOW':
      return { text: 'Yellow: highly toxic', tone: 'warn' };
    case 'BLUE':
      return { text: 'Blue: moderately toxic', tone: 'neutral' };
    case 'GREEN':
      return { text: 'Green: slightly toxic', tone: 'good' };
    default:
      return { text: '', tone: 'neutral' };
  }
}

export const KIND_LABELS: Record<string, string> = {
  FERTILIZER: 'Fertilizer',
  MICRONUTRIENT: 'Micronutrient',
  BIO_FERTILIZER: 'Bio fertilizer',
  PESTICIDE: 'Pesticide',
  BIO_PESTICIDE: 'Bio pesticide',
  SEED: 'Seed',
  TOOL: 'Tool / sprayer',
  OTHER: 'Other',
};

export const kindLabel = (k: string | null | undefined) => (k ? (KIND_LABELS[k] ?? k) : '');
