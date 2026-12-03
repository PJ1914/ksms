import Decimal from 'decimal.js';

export type BillingMonths = 1 | 3 | 6 | 12;

export interface PlanQuote {
  monthlyPrice: string;
  months: BillingMonths;
  grossTotal: string;
  discountPercent: string;
  netTotal: string;
  savings: string;
  effectiveMonthly: string;
}

const roundMoney = (d: Decimal) => d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/**
 * Mirrors apps/api/src/modules/platform/subscriptions/pricing.ts:
 * monthlyPrice × months, minus the duration discount for 3/6/12 months, using decimal.js end to end.
 */
export function calculatePlanQuote(
  monthlyPrice: string,
  months: BillingMonths,
  durationDiscounts: Partial<Record<BillingMonths, string>>,
): PlanQuote {
  const base = new Decimal(monthlyPrice);
  const gross = roundMoney(base.mul(months));
  const rawPct = durationDiscounts[months];
  const pct = rawPct ? new Decimal(rawPct) : new Decimal(0);
  const clampedPct = pct.gte(0) && pct.lte(100) ? pct : new Decimal(0);
  const net = roundMoney(gross.mul(new Decimal(100).minus(clampedPct)).div(100));
  const savings = roundMoney(gross.minus(net));
  const effectiveMonthly = roundMoney(net.div(months));

  return {
    monthlyPrice: roundMoney(base).toFixed(2),
    months,
    grossTotal: gross.toFixed(2),
    discountPercent: clampedPct.toString(),
    netTotal: net.toFixed(2),
    savings: savings.toFixed(2),
    effectiveMonthly: effectiveMonthly.toFixed(2),
  };
}

/** Indian numbering system formatting (e.g. "12229.80" -> "₹12,229.80", "299.00" -> "₹299"). */
export function formatINR(value: string, showPaise = false): string {
  const d = roundMoney(new Decimal(value));
  const neg = d.isNegative();
  const abs = d.abs();
  const fixed = abs.toFixed(2);
  const [intPart = '0', decPart = '00'] = fixed.split('.');
  const formattedInt =
    intPart.length <= 3
      ? intPart
      : `${intPart.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${intPart.slice(-3)}`;
  const decimalSuffix = showPaise || decPart !== '00' ? `.${decPart}` : '';
  return `${neg ? '-' : ''}₹${formattedInt}${decimalSuffix}`;
}

/** Build a pre-filled WhatsApp demo request URL (works immediately with no backend needed). */
export function buildWhatsAppDemoUrl(
  whatsappNumber: string,
  lead: { name: string; phone: string; shopName: string; city: string; shopType: string },
): string {
  const digits = whatsappNumber.replace(/\D/g, '') || '919876543210';
  const lines = [
    'Namaste Yapaaram team! I would like a free demo.',
    `Name: ${lead.name.trim()}`,
    `Phone: ${lead.phone.trim()}`,
    `Shop: ${lead.shopName.trim()} (${lead.shopType})`,
    lead.city.trim() ? `City: ${lead.city.trim()}` : '',
  ].filter(Boolean);
  return `https://wa.me/${digits}?text=${encodeURIComponent(lines.join('\n'))}`;
}

export function validateIndianPhone(raw: string): boolean {
  const cleaned = raw.replace(/[\s-]/g, '').replace(/^\+91/, '');
  return /^[6-9]\d{9}$/.test(cleaned);
}
