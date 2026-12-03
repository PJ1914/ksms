import { rupeesInWords } from './amount-words';

describe('rupeesInWords', () => {
  it.each([
    ['250.00', 'Rupees Two Hundred Fifty Only'],
    ['0.00', 'Rupees Zero Only'],
    ['1234.50', 'Rupees One Thousand Two Hundred Thirty Four and Fifty Paise Only'],
    ['100000.00', 'Rupees One Lakh Only'],
    ['12500000.00', 'Rupees One Crore Twenty Five Lakh Only'],
  ])('%s', (amount, words) => expect(rupeesInWords(amount)).toBe(words));
});
