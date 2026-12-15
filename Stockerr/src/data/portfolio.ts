export type AssetType = 'stock' | 'fund';
export type Timeframe = '1D' | '1W' | '1M' | '6M' | '1Y' | 'ALL';
export type SortKey = 'dayChange' | 'totalReturn' | 'currentValue';
export type AssetFilter = 'all' | AssetType;

export interface Holding {
  id: string;
  ticker: string;
  name: string;
  type: AssetType;
  logo: string;
  color: string;
  quantity: number;
  averagePrice: number;
  currentPrice: number;
  dayChange: number;
  trend: number[];
  exchange?: 'NSE' | 'BSE';
}

export interface TrendPoint {
  timestamp: number;
  value: number;
}

export const timeframes: Timeframe[] = ['1D', '1W', '1M', '6M', '1Y', 'ALL'];
export const snapshotDate = new Date('2026-12-14T15:30:00+05:30');

export const holdings: Holding[] = [
  { id: 'reliance', ticker: 'RELIANCE', name: 'Reliance Industries', type: 'stock', logo: 'R', color: 'gold', quantity: 150, averagePrice: 1285, currentPrice: 1428.5, dayChange: 1.24, trend: [1388, 1405, 1396, 1410, 1402, 1411, 1428.5] },
  { id: 'tcs', ticker: 'TCS', name: 'Tata Consultancy Services', type: 'stock', logo: 'tcs', color: 'violet', quantity: 50, averagePrice: 3540, currentPrice: 3892.2, dayChange: -0.68, trend: [3930, 3910, 3925, 3900, 3918, 3919, 3892.2] },
  { id: 'hdfc', ticker: 'HDFCBANK', name: 'HDFC Bank', type: 'stock', logo: 'H', color: 'blue', quantity: 180, averagePrice: 825, currentPrice: 934.8, dayChange: 0.92, trend: [906, 912, 909, 920, 918, 926, 934.8] },
  { id: 'infosys', ticker: 'INFY', name: 'Infosys', type: 'stock', logo: 'in', color: 'cyan', quantity: 90, averagePrice: 1720, currentPrice: 1654.3, dayChange: -1.12, trend: [1698, 1686, 1692, 1672, 1681, 1673, 1654.3] },
  { id: 'airtel', ticker: 'BHARTIARTL', name: 'Bharti Airtel', type: 'stock', logo: 'a', color: 'red', quantity: 90, averagePrice: 1490, currentPrice: 1698.6, dayChange: 1.87, trend: [1620, 1638, 1626, 1650, 1643, 1667, 1698.6] },
  { id: 'nifty', ticker: 'UTI Nifty 50', name: 'Index Fund · Direct Growth', type: 'fund', logo: 'UTI', color: 'orange', quantity: 850, averagePrice: 152.4, currentPrice: 171.85, dayChange: 0.54, trend: [167, 168.6, 168, 169.4, 169.1, 170.9, 171.85] },
  { id: 'parag', ticker: 'Parag Parikh', name: 'Flexi Cap Fund · Direct Growth', type: 'fund', logo: 'PP', color: 'mint', quantity: 1450, averagePrice: 70.2, currentPrice: 82.64, dayChange: 0.42, trend: [80.2, 80.6, 80.4, 81.1, 81, 82.3, 82.64] },
];

export function holdingMetrics(holding: Holding) {
  const invested = holding.quantity * holding.averagePrice;
  const value = holding.quantity * holding.currentPrice;
  const profit = value - invested;
  const previousValue = value / (1 + holding.dayChange / 100);
  return { invested, value, profit, returnPercent: invested ? profit / invested * 100 : null, dayProfit: value - previousValue };
}

export function portfolioMetrics(items: Holding[]) {
  const totals = items.reduce((sum, holding) => {
    const metric = holdingMetrics(holding);
    return { invested: sum.invested + metric.invested, value: sum.value + metric.value, dayProfit: sum.dayProfit + metric.dayProfit };
  }, { invested: 0, value: 0, dayProfit: 0 });
  return {
    ...totals,
    profit: totals.value - totals.invested,
    returnPercent: totals.invested ? (totals.value - totals.invested) / totals.invested * 100 : null,
    dayPercent: totals.value - totals.dayProfit ? totals.dayProfit / (totals.value - totals.dayProfit) * 100 : 0,
  };
}

export const portfolio = portfolioMetrics(holdings);

export function getVisibleHoldings(items: Holding[], filter: AssetFilter, sort: SortKey, ascending: boolean) {
  const sortValue = (holding: Holding) => {
    if (sort === 'dayChange') return holding.dayChange;
    const metrics = holdingMetrics(holding);
    return sort === 'totalReturn' ? metrics.returnPercent : metrics.value;
  };
  return items.filter((holding) => filter === 'all' || holding.type === filter)
    .sort((a, b) => {
      const first = sortValue(a);
      const second = sortValue(b);
      if (first === null) return second === null ? 0 : 1;
      if (second === null) return -1;
      return (first - second) * (ascending ? 1 : -1);
    });
}

const periods: Record<Timeframe, { duration: number; growth: number; count: number }> = {
  '1D': { duration: 6.25 * 60 * 60 * 1000, growth: portfolio.dayPercent / 100, count: 46 },
  '1W': { duration: 7 * 86400000, growth: 0.024, count: 42 },
  '1M': { duration: 30 * 86400000, growth: 0.052, count: 46 },
  '6M': { duration: 183 * 86400000, growth: 0.093, count: 60 },
  '1Y': { duration: 365 * 86400000, growth: 0.164, count: 70 },
  'ALL': { duration: 730 * 86400000, growth: 0.328, count: 80 },
};

export function getTrend(timeframe: Timeframe): TrendPoint[] {
  const { duration, growth, count } = periods[timeframe];
  const end = snapshotDate.getTime();
  const startValue = portfolio.value / (1 + growth);
  return Array.from({ length: count }, (_, index) => {
    const progress = index / (count - 1);
    // The taper keeps both endpoints exact, while deterministic variation gives the demo a market-like path.
    const wave = (Math.sin(index * 1.8) * 0.25 + Math.sin(index * 0.63) * 0.55 + Math.sin(index * 3.2) * 0.2)
      * Math.sin(progress * Math.PI) * Math.max(growth, 0.006) * 0.32;
    return {
      timestamp: end - duration + progress * duration,
      value: startValue + (portfolio.value - startValue) * progress + startValue * wave,
    };
  });
}
