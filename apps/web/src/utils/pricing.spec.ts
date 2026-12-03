import {
  buildWhatsAppDemoUrl,
  calculatePlanQuote,
  formatINR,
  validateIndianPhone,
} from './pricing';

describe('calculatePlanQuote', () => {
  const discounts = { 3: '5', 6: '10', 12: '15' } as const;

  it('computes monthly quote without discount', () => {
    expect(calculatePlanQuote('599.00', 1, discounts)).toEqual({
      monthlyPrice: '599.00',
      months: 1,
      grossTotal: '599.00',
      discountPercent: '0',
      netTotal: '599.00',
      savings: '0.00',
      effectiveMonthly: '599.00',
    });
  });

  it('computes 6-month and 12-month discounted quotes with decimal.js precision', () => {
    const six = calculatePlanQuote('599.00', 6, discounts);
    expect(six.grossTotal).toBe('3594.00');
    expect(six.discountPercent).toBe('10');
    expect(six.netTotal).toBe('3234.60');
    expect(six.savings).toBe('359.40');
    expect(six.effectiveMonthly).toBe('539.10');

    const year = calculatePlanQuote('299.00', 12, discounts);
    expect(year.grossTotal).toBe('3588.00');
    expect(year.netTotal).toBe('3049.80');
    expect(year.savings).toBe('538.20');
    expect(year.effectiveMonthly).toBe('254.15');
  });
});

describe('formatINR', () => {
  it('formats Indian comma grouping cleanly', () => {
    expect(formatINR('299.00')).toBe('₹299');
    expect(formatINR('3234.60')).toBe('₹3,234.60');
    expect(formatINR('114820.00')).toBe('₹1,14,820');
    expect(formatINR('12229.80')).toBe('₹12,229.80');
  });
});

describe('validateIndianPhone & buildWhatsAppDemoUrl', () => {
  it('validates 10-digit Indian mobile numbers', () => {
    expect(validateIndianPhone('9876543210')).toBe(true);
    expect(validateIndianPhone('+91 98765-43210')).toBe(true);
    expect(validateIndianPhone('1234567890')).toBe(false);
    expect(validateIndianPhone('98765')).toBe(false);
  });

  it('builds encoded wa.me URL with shop details', () => {
    const url = buildWhatsAppDemoUrl('+91 98765 43210', {
      name: 'Ramesh',
      phone: '9988776655',
      shopName: 'Sri Sai Kirana',
      city: 'Hyderabad',
      shopType: 'Kirana & General Store',
    });
    expect(url).toContain('https://wa.me/919876543210?text=');
    expect(decodeURIComponent(url)).toContain('Sri Sai Kirana');
    expect(decodeURIComponent(url)).toContain('Hyderabad');
  });
});
