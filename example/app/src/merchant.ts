import { MERCHANT_SERVER } from './config';

/** What your server tells the app at startup (example/server: GET /api/config). */
export interface ShopConfig {
  publishableKey: string;
  /** Your shop's name, shown at the top of each screen. */
  shopName: string;
  product: { name: string; description: string };
  /** Currency → price, always a decimal string set by the server. */
  prices: Record<string, string>;
}

/** A checkout created by your server with the secret key (example/server: POST /api/checkout). */
export interface Checkout {
  order: string;
  client_secret: string;
  url: string;
  expires_at: string;
}

export interface OrderStatus {
  order: string;
  status: 'pending' | 'paid' | 'expired' | 'cancelled';
  paid_at: string | null;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${MERCHANT_SERVER}${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(init?.headers ?? {}) },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.error ?? `Your server answered HTTP ${res.status}`);
  return body as T;
}

export const merchant = {
  config: () => call<ShopConfig>('/api/config'),
  /** The app only chooses the currency: the server sets the amount. */
  checkout: (currency: string) => call<Checkout>('/api/checkout', { method: 'POST', body: JSON.stringify({ currency }) }),
  /** The order is paid when YOUR server says so (webhook, or the API with the secret key), never on the app's word. */
  order: (reference: string) => call<OrderStatus>(`/api/orders/${encodeURIComponent(reference)}`),
};
