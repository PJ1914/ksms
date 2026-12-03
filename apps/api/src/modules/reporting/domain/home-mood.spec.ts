import { homeMood, paidHow } from './home-mood';

const base = {
  todayBills: 5,
  today: '1000',
  yesterdaySameTime: '1000',
  bestDay: '5000',
  historyDays: 20,
};

describe('homeMood', () => {
  it('is "open" until the first bill, whatever else is true', () => {
    expect(homeMood({ ...base, todayBills: 0, today: '0' })).toEqual({
      mood: 'open',
      changePercent: null,
    });
  });

  it('judges the day against the same time yesterday, with a 15% band either way', () => {
    expect(homeMood({ ...base, today: '1150' })).toEqual({ mood: 'good', changePercent: 15 });
    expect(homeMood({ ...base, today: '1144' })).toEqual({ mood: 'steady', changePercent: 14 });
    expect(homeMood({ ...base, today: '850' })).toEqual({ mood: 'quiet', changePercent: -15 });
    expect(homeMood({ ...base, today: '856' })).toEqual({ mood: 'steady', changePercent: -14 });
    // the picture always agrees with the number shown: 14.9% is shown as 15%, so it counts as 15%
    expect(homeMood({ ...base, today: '1149' })).toEqual({ mood: 'good', changePercent: 15 });
    expect(homeMood({ ...base, today: '1000' })).toEqual({ mood: 'steady', changePercent: 0 });
  });

  it('rounds the change to a whole percent', () => {
    expect(homeMood({ ...base, today: '1124', yesterdaySameTime: '1000' }).changePercent).toBe(12);
    expect(homeMood({ ...base, today: '1125', yesterdaySameTime: '1000' }).changePercent).toBe(13);
  });

  it('is "steady" with no change figure when yesterday had nothing by this time', () => {
    expect(homeMood({ ...base, yesterdaySameTime: '0' })).toEqual({
      mood: 'steady',
      changePercent: null,
    });
  });

  it('calls it a record only when today so far beats the best of 30 days and there is a week of history', () => {
    expect(homeMood({ ...base, today: '5001' }).mood).toBe('record');
    expect(homeMood({ ...base, today: '5000' }).mood).not.toBe('record'); // equal is not a record
    expect(homeMood({ ...base, today: '5001', historyDays: 6 }).mood).not.toBe('record');
    expect(homeMood({ ...base, today: '5001', yesterdaySameTime: '0' }).mood).toBe('record');
  });

  it('works the same on bill counts', () => {
    expect(homeMood({ ...base, today: 30, yesterdaySameTime: 20, bestDay: 80 })).toEqual({
      mood: 'good',
      changePercent: 50,
    });
  });
});

describe('paidHow', () => {
  it('says how a bill was paid', () => {
    expect(paidHow('0', '486.00', [])).toBe('KHATA');
    expect(paidHow('200.00', '286.00', ['CASH'])).toBe('PART');
    expect(paidHow('486.00', '0', ['UPI'])).toBe('UPI');
    expect(paidHow('486.00', '0', ['CASH', 'UPI', 'CASH'])).toBe('SPLIT');
    expect(paidHow('0', '0', [])).toBe('CASH'); // a free bill is shown as cash
  });
});
