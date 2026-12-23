import { createElement, type ReactNode } from 'react';
import TestRenderer, { act, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  KemyPay,
  KemyPayError,
  KemyPayProvider,
  useKemyPay,
  usePaymentSession,
  type KemyPayClient,
  type UsePaymentSessionOptions,
  type UsePaymentSessionResult,
} from '../src/index';
import { CLIENT_SECRET, PK_TEST, SESSION_ID, fail, fakeFetch, ok, session } from './helpers';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const OTHER_ID = '7a2d1d4f-9f1b-4b68-8b1f-2a5d4c3b0e21';
const OTHER_SECRET = `${OTHER_ID}_secret_1766401200_${'B'.repeat(43)}`;

function pending() {
  return session({ payment: { method: 'mobile_money', status: 'pending', failure_reason: null } });
}
function failed() {
  return session({ payment: { method: 'mobile_money', status: 'failed', failure_reason: 'The customer did not approve.' } });
}
function completed(id = SESSION_ID) {
  return session({ id, status: 'completed', payment: { method: 'mobile_money', status: 'completed', failure_reason: null } });
}

/** Renders usePaymentSession and keeps every result it returned. */
function renderHook(client: KemyPayClient, secret: string | null, options?: UsePaymentSessionOptions) {
  const results: UsePaymentSessionResult[] = [];
  function Probe({ clientSecret }: { clientSecret: string | null }): null {
    results.push(usePaymentSession(clientSecret, options));
    return null;
  }
  const tree = (clientSecret: string | null): ReactNode =>
    createElement(KemyPayProvider, { client }, createElement(Probe, { clientSecret }));
  let renderer!: ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(tree(secret) as never);
  });
  return {
    results,
    get current(): UsePaymentSessionResult {
      return results[results.length - 1]!;
    },
    rerender(next: string | null) {
      act(() => renderer.update(tree(next) as never));
    },
    unmount() {
      act(() => renderer.unmount());
    },
  };
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe('KemyPayProvider and useKemyPay', () => {
  it('gives the client to the screens below, created once from the key', () => {
    const { fetch } = fakeFetch(ok({}));
    const seen: KemyPayClient[] = [];
    function Screen(): null {
      seen.push(useKemyPay());
      return null;
    }
    let renderer!: ReactTestRenderer;
    const tree = (label: string) =>
      createElement(KemyPayProvider, { publishableKey: PK_TEST, options: { fetch, locale: label } }, createElement(Screen));
    act(() => {
      renderer = TestRenderer.create(tree('fr'));
    });
    act(() => renderer.update(tree('de')));
    expect(seen).toHaveLength(2);
    expect(seen[0]).toBe(seen[1]);
    expect(seen[0]!.mode).toBe('test');
    expect(seen[0]!.locale).toBe('fr');
    act(() => renderer.unmount());
  });

  it('refuses a secret key in the provider too', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      expect(() =>
        act(() => {
          TestRenderer.create(createElement(KemyPayProvider, { publishableKey: 'sk_live_xxx' }));
        }),
      ).toThrow(expect.objectContaining({ code: 'SECRET_KEY_IN_APP' }));
    } finally {
      spy.mockRestore();
    }
  });

  it('explains the missing provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    function Screen(): null {
      useKemyPay();
      return null;
    }
    try {
      expect(() =>
        act(() => {
          TestRenderer.create(createElement(Screen));
        }),
      ).toThrow(/KemyPayProvider/);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('usePaymentSession', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('stays idle without a client_secret and calls nothing', async () => {
    const { fetch } = fakeFetch(ok(session()));
    const hook = renderHook(KemyPay(PK_TEST, { fetch }), null);
    await advance(10_000);
    expect(hook.current).toMatchObject({ status: 'idle', session: null, error: null, isPaid: false });
    expect(fetch).not.toHaveBeenCalled();
    hook.unmount();
  });

  it('follows the session live and stops by itself when it is paid', async () => {
    const { fetch, calls } = fakeFetch(ok(pending()), ok(pending()), ok(completed()));
    const onFinal = vi.fn();
    const hook = renderHook(KemyPay(PK_TEST, { fetch }), CLIENT_SECRET, { onFinal });
    expect(hook.current.status).toBe('loading');

    await advance(0);
    expect(hook.current.status).toBe('live');
    expect(hook.current.session?.payment.status).toBe('pending');

    await advance(8_000);
    expect(hook.current.status).toBe('final');
    expect(hook.current.isPaid).toBe(true);
    expect(onFinal).toHaveBeenCalledTimes(1);
    expect(onFinal.mock.calls[0]![0]).toMatchObject({ status: 'completed' });

    const count = calls.length;
    await advance(60_000);
    expect(calls).toHaveLength(count); // nothing read after the final status
    hook.unmount();
  });

  it('keeps following after a failed mobile money attempt (the customer can retry)', async () => {
    const { fetch } = fakeFetch(ok(failed()), ok(pending()), ok(completed()));
    const hook = renderHook(KemyPay(PK_TEST, { fetch }), CLIENT_SECRET);
    await advance(0);
    expect(hook.current.status).toBe('live');
    expect(hook.current.session?.payment.failure_reason).toBe('The customer did not approve.');
    await advance(8_000);
    expect(hook.current.status).toBe('final');
    expect(hook.current.isPaid).toBe(true);
    hook.unmount();
  });

  it('shows an expired session as final but not paid', async () => {
    const { fetch } = fakeFetch(ok(session({ status: 'expired' })));
    const hook = renderHook(KemyPay(PK_TEST, { fetch }), CLIENT_SECRET);
    await advance(0);
    expect(hook.current).toMatchObject({ status: 'final', isPaid: false });
    hook.unmount();
  });

  it('stops reading when the component unmounts', async () => {
    const { fetch, calls } = fakeFetch(ok(pending()));
    const hook = renderHook(KemyPay(PK_TEST, { fetch }), CLIENT_SECRET);
    await advance(4_100);
    expect(calls).toHaveLength(2);
    hook.unmount();
    await advance(60_000);
    expect(calls).toHaveLength(2);
  });

  it('switches to the new session when the client_secret changes, without showing the old one', async () => {
    const { fetch, calls } = fakeFetch(ok(pending()), ok(completed(OTHER_ID)));
    const hook = renderHook(KemyPay(PK_TEST, { fetch }), CLIENT_SECRET);
    await advance(0);
    expect(hook.current.session?.id).toBe(SESSION_ID);

    hook.rerender(OTHER_SECRET);
    expect(hook.current.session).toBeNull();
    expect(hook.current.status).toBe('loading');
    await advance(0);
    expect(hook.current.session?.id).toBe(OTHER_ID);
    expect(calls[calls.length - 1]!.headers['X-Client-Secret']).toBe(OTHER_SECRET);

    // The first session is no longer read
    const count = calls.length;
    await advance(30_000);
    expect(calls).toHaveLength(count);
    hook.unmount();
  });

  it('goes back to idle when the client_secret is removed', async () => {
    const { fetch } = fakeFetch(ok(pending()));
    const hook = renderHook(KemyPay(PK_TEST, { fetch }), CLIENT_SECRET);
    await advance(0);
    hook.rerender(null);
    expect(hook.current).toMatchObject({ status: 'idle', session: null });
    hook.unmount();
  });

  it('reports an error that stops the follow-up, and refresh() starts again', async () => {
    const { fetch } = fakeFetch(fail(401, 'INVALID_CLIENT_SECRET', 'Invalid or expired client_secret.'), ok(completed()));
    const hook = renderHook(KemyPay(PK_TEST, { fetch }), CLIENT_SECRET);
    await advance(0);
    expect(hook.current.status).toBe('error');
    expect(hook.current.error).toBeInstanceOf(KemyPayError);
    expect(hook.current.error?.code).toBe('INVALID_CLIENT_SECRET');

    act(() => hook.current.refresh());
    await advance(0);
    expect(hook.current).toMatchObject({ status: 'final', isPaid: true, error: null });
    hook.unmount();
  });

  it('rides out temporary errors without showing them', async () => {
    const { fetch } = fakeFetch(fail(503, 'INTERNAL_ERROR', 'Down.'), fail(503, 'INTERNAL_ERROR', 'Down.'), fail(503, 'INTERNAL_ERROR', 'Down.'), ok(completed()));
    const hook = renderHook(KemyPay(PK_TEST, { fetch, retryBaseDelay: 10 }), CLIENT_SECRET);
    await advance(10_000);
    expect(hook.current).toMatchObject({ status: 'final', error: null });
    hook.unmount();
  });

  it('calls onUpdate on each change', async () => {
    const { fetch } = fakeFetch(ok(pending()), ok(pending()), ok(completed()));
    const onUpdate = vi.fn();
    const hook = renderHook(KemyPay(PK_TEST, { fetch }), CLIENT_SECRET, { onUpdate, interval: 2_000 });
    await advance(5_000);
    expect(onUpdate.mock.calls.map((c) => (c[0] as { status: string }).status)).toEqual(['open', 'completed']);
    hook.unmount();
  });
});
