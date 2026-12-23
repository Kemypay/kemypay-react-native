import { vi } from 'vitest';

export const SESSION_ID = '6f1c0c3e-8f0a-4a57-9a0e-1f4c3b2a9d10';
export const CLIENT_SECRET = `${SESSION_ID}_secret_1766401200_${'A'.repeat(43)}`;
export const PK_TEST = 'pk_test_' + 'a'.repeat(48);
export const PK_LIVE = 'pk_live_' + 'b'.repeat(48);

export interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body: unknown;
  signal: AbortSignal | undefined;
}

type Reply = { status?: number; body?: unknown; headers?: Record<string, string>; raw?: string } | Error;

/** Fake fetch: answers the queued replies in order (the last one repeats) and records every call. */
export function fakeFetch(...replies: Reply[]) {
  const calls: Call[] = [];
  let index = 0;
  const fn = vi.fn(async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const headers = Object.fromEntries(Object.entries((init?.headers ?? {}) as Record<string, string>));
    calls.push({
      url: String(input),
      method: init?.method ?? 'GET',
      headers,
      body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined,
      signal: init?.signal ?? undefined,
    });
    const reply = replies[Math.min(index++, replies.length - 1)];
    if (reply instanceof Error) throw reply;
    const status = reply?.status ?? 200;
    const text = reply?.raw ?? JSON.stringify(reply?.body ?? {});
    return new Response(text, { status, headers: { 'Content-Type': 'application/json', ...(reply?.headers ?? {}) } });
  });
  return { fetch: fn as unknown as typeof fetch, calls };
}

export function ok(data: unknown, status = 200) {
  return { status, body: { success: true, data, meta: { request_id: 'req_api_1', timestamp: '2026-12-22T10:00:00+00:00', mode: 'test' } } };
}

export function fail(status: number, code: string, message: string, details?: Record<string, unknown>, requestId: string | null = 'req_api_2') {
  const error: Record<string, unknown> = { code, message };
  if (details) error.details = details;
  const meta: Record<string, unknown> = { timestamp: '2026-12-22T10:00:00+00:00' };
  if (requestId) meta.request_id = requestId;
  return { status, body: { success: false, error, meta } };
}

export function session(overrides: Record<string, unknown> = {}) {
  return {
    id: SESSION_ID,
    object: 'payment_session',
    status: 'open',
    amount: '5000.00',
    currency: 'XAF',
    description: 'Order #1042',
    merchant: { name: 'Demo Shop', logo_url: null },
    methods: ['mobile_money', 'crypto'],
    expires_at: '2026-12-22T10:20:00+00:00',
    mode: 'test',
    payment: { method: null, status: 'none', failure_reason: null },
    ...overrides,
  };
}

export const HOSTED_URL = `https://kemypay.com/pay/session/${SESSION_ID}?t=tok_abc`;

export function cryptoPayment(overrides: Record<string, unknown> = {}) {
  return {
    payment_id: '0b6c7a1e-2f3d-4c5b-8a9e-7d6f5e4c3b2a',
    pair: 'USDT:TRON',
    address: 'TQx8sV3mKp2nR7wYc4bJ6dF9eH1gL5aZt',
    memo: null,
    currency: 'USDT',
    network: 'TRON',
    amount: '9.100000',
    amount_received: '0.000000',
    amount_remaining: '9.100000',
    network_fee: '1.000000',
    status: 'created',
    is_final: false,
    expires_at: '2026-12-22T10:30:00+00:00',
    pay_uri: null,
    qr: 'data:image/svg+xml;base64,PHN2Zy8+',
    ...overrides,
  };
}
