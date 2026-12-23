import { afterEach, describe, expect, it, vi } from 'vitest';
import pkg from '../package.json';
import KemyPayDefault, {
  KemyPay,
  KemyPayError,
  LOCALES,
  VERSION,
  isFinalSession,
  isKemyPayError,
  normalizeLocale,
  sessionIdFromClientSecret,
} from '../src/index';
import { CLIENT_SECRET, HOSTED_URL, PK_LIVE, PK_TEST, SESSION_ID, cryptoPayment, fail, fakeFetch, ok, session } from './helpers';

const API = 'https://api.kemypay.com/v1';
const FAST = { retryBaseDelay: 1, maxRetryDelay: 5 };

function catchError(fn: () => unknown): KemyPayError {
  try {
    fn();
  } catch (e) {
    if (e instanceof KemyPayError) return e;
    throw e;
  }
  throw new Error('No error thrown');
}

describe('keys', () => {
  it('refuses a secret key with a clear message, before any call, without echoing the key', () => {
    const { fetch } = fakeFetch(ok({}));
    for (const key of ['sk_test_123secretvalue', 'sk_live_123secretvalue', '  sk_live_padded  ']) {
      const err = catchError(() => KemyPay(key, { fetch }));
      expect(err.code).toBe('SECRET_KEY_IN_APP');
      expect(err.status).toBe(0);
      expect(err.message).toMatch(/Never put your secret key/);
      expect(err.message).not.toContain('123secretvalue');
      expect(err.message).not.toContain('padded');
    }
    expect(fetch).not.toHaveBeenCalled();
  });

  it('refuses an empty or unknown key', () => {
    const { fetch } = fakeFetch(ok({}));
    expect(catchError(() => KemyPay('', { fetch })).code).toBe('INVALID_PUBLISHABLE_KEY');
    expect(catchError(() => KemyPay('rk_live_abc', { fetch })).code).toBe('INVALID_PUBLISHABLE_KEY');
    expect(catchError(() => KemyPay(undefined as unknown as string, { fetch })).code).toBe('INVALID_PUBLISHABLE_KEY');
  });

  it('deduces the mode from the key prefix', () => {
    const { fetch } = fakeFetch(ok({}));
    expect(KemyPay(PK_TEST, { fetch }).mode).toBe('test');
    expect(KemyPay(PK_LIVE, { fetch }).mode).toBe('live');
  });

  it('refuses a non-https apiBase, except local addresses (simulator, emulator)', () => {
    const { fetch } = fakeFetch(ok({}));
    expect(catchError(() => KemyPay(PK_TEST, { fetch, apiBase: 'http://api.example.com/v1' })).code).toBe('INVALID_ARGUMENT');
    expect(catchError(() => KemyPay(PK_TEST, { fetch, apiBase: 'not a url' })).code).toBe('INVALID_ARGUMENT');
    expect(KemyPay(PK_TEST, { fetch, apiBase: 'http://localhost:8000/v1/' }).apiBase).toBe('http://localhost:8000/v1');
    expect(KemyPay(PK_TEST, { fetch, apiBase: 'http://10.0.2.2:8000/v1' }).apiBase).toBe('http://10.0.2.2:8000/v1');
    expect(KemyPay(PK_TEST, { fetch }).apiBase).toBe(API);
  });

  it('needs a fetch implementation', () => {
    const original = globalThis.fetch;
    try {
      (globalThis as { fetch?: unknown }).fetch = undefined;
      expect(catchError(() => KemyPay(PK_TEST)).code).toBe('INVALID_ARGUMENT');
    } finally {
      globalThis.fetch = original;
    }
  });

  it('exports the same factory as default, and the version of package.json', () => {
    expect(KemyPayDefault).toBe(KemyPay);
    expect(VERSION).toBe(pkg.version);
    expect(pkg.name).toBe('@kemypay/react-native');
  });

  it('has no runtime dependency (no native module)', () => {
    expect((pkg as { dependencies?: unknown }).dependencies).toBeUndefined();
  });
});

