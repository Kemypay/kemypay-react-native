/** Mode of a key, a session and a payment. */
export type KemyPayMode = 'test' | 'live';

/** Status of a payment session. */
export type PaymentSessionStatus = 'open' | 'completed' | 'expired' | 'cancelled';

/** Payment method of a session. */
export type PaymentMethod = 'mobile_money' | 'crypto';

/** Status of the latest payment attempt seen by the app. */
export type PaymentAttemptStatus = 'none' | 'pending' | 'completed' | 'failed';

/**
 * Live state of the crypto payment of a session, shown as soon as the transfer is seen on the network (`seen`), before
 * the session itself becomes `completed` (a few seconds after `paid`).
 */
export interface SessionCryptoState {
  status: CryptoPaymentStatus;
  /** For example `USDT`. */
  currency: string | null;
  /** For example `TRON`. */
  network: string | null;
  /** True once the crypto payment cannot change any more. */
  is_final: boolean;
}

export interface PaymentState {
  method: PaymentMethod | null;
  status: PaymentAttemptStatus;
  /** Readable reason of a failed mobile money attempt, null otherwise. */
  failure_reason: string | null;
  /** Live state of the crypto payment while one is open; null for other methods. */
  crypto?: SessionCryptoState | null;
}

export interface MobileMoneyOperator {
  /** Operator code to send in `payWithMobileMoney`, for example `MTN_CMR`. */
  code: string;
  name: string;
  /** Total the customer pays with this operator, as a decimal string, when known. */
  total: string | null;
}

export interface MobileMoneyCountry {
  /** ISO 3166-1 alpha-3 country code, for example `CMR`. */
  code: string;
  name: string;
  dial_code: string;
  operators: MobileMoneyOperator[];
}

/**
 * A payment session as the app sees it. Your reference, metadata, customer email and return URLs are never
 * returned to the app: read them from your server with your secret key.
 */
export interface PaymentSession {
  id: string;
  object: 'payment_session';
  status: PaymentSessionStatus;
  /** Decimal string in the currency's unit, for example `"5000.00"`. Never a number. */
  amount: string;
  currency: string;
  description: string | null;
  merchant: { name: string; logo_url: string | null };
  methods: PaymentMethod[];
  expires_at: string;
  mode: KemyPayMode;
  /** Hosted payment page of this session while it can be paid, null otherwise. Use `openCheckout`. */
  url?: string | null;
  payment: PaymentState;
  /** Present while the session is payable by mobile money. */
  mobile_money?: { countries: MobileMoneyCountry[] };
}

export interface MobileMoneyPaymentParams {
  /** ISO 3166-1 alpha-3 country code, for example `CMR`. */
  country: string;
  /** Operator code from `session.mobile_money.countries[].operators[].code`. */
  operator: string;
  /** Phone number of the payer. */
  phone: string;
}

export interface CryptoOption {
  currency: string;
  name: string;
  /** Network fee paid by the customer, as a decimal string in this crypto. */
  network_fee: string;
}

export interface CryptoNetwork {
  /** Network code to send in `payWithCrypto`, for example `TRON`. */
  network: string;
  name: string;
  cryptos: CryptoOption[];
}

/** Crypto payment status. `is_final` tells whether it can still change. */
export type CryptoPaymentStatus =
  | 'created'
  | 'seen'
  | 'pending'
  | 'accepted'
  | 'paid'
  | 'paid_over'
  | 'paid_late'
  | 'wrong_amount_waiting'
  | 'wrong_amount'
  | 'under_review'
  | 'expired'
  | 'cancelled'
  | (string & {});

export interface CryptoPayment {
  payment_id: string;
  /** `CURRENCY:NETWORK`, for example `USDT:TRON`. */
  pair: string | null;
  /** Address the customer sends the crypto to. */
  address: string;
  /** Required comment / memo on networks that need one; null elsewhere. Always show it when present. */
  memo: string | null;
  currency: string;
  network: string;
  /** Exact amount to send (network fee included), decimal string. */
  amount: string;
  amount_received: string;
  amount_remaining: string;
  network_fee: string;
  status: CryptoPaymentStatus;
  is_final: boolean;
  expires_at: string;
  /** Wallet link that pre-fills the transfer, when the network supports one. */
  pay_uri: string | null;
  /**
   * QR code as an SVG data URI (`data:image/svg+xml…`). React Native `<Image>` does not draw SVG: show it with an SVG
   * component of your choice, or draw your own QR code from `pay_uri` / `address`.
   */
  qr: string;
}

export interface CryptoOptions {
  /** Amount of the session in US dollars, decimal string. */
  amount_usd: string;
  networks: CryptoNetwork[];
  /** Crypto payment already opened for this session, if any. */
  payment: CryptoPayment | null;
}

export interface CryptoPaymentParams {
  /** For example `USDT`. */
  currency: string;
  /** For example `TRON`. */
  network: string;
}

export interface RequestOptions {
  /** Cancels the request. */
  signal?: AbortSignal;
}

export interface PollOptions extends RequestOptions {
  /** Called with every new state of the session (including the first one). */
  onUpdate?: (session: PaymentSession) => void;
  /** Milliseconds between two reads. Default 4000, minimum 2000. */
  interval?: number;
  /** Gives up after this many milliseconds with a `TIMEOUT` error. Default 3 600 000 (1 hour). */
  timeout?: number;
  /**
   * Also stop when a mobile money attempt fails (`payment.status === "failed"`), so you can show the reason and let
   * the customer try again. Default true.
   */
  stopOnFailure?: boolean;
}

/**
 * Which hosted page to open: the session's `url` (returned to your server when it created the session), or the
 * session's `clientSecret` (the SDK then reads the hosted page `url` of the session, no server change needed).
 */
export type OpenCheckoutParams = { url: string; clientSecret?: never } | { clientSecret: string; url?: never };

/** Opens a URL outside the app (system browser). Default: `Linking.openURL` of React Native. */
export type OpenURL = (url: string) => Promise<unknown> | unknown;

export interface OpenCheckoutOptions extends RequestOptions {
  /** Overrides the client's `openURL` for this call (for example an in-app browser). */
  openURL?: OpenURL;
}

export interface KemyPayOptions {
  /**
   * Language of country names, one of `LOCALES` (38 languages, `pt-BR` is read as `pt`). Default: the device language
   * if supported, else English.
   */
  locale?: string;
  /** API base URL. Default `https://api.kemypay.com/v1`. `https://` only (`http://localhost` accepted for tests). */
  apiBase?: string;
  /** Hosts allowed by `openCheckout`. Default `["https://kemypay.com"]`. */
  checkoutOrigins?: string[];
  /** Timeout of one HTTP request in milliseconds. Default 30 000. */
  timeout?: number;
  /**
   * Automatic retries of read calls (GET) on a network error, a timeout, a 5xx or a 429. Default 2, 0 to disable.
   * Payment calls (POST) are never retried automatically.
   */
  maxNetworkRetries?: number;
  /** First wait before a retry, in ms, doubled at each attempt. Default 500. */
  retryBaseDelay?: number;
  /** Longest wait before a retry, in ms (also caps `retry_after` of a 429). Default 8 000. */
  maxRetryDelay?: number;
  /** Custom `fetch` implementation (tests, instrumentation). Default: the global `fetch` of React Native. */
  fetch?: typeof fetch;
  /** Opens the hosted page in `openCheckout`. Default: `Linking.openURL` of React Native. */
  openURL?: OpenURL;
}
