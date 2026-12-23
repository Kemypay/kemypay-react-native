import { KemyPayError } from './errors';
import { VERSION } from './version';

/** Names the SDK in the API logs of your KemyPay space (`X-KemyPay-Client: <name>/<version>`). */
export const CLIENT_HEADER_VALUE = `kemypay-react-native/${VERSION}`;
/** User-Agent of every call (common to all KemyPay SDKs: `KemyPay-SDK/<language>/<version>`). */
export const USER_AGENT = `KemyPay-SDK/react-native/${VERSION}`;

export interface HttpRequest {
  method: 'GET' | 'POST';
  url: string;
  headers: Record<string, string>;
  body?: unknown;
  signal?: AbortSignal;
}

export interface HttpConfig {
  fetch: typeof fetch;
  /** Timeout of one attempt, in ms. */
  timeout: number;
  /** Retries of GET requests on temporary errors. POST requests are never retried. */
  maxNetworkRetries: number;
  retryBaseDelay: number;
  maxRetryDelay: number;
}

/** Random request id, sent in X-Request-ID so every error carries an id, even when the API cannot add one. */
export function newRequestId(): string {
  const bytes = new Uint8Array(12);
  const c = (globalThis as { crypto?: { getRandomValues?: (a: Uint8Array) => Uint8Array } }).crypto;
  if (c && typeof c.getRandomValues === 'function') {
    c.getRandomValues(bytes);
  } else {
    // Hermes without crypto: the id only needs to be unique enough to find a call in the logs.
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return 'req_' + Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function abortError(): KemyPayError {
  return new KemyPayError({ code: 'ABORTED', message: 'The request was cancelled.' });
}

/** Waits `ms` milliseconds; rejects with ABORTED as soon as `signal` is aborted. */
export function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/** Temporary failure worth another try: no answer, timeout, rate limit or server error. */
export function isRetryable(error: unknown): error is KemyPayError {
  return (
    error instanceof KemyPayError &&
    (error.code === 'NETWORK_ERROR' || error.code === 'TIMEOUT' || error.status === 429 || error.status >= 500)
  );
}

/** Wait before retry number `attempt` (0-based): growing, capped, and at least `retry_after` for a 429. */
export function retryDelay(config: HttpConfig, attempt: number, error: KemyPayError): number {
  const growing = config.retryBaseDelay * 2 ** attempt;
  const asked = error.status === 429 && error.retryAfter !== null ? error.retryAfter * 1000 : 0;
  return Math.min(config.maxRetryDelay, Math.max(growing, asked));
}

interface Envelope {
  success?: boolean;
  data?: unknown;
  error?: { code?: unknown; message?: unknown; details?: unknown };
  meta?: { request_id?: unknown };
}

/** Sends one request to the API and returns `data` of a successful envelope, or throws a KemyPayError. */
export async function send<T>(config: HttpConfig, req: HttpRequest): Promise<T> {
  const retries = req.method === 'GET' ? Math.max(0, config.maxNetworkRetries) : 0;
  for (let attempt = 0; ; attempt++) {
    try {
      return await sendOnce<T>(config, req);
    } catch (error) {
      if (!isRetryable(error) || attempt >= retries) throw error;
      await sleep(retryDelay(config, attempt, error), req.signal);
    }
  }
}

async function sendOnce<T>(config: HttpConfig, req: HttpRequest): Promise<T> {
  if (req.signal?.aborted) throw abortError();
  const requestId = newRequestId();
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': USER_AGENT,
    'X-Request-ID': requestId,
    'X-KemyPay-Client': CLIENT_HEADER_VALUE,
    ...req.headers,
  };
  if (req.body !== undefined) headers['Content-Type'] = 'application/json';

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, config.timeout);
  const onAbort = (): void => controller.abort();
  req.signal?.addEventListener('abort', onAbort, { once: true });

  let response: Response;
  try {
    response = await config.fetch(req.url, {
      method: req.method,
      headers,
      body: req.body === undefined ? undefined : JSON.stringify(req.body),
      signal: controller.signal,
      credentials: 'omit',
    });
  } catch (cause) {
    if (req.signal?.aborted) throw abortError();
    if (timedOut) {
      throw new KemyPayError({ code: 'TIMEOUT', message: `No answer from KemyPay after ${config.timeout} ms.`, requestId });
    }
    // The cause is not attached: it could repeat request headers (and the key) in some fetch implementations.
    throw new KemyPayError({
      code: 'NETWORK_ERROR',
      message: 'Could not reach KemyPay. Check the device connection and try again.',
      requestId,
    });
  } finally {
    clearTimeout(timer);
    req.signal?.removeEventListener('abort', onAbort);
  }

  let envelope: Envelope | null = null;
  try {
    envelope = (await response.json()) as Envelope;
  } catch {
    envelope = null;
  }
  // Same value in the body and the X-Request-ID header of every API answer; ours if the API could not answer.
  const id =
    (typeof envelope?.meta?.request_id === 'string' && envelope.meta.request_id) ||
    response.headers?.get?.('X-Request-ID') ||
    requestId;

  if (response.ok && envelope && envelope.success !== false && 'data' in envelope) {
    return envelope.data as T;
  }

  const err = envelope?.error;
  if (err && typeof err.code === 'string') {
    throw new KemyPayError({
      code: err.code,
      message: typeof err.message === 'string' ? err.message : 'The request was refused.',
      status: response.status,
      requestId: id,
      details: err.details && typeof err.details === 'object' ? (err.details as Record<string, unknown>) : null,
    });
  }
  throw new KemyPayError({
    code: 'API_ERROR',
    message: `Unexpected answer from KemyPay (HTTP ${response.status}).`,
    status: response.status,
    requestId: id,
  });
}
