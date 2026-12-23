import { KemyPayError } from './errors';
import { abortError, send, sleep, type HttpConfig } from './http';
import { defaultOpenURL } from './linking';
import type {
  CryptoOptions,
  CryptoPayment,
  CryptoPaymentParams,
  KemyPayMode,
  KemyPayOptions,
  MobileMoneyPaymentParams,
  OpenCheckoutOptions,
  OpenCheckoutParams,
  OpenURL,
  PaymentSession,
  PaymentState,
  PollOptions,
  RequestOptions,
} from './types';

export const DEFAULT_API_BASE = 'https://api.kemypay.com/v1';
export const DEFAULT_CHECKOUT_ORIGINS = ['https://kemypay.com'];

const PUBLISHABLE_TEST = 'pk_test_';
const PUBLISHABLE_LIVE = 'pk_live_';
const SECRET_PREFIX = 'sk_';
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_NETWORK_RETRIES = 2;
const DEFAULT_RETRY_BASE_DELAY_MS = 500;
const DEFAULT_MAX_RETRY_DELAY_MS = 8_000;
const DEFAULT_POLL_INTERVAL_MS = 4_000;
const MIN_POLL_INTERVAL_MS = 2_000;
const DEFAULT_POLL_TIMEOUT_MS = 60 * 60 * 1000;
/** `<session id>_secret_<expiry>_<signature>` (format of the API). */
const CLIENT_SECRET = /^([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})_secret_(\d{9,11})_([A-Za-z0-9_-]{43})$/;
const HOSTED_PAGE_PATH = /^\/pay\/session\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

/** Languages accepted by `locale` (the 38 languages of the KemyPay payment pages). English is the default. */
export const LOCALES = [
  'en', 'fr', 'ar', 'be', 'bg', 'bn', 'cs', 'da', 'de', 'el', 'es', 'et', 'fi', 'fil', 'he', 'hi', 'hu', 'id', 'it', 'ja',
  'ko', 'lt', 'lv', 'nb', 'nl', 'pl', 'pt', 'ro', 'ru', 'sk', 'sl', 'sv', 'sw', 'th', 'tr', 'uk', 'vi', 'zh',
] as const;

/** A KemyPay client bound to one publishable key. Create it with `KemyPay('pk_…')`. */
export interface KemyPayClient {
  /** `test` for a `pk_test_` key, `live` for a `pk_live_` key. */
  readonly mode: KemyPayMode;
  readonly apiBase: string;
  /** Language sent to the API (`?locale=`), or undefined for the API default (English). */
  readonly locale: string | undefined;
  /** Reads the session: amount, currency, merchant, methods, payment status, mobile money countries and operators. */
  retrieveSession(clientSecret: string, options?: RequestOptions): Promise<PaymentSession>;
  /** Cryptos and networks available for this session, and the crypto payment already opened, if any. */
  getCryptoOptions(clientSecret: string, options?: RequestOptions): Promise<CryptoOptions>;
  /** Opens (or returns, for the same choice) the crypto payment: address, exact amount, memo, deadline. */
  payWithCrypto(clientSecret: string, params: CryptoPaymentParams, options?: RequestOptions): Promise<CryptoPayment>;
  /**
   * Starts a mobile money payment. The customer then approves it on their phone: follow it with `pollSession` or
   * `usePaymentSession`. Never retried automatically (it would send a second request to the phone).
   */
  payWithMobileMoney(clientSecret: string, params: MobileMoneyPaymentParams, options?: RequestOptions): Promise<PaymentState>;
  /**
   * Reads the session every few seconds until it is paid, expired or cancelled (or, by default, until a mobile money
   * attempt fails). Resolves with the last state. Cancel it with an AbortSignal.
   */
  pollSession(clientSecret: string, options?: PollOptions): Promise<PaymentSession>;
  /**
   * Opens the KemyPay hosted payment page of the session in the system browser: pass the session's `url` (created by
   * your server), or its `clientSecret` (the `url` is then read from the session). Only KemyPay hosted pages of this
   * very session are opened. Resolves with the URL opened.
   */
  openCheckout(params: OpenCheckoutParams, options?: OpenCheckoutOptions): Promise<string>;
}

/** Id of the session a client_secret belongs to (no network call). Throws INVALID_CLIENT_SECRET if malformed. */
export function sessionIdFromClientSecret(clientSecret: string): string {
  const match = typeof clientSecret === 'string' ? CLIENT_SECRET.exec(clientSecret.trim()) : null;
  if (!match) {
    throw new KemyPayError({
      code: 'INVALID_CLIENT_SECRET',
      message:
        'This is not a payment session client_secret. Pass the `client_secret` your server received when it created the session.',
    });
  }
  return match[1] as string;
}

/** True when the session will not change any more by itself (paid, expired or cancelled). */
export function isFinalSession(session: PaymentSession): boolean {
  return session.status !== 'open' || session.payment?.status === 'completed';
}

