const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const prices = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
const units = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 });

export const currency = (value: number, decimals = false) => (decimals ? prices : rupees).format(value);
export const signedCurrency = (value: number) => `${value >= 0 ? '+' : '−'}${currency(Math.abs(value))}`;
export const percent = (value: number | null) => value === null ? '—' : `${value >= 0 ? '+' : '−'}${Math.abs(value).toFixed(2)}%`;
export const quantity = (value: number) => units.format(value);
export const tone = (value: number) => value >= 0 ? 'text-emerald-400' : 'text-rose-400';

export function dateLabel(timestamp: number, includeTime = false) {
  return new Intl.DateTimeFormat('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata',
    ...(includeTime ? { hour: 'numeric', minute: '2-digit' } : {}),
  }).format(timestamp);
}

export function axisDate(timestamp: number, intraday: boolean) {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    ...(intraday ? { hour: 'numeric', minute: '2-digit', hour12: false } : { day: 'numeric', month: 'short' }),
  }).format(timestamp);
}
