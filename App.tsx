import { useMemo, useState } from 'react';
import { ArrowDown, ArrowUp, ArrowUpRight, ChartNoAxesCombined, Check, ChevronRight, CircleHelp, Layers, Leaf, Link, LoaderCircle, PieChart, RefreshCw, ShieldCheck, Sparkles } from 'lucide-react';
import { getVisibleHoldings, holdingMetrics, holdings as demoHoldings, portfolioMetrics, type AssetFilter, type Holding, type SortKey, type Timeframe, type TrendPoint } from './data/portfolio';
import { currency, dateLabel, percent, tone } from './lib/format';
import BottomSheet from './components/BottomSheet';
import SummaryCard from './components/SummaryCard';
import TrendChart from './components/TrendChart';
import HoldingsList, { sortLabels } from './components/HoldingsList';
import HoldingDetails from './components/HoldingDetails';
import usePaytmPortfolio from './hooks/usePaytmPortfolio';

type Sheet = 'sort' | 'filter' | 'about' | 'connect' | null;
type View = 'overview' | 'holdings' | 'insights';

export default function App() {
  const [timeframe, setTimeframe] = useState<Timeframe>('1M');
  const [selected, setSelected] = useState<TrendPoint | null>(null);
  const [sort, setSort] = useState<SortKey>('currentValue');
  const [ascending, setAscending] = useState(false);
  const [filter, setFilter] = useState<AssetFilter>('all');
  const [sheet, setSheet] = useState<Sheet>(null);
  const [activeHolding, setActiveHolding] = useState<Holding | null>(null);
  const [view, setView] = useState<View>('overview');
  const paytm = usePaytmPortfolio();
  const live = paytm.mode === 'paytm';
  const holdings = live ? (paytm.data?.holdings ?? []) : demoHoldings;
  const ready = !live || Boolean(paytm.data);
  const portfolio = useMemo(() => portfolioMetrics(holdings), [holdings]);
  const visibleHoldings = useMemo(() => getVisibleHoldings(holdings, filter, sort, ascending), [holdings, filter, sort, ascending]);
  const stockCount = holdings.filter((holding) => holding.type === 'stock').length;
  const fundCount = holdings.length - stockCount;
  const stockValue = holdings.filter((holding) => holding.type === 'stock').reduce((sum, holding) => sum + holding.quantity * holding.currentPrice, 0);
  const stockPercent = portfolio.value ? stockValue / portfolio.value * 100 : 0;
  const fundPercent = portfolio.value ? (portfolio.value - stockValue) / portfolio.value * 100 : 0;
  const bestHolding = getVisibleHoldings(holdings, 'all', 'totalReturn', false).find((holding) => holding.averagePrice > 0);
  const bestReturn = bestHolding ? holdingMetrics(bestHolding).returnPercent : null;

  function navigate(next: View) {
    setView(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  return (
    <div className="app-shell">
      <header className="app-header">
        <a href="#" className="brand" aria-label="Folio home" onClick={(event) => { event.preventDefault(); navigate('overview'); }}><span className="brand-mark"><ChartNoAxesCombined size={21} strokeWidth={2.5} /></span>folio<span className="brand-dot">.</span></a>
        <div className="flex items-center gap-2">
          <button className="connection-button" aria-label={live ? 'Manage Paytm Money connection' : 'Connect Paytm Money'} onClick={() => setSheet('connect')}><Link size={13} />{live ? 'Paytm Money' : 'Connect Paytm'}</button>
          <button className="avatar" aria-label={live ? 'About your Paytm portfolio' : 'About your demo portfolio'} onClick={() => setSheet('about')}>{live ? 'PM' : 'AK'}</button>
        </div>
      </header>

      <main>
        <div className="page-heading">
          <div><p className="eyebrow">A LITTLE CLARITY. A LOT OF CONFIDENCE.</p><h1>{view === 'overview' ? 'Your portfolio, at a glance.' : view === 'holdings' ? 'Good things, held together.' : 'See the bigger picture.'}</h1></div>
          <p className="snapshot-label"><span />{live ? (paytm.data ? `Fetched ${dateLabel(Date.parse(paytm.data.fetchedAt), true)} IST` : 'Paytm Money · Equity portfolio') : 'Demo · As of 14 Dec 2026, 3:30 PM IST'}</p>
        </div>

        {paytm.error && <div className="connection-error" role="alert"><p>{paytm.error}</p><button onClick={() => setSheet('connect')}>Manage connection <ChevronRight size={14} /></button></div>}
        {live && <div className="live-status">
          <span>{paytm.loading ? <><LoaderCircle size={14} className="animate-spin" />{paytm.data ? 'Refreshing snapshot…' : 'Loading Paytm holdings…'}</> : 'Paytm equity snapshot'}</span>
          <button disabled={paytm.loading || !paytm.connected} onClick={() => { setSelected(null); paytm.refresh(); }}><RefreshCw size={13} /> Refresh</button>
        </div>}
        {ready && view === 'overview' && <>
          <SummaryCard portfolio={portfolio} selected={live ? null : selected} intraday={timeframe === '1D'} onReset={() => setSelected(null)} />
          {live ? <div className="history-notice"><ChartNoAxesCombined size={19} /><div><h2 className="text-sm font-medium">Your live holdings, without guesswork.</h2><p>Paytm supplies equity holdings and current quotes here, not portfolio history or 7-day trends. Historical charts are unavailable for this connection.</p></div></div>
            : <TrendChart timeframe={timeframe} onTimeframe={(period) => { setTimeframe(period); setSelected(null); }} selected={selected} onSelect={setSelected} />}
        </>}

        {ready && view === 'holdings' && <div className="holdings-overview"><div><span className="stat-label">Across {holdings.length} investments</span><p className="text-3xl font-semibold tracking-tight">{currency(portfolio.value)}</p></div><Layers className="text-emerald-300" size={27} /></div>}

        {ready && (view !== 'insights' ? <HoldingsList live={live} items={visibleHoldings} filter={filter} sort={sort} onFilter={() => setSheet('filter')} onSort={() => setSheet('sort')} onSelect={setActiveHolding} /> : (
          <section className="insights-section" aria-label="Portfolio insights">
            <div className="insight-card">
              <div className="flex items-center gap-2 mb-5"><PieChart size={18} className="text-emerald-300" /><h2 className="section-title">Your investment mix</h2></div>
              {holdings.length ? <div className="allocation-bar" role="img" aria-label={`Stocks ${stockPercent.toFixed(1)}%, mutual funds ${fundPercent.toFixed(1)}%`}><span style={{ width: `${stockPercent}%` }} /></div> : <p className="empty-state">No equity holdings in this account.</p>}
              <div className="allocation-row"><span><i className="bg-emerald-300" /> Stocks <span className="text-zinc-500">{stockCount} holdings</span></span><strong>{stockPercent.toFixed(1)}%</strong></div>
              <div className="allocation-row"><span><i className="bg-violet-300" /> Mutual funds <span className="text-zinc-500">{fundCount} holdings</span></span><strong>{fundPercent.toFixed(1)}%</strong></div>
              <div className="flex justify-between text-sm border-t border-white/5 pt-4 mt-4"><span className="text-zinc-400">Current portfolio value</span><span>{currency(portfolio.value)}</span></div>
            </div>
            {bestHolding && <button className="insight-card best-performer" onClick={() => setActiveHolding(bestHolding)}><span className="flex gap-2 items-center text-sm text-zinc-400"><Sparkles size={16} className="text-amber-300" /> Your strongest performer</span><div className="flex justify-between items-center mt-4"><div><h2 className="text-xl font-semibold">{bestHolding.ticker}</h2><p className="text-xs text-zinc-500 mt-1">Highest overall percentage return</p></div><span className={`${tone(bestReturn ?? 0)} font-semibold flex items-center`}>{percent(bestReturn)}<ArrowUpRight size={18} /></span></div></button>}
            <div className="insight-note"><Leaf size={20} className="shrink-0 text-emerald-300" /><div><h2 className="font-medium text-sm">Perspective over prediction.</h2><p className="text-xs text-zinc-400 leading-relaxed mt-2">A mix of stocks and funds gives you a broader view of your investments. Review your allocation against your own goals and risk tolerance.</p></div></div>
          </section>
        ))}

        <div className="portfolio-footer"><ShieldCheck size={13} /><span>{live ? 'Paytm Money · Equities only' : 'Mock data. Real perspective.'}</span><button onClick={() => setSheet('about')} aria-label="Learn about portfolio data"><CircleHelp size={14} /></button></div>
      </main>

      <nav className="bottom-nav" aria-label="Main navigation">
        {([{ id: 'overview', label: 'Overview', Icon: ChartNoAxesCombined }, { id: 'holdings', label: 'Holdings', Icon: Layers }, { id: 'insights', label: 'Insights', Icon: PieChart }] as const).map(({ id, label, Icon }) => <button key={id} className={view === id ? 'nav-item active' : 'nav-item'} aria-current={view === id ? 'page' : undefined} onClick={() => navigate(id)}><Icon size={21} strokeWidth={view === id ? 2 : 1.7} /><span>{label}</span>{view === id && <i />}</button>)}
      </nav>

      {sheet === 'connect' && <BottomSheet title="Connect Paytm Money" subtitle={live ? 'Manage your equity portfolio connection.' : 'Bring your equity holdings into Folio.'} onClose={() => { paytm.cancelConnect(); setSheet(null); }}>
        <div className="history-notice mt-0"><ShieldCheck size={21} /><div><h3 className="text-sm font-medium">Your credentials stay with Paytm.</h3><p>You’ll sign in on Paytm Money. Folio exchanges the login token through its backend and keeps the session only in this tab.</p></div></div>
        <p className="text-sm text-zinc-400 leading-7 mt-5">Imports equity holdings and quote snapshots, not mutual funds or historical portfolio charts. No buy or sell operations are provided.</p>
        {paytm.error && <p role="alert" className="text-sm text-rose-300 mt-4">{paytm.error}</p>}
        <button className="primary-button mt-6" disabled={paytm.connecting} onClick={paytm.connect}>{paytm.connecting ? <><LoaderCircle size={17} className="animate-spin" /> Connecting…</> : <><Link size={17} />{live ? 'Reconnect Paytm Money' : 'Connect Paytm Money'}</>}</button>
        {live && <button className="disconnect-button" disabled={paytm.connecting} onClick={() => { paytm.disconnect(); setSelected(null); setActiveHolding(null); setFilter('all'); setSheet(null); }}>Disconnect & use demo</button>}
        <p className="text-xs text-zinc-500 mt-4 leading-relaxed">Disconnect clears the session from Folio, not Paytm’s server. You can revoke API access in Paytm Money.</p>
      </BottomSheet>}
      {sheet === 'sort' && <BottomSheet title="Make sense of your holdings" subtitle="Choose what matters most to you." onClose={() => setSheet(null)}>
        <div className="sheet-options">{(Object.keys(sortLabels) as SortKey[]).map((key) => <button key={key} className={`sheet-option ${sort === key ? 'selected' : ''}`} onClick={() => setSort(key)} aria-pressed={sort === key}><span>{sortLabels[key]}</span>{sort === key ? <Check size={18} /> : <span className="radio-circle" />}</button>)}</div>
        <p className="stat-label mt-6 mb-3">Sort direction</p>
        <div className="direction-group"><button className={!ascending ? 'selected' : ''} aria-pressed={!ascending} onClick={() => setAscending(false)}><ArrowDown size={16} /> High to low</button><button className={ascending ? 'selected' : ''} aria-pressed={ascending} onClick={() => setAscending(true)}><ArrowUp size={16} /> Low to high</button></div>
        <button className="primary-button mt-6" onClick={() => setSheet(null)}>Show holdings <ChevronRight size={17} /></button>
      </BottomSheet>}
      {sheet === 'filter' && <BottomSheet title="A focused view" subtitle="Show the investments you want to explore." onClose={() => setSheet(null)}>
        <div className="sheet-options">{([{ key: 'all', label: 'All investments', count: holdings.length }, { key: 'stock', label: 'Stocks', count: stockCount }, { key: 'fund', label: 'Mutual funds', count: fundCount }] as const).map(({ key, label, count }) => <button className={`sheet-option ${filter === key ? 'selected' : ''}`} key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}><span>{label} <span className="text-zinc-500 text-xs ml-2">{count}</span></span>{filter === key ? <Check size={18} /> : <span className="radio-circle" />}</button>)}</div>
        <button className="primary-button mt-6" onClick={() => setSheet(null)}>Show {visibleHoldings.length} holdings <ChevronRight size={17} /></button>
      </BottomSheet>}
      {sheet === 'about' && <BottomSheet title="A little more about Folio" subtitle="Your portfolio, in perspective." onClose={() => setSheet(null)}>
        <div className="about-profile"><span className="avatar">{live ? 'PM' : 'AK'}</span><div><p className="font-medium">{live ? 'Paytm Money investor' : 'Alex Kumar'}</p><p className="text-xs text-zinc-400 mt-1">{live ? 'Equities only' : 'Sample investor'} · INR portfolio</p></div><span className="pill-label ml-auto">{live ? 'Paytm' : 'Demo'}</span></div>
        <p className="text-sm text-zinc-300 leading-7 mt-5">{live ? 'This connection displays equity holdings and quote snapshots from Paytm Money. It does not import mutual funds, historical prices or portfolio cash flows. Use Refresh to fetch a new snapshot.' : 'This is an interactive preview with 7 illustrative Indian investments. Prices and portfolio history are mock data, not live quotes or investment advice.'}</p>
        <div className="about-facts"><p><span>Snapshot</span><strong>{live ? (paytm.data ? dateLabel(Date.parse(paytm.data.fetchedAt), true) : 'Not loaded') : '14 Dec 2026 · 3:30 PM IST'}</strong></p><p><span>Overall return</span><strong className={tone(portfolio.profit)}>{ready ? percent(portfolio.returnPercent) : 'Not loaded'}</strong></p><p><span>Calculations</span><strong>Exclude fees & taxes</strong></p></div>
        <p className="text-xs text-zinc-500 leading-relaxed mt-5">{live ? 'Tap a holding for details. Quote snapshots may be delayed or reflect the last market session. Percentage returns are unavailable when the reported cost basis is zero.' : 'Scrub the chart to explore historical values, filter by asset type, or tap a holding for its details. Mutual fund changes represent the latest illustrative NAV movement.'}</p>
        <button className="primary-button mt-6" onClick={() => setSheet(null)}>Back to my portfolio</button>
      </BottomSheet>}
      {activeHolding && <HoldingDetails live={live} holding={activeHolding} onClose={() => setActiveHolding(null)} />}
    </div>
  );
}