function invalid(message: string): KemyPayError {
  return new KemyPayError({ code: 'INVALID_ARGUMENT', message });
}

function requireText(value: unknown, name: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw invalid(`\`${name}\` is required.`);
  }
  return value.trim();
}

function isLocalHost(hostname: string): boolean {
  return hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname === '10.0.2.2';
}

function normalizeApiBase(value: string | undefined): string {
  const base = (value ?? DEFAULT_API_BASE).trim().replace(/\/+$/, '');
  let url: URL;
  try {
    url = new URL(base);
  } catch {
    throw invalid(`\`apiBase\` is not a valid URL: ${base}`);
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && isLocalHost(url.hostname))) {
    throw invalid('`apiBase` must use https://.');
  }
  return base;
}

/** Checks the key without ever putting it in a message. */
function checkKey(publishableKey: unknown): KemyPayMode {
  if (typeof publishableKey !== 'string' || publishableKey.trim() === '') {
    throw new KemyPayError({
      code: 'INVALID_PUBLISHABLE_KEY',
      message: 'Pass your publishable key: KemyPay("pk_test_…"). Find it in Developers → API keys.',
    });
  }
  const key = publishableKey.trim();
  if (key.startsWith(SECRET_PREFIX)) {
    throw new KemyPayError({
      code: 'SECRET_KEY_IN_APP',
      message:
        'Never put your secret key (sk_…) in a mobile app: anyone can extract it from the app package. Use your ' +
        'publishable key (pk_…) here, keep the secret key on your server, and revoke this secret key if it was ever ' +
        'shipped in an app or committed to a repository.',
    });
  }
  if (key.startsWith(PUBLISHABLE_TEST)) return 'test';
  if (key.startsWith(PUBLISHABLE_LIVE)) return 'live';
  throw new KemyPayError({
    code: 'INVALID_PUBLISHABLE_KEY',
    message: 'A publishable key starts with pk_test_ or pk_live_. Find it in Developers → API keys.',
  });
}

/** `pt-BR` → `pt`, `FR` → `fr`, `fil` → `fil`; undefined when not one of `LOCALES`. */
export function normalizeLocale(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const lower = value.trim().toLowerCase().replace(/_/g, '-');
  const base = lower.split('-')[0] ?? '';
  const list = LOCALES as readonly string[];
  if (list.includes(lower)) return lower;
  return list.includes(base) ? base : undefined;
}

/** Language of the device, read from Intl (Hermes and JSC both have it). */
function deviceLocale(): string | undefined {
  try {
    return normalizeLocale(Intl.DateTimeFormat().resolvedOptions().locale);
  } catch {
    return undefined;
  }
}

function positive(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
}

/**
 * Creates a KemyPay client for a React Native app.
 *
 * ```ts
 * const kemypay = KemyPay('pk_test_…');
 * const session = await kemypay.retrieveSession(clientSecret);
 * ```
 */
