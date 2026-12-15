import { describe, expect, it } from 'vitest';
import { getTrend, getVisibleHoldings, holdingMetrics, holdings, portfolio, portfolioMetrics, timeframes } from './portfolio';
import { currency, percent, signedCurrency } from '../lib/format';

describe('portfolio calculations', () => {
  it('uses previous closing value to calculate day change, not invested capital', () => {
    const sample = { ...holdings[0], quantity: 10, averagePrice: 80, currentPrice: 110, dayChange: 10 };
    expect(holdingMetrics(sample)).toMatchObject({ invested: 800, value: 1100, profit: 300, returnPercent: 37.5 });
    expect(holdingMetrics(sample).dayProfit).toBeCloseTo(100);
    expect(portfolioMetrics([sample]).dayPercent).toBeCloseTo(10);
  });

  it('aggregates gains and losses consistently and handles an empty portfolio', () => {
    expect(portfolio.profit).toBeCloseTo(holdings.reduce((sum, item) => sum + holdingMetrics(item).profit, 0));
    expect(portfolioMetrics([])).toEqual({ invested: 0, value: 0, dayProfit: 0, profit: 0, returnPercent: null, dayPercent: 0 });
  });

  it('does not report an infinite or invented percentage for zero cost-basis holdings', () => {
    const bonus = { ...holdings[0], averagePrice: 0 };
    expect(holdingMetrics(bonus).returnPercent).toBeNull();
    expect(portfolioMetrics([bonus]).returnPercent).toBeNull();
    for (const ascending of [true, false]) {
      expect(getVisibleHoldings([bonus, holdings[1]], 'all', 'totalReturn', ascending).at(-1)).toBe(bonus);
    }
    expect(percent(null)).toBe('—');
  });
});

describe('holdings filtering and sorting', () => {
  it('filters mutual funds, sorts by percentage return and preserves original order', () => {
    const originalOrder = holdings.map((item) => item.id);
    const result = getVisibleHoldings(holdings, 'fund', 'totalReturn', false);
    expect(result.map((item) => item.id)).toEqual(['parag', 'nifty']);
    expect(holdings.map((item) => item.id)).toEqual(originalOrder);
  });

  it('sorts losses first in ascending day change and values highest first', () => {
    expect(getVisibleHoldings(holdings, 'all', 'dayChange', true)[0].id).toBe('infosys');
    expect(getVisibleHoldings(holdings, 'stock', 'currentValue', false)[0].id).toBe('reliance');
  });
});

describe('historical chart and INR readouts', () => {
  it.each(timeframes)('%s history is deterministic, chronological and ends at the actual portfolio total', (period) => {
    const trend = getTrend(period);
    expect(trend).toEqual(getTrend(period));
    expect(trend.at(-1)?.value).toBeCloseTo(portfolio.value);
    expect(trend.every((point, index) => point.value > 0 && (!index || point.timestamp > trend[index - 1].timestamp))).toBe(true);
    if (period === '1D') expect(trend[0].value).toBeCloseTo(portfolio.value - portfolio.dayProfit);
  });

  it('formats Indian comma separators and distinguishes gains and losses', () => {
    expect(currency(1245000)).toBe('₹12,45,000');
    expect(currency(1428.5, true)).toBe('₹1,428.50');
    expect(signedCurrency(-12450)).toBe('−₹12,450');
    expect(percent(-0.68)).toBe('−0.68%');
  });
});
