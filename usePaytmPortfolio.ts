import { useCallback, useEffect, useRef, useState } from 'react';
import { errorMessage, fetchPaytmApiKey, fetchPortfolio, loginUrl, PaytmError, SESSION_KEY, LOGIN_STATE_KEY, type PaytmPortfolio } from '../lib/paytm';

export default function usePaytmPortfolio() {
  const [initial] = useState(() => {
    try {
      return { token: sessionStorage.getItem(SESSION_KEY), error: null };
    } catch (error) {
      return { token: null, error: `Browser session storage is unavailable: ${errorMessage(error)}` };
    }
  });
  const [token, setToken] = useState(initial.token);
  const [mode, setMode] = useState<'demo' | 'paytm'>(initial.token ? 'paytm' : 'demo');
  const [data, setData] = useState<PaytmPortfolio | null>(null);
  const [error, setError] = useState<string | null>(initial.error);
  const [loading, setLoading] = useState(Boolean(initial.token));
  const [connecting, setConnecting] = useState(false);
  const connectionRequest = useRef<AbortController | null>(null);
  const [refreshCount, setRefreshCount] = useState(0);

  useEffect(() => {
    if (!token || mode !== 'paytm') return;
    const controller = new AbortController();
    setLoading(true);
    setError(null);
    fetchPortfolio(token, controller.signal).then((portfolio) => {
      if (!controller.signal.aborted) setData(portfolio);
    }).catch((reason: unknown) => {
      if (controller.signal.aborted) return;
      setError(errorMessage(reason));
      if (reason instanceof PaytmError && reason.status === 401) {
        setData(null);
        setLoading(false);
        setToken(null);
        try {
          sessionStorage.removeItem(SESSION_KEY);
        } catch (storageError) {
          setError(`${errorMessage(reason)} Session cleanup failed: ${errorMessage(storageError)}`);
        }
      }
    }).finally(() => {
      if (!controller.signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [token, mode, refreshCount]);

  const connect = useCallback(async () => {
    if (connectionRequest.current) return;
    const controller = new AbortController();
    connectionRequest.current = controller;
    setConnecting(true);
    setError(null);
    try {
      const apiKey = await fetchPaytmApiKey(controller.signal);
      if (controller.signal.aborted) return;
      window.location.assign(loginUrl(apiKey, sessionStorage));
    } catch (reason) {
      if (!controller.signal.aborted) setError(errorMessage(reason));
    } finally {
      if (connectionRequest.current === controller) {
        connectionRequest.current = null;
        setConnecting(false);
      }
    }
  }, []);

  const cancelConnect = useCallback(() => {
    connectionRequest.current?.abort();
    connectionRequest.current = null;
    setConnecting(false);
  }, []);

  const disconnect = useCallback(() => {
    try {
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(LOGIN_STATE_KEY);
      setToken(null);
      setMode('demo');
      setData(null);
      setError(null);
      setLoading(false);
    } catch (reason) {
      setError(`Could not clear the Paytm session: ${errorMessage(reason)}`);
    }
  }, []);

  return { mode, data, error, loading, connecting, connected: Boolean(token), connect, cancelConnect, disconnect, refresh: () => setRefreshCount((count) => count + 1) };
}
