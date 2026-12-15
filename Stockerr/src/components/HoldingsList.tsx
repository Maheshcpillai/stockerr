import { ArrowDownUp, ChevronRight, SlidersHorizontal } from 'lucide-react';
import { holdingMetrics, type AssetFilter, type Holding, type SortKey } from '../data/portfolio';
import { currency, percent, quantity, signedCurrency, tone } from '../lib/format';

export const sortLabels: Record<SortKey, string> = {
  dayChange: 'Day change %', totalReturn: 'Total return %', currentValue: 'Current value',
};

export function Sparkline({ values, positive, large = false }: { values: number[]; positive: boolean; large?: boolean }) {
  const low = Math.min(...values);
  const range = Math.max(...values) - low || 1;
  const points = values.map((value, index) => `${2 + index / (values.length - 1) * 76},${30 - (value - low) / range * 25}`).join(' ');
  return <svg viewBox="0 0 80 36" className={large ? 'detail-sparkline' : 'sparkline'} role="img" aria-label={`7-day price trend, ${positive ? 'up' : 'down'}`}>
    <polyline points={points} fill="none" stroke={positive ? '#6ee7b7' : '#fb7185'} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
  </svg>;
}

export function AssetLogo({ holding }: { holding: Holding }) {
  return <span className={`asset-logo logo-${holding.color}`} aria-hidden="true">{holding.logo}</span>;
}

interface Props {
  items: Holding[];
  filter: AssetFilter;
  sort: SortKey;
  onFilter: () => void;
  onSort: () => void;
  onSelect: (holding: Holding) => void;
  live?: boolean;
}

export default function HoldingsList({ items, filter, sort, onFilter, onSort, onSelect, live = false }: Props) {
  return (
    <section id="holdings" aria-label="Your holdings" className="holdings-section">
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-2.5"><h2 className="section-title">Your holdings</h2><span className="count-badge">{items.length}</span></div>
        <button className={`icon-button ${filter !== 'all' ? 'text-emerald-300 bg-emerald-400/10' : 'text-zinc-400'}`} onClick={onFilter} aria-label="Filter holdings"><SlidersHorizontal size={18} /></button>
      </div>
      <div className="flex justify-between items-center mb-2">
        <span className="text-xs text-zinc-500">{filter === 'all' ? (live ? 'Paytm equity holdings' : 'Stocks & mutual funds') : filter === 'stock' ? 'Stocks only' : 'Mutual funds only'}</span>
        <button onClick={onSort} className="sort-button"><ArrowDownUp size={12} />{sortLabels[sort]}</button>
      </div>
      <div className="holding-list">
        {items.length === 0 && <p className="empty-state">No holdings to show{filter !== 'all' ? ' for this filter' : ''}.{live && ' This connection imports equities only.'}</p>}
        {items.map((holding) => {
          const metric = holdingMetrics(holding);
          return (
            <button key={holding.id} className="holding-card" onClick={() => onSelect(holding)} aria-label={`View ${holding.ticker} details`}>
              <div className="flex items-start gap-3">
                <AssetLogo holding={holding} />
                <div className="min-w-0 flex-1 text-left">
                  <h3 className="holding-ticker">{holding.ticker}{holding.type === 'fund' && <span className="fund-badge">MF</span>}</h3>
                  <p className="holding-name">{holding.name}</p>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-sm font-medium tabular-nums">{currency(holding.currentPrice, true)}</p>
                  <p className={`text-xs mt-1 tabular-nums ${tone(holding.dayChange)}`}>{percent(holding.dayChange)} <span className="sr-only">today</span></p>
                </div>
              </div>
              <div className="holding-meta">
                <p className="holding-quantity">{quantity(holding.quantity)} {holding.type === 'stock' ? 'shares' : 'units'} <span className="text-zinc-600 mx-0.5">·</span> Avg. {currency(holding.averagePrice, true)}</p>
                {holding.trend.length >= 2 ? <Sparkline values={holding.trend} positive={holding.trend.at(-1)! >= holding.trend[0]} /> : <span className="text-[10px] text-zinc-500">7D unavailable</span>}
              </div>
              <div className="holding-return">
                <span className="text-zinc-500">Total return</span>
                <span className={`flex items-center gap-1.5 ${tone(metric.profit)}`}>{signedCurrency(metric.profit)} <span className="opacity-80">({percent(metric.returnPercent)})</span><ChevronRight size={12} className="text-zinc-600" /></span>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
