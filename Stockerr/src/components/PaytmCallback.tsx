import { useEffect, useRef, useState } from 'react';
import { ChartNoAxesCombined, LoaderCircle, ShieldCheck } from 'lucide-react';
import { completeCallback, errorMessage } from '../lib/paytm';

export default function PaytmCallback() {
  const [params] = useState(() => new URLSearchParams(window.location.search));
  const [error, setError] = useState<string | null>(null);
  const exchange = useRef<Promise<void> | null>(null);

  useEffect(() => {
    let active = true;
    window.history.replaceState(null, '', '/callback');
    // Reuse the exchange across StrictMode's effect replay: request_token is single-use.
    if (!exchange.current) {
      exchange.current = Promise.resolve().then(() => completeCallback(params, sessionStorage));
    }
    exchange.current.then(() => {
      if (active) window.location.replace('/');
    }).catch((reason: unknown) => {
      if (active) setError(errorMessage(reason));
    });
    return () => { active = false; };
  }, [params]);

  return <div className="app-shell callback-page">
    <div className="brand mb-10"><span className="brand-mark"><ChartNoAxesCombined size={21} /></span>folio<span className="brand-dot">.</span></div>
    <ShieldCheck size={38} className="text-emerald-300 mb-6" />
    <h1>{error ? 'Let’s reconnect safely.' : 'Connecting Paytm Money…'}</h1>
    {error ? <><p role="alert" className="text-sm text-rose-300 leading-7 mt-4">{error}</p><a className="primary-button mt-7" href="/">Back to dashboard</a></>
      : <p role="status" className="text-sm text-zinc-400 flex items-center gap-2 mt-4"><LoaderCircle size={17} className="animate-spin" /> Securely completing your login.</p>}
    <p className="text-xs text-zinc-500 mt-8 leading-relaxed">Your API secret stays on the backend. Your session is stored only in this browser tab.</p>
  </div>;
}