describe('client_secret', () => {
  it('reads the session id from the client_secret', () => {
    expect(sessionIdFromClientSecret(CLIENT_SECRET)).toBe(SESSION_ID);
    expect(sessionIdFromClientSecret(`  ${CLIENT_SECRET} `)).toBe(SESSION_ID);
  });

  it('refuses a malformed client_secret before any call', async () => {
    const { fetch } = fakeFetch(ok(session()));
    const kemypay = KemyPay(PK_TEST, { fetch });
    await expect(kemypay.retrieveSession('cs_wrong')).rejects.toBeInstanceOf(KemyPayError);
    await expect(kemypay.retrieveSession('sk_test_abc')).rejects.toMatchObject({ code: 'INVALID_CLIENT_SECRET' });
    await expect(kemypay.getCryptoOptions('nope')).rejects.toMatchObject({ code: 'INVALID_CLIENT_SECRET' });
    await expect(kemypay.pollSession('nope')).rejects.toMatchObject({ code: 'INVALID_CLIENT_SECRET' });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('retrieveSession', () => {
  it('sends the publishable key and the client_secret in headers, never in the URL', async () => {
    const { fetch, calls } = fakeFetch(ok(session()));
    const kemypay = KemyPay(PK_TEST, { fetch, locale: 'fr' });
    const result = await kemypay.retrieveSession(CLIENT_SECRET);

    expect(result.amount).toBe('5000.00');
    expect(typeof result.amount).toBe('string');
    expect(calls).toHaveLength(1);
    const call = calls[0]!;
    expect(call.method).toBe('GET');
    expect(call.url).toBe(`${API}/public/payment-sessions/${SESSION_ID}?locale=fr`);
    expect(call.url).not.toContain('secret');
    expect(call.headers.Authorization).toBe(`Bearer ${PK_TEST}`);
    expect(call.headers['X-Client-Secret']).toBe(CLIENT_SECRET);
    expect(call.headers['X-Request-ID']).toMatch(/^req_[0-9a-f]{24}$/);
    expect(call.headers['X-KemyPay-Client']).toBe(`kemypay-react-native/${VERSION}`);
    expect(call.headers['User-Agent']).toBe(`KemyPay-SDK/react-native/${VERSION}`);
    expect(call.headers['Content-Type']).toBeUndefined();
  });

  it('accepts the 38 languages of the payment pages', async () => {
    expect(LOCALES).toHaveLength(38);
    expect(LOCALES[0]).toBe('en');
    expect(normalizeLocale('pt-BR')).toBe('pt');
    expect(normalizeLocale('zh_TW')).toBe('zh');
    expect(normalizeLocale('FIL')).toBe('fil');
    expect(normalizeLocale('xx')).toBeUndefined();
    expect(normalizeLocale(42)).toBeUndefined();

    const { fetch, calls } = fakeFetch(ok(session()));
    await KemyPay(PK_TEST, { fetch, locale: 'de-AT' }).retrieveSession(CLIENT_SECRET);
    await KemyPay(PK_TEST, { fetch, locale: 'xx' }).retrieveSession(CLIENT_SECRET);
    expect(calls[0]!.url).toBe(`${API}/public/payment-sessions/${SESSION_ID}?locale=de`);
    expect(calls[1]!.url).not.toContain('xx'); // unsupported: the device language (or none), never an invalid one
  });

  it('uses the device language when no locale is given', () => {
    const spy = vi.spyOn(Intl, 'DateTimeFormat').mockImplementation(
      () => ({ resolvedOptions: () => ({ locale: 'ja-JP' }) }) as unknown as Intl.DateTimeFormat,
    );
    try {
      const { fetch } = fakeFetch(ok(session()));
      expect(KemyPay(PK_TEST, { fetch }).locale).toBe('ja');
    } finally {
      spy.mockRestore();
    }
  });

  it('exposes the live state of a crypto payment', async () => {
    const crypto = { status: 'seen', currency: 'USDT', network: 'TRON', is_final: false };
    const { fetch } = fakeFetch(ok(session({ payment: { method: 'crypto', status: 'pending', failure_reason: null, crypto } })));
    const result = await KemyPay(PK_TEST, { fetch }).retrieveSession(CLIENT_SECRET);
    expect(result.payment.crypto).toEqual(crypto);
    expect(isFinalSession(result)).toBe(false);
  });

  it('turns an API error into a KemyPayError with code, message, status, details and request id', async () => {
    const { fetch } = fakeFetch(fail(401, 'INVALID_CLIENT_SECRET', 'Invalid or expired client_secret for this payment session.'));
    const err = await KemyPay(PK_TEST, { fetch }).retrieveSession(CLIENT_SECRET).catch((e: unknown) => e);
    expect(isKemyPayError(err)).toBe(true);
    expect(err).toMatchObject({
      code: 'INVALID_CLIENT_SECRET',
      status: 401,
      requestId: 'req_api_2',
      message: 'Invalid or expired client_secret for this payment session.',
      details: null,
    });
  });

  it('never puts the key or the client_secret in an error', async () => {
    const replies = [
      fail(401, 'AUTHENTICATION_FAILED', 'Unknown key.'),
      new TypeError(`Network request failed (Authorization: Bearer ${PK_TEST})`),
      { status: 520, raw: '<html>oops</html>' },
    ];
    for (const reply of replies) {
      const { fetch } = fakeFetch(reply);
      const err = (await KemyPay(PK_TEST, { fetch, maxNetworkRetries: 0 }).retrieveSession(CLIENT_SECRET).catch((e: unknown) => e)) as KemyPayError;
      const dump = JSON.stringify({ ...err, message: err.message, cause: String((err as { cause?: unknown }).cause ?? '') });
      expect(dump).not.toContain(PK_TEST);
      expect(dump).not.toContain(CLIENT_SECRET);
    }
  });

  it('keeps the X-Request-ID header when the body has no request id', async () => {
    const { fetch } = fakeFetch({ ...fail(403, 'ORIGIN_NOT_ALLOWED', 'Not allowed.', undefined, null), headers: { 'X-Request-ID': 'req_header_9' } });
    await expect(KemyPay(PK_LIVE, { fetch }).retrieveSession(CLIENT_SECRET)).rejects.toMatchObject({ requestId: 'req_header_9' });
  });

  it('keeps its own request id when the API sends none', async () => {
    const { fetch, calls } = fakeFetch(fail(403, 'NO_ALLOWED_DOMAIN', 'Add your domains.', undefined, null));
    const err = (await KemyPay(PK_LIVE, { fetch }).retrieveSession(CLIENT_SECRET).catch((e: unknown) => e)) as KemyPayError;
    expect(err.code).toBe('NO_ALLOWED_DOMAIN');
    expect(err.requestId).toBe(calls[0]!.headers['X-Request-ID']);
  });

  it.each([
    ['PUBLISHABLE_KEY_REQUIRED', 401],
    ['AUTHENTICATION_REQUIRED', 401],
    ['PAYMENT_SESSION_CLOSED', 409],
  ])('passes the API code %s through', async (code, status) => {
    const { fetch } = fakeFetch(fail(status, code, 'Refused.'));
    await expect(KemyPay(PK_TEST, { fetch }).retrieveSession(CLIENT_SECRET)).rejects.toMatchObject({ code, status });
  });

  it('reports a non-JSON answer as API_ERROR', async () => {
    const { fetch } = fakeFetch({ status: 400, raw: '<html>oops</html>' });
    await expect(KemyPay(PK_TEST, { fetch }).retrieveSession(CLIENT_SECRET)).rejects.toMatchObject({ code: 'API_ERROR', status: 400 });
  });

  it('can be cancelled with an AbortSignal', async () => {
    const controller = new AbortController();
    controller.abort();
    const { fetch } = fakeFetch(ok(session()));
    await expect(KemyPay(PK_TEST, { fetch }).retrieveSession(CLIENT_SECRET, { signal: controller.signal })).rejects.toMatchObject({ code: 'ABORTED' });
    expect(fetch).not.toHaveBeenCalled();
  });

  it('gives TIMEOUT when the API does not answer in time', async () => {
    const slow = (async (_input: unknown, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      })) as unknown as typeof fetch;
    await expect(KemyPay(PK_TEST, { fetch: slow, timeout: 20, maxNetworkRetries: 0 }).retrieveSession(CLIENT_SECRET)).rejects.toMatchObject({
      code: 'TIMEOUT',
      status: 0,
    });
  });
});

describe('retries', () => {
  it('retries a GET after a network error, then succeeds', async () => {
    const { fetch, calls } = fakeFetch(new TypeError('Network request failed'), ok(session()));
    await expect(KemyPay(PK_TEST, { fetch, ...FAST }).retrieveSession(CLIENT_SECRET)).resolves.toMatchObject({ id: SESSION_ID });
    expect(calls).toHaveLength(2);
    // A new request id for each attempt
    expect(calls[0]!.headers['X-Request-ID']).not.toBe(calls[1]!.headers['X-Request-ID']);
  });

  it.each([500, 502, 503, 504])('retries a GET after HTTP %i', async (status) => {
    const { fetch, calls } = fakeFetch(fail(status, 'INTERNAL_ERROR', 'Try again.'), ok(session()));
    await expect(KemyPay(PK_TEST, { fetch, ...FAST }).retrieveSession(CLIENT_SECRET)).resolves.toMatchObject({ id: SESSION_ID });
    expect(calls).toHaveLength(2);
  });

  it('retries a GET after a 429, waiting retry_after (capped by maxRetryDelay)', async () => {
    vi.useFakeTimers();
    try {
      const { fetch, calls } = fakeFetch(fail(429, 'RATE_LIMIT_EXCEEDED', 'Too many.', { retry_after: 3 }), ok(session()));
      const promise = KemyPay(PK_TEST, { fetch, maxRetryDelay: 10_000 }).retrieveSession(CLIENT_SECRET);
      await vi.advanceTimersByTimeAsync(2_900);
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(200);
      await expect(promise).resolves.toMatchObject({ id: SESSION_ID });
      expect(calls).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('waits longer at each attempt', async () => {
    vi.useFakeTimers();
    try {
      const { fetch, calls } = fakeFetch(new TypeError('x'), new TypeError('x'), ok(session()));
      const promise = KemyPay(PK_TEST, { fetch, retryBaseDelay: 100, maxRetryDelay: 1_000 }).retrieveSession(CLIENT_SECRET);
      await vi.advanceTimersByTimeAsync(99);
      expect(calls).toHaveLength(1);
      await vi.advanceTimersByTimeAsync(2);
      expect(calls).toHaveLength(2);
      await vi.advanceTimersByTimeAsync(150);
      expect(calls).toHaveLength(2); // second wait is 200 ms
      await vi.advanceTimersByTimeAsync(60);
      await expect(promise).resolves.toMatchObject({ id: SESSION_ID });
      expect(calls).toHaveLength(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('gives NETWORK_ERROR after maxNetworkRetries', async () => {
    const { fetch, calls } = fakeFetch(new TypeError('Network request failed'));
    await expect(KemyPay(PK_TEST, { fetch, ...FAST }).retrieveSession(CLIENT_SECRET)).rejects.toMatchObject({ code: 'NETWORK_ERROR', status: 0 });
    expect(calls).toHaveLength(3);
  });

  it('can disable retries', async () => {
    const { fetch, calls } = fakeFetch(fail(503, 'INTERNAL_ERROR', 'Down.'));
    await expect(KemyPay(PK_TEST, { fetch, maxNetworkRetries: 0 }).retrieveSession(CLIENT_SECRET)).rejects.toMatchObject({ status: 503 });
    expect(calls).toHaveLength(1);
  });

  it('never retries an error that will not go away', async () => {
    for (const [status, code] of [[401, 'INVALID_CLIENT_SECRET'], [409, 'PAYMENT_SESSION_CLOSED'], [422, 'VALIDATION_ERROR']] as const) {
      const { fetch, calls } = fakeFetch(fail(status, code, 'No.'), ok(session()));
      await expect(KemyPay(PK_TEST, { fetch, ...FAST }).retrieveSession(CLIENT_SECRET)).rejects.toMatchObject({ code });
      expect(calls).toHaveLength(1);
    }
  });

  it('never retries a payment (POST), even on a network error or a 503', async () => {
    for (const reply of [new TypeError('Network request failed'), fail(503, 'INTERNAL_ERROR', 'Down.')]) {
      const { fetch, calls } = fakeFetch(reply, reply, ok({}));
      const kemypay = KemyPay(PK_TEST, { fetch, ...FAST });
      await expect(kemypay.payWithMobileMoney(CLIENT_SECRET, { country: 'CMR', operator: 'MTN_CMR', phone: '670000789' })).rejects.toBeInstanceOf(KemyPayError);
      await expect(kemypay.payWithCrypto(CLIENT_SECRET, { currency: 'USDT', network: 'TRON' })).rejects.toBeInstanceOf(KemyPayError);
      expect(calls).toHaveLength(2);
    }
  });
});

describe('crypto', () => {
  it('reads the crypto options', async () => {
    const options = {
      amount_usd: '8.10',
      networks: [{ network: 'TRON', name: 'Tron', cryptos: [{ currency: 'USDT', name: 'Tether USD (TRC-20)', network_fee: '1.000000' }] }],
      payment: null,
    };
    const { fetch, calls } = fakeFetch(ok(options));
    const result = await KemyPay(PK_TEST, { fetch, locale: 'fr' }).getCryptoOptions(CLIENT_SECRET);
    expect(result.networks[0]?.cryptos[0]?.currency).toBe('USDT');
    expect(result.amount_usd).toBe('8.10');
    expect(calls[0]!.url).toBe(`${API}/public/payment-sessions/${SESSION_ID}/crypto`);
    expect(calls[0]!.method).toBe('GET');
  });

  it('opens a crypto payment with currency and network only', async () => {
    const { fetch, calls } = fakeFetch(ok(cryptoPayment(), 201));
    const result = await KemyPay(PK_TEST, { fetch }).payWithCrypto(CLIENT_SECRET, { currency: 'usdt', network: ' tron ' });
    expect(result.address).toBe('TQx8sV3mKp2nR7wYc4bJ6dF9eH1gL5aZt');
    expect(result.amount).toBe('9.100000');
    expect(calls[0]!.method).toBe('POST');
    expect(calls[0]!.url).toBe(`${API}/public/payment-sessions/${SESSION_ID}/crypto`);
    expect(calls[0]!.body).toEqual({ currency: 'USDT', network: 'TRON' });
    expect(calls[0]!.headers['Content-Type']).toBe('application/json');
  });

  it('returns the memo of networks that need one', async () => {
    const { fetch } = fakeFetch(ok(cryptoPayment({ currency: 'TON', network: 'TON', memo: '4821930' }), 201));
    const result = await KemyPay(PK_TEST, { fetch }).payWithCrypto(CLIENT_SECRET, { currency: 'TON', network: 'TON' });
    expect(result.memo).toBe('4821930');
  });

  it('checks the fields before calling', async () => {
    const { fetch } = fakeFetch(ok({}));
    const err = (await KemyPay(PK_TEST, { fetch }).payWithCrypto(CLIENT_SECRET, { currency: 'USDT', network: '' }).catch((e: unknown) => e)) as KemyPayError;
    expect(err.code).toBe('INVALID_ARGUMENT');
    expect(err.message).toContain('network');
    expect(fetch).not.toHaveBeenCalled();
  });

  it.each([
    [409, 'PAYMENT_SESSION_CLOSED', { reason: 'money_received' }],
    [409, 'PAYMENT_SESSION_CLOSED', { reason: 'above_limit' }],
    [403, 'CRYPTO_NOT_ENABLED', undefined],
    [409, 'LIVE_CRYPTO_PRODUCTION_ONLY', undefined],
    [422, 'CRYPTO_PAYMENT_FAILED', undefined],
  ])('passes the refusal %i %s', async (status, code, details) => {
    const { fetch } = fakeFetch(fail(status, code, 'Refused.', details));
    const err = (await KemyPay(PK_TEST, { fetch }).payWithCrypto(CLIENT_SECRET, { currency: 'USDT', network: 'TRON' }).catch((e: unknown) => e)) as KemyPayError;
    expect(err).toMatchObject({ code, status, details: details ?? null });
  });
});

describe('payWithMobileMoney', () => {
  it('posts country, operator and phone_number, never an amount', async () => {
    const { fetch, calls } = fakeFetch(ok({ method: 'mobile_money', status: 'pending', failure_reason: null }, 201));
    const state = await KemyPay(PK_TEST, { fetch, locale: 'en' }).payWithMobileMoney(CLIENT_SECRET, {
      country: 'cmr',
      operator: 'MTN_CMR',
      phone: ' 670000789 ',
    });
    expect(state.status).toBe('pending');
    const call = calls[0]!;
    expect(call.method).toBe('POST');
    expect(call.url).toBe(`${API}/public/payment-sessions/${SESSION_ID}/mobile-money?locale=en`);
    expect(call.body).toEqual({ country: 'CMR', operator: 'MTN_CMR', phone_number: '670000789' });
    expect(call.headers['X-Client-Secret']).toBe(CLIENT_SECRET);
  });

  it('checks the fields before calling', async () => {
    const { fetch } = fakeFetch(ok({}));
    const err = (await KemyPay(PK_TEST, { fetch })
      .payWithMobileMoney(CLIENT_SECRET, { country: 'CMR', operator: '', phone: '670000789' })
      .catch((e: unknown) => e)) as KemyPayError;
    expect(err.code).toBe('INVALID_ARGUMENT');
    expect(err.message).toContain('operator');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('exposes the field errors of a VALIDATION_ERROR', async () => {
    const { fetch } = fakeFetch(fail(422, 'VALIDATION_ERROR', 'Some fields are invalid.', { phone_number: 'Not a valid number for this country.' }));
    const err = (await KemyPay(PK_TEST, { fetch })
      .payWithMobileMoney(CLIENT_SECRET, { country: 'CMR', operator: 'MTN_CMR', phone: '6' })
      .catch((e: unknown) => e)) as KemyPayError;
    expect(err.fieldErrors).toEqual({ phone_number: 'Not a valid number for this country.' });
    expect(err.isTemporary).toBe(false);
  });

  it('reports a payment already waiting on a phone', async () => {
    const { fetch } = fakeFetch(fail(409, 'VALIDATION_ERROR', 'A payment is already waiting.', { status: 'in_progress' }));
    const err = (await KemyPay(PK_TEST, { fetch })
      .payWithMobileMoney(CLIENT_SECRET, { country: 'CMR', operator: 'MTN_CMR', phone: '670000789' })
      .catch((e: unknown) => e)) as KemyPayError;
    expect(err).toMatchObject({ code: 'VALIDATION_ERROR', status: 409, details: { status: 'in_progress' } });
  });
});

describe('pollSession', () => {
  afterEach(() => vi.useRealTimers());

  it('reads until the session is completed and reports each change once', async () => {
    vi.useFakeTimers();
    const pending = session({ payment: { method: 'mobile_money', status: 'pending', failure_reason: null } });
    const done = session({ status: 'completed', payment: { method: 'mobile_money', status: 'completed', failure_reason: null } });
    const { fetch, calls } = fakeFetch(ok(pending), ok(pending), ok(done));
    const updates: string[] = [];
    const promise = KemyPay(PK_TEST, { fetch }).pollSession(CLIENT_SECRET, {
      interval: 3000,
      onUpdate: (s) => updates.push(`${s.status}/${s.payment.status}`),
    });
    await vi.runAllTimersAsync();
    await expect(promise).resolves.toMatchObject({ status: 'completed' });
    expect(calls).toHaveLength(3);
    expect(updates).toEqual(['open/pending', 'completed/completed']);
  });

  it('reports the crypto steps (seen, then paid)', async () => {
    vi.useFakeTimers();
    const step = (status: string, payment: string, sessionStatus = 'open') =>
      ok(session({ status: sessionStatus, payment: { method: 'crypto', status: payment, failure_reason: null, crypto: { status, currency: 'USDT', network: 'TRON', is_final: status === 'paid' } } }));
    const { fetch } = fakeFetch(step('created', 'pending'), step('seen', 'pending'), step('paid', 'completed', 'completed'));
    const seen: string[] = [];
    const promise = KemyPay(PK_TEST, { fetch }).pollSession(CLIENT_SECRET, { onUpdate: (s) => seen.push(String(s.payment.crypto?.status)) });
    await vi.runAllTimersAsync();
    await promise;
    expect(seen).toEqual(['created', 'seen', 'paid']);
  });

  it('stops on a failed mobile money attempt by default, not with stopOnFailure: false', async () => {
    vi.useFakeTimers();
    const failed = session({ payment: { method: 'mobile_money', status: 'failed', failure_reason: 'Not enough money.' } });
    const done = session({ status: 'completed', payment: { method: 'mobile_money', status: 'completed', failure_reason: null } });
    const first = fakeFetch(ok(failed));
    await expect(KemyPay(PK_TEST, { fetch: first.fetch }).pollSession(CLIENT_SECRET)).resolves.toMatchObject({ payment: { status: 'failed' } });

    const second = fakeFetch(ok(failed), ok(done));
    const promise = KemyPay(PK_TEST, { fetch: second.fetch }).pollSession(CLIENT_SECRET, { stopOnFailure: false });
    await vi.runAllTimersAsync();
    await expect(promise).resolves.toMatchObject({ status: 'completed' });
  });

  it('stops on expired and cancelled sessions', async () => {
    for (const status of ['expired', 'cancelled']) {
      const { fetch } = fakeFetch(ok(session({ status })));
      await expect(KemyPay(PK_TEST, { fetch }).pollSession(CLIENT_SECRET)).resolves.toMatchObject({ status });
    }
  });

  it('keeps polling through server errors', async () => {
    vi.useFakeTimers();
    const { fetch } = fakeFetch(fail(503, 'INTERNAL_ERROR', 'Down.'), ok(session({ status: 'completed' })));
    const promise = KemyPay(PK_TEST, { fetch, maxNetworkRetries: 0 }).pollSession(CLIENT_SECRET);
    await vi.runAllTimersAsync();
    await expect(promise).resolves.toMatchObject({ status: 'completed' });
  });

  it('keeps polling through a rate limit and waits retry_after', async () => {
    vi.useFakeTimers();
    const { fetch, calls } = fakeFetch(fail(429, 'RATE_LIMIT_EXCEEDED', 'Too many requests.', { retry_after: 10 }), ok(session({ status: 'completed' })));
    const promise = KemyPay(PK_TEST, { fetch, maxNetworkRetries: 0 }).pollSession(CLIENT_SECRET, { interval: 2000 });
    await vi.advanceTimersByTimeAsync(9_000);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1_100);
    await expect(promise).resolves.toMatchObject({ status: 'completed' });
    expect(calls).toHaveLength(2);
  });

  it('stops at once on an error that will not go away', async () => {
    const { fetch, calls } = fakeFetch(fail(401, 'INVALID_CLIENT_SECRET', 'Invalid.'));
    await expect(KemyPay(PK_LIVE, { fetch }).pollSession(CLIENT_SECRET)).rejects.toMatchObject({ code: 'INVALID_CLIENT_SECRET' });
    expect(calls).toHaveLength(1);
  });

  it('can be cancelled while waiting, and calls nothing afterwards', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const { fetch, calls } = fakeFetch(ok(session()));
    const promise = KemyPay(PK_TEST, { fetch }).pollSession(CLIENT_SECRET, { signal: controller.signal }).catch((e: unknown) => e);
    await vi.advanceTimersByTimeAsync(5_000);
    controller.abort();
    expect(await promise).toMatchObject({ code: 'ABORTED' });
    const count = calls.length;
    await vi.advanceTimersByTimeAsync(60_000);
    expect(calls.length).toBe(count);
  });

  it('gives TIMEOUT after the timeout', async () => {
    vi.useFakeTimers();
    const { fetch } = fakeFetch(ok(session()));
    const promise = KemyPay(PK_TEST, { fetch }).pollSession(CLIENT_SECRET, { interval: 2000, timeout: 7000 }).catch((e: unknown) => e);
    await vi.runAllTimersAsync();
    expect(await promise).toMatchObject({ code: 'TIMEOUT' });
  });

  it('never polls faster than every 2 seconds', async () => {
    vi.useFakeTimers();
    const { fetch, calls } = fakeFetch(ok(session()));
    const controller = new AbortController();
    const promise = KemyPay(PK_TEST, { fetch }).pollSession(CLIENT_SECRET, { interval: 10, signal: controller.signal }).catch(() => null);
    await vi.advanceTimersByTimeAsync(4_100);
    expect(calls).toHaveLength(3);
    controller.abort();
    await promise;
  });

  it('isFinalSession matches the API statuses', () => {
    expect(isFinalSession(session() as never)).toBe(false);
    expect(isFinalSession(session({ status: 'completed' }) as never)).toBe(true);
    expect(isFinalSession(session({ status: 'expired' }) as never)).toBe(true);
    expect(isFinalSession(session({ payment: { method: 'crypto', status: 'completed', failure_reason: null } }) as never)).toBe(true);
  });
});

describe('openCheckout', () => {
  it('opens the hosted page with the openURL given to the client', async () => {
    const openURL = vi.fn(async () => true);
    const { fetch } = fakeFetch(ok({}));
    await expect(KemyPay(PK_TEST, { fetch, openURL }).openCheckout({ url: HOSTED_URL })).resolves.toBe(HOSTED_URL);
    expect(openURL).toHaveBeenCalledWith(HOSTED_URL);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('lets one call use another opener (in-app browser)', async () => {
    const clientOpen = vi.fn();
    const callOpen = vi.fn();
    const { fetch } = fakeFetch(ok({}));
    await KemyPay(PK_TEST, { fetch, openURL: clientOpen }).openCheckout({ url: HOSTED_URL }, { openURL: callOpen });
    expect(callOpen).toHaveBeenCalledWith(HOSTED_URL);
    expect(clientOpen).not.toHaveBeenCalled();
  });

  it('refuses any other address', async () => {
    const openURL = vi.fn();
    const { fetch } = fakeFetch(ok({}));
    const kemypay = KemyPay(PK_TEST, { fetch, openURL });
    for (const url of [
      `https://evil.example/pay/session/${SESSION_ID}?t=x`,
      `http://kemypay.com/pay/session/${SESSION_ID}?t=x`,
      `https://kemypay.com/pay/session/${SESSION_ID}`,
      `https://kemypay.com.evil.example/pay/session/${SESSION_ID}?t=x`,
      'https://kemypay.com/login',
      'myapp://pay',
      'javascript:alert(1)',
      '',
    ]) {
      await expect(kemypay.openCheckout({ url })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    }
    expect(openURL).not.toHaveBeenCalled();
  });

  it('reads the hosted page of the session from the client_secret, and adds the chosen language', async () => {
    const openURL = vi.fn();
    const { fetch, calls } = fakeFetch(ok(session({ url: HOSTED_URL })));
    const opened = await KemyPay(PK_TEST, { fetch, openURL, locale: 'ar' }).openCheckout({ clientSecret: CLIENT_SECRET });
    expect(calls[0]!.headers['X-Client-Secret']).toBe(CLIENT_SECRET);
    expect(opened).toBe(`${HOSTED_URL}&lang=ar`);
    expect(openURL).toHaveBeenCalledWith(opened);
  });

  it('refuses the hosted page of another session', async () => {
    const other = HOSTED_URL.replace(SESSION_ID, '00000000-0000-4000-8000-000000000000');
    const openURL = vi.fn();
    const { fetch } = fakeFetch(ok(session({ url: other })));
    await expect(KemyPay(PK_TEST, { fetch, openURL }).openCheckout({ clientSecret: CLIENT_SECRET })).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    expect(openURL).not.toHaveBeenCalled();
  });

  it('gives PAYMENT_SESSION_CLOSED when the session can no longer be paid', async () => {
    const { fetch } = fakeFetch(ok(session({ status: 'expired', url: null })));
    await expect(KemyPay(PK_TEST, { fetch, openURL: vi.fn() }).openCheckout({ clientSecret: CLIENT_SECRET })).rejects.toMatchObject({
      code: 'PAYMENT_SESSION_CLOSED',
      details: { status: 'expired' },
    });
  });

  it('accepts other checkout origins when configured', async () => {
    const openURL = vi.fn();
    const { fetch } = fakeFetch(ok({}));
    const url = `https://pay.example.com/pay/session/${SESSION_ID}?t=x`;
    await KemyPay(PK_TEST, { fetch, openURL, checkoutOrigins: ['https://pay.example.com/'] }).openCheckout({ url });
    expect(openURL).toHaveBeenCalledWith(url);
  });

  it('falls back to a clear error when React Native Linking cannot be loaded', async () => {
    // In this ESM test run, `require` does not exist: the default opener must say what to do.
    const { fetch } = fakeFetch(ok({}));
    await expect(KemyPay(PK_TEST, { fetch }).openCheckout({ url: HOSTED_URL })).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
      message: expect.stringContaining('openURL'),
    });
  });
});
