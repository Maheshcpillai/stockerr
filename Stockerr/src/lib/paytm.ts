import type { Holding } from '../data/portfolio';

export const SESSION_KEY = 'folio.paytm.accessToken';
export const LOGIN_STATE_KEY = 'folio.paytm.loginState';
const LOGIN_MAX_AGE = 10 * 60 * 1000;

export interface PaytmPortfolio {
  holdings: Holding[];
  fetchedAt: string;
  source: 'paytm';
  historyAvailable: false;
}

export class PaytmError extends Error {
  constructor(message: string, public readonly status = 0) {
    super(message);
    this.name = 'PaytmError';
  }
}

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function loginUrl(apiKey: string, storage: Storage, now = Date.now()): string {
  if (!apiKey || apiKey.length > 8192 || /\s/.test(apiKey)) {
    throw new PaytmError('The Paytm backend returned an invalid API key. Check PAYTM_API_KEY in the backend settings.');
  }
  const state = crypto.randomUUID();
  storage.setItem(LOGIN_STATE_KEY, JSON.stringify({ state, createdAt: now }));
  const url = new URL('https://login.paytmmoney.com/merchant-login');
  url.searchParams.set('apiKey', apiKey);
  url.searchParams.set('state', state);
  return url.toString();
}

async function apiJson(path: string, init: RequestInit, fetcher: typeof fetch): Promise<unknown> {
  const response = await fetcher(path, { ...init, cache: 'no-store', credentials: 'omit' });
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new PaytmError('The Paytm backend did not return JSON. Check the Azure API deployment.', response.status);
  }
  if (!response.ok) {
    const message = object(data) && object(data.error) && typeof data.error.message === 'string'
      ? data.error.message : 'The Paytm request failed. Please try again.';
    throw new PaytmError(message, response.status);
  }
  return data;
}

export async function fetchPaytmApiKey(signal?: AbortSignal, fetcher = fetch): Promise<string> {
  const data = await apiJson('/api/paytm/config', { method: 'GET', signal }, fetcher);
  if (!object(data) || typeof data.api_key !== 'string' || !data.api_key
    || data.api_key.length > 8192 || /\s/.test(data.api_key)) {
    throw new PaytmError('The Paytm backend returned an invalid API key. Check PAYTM_API_KEY in the backend settings.');
  }
  return data.api_key;
}

export async function completeCallback(params: URLSearchParams, storage: Storage, fetcher = fetch, now = Date.now()): Promise<void> {
  if (params.has('error')) throw new PaytmError('Paytm login was cancelled or denied. Please connect again.');
  const requestTokens = [...params.getAll('request_token'), ...params.getAll('requestToken')];
  const requestToken = requestTokens[0];
  const state = params.get('state');
  if (!requestToken || requestTokens.length !== 1 || requestToken.length > 8192 || /\s/.test(requestToken)) {
    throw new PaytmError('The callback is missing a valid request_token. Please connect again.');
  }
  const saved = storage.getItem(LOGIN_STATE_KEY);
  let pending: unknown;
  try {
    pending = saved ? JSON.parse(saved) : null;
  } catch {
    throw new PaytmError('The login session is invalid. Please connect again.');
  }
  if (!object(pending) || !state || params.getAll('state').length !== 1 || state !== pending.state
    || typeof pending.createdAt !== 'number' || !Number.isFinite(pending.createdAt)
    || now < pending.createdAt || now - pending.createdAt > LOGIN_MAX_AGE) {
    throw new PaytmError('The login session expired or did not match. Start Connect Paytm Money in this browser tab.');
  }
  // Consume the nonce before exchanging the single-use token. A failed exchange requires a new login.
  storage.removeItem(LOGIN_STATE_KEY);
  storage.removeItem(SESSION_KEY);
  const data = await apiJson('/api/paytm/auth', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ request_token: requestToken }),
  }, fetcher);
  if (!object(data) || typeof data.access_token !== 'string' || !data.access_token
    || data.access_token.length > 8192 || /\s/.test(data.access_token)) {
    throw new PaytmError('Paytm did not return a valid access token. Please reconnect.');
  }
  storage.setItem(SESSION_KEY, data.access_token);
}

export function parsePortfolio(data: unknown): PaytmPortfolio {
  if (!object(data) || data.source !== 'paytm' || data.historyAvailable !== false
    || typeof data.fetchedAt !== 'string' || !Number.isFinite(Date.parse(data.fetchedAt)) || !Array.isArray(data.holdings)) {
    throw new PaytmError('The Paytm proxy returned an invalid portfolio.');
  }
  const ids = new Set<string>();
  const holdings: Holding[] = data.holdings.map((item: unknown) => {
    if (!object(item)) throw new PaytmError('The Paytm proxy returned an invalid holding.');
    const { id, ticker, name, logo, color, quantity, averagePrice, currentPrice, dayChange, trend, exchange } = item;
    if (typeof id !== 'string' || !id || ids.has(id) || typeof ticker !== 'string' || !ticker
      || typeof name !== 'string' || typeof logo !== 'string' || color !== 'mint' || item.type !== 'stock'
      || typeof quantity !== 'number' || !Number.isFinite(quantity) || quantity <= 0
      || typeof averagePrice !== 'number' || !Number.isFinite(averagePrice) || averagePrice < 0
      || typeof currentPrice !== 'number' || !Number.isFinite(currentPrice) || currentPrice <= 0
      || typeof dayChange !== 'number' || !Number.isFinite(dayChange) || dayChange <= -100
      || !Array.isArray(trend) || trend.length !== 0 || (exchange !== 'NSE' && exchange !== 'BSE')) {
      throw new PaytmError('The Paytm proxy returned incomplete or invalid holding data.');
    }
    ids.add(id);
    return { id, ticker, name, logo, color, quantity, averagePrice, currentPrice, dayChange, trend: [], type: 'stock', exchange };
  });
  return { holdings, fetchedAt: data.fetchedAt, source: 'paytm', historyAvailable: false };
}

export async function fetchPortfolio(token: string, signal: AbortSignal, fetcher = fetch): Promise<PaytmPortfolio> {
  return parsePortfolio(await apiJson('/api/paytm/portfolio', {
    headers: { Authorization: `Bearer ${token}` }, signal,
  }, fetcher));
}

export const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'An unexpected Paytm error occurred. Please reconnect.';