export function KemyPay(publishableKey: string, options: KemyPayOptions = {}): KemyPayClient {
  const mode = checkKey(publishableKey);
  const key = publishableKey.trim();
  const apiBase = normalizeApiBase(options.apiBase);
  const fetchImpl = options.fetch ?? (globalThis as { fetch?: typeof fetch }).fetch;
  if (typeof fetchImpl !== 'function') {
    throw invalid('No `fetch` available: pass one in options.fetch.');
  }
  const http: HttpConfig = {
    fetch: (input, init) => fetchImpl(input, init),
    timeout: positive(options.timeout, DEFAULT_TIMEOUT_MS),
    maxNetworkRetries:
      typeof options.maxNetworkRetries === 'number' && options.maxNetworkRetries >= 0
        ? Math.floor(options.maxNetworkRetries)
        : DEFAULT_MAX_NETWORK_RETRIES,
    retryBaseDelay: positive(options.retryBaseDelay, DEFAULT_RETRY_BASE_DELAY_MS),
    maxRetryDelay: positive(options.maxRetryDelay, DEFAULT_MAX_RETRY_DELAY_MS),
  };
  const explicitLocale = options.locale !== undefined ? normalizeLocale(options.locale) : undefined;
  const locale = explicitLocale ?? deviceLocale();
  const checkoutOrigins = (options.checkoutOrigins ?? DEFAULT_CHECKOUT_ORIGINS).map((o) => o.replace(/\/+$/, ''));
  const clientOpenURL: OpenURL = options.openURL ?? defaultOpenURL;

  const headers = (clientSecret: string): Record<string, string> => ({
    Authorization: `Bearer ${key}`,
    'X-Client-Secret': clientSecret.trim(),
  });
  const url = (clientSecret: string, suffix: string, withLocale: boolean): string => {
    const id = sessionIdFromClientSecret(clientSecret);
    const query = withLocale && locale ? `?locale=${encodeURIComponent(locale)}` : '';
    return `${apiBase}/public/payment-sessions/${id}${suffix}${query}`;
  };

  /** Only a KemyPay hosted page of a session (allowed origin, path, access token), never an arbitrary URL. */
  const checkedHostedUrl = (raw: string, sessionId: string | null): string => {
    const refuse = (): KemyPayError =>
      invalid('`url` must be the session `url` returned by the API (https://kemypay.com/pay/session/…?t=…).');
    let target: URL;
    try {
      target = new URL(raw);
    } catch {
      throw refuse();
    }
    const path = HOSTED_PAGE_PATH.exec(target.pathname);
    if (!checkoutOrigins.includes(target.origin) || !path || !target.searchParams.get('t') || (sessionId !== null && path[1] !== sessionId)) {
      throw refuse();
    }
    // Language chosen explicitly in the options: the hosted page opens in it (`&lang=`).
    if (explicitLocale && !target.searchParams.has('lang')) target.searchParams.set('lang', explicitLocale);
    return target.toString();
  };

  const client: KemyPayClient = {
    mode,
    apiBase,
    locale,

    async retrieveSession(clientSecret, opts = {}) {
      return send<PaymentSession>(http, {
        method: 'GET',
        url: url(clientSecret, '', true),
        headers: headers(clientSecret),
        signal: opts.signal,
      });
    },

    async getCryptoOptions(clientSecret, opts = {}) {
      return send<CryptoOptions>(http, {
        method: 'GET',
        url: url(clientSecret, '/crypto', false),
        headers: headers(clientSecret),
        signal: opts.signal,
      });
    },

    async payWithCrypto(clientSecret, params, opts = {}) {
      const body = {
        currency: requireText(params?.currency, 'currency').toUpperCase(),
        network: requireText(params?.network, 'network').toUpperCase(),
      };
      return send<CryptoPayment>(http, {
        method: 'POST',
        url: url(clientSecret, '/crypto', false),
        headers: headers(clientSecret),
        body,
        signal: opts.signal,
      });
    },

    async payWithMobileMoney(clientSecret, params, opts = {}) {
      const body = {
        country: requireText(params?.country, 'country').toUpperCase(),
        operator: requireText(params?.operator, 'operator'),
        phone_number: requireText(params?.phone, 'phone'),
      };
      return send<PaymentState>(http, {
        method: 'POST',
        url: url(clientSecret, '/mobile-money', true),
        headers: headers(clientSecret),
        body,
        signal: opts.signal,
      });
    },

    async pollSession(clientSecret, opts = {}) {
      sessionIdFromClientSecret(clientSecret);
      const interval = Math.max(MIN_POLL_INTERVAL_MS, opts.interval ?? DEFAULT_POLL_INTERVAL_MS);
      const timeout = opts.timeout ?? DEFAULT_POLL_TIMEOUT_MS;
      const stopOnFailure = opts.stopOnFailure ?? true;
      const deadline = Date.now() + timeout;
      let lastKey = '';

      for (;;) {
        if (opts.signal?.aborted) throw abortError();
        let wait = interval;
        try {
          const session = await client.retrieveSession(clientSecret, { signal: opts.signal });
          const p = session.payment;
          const stateKey = `${session.status}|${p?.status}|${p?.method}|${p?.failure_reason}|${p?.crypto?.status ?? ''}`;
          if (stateKey !== lastKey) {
            lastKey = stateKey;
            opts.onUpdate?.(session);
          }
          if (isFinalSession(session) || (stopOnFailure && p?.status === 'failed')) {
            return session;
          }
        } catch (error) {
          // Temporary problems do not stop the follow-up; anything else (wrong key, closed session…) does.
          if (!(error instanceof KemyPayError) || !error.isTemporary) throw error;
          if (error.code === 'RATE_LIMIT_EXCEEDED') {
            wait = Math.max(interval, (error.retryAfter ?? 5) * 1000);
          }
        }
        if (Date.now() + wait > deadline) {
          throw new KemyPayError({
            code: 'TIMEOUT',
            message: 'The payment session did not reach a final status in time. Ask your server for the order status.',
          });
        }
        await sleep(wait, opts.signal);
      }
    },

    async openCheckout(params, opts = {}) {
      const open = opts.openURL ?? clientOpenURL;
      let target: string;
      if (params && typeof params === 'object' && 'url' in params && params.url !== undefined) {
        target = checkedHostedUrl(requireText(params.url, 'url'), null);
      } else {
        const clientSecret = requireText((params as { clientSecret?: unknown } | undefined)?.clientSecret, 'clientSecret');
        const sessionId = sessionIdFromClientSecret(clientSecret);
        const session = await client.retrieveSession(clientSecret, { signal: opts.signal });
        if (!session.url) {
          throw new KemyPayError({
            code: 'PAYMENT_SESSION_CLOSED',
            message: `This payment session can no longer be paid (${session.status}). Create a new one on your server.`,
            details: { status: session.status },
          });
        }
        target = checkedHostedUrl(session.url, sessionId);
      }
      await open(target);
      return target;
    },
  };

  return Object.freeze(client);
}
