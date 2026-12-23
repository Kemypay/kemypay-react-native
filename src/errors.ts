/**
 * Error codes returned by the KemyPay API on the public payment session endpoints, plus a few codes raised by the SDK
 * itself before or around a request (status 0).
 */
export type KemyPayErrorCode =
  // API codes (public payment session endpoints)
  | 'AUTHENTICATION_REQUIRED'
  | 'AUTHENTICATION_FAILED'
  | 'PUBLISHABLE_KEY_REQUIRED'
  | 'PUBLISHABLE_KEY_NOT_ALLOWED'
  | 'SECRET_KEY_IN_BROWSER'
  | 'INVALID_CLIENT_SECRET'
  | 'NO_ALLOWED_DOMAIN'
  | 'ORIGIN_NOT_ALLOWED'
  | 'PAYMENT_SESSION_CLOSED'
  | 'VALIDATION_ERROR'
  | 'RATE_LIMIT_EXCEEDED'
  | 'CRYPTO_NOT_ENABLED'
  | 'LIVE_CRYPTO_PRODUCTION_ONLY'
  | 'CRYPTO_PAYMENT_FAILED'
  | 'INTERNAL_ERROR'
  // Raised by the SDK (status 0)
  | 'SECRET_KEY_IN_APP'
  | 'INVALID_PUBLISHABLE_KEY'
  | 'INVALID_ARGUMENT'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'ABORTED'
  | 'API_ERROR'
  // Any code the API may add later
  | (string & {});

export interface KemyPayErrorInit {
  code: KemyPayErrorCode;
  message: string;
  /** HTTP status of the API response; 0 when no response was received or the error was raised locally. */
  status?: number;
  /** Request id (`X-Request-ID`): quote it when you contact support. */
  requestId?: string | null;
  /** Extra details sent by the API (invalid fields, `retry_after`, `reason`, `status`…). */
  details?: Record<string, unknown> | null;
  cause?: unknown;
}

/** The only error type thrown (or rejected) by @kemypay/react-native. Never contains a key. */
export class KemyPayError extends Error {
  readonly code: KemyPayErrorCode;
  readonly status: number;
  readonly requestId: string | null;
  readonly details: Record<string, unknown> | null;

  constructor(init: KemyPayErrorInit) {
    super(init.message);
    this.name = 'KemyPayError';
    this.code = init.code;
    this.status = init.status ?? 0;
    this.requestId = init.requestId ?? null;
    this.details = init.details ?? null;
    if (init.cause !== undefined) {
      (this as { cause?: unknown }).cause = init.cause;
    }
    Object.setPrototypeOf(this, KemyPayError.prototype);
  }

  /** Seconds to wait before retrying, for `RATE_LIMIT_EXCEEDED`. */
  get retryAfter(): number | null {
    const value = this.details?.['retry_after'];
    return typeof value === 'number' && Number.isFinite(value) ? value : null;
  }

  /** Field errors of a `VALIDATION_ERROR` (field name → message). */
  get fieldErrors(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(this.details ?? {})) {
      if (typeof value === 'string') out[key] = value;
    }
    return this.code === 'VALIDATION_ERROR' ? out : {};
  }

  /** True for problems that may go away by themselves (network, timeout, rate limit, server error). */
  get isTemporary(): boolean {
    return this.code === 'NETWORK_ERROR' || this.code === 'TIMEOUT' || this.code === 'RATE_LIMIT_EXCEEDED' || this.status >= 500;
  }
}

export function isKemyPayError(error: unknown): error is KemyPayError {
  return error instanceof KemyPayError;
}
