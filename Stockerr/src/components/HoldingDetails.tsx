import { ArrowUpRight } from 'lucide-react';
import { holdingMetrics, type Holding } from '../data/portfolio';
import { currency, percent, quantity, signedCurrency, tone } from '../lib/format';
import { AssetLogo, Sparkline } from './HoldingsList';
import BottomSheet from './BottomSheet';

export default function HoldingDetails({ holding, onClose, live = false }: { holding: Holding; onClose: () => void; live?: boolean }) {
  const metric = holdingMetrics(holding);
  return (
    <BottomSheet title={holding.ticker} subtitle={holding.name} onClose={onClose}>
      <div className="flex items-center gap-3 mb-6">
        <AssetLogo holding={holding} />
        <div><p className="text-2xl font-semibold tracking-tight">{currency(holding.currentPrice, true)}</p><p className={`text-xs mt-1 ${tone(holding.dayChange)}`}>{percent(holding.dayChange)} today</p></div>
        <span className="ml-auto pill-label">{holding.type === 'stock' ? `${holding.exchange ?? 'NSE'} · Equity` : 'Mutual fund'}</span>
      </div>
      {holding.trend.length >= 2 ? <div className="detail-trend">
        <div className="flex justify-between text-xs text-zinc-400"><span>Last 7 days</span><span className={tone(holding.trend.at(-1)! - holding.trend[0])}>{percent((holding.trend.at(-1)! / holding.trend[0] - 1) * 100)}</span></div>
        <Sparkline values={holding.trend} positive={holding.trend.at(-1)! >= holding.trend[0]} large />
      </div> : <p className="empty-state text-xs">7-day history is not available from this Paytm connection.</p>}
      <dl className="detail-grid">
        <div><dt>Current value</dt><dd>{currency(metric.value)}</dd></div>
        <div><dt>Invested amount</dt><dd>{currency(metric.invested)}</dd></div>
        <div><dt>{holding.type === 'stock' ? 'Shares held' : 'Units held'}</dt><dd>{quantity(holding.quantity)}</dd></div>
        <div><dt>Average buy price</dt><dd>{currency(holding.averagePrice, true)}</dd></div>
      </dl>
      <div className="detail-total">
        <span className="text-sm text-zinc-300">Total return</span>
        <span className={`text-right ${tone(metric.profit)}`}><strong className="block text-lg font-semibold">{signedCurrency(metric.profit)}</strong><span className="text-xs">{percent(metric.returnPercent)}</span></span>
      </div>
      <p className="flex items-start gap-2 text-xs text-zinc-500 mt-6 leading-relaxed"><ArrowUpRight size={15} className="shrink-0" /> {live ? 'Paytm Money quote snapshot.' : 'Illustrative prices, not live market data.'} Returns exclude fees and taxes.</p>
    </BottomSheet>
  );
}
