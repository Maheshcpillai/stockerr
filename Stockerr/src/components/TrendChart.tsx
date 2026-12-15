import { useId, useMemo, type PointerEvent } from 'react';
import { Area, AreaChart, CartesianGrid, ReferenceDot, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from 'recharts';
import { ArrowDownRight, ArrowUpRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { getTrend, timeframes, type Timeframe, type TrendPoint } from '../data/portfolio';
import { axisDate, currency, percent, signedCurrency, tone } from '../lib/format';

interface Props {
  timeframe: Timeframe;
  onTimeframe: (timeframe: Timeframe) => void;
  selected: TrendPoint | null;
  onSelect: (point: TrendPoint | null) => void;
}

export default function TrendChart({ timeframe, onTimeframe, selected, onSelect }: Props) {
  const data = useMemo(() => getTrend(timeframe), [timeframe]);
  const gradientId = useId().replace(/:/g, '');
  const first = data[0];
  const last = data[data.length - 1];
  const change = (selected?.value ?? last.value) - first.value;
  const changePercent = change / first.value * 100;
  const positive = change >= 0;
  const color = positive ? '#6ee7b7' : '#fb7185';
  const ChangeIcon = positive ? ArrowUpRight : ArrowDownRight;
  const currentIndex = selected ? data.findIndex((point) => point.timestamp === selected.timestamp) : data.length - 1;

  function scrub(event: PointerEvent<HTMLDivElement>) {
    if (event.type === 'pointermove' && event.pointerType !== 'mouse' && event.buttons === 0) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    const progress = Math.max(0, Math.min(1, (event.clientX - bounds.left - 2) / (bounds.width - 4)));
    onSelect(data[Math.round(progress * (data.length - 1))]);
  }

  return (
    <section className="trend-section" aria-label="Portfolio performance">
      <div className="flex justify-between items-start">
        <div>
          <h2 className="section-title">Performance</h2>
          <p className={`flex items-center gap-1 text-xs mt-1.5 ${tone(change)}`}><ChangeIcon size={14} />{signedCurrency(change)} ({percent(changePercent)}) <span className="text-zinc-500 ml-1">{timeframe === 'ALL' ? 'since start' : `past ${timeframe.toLowerCase()}`}</span></p>
        </div>
        <span className="text-[11px] text-zinc-500 pt-1">Portfolio value</span>
      </div>
      <div className="chart-interaction" role="slider" tabIndex={0} aria-label="Explore portfolio value by date"
        aria-valuemin={0} aria-valuemax={data.length - 1} aria-valuenow={Math.max(0, currentIndex)}
        aria-valuetext={`${axisDate((selected ?? last).timestamp, timeframe === '1D')}, ${currency((selected ?? last).value)}`}
        onPointerDown={scrub} onPointerMove={scrub}
        onKeyDown={(event) => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape'].includes(event.key)) return;
          event.preventDefault();
          if (event.key === 'Escape') { onSelect(null); return; }
          const next = event.key === 'Home' ? 0 : event.key === 'End' ? data.length - 1 : currentIndex + (event.key === 'ArrowLeft' ? -1 : 1);
          onSelect(data[Math.max(0, Math.min(data.length - 1, next))]);
        }}>
        <ResponsiveContainer width="100%" height="100%">
          <AreaChart data={data} margin={{ top: 18, right: 3, left: 3, bottom: 8 }} accessibilityLayer={false}>
            <defs>
              <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity={0.19} />
                <stop offset="95%" stopColor={color} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid vertical={false} stroke="#ffffff" strokeOpacity={0.055} strokeDasharray="3 5" />
            <XAxis hide dataKey="timestamp" type="number" domain={['dataMin', 'dataMax']} />
            <YAxis hide domain={['dataMin - 4000', 'dataMax + 4000']} tickCount={4} />
            <Area type="monotone" dataKey="value" stroke={color} strokeWidth={2.4} fill={`url(#${gradientId})`} isAnimationActive={false} />
            {selected && <ReferenceLine x={selected.timestamp} stroke="#a1a1aa" strokeDasharray="3 4" />}
            <ReferenceDot x={(selected ?? last).timestamp} y={(selected ?? last).value} r={4} fill={color} stroke="#121717" strokeWidth={3} />
          </AreaChart>
        </ResponsiveContainer>
      </div>
      <div className="flex justify-between text-[10px] text-zinc-500 px-1 -mt-1 mb-5">
        {[first, data[Math.floor(data.length / 2)], last].map((point) => <span key={point.timestamp}>{axisDate(point.timestamp, timeframe === '1D')}</span>)}
      </div>
      <div className="timeframe-group" aria-label="Chart timeframe">
        {timeframes.map((period) => <button key={period} aria-pressed={period === timeframe} className={`timeframe-button ${period === timeframe ? 'active' : ''}`} onClick={() => onTimeframe(period)}>{period}</button>)}
      </div>
      <p className="chart-hint"><ChevronLeft size={11} /><ChevronRight size={11} className="-ml-2" /> Touch chart to explore your journey</p>
    </section>
  );
}
