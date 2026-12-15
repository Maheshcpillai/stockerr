import { ArrowUpRight, ArrowDownRight, RotateCcw, Wallet } from 'lucide-react';
import type { portfolioMetrics, TrendPoint } from '../data/portfolio';
import { currency, dateLabel, percent, signedCurrency, tone } from '../lib/format';

interface Props {
  selected: TrendPoint | null;
  intraday: boolean;
  onReset: () => void;
  portfolio: ReturnType<typeof portfolioMetrics>;
}

export default function SummaryCard({ selected, intraday, onReset, portfolio }: Props) {
  const GainIcon = portfolio.profit >= 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <section className="summary-card" aria-label="Portfolio summary">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm text-zinc-300"><Wallet size={15} className="text-emerald-400" /> Total portfolio value</span>
        <span className="summary-corner" aria-hidden="true"><ArrowUpRight size={17} /></span>
      </div>
      <div className="value-readout" data-testid="portfolio-value">{currency(selected?.value ?? portfolio.value)}</div>
      <div className="flex items-center gap-2 min-h-8">
        {selected ? (
          <>
            <span className="text-xs text-zinc-300">{dateLabel(selected.timestamp, intraday)}</span>
            <button className="reset-chart" onClick={onReset} aria-label="Reset chart to latest value"><RotateCcw size={13} /> Latest</button>
          </>
        ) : (
          <>
            <span className={`return-badge ${tone(portfolio.profit)}`}><GainIcon size={14} /> {signedCurrency(portfolio.profit)} <span className="opacity-80">({percent(portfolio.returnPercent)})</span></span>
            <span className="text-[11px] text-zinc-400">all time</span>
          </>
        )}
      </div>
      <div className="summary-stats">
        <div>
          <p className="stat-label">Total invested</p>
          <p className="text-[17px] font-medium tracking-tight">{currency(portfolio.invested)}</p>
        </div>
        <div className="pl-5 border-l border-white/10">
          <p className="stat-label">Today's change</p>
          <p className={`text-[17px] font-medium tracking-tight ${tone(portfolio.dayProfit)}`}>{signedCurrency(portfolio.dayProfit)} <span className="text-[11px]">({percent(portfolio.dayPercent)})</span></p>
        </div>
      </div>
      {selected && <p className={`text-xs mt-3 ${tone(portfolio.profit)}`}>Overall P&amp;L {signedCurrency(portfolio.profit)} ({percent(portfolio.returnPercent)})</p>}
    </section>
  );
}
