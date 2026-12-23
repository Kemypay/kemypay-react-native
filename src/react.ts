import { createContext, createElement, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { KemyPay, isFinalSession, type KemyPayClient } from './client';
import { KemyPayError } from './errors';
import type { KemyPayOptions, PaymentSession } from './types';

const KemyPayContext = createContext<KemyPayClient | null>(null);

export type KemyPayProviderProps =
  | { publishableKey: string; options?: KemyPayOptions; client?: never; children?: ReactNode }
  | { client: KemyPayClient; publishableKey?: never; options?: never; children?: ReactNode };

/**
 * Makes one KemyPay client available to every screen below it.
 *
 * ```tsx
 * <KemyPayProvider publishableKey="pk_test_…">
 *   <App />
 * </KemyPayProvider>
 * ```
 *
 * The client is created once per key: `options` are read when the key changes (pass a stable `client` to control it).
 */
export function KemyPayProvider(props: KemyPayProviderProps): ReturnType<typeof createElement> {
  const { client: given, publishableKey, children } = props;
  const optionsRef = useRef(props.options);
  optionsRef.current = props.options;
  const client = useMemo(
    () => given ?? KemyPay(publishableKey as string, optionsRef.current),
    [given, publishableKey],
  );
  return createElement(KemyPayContext.Provider, { value: client }, children);
}

/** The client of the nearest `KemyPayProvider`. Throws if there is none. */
export function useKemyPay(): KemyPayClient {
  const client = useContext(KemyPayContext);
  if (!client) {
    throw new KemyPayError({
      code: 'INVALID_ARGUMENT',
      message: 'useKemyPay() must be used inside <KemyPayProvider publishableKey="pk_…">.',
    });
  }
  return client;
}

/**
 * `idle`: no client_secret yet. `loading`: first read. `live`: the session is followed. `final`: paid, expired or
 * cancelled (nothing will change any more). `error`: the follow-up stopped on an error (see `error`, then `refresh()`).
 */
export type UsePaymentSessionStatus = 'idle' | 'loading' | 'live' | 'final' | 'error';

export interface UsePaymentSessionOptions {
  /** Milliseconds between two reads. Default 4000, minimum 2000. */
  interval?: number;
  /** Gives up with a `TIMEOUT` error after this many milliseconds. Default 1 hour. */
  timeout?: number;
  /** Called on every change of the session (and with the first state). */
  onUpdate?: (session: PaymentSession) => void;
  /** Called when the follow-up ends on a final session (once per follow-up). */
  onFinal?: (session: PaymentSession) => void;
}

export interface UsePaymentSessionResult {
  /** Latest state of the session, null before the first read. */
  session: PaymentSession | null;
  status: UsePaymentSessionStatus;
  error: KemyPayError | null;
  /** True when the session is paid (`payment.status === "completed"`). */
  isPaid: boolean;
  /** Starts the follow-up again (after an error, or when the app comes back to the foreground). */
  refresh: () => void;
}

/**
 * Follows a payment session live: reads it every few seconds, stops by itself when it is paid, expired or cancelled,
 * and stops when the component unmounts or `clientSecret` changes. A failed mobile money attempt does not stop it:
 * the customer can retry on the same session, and the new attempt shows up here.
 *
 * ```tsx
 * const { session, status, isPaid } = usePaymentSession(clientSecret);
 * ```
 */
export function usePaymentSession(
  clientSecret: string | null | undefined,
  options: UsePaymentSessionOptions = {},
): UsePaymentSessionResult {
  const client = useKemyPay();
  const [session, setSession] = useState<PaymentSession | null>(null);
  const [status, setStatus] = useState<UsePaymentSessionStatus>(clientSecret ? 'loading' : 'idle');
  const [error, setError] = useState<KemyPayError | null>(null);
  const [run, setRun] = useState(0);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const followedRef = useRef<string | null>(null);

  useEffect(() => {
    if (!clientSecret) {
      setSession(null);
      setError(null);
      setStatus('idle');
      followedRef.current = null;
      return undefined;
    }
    const controller = new AbortController();
    let active = true;
    setError(null);
    if (followedRef.current !== clientSecret) {
      // Another session: never show the state of the previous one.
      followedRef.current = clientSecret;
      setSession(null);
      setStatus('loading');
    }

    client
      .pollSession(clientSecret, {
        signal: controller.signal,
        interval: optionsRef.current.interval,
        timeout: optionsRef.current.timeout,
        stopOnFailure: false,
        onUpdate: (next) => {
          if (!active) return;
          setSession(next);
          setStatus(isFinalSession(next) ? 'final' : 'live');
          optionsRef.current.onUpdate?.(next);
        },
      })
      .then((last) => {
        if (!active) return;
        setSession(last);
        setStatus('final');
        optionsRef.current.onFinal?.(last);
      })
      .catch((reason: unknown) => {
        if (!active) return;
        if (reason instanceof KemyPayError && reason.code === 'ABORTED') return;
        setError(
          reason instanceof KemyPayError
            ? reason
            : new KemyPayError({ code: 'API_ERROR', message: 'Unexpected error while following the payment session.', cause: reason }),
        );
        setStatus('error');
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [client, clientSecret, run]);

  const refresh = useCallback(() => setRun((n) => n + 1), []);

  return {
    session,
    status,
    error,
    isPaid: session?.payment?.status === 'completed',
    refresh,
  };
}
