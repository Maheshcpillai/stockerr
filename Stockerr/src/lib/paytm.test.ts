import { describe, expect, it, vi } from 'vitest';
import { completeCallback, fetchPaytmApiKey, fetchPortfolio, LOGIN_STATE_KEY, loginUrl, parsePortfolio, PaytmError, SESSION_KEY } from './paytm';

function storage(): Storage {
  const values = new Map<string, string>();
  return {
    get length() { return values.size; },
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => { values.set(key, value); },
    removeItem: (key) => { values.delete(key); },
    clear: () => values.clear(),
    key: (index) => [...values.keys()][index] ?? null,
  };
}

const portfolio = {
  source: 'paytm',
  fetchedAt: '2026-12-15T10:00:00+00:00',
  historyAvailable: false,
  holdings: [{ id: 'paytm-NSE-2885', ticker: 'RELIANCE', name: 'Reliance Industries', type: 'stock', logo: 'RE', color: 'mint',
    quantity: 10, averagePrice: 100, currentPrice: 110, dayChange: 1, trend: [], exchange: 'NSE' }],
};

describe('Paytm login callback', () => {
  it('creates an encoded Paytm login URL with a per-tab state nonce', () => {
    const store = storage();
    const url = new URL(loginUrl('public&key', store, 1000));
    expect(url.origin + url.pathname).toBe('https://login.paytmmoney.com/merchant-login');
    expect(url.searchParams.get('apiKey')).toBe('public&key');
    expect(JSON.parse(store.getItem(LOGIN_STATE_KEY)!)).toEqual({ state: url.searchParams.get('state'), createdAt: 1000 });
    expect(() => loginUrl('', store)).toThrow('PAYTM_API_KEY');
  });

  describe('runtime Paytm configuration', () => {
    it('fetches the public key from the backend without caching or cookies', async () => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ api_key: 'runtime-key' })));
      const key = await fetchPaytmApiKey(undefined, fetcher);
      expect(key).toBe('runtime-key');
      expect(fetcher).toHaveBeenCalledWith('/api/paytm/config', expect.objectContaining({
        method: 'GET', cache: 'no-store', credentials: 'omit',
      }));
      expect(new URL(loginUrl(key, storage())).searchParams.get('apiKey')).toBe('runtime-key');
    });

    it('surfaces missing backend settings and rejects malformed configuration', async () => {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
        error: { code: 'proxy_not_configured', message: 'PAYTM_API_KEY is missing or invalid in the backend settings.' },
      }), { status: 503 }));
      await expect(fetchPaytmApiKey(undefined, fetcher)).rejects.toThrow('PAYTM_API_KEY');
      for (const payload of [{}, { api_key: '' }, { api_key: '  ' }, { api_key: 42 }]) {
        fetcher.mockResolvedValue(new Response(JSON.stringify(payload)));
        await expect(fetchPaytmApiKey(undefined, fetcher)).rejects.toThrow('invalid API key');
      }
      fetcher.mockResolvedValue(new Response('<html>Not found</html>', { status: 404 }));
      await expect(fetchPaytmApiKey(undefined, fetcher)).rejects.toThrow('did not return JSON');
    });
  });

  it.each(['request_token', 'requestToken'])('exchanges %s, stores the session, and blocks a replay', async (tokenParam) => {
    const store = storage();
    const state = new URL(loginUrl('public-key', store, 1000)).searchParams.get('state')!;
    const params = new URLSearchParams({ [tokenParam]: 'single-use-token', state, success: 'true' });
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ access_token: 'session-token' })));
    await completeCallback(params, store, fetcher, 2000);
    expect(fetcher).toHaveBeenCalledWith('/api/paytm/auth', expect.objectContaining({
      method: 'POST', body: JSON.stringify({ request_token: 'single-use-token' }), cache: 'no-store', credentials: 'omit',
    }));
    expect(store.getItem(SESSION_KEY)).toBe('session-token');
    expect(store.getItem(LOGIN_STATE_KEY)).toBeNull();
    await expect(completeCallback(params, store, fetcher, 2000)).rejects.toThrow('did not match');
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it.each(['wrong-state', 'expired', 'missing-token', 'duplicate-token', 'duplicate-camel-token', 'mixed-token-aliases', 'invalid-camel-token'])('rejects %s before contacting the proxy', async (scenario) => {
    const store = storage();
    const state = new URL(loginUrl('public-key', store, 1000)).searchParams.get('state')!;
    const params = new URLSearchParams({ request_token: 'single-use-token', state });
    if (scenario === 'wrong-state') params.set('state', 'other-tab');
    if (scenario === 'missing-token') params.delete('request_token');
    if (scenario === 'duplicate-token') params.append('request_token', 'another');
    if (scenario === 'duplicate-camel-token') {
      params.delete('request_token');
      params.append('requestToken', 'token');
      params.append('requestToken', 'another');
    }
    if (scenario === 'mixed-token-aliases') params.append('requestToken', 'single-use-token');
    if (scenario === 'invalid-camel-token') {
      params.delete('request_token');
      params.set('requestToken', 'invalid token');
    }
    const fetcher = vi.fn<typeof fetch>();
    await expect(completeCallback(params, store, fetcher, scenario === 'expired' ? 601001 : 2000)).rejects.toThrow(PaytmError);
    expect(fetcher).not.toHaveBeenCalled();
  });

  it('surfaces backend errors and never saves a failed session', async () => {
    const store = storage();
    const state = new URL(loginUrl('public-key', store, 1000)).searchParams.get('state')!;
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({
      error: { message: 'Paytm rejected the login token.' },
    }), { status: 400 }));
    await expect(completeCallback(new URLSearchParams({ state, request_token: 'token' }), store, fetcher, 2000)).rejects.toThrow('rejected');
    expect(store.getItem(SESSION_KEY)).toBeNull();
  });
});

describe('live portfolio boundary', () => {
  it('maps equities without fabricating historical trends and supports an empty account', () => {
    expect(parsePortfolio(portfolio).holdings[0].trend).toEqual([]);
    expect(parsePortfolio({ ...portfolio, holdings: [] }).holdings).toEqual([]);
  });

  it('rejects missing quotes, impossible day changes, duplicate holdings and fabricated history', () => {
    const holding = portfolio.holdings[0];
    for (const data of [
      { ...portfolio, holdings: [{ ...holding, currentPrice: null }] },
      { ...portfolio, holdings: [{ ...holding, dayChange: -100 }] },
      { ...portfolio, holdings: [holding, holding] },
      { ...portfolio, holdings: [{ ...holding, trend: [100, 110] }] },
    ]) expect(() => parsePortfolio(data)).toThrow(PaytmError);
  });

  it('uses a bearer header instead of leaking the access token into URLs', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify(portfolio)));
    await fetchPortfolio('private-session-token', new AbortController().signal, fetcher);
    expect(fetcher).toHaveBeenCalledWith('/api/paytm/portfolio', expect.objectContaining({
      headers: { Authorization: 'Bearer private-session-token' }, cache: 'no-store',
    }));
  });

  it('makes an expired session and a misrouted HTML backend explicit errors', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response('{"error":{"message":"Session expired"}}', { status: 401 }));
    await expect(fetchPortfolio('token', new AbortController().signal, fetcher)).rejects.toMatchObject({ status: 401 });
    fetcher.mockResolvedValue(new Response('<html>SPA fallback</html>'));
    await expect(fetchPortfolio('token', new AbortController().signal, fetcher)).rejects.toThrow('did not return JSON');
  });
});
