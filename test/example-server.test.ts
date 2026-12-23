// Tests of the example server: webhook signature (same algorithm as the API) and the server, end to end, against a
// fake KemyPay API on localhost. No call leaves the machine, no real key is used.
import { spawn, type ChildProcess } from 'node:child_process';
import { createHmac } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript module of the example
import { computeSignature, parseSignatureHeader, verifyWebhook, WebhookSignatureError } from '../example/server/webhook.js';

const SECRET = 'whsec_test_example';
const SESSION_ID = '6f1c0c3e-8f0a-4a57-9a0e-1f4c3b2a9d10';

/** Same computation as the API: hash_hmac('sha256', $timestamp . '.' . $payloadJson, $secret) → "t=…,v1=…" */
function sign(body: string, timestamp: number, secret = SECRET): string {
  return `t=${timestamp},v1=${createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex')}`;
}

describe('webhook verification', () => {
  const body = JSON.stringify({
    id: 'evt_ps_6f1c0c3e8f0a4a579a0e1f4c3b2a9d10_completed',
    type: 'payment_session.completed',
    created_at: '2026-12-22T10:05:00+00:00',
    data: { id: SESSION_ID, reference: 'order-1042', status: 'completed' },
    mode: 'test',
  });
  const now = 1_766_401_200;

  it('accepts a valid signature and returns the event', () => {
    const event = verifyWebhook(Buffer.from(body), sign(body, now), SECRET, { now });
    expect(event.type).toBe('payment_session.completed');
    expect(event.data.reference).toBe('order-1042');
  });

  it('accepts a delivery up to 5 minutes old, in both directions', () => {
    expect(() => verifyWebhook(body, sign(body, now - 300), SECRET, { now })).not.toThrow();
    expect(() => verifyWebhook(body, sign(body, now + 300), SECRET, { now })).not.toThrow();
  });

  it('matches a known vector (computed with PHP hash_hmac)', () => {
    // php -r 'echo hash_hmac("sha256", "1766401200." . "{\"a\":1}", "whsec_test_example");'
    expect(computeSignature('{"a":1}', 1_766_401_200, SECRET)).toBe('6f3ffcbcb900daa967eb661f2c59cb8a0f6bdb1c28e30cc08f03312e9d340d94');
  });

  it('refuses an expired delivery (more than 5 minutes)', () => {
    expect(() => verifyWebhook(body, sign(body, now - 301), SECRET, { now })).toThrow(/tolerance/);
    expect(() => verifyWebhook(body, sign(body, now + 301), SECRET, { now })).toThrow(WebhookSignatureError);
  });

  it('refuses a wrong secret, a changed body, a missing header and a missing secret', () => {
    expect(() => verifyWebhook(body, sign(body, now, 'whsec_other'), SECRET, { now })).toThrow(WebhookSignatureError);
    expect(() => verifyWebhook(body.replace('order-1042', 'order-9999'), sign(body, now), SECRET, { now })).toThrow(/mismatch/);
    expect(() => verifyWebhook(body, undefined, SECRET, { now })).toThrow(/Missing/);
    expect(() => verifyWebhook(body, `t=${now}`, SECRET, { now })).toThrow(/Missing/);
    expect(() => verifyWebhook(body, sign(body, now), '', { now })).toThrow(/secret/);
  });

  it('parses the header', () => {
    expect(parseSignatureHeader(`t=12,v1=${'a'.repeat(64)}`)).toEqual({ timestamp: 12, signatures: ['a'.repeat(64)] });
    expect(parseSignatureHeader('garbage')).toEqual({ timestamp: null, signatures: [] });
  });
});

describe('example server, end to end against a fake API', () => {
  let api: Server;
  let app: ChildProcess;
  let base = '';
  let output = '';
  const received: { method: string; url: string; auth: string; body: unknown }[] = [];
  let status = 'open';

  beforeAll(async () => {
    api = createServer(async (req, res) => {
      let raw = '';
      for await (const chunk of req) raw += chunk;
      received.push({ method: req.method!, url: req.url!, auth: String(req.headers.authorization), body: raw ? JSON.parse(raw) : null });
      const created = req.method === 'POST';
      res.writeHead(created ? 201 : 200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          success: true,
          data: {
            id: SESSION_ID,
            object: 'payment_session',
            status,
            reference: created ? JSON.parse(raw).reference : 'x',
            client_secret: `${SESSION_ID}_secret_1766401200_${'A'.repeat(43)}`,
            url: `https://kemypay.com/pay/session/${SESSION_ID}?t=abc`,
            expires_at: '2026-12-22T10:20:00+00:00',
          },
          meta: { request_id: 'req_fake', mode: 'test' },
        }),
      );
    });
    await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
    const apiPort = (api.address() as AddressInfo).port;
    const port = 30_000 + Math.floor(Math.random() * 20_000);
    base = `http://127.0.0.1:${port}`;
    app = spawn(process.execPath, [fileURLToPath(new URL('../example/server/server.js', import.meta.url))], {
      env: {
        PATH: process.env.PATH,
        PORT: String(port),
        BASE_URL: base,
        KEMYPAY_API_BASE: `http://127.0.0.1:${apiPort}/v1`,
        KEMYPAY_SECRET_KEY: 'sk_test_fake',
        KEMYPAY_PUBLISHABLE_KEY: 'pk_test_fake',
        KEMYPAY_WEBHOOK_SECRET: SECRET,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    app.stdout!.on('data', (d: Buffer) => (output += d.toString()));
    app.stderr!.on('data', (d: Buffer) => (output += d.toString()));
    await new Promise<void>((resolve, reject) => {
      app.stdout!.on('data', (d: Buffer) => d.toString().includes('example server on') && resolve());
      app.on('exit', (code) => reject(new Error(`server exited ${code}`)));
    });
  });

  afterAll(() => {
    app?.kill();
    api?.close();
  });

  it('creates the session with the secret key and gives the app only the order, client_secret, url and expiry', async () => {
    const res = await fetch(`${base}/api/checkout`, { method: 'POST' });
    const body = await res.json();
    expect(Object.keys(body).sort()).toEqual(['client_secret', 'expires_at', 'order', 'url']);
    expect(JSON.stringify(body)).not.toContain('sk_test_');
    const call = received[received.length - 1]!;
    expect(call.url).toBe('/v1/payment-sessions');
    expect(call.auth).toBe('Bearer sk_test_fake');
    // USD by default (crypto works worldwide), no `methods`: crypto AND mobile money
    expect(call.body).toMatchObject({ amount: '9.00', currency: 'USD' });
    expect(call.body).not.toHaveProperty('methods');
    expect(typeof (call.body as { amount: unknown }).amount).toBe('string');
  });

  it('takes the currency from the app, never an amount', async () => {
    await fetch(`${base}/api/checkout`, { method: 'POST', body: JSON.stringify({ currency: 'XAF', amount: '1' }) });
    expect(received[received.length - 1]!.body).toMatchObject({ amount: '5000', currency: 'XAF' });
    const unknown = await fetch(`${base}/api/checkout`, { method: 'POST', body: JSON.stringify({ currency: 'GBP' }) });
    expect(unknown.status).toBe(400);
    const notJson = await fetch(`${base}/api/checkout`, { method: 'POST', body: '{nope' });
    expect(notJson.status).toBe(400);
  });

  it('serves the publishable key only', async () => {
    const config = await (await fetch(`${base}/api/config`)).json();
    expect(config.publishableKey).toBe('pk_test_fake');
    expect(config.prices).toEqual({ USD: '9.00', XAF: '5000' });
    expect(JSON.stringify(config)).not.toContain('sk_test_');
  });

  it('fulfils the order once on a valid webhook, refuses a forged or expired one', async () => {
    const { order } = await (await fetch(`${base}/api/checkout`, { method: 'POST' })).json();
    const payload = JSON.stringify({ id: 'evt_1', type: 'payment_session.completed', created_at: '', data: { id: SESSION_ID, reference: order }, mode: 'test' });
    const t = Math.floor(Date.now() / 1000);

    const forged = await fetch(`${base}/webhooks/kemypay`, { method: 'POST', body: payload, headers: { 'X-KemyPay-Signature': sign(payload, t, 'whsec_wrong') } });
    expect(forged.status).toBe(400);
    const expired = await fetch(`${base}/webhooks/kemypay`, { method: 'POST', body: payload, headers: { 'X-KemyPay-Signature': sign(payload, t - 600) } });
    expect(expired.status).toBe(400);
    const unsigned = await fetch(`${base}/webhooks/kemypay`, { method: 'POST', body: payload });
    expect(unsigned.status).toBe(400);

    for (let i = 0; i < 2; i++) {
      const res = await fetch(`${base}/webhooks/kemypay`, { method: 'POST', body: payload, headers: { 'X-KemyPay-Signature': sign(payload, t) } });
      expect(res.status).toBe(200);
    }
    const state = await (await fetch(`${base}/api/orders/${order}`)).json();
    expect(state.status).toBe('paid');
    expect(output.match(/Ship it!/g)).toHaveLength(1); // a duplicate delivery never ships twice
  });

  it('confirms a payment through the API when the webhook is late', async () => {
    const { order } = await (await fetch(`${base}/api/checkout`, { method: 'POST' })).json();
    status = 'completed';
    const state = await (await fetch(`${base}/api/orders/${order}`)).json();
    status = 'open';
    expect(state.status).toBe('paid');
    expect(received[received.length - 1]!.url).toBe(`/v1/payment-sessions/${SESSION_ID}`);
  });

  it('serves the thanks page and nothing else', async () => {
    expect((await fetch(`${base}/thanks?order=x`)).status).toBe(200);
    expect((await fetch(`${base}/.env`)).status).toBe(404);
    expect((await fetch(`${base}/api/orders/unknown`)).status).toBe(404);
  });

  it('never prints a key', () => {
    expect(output).not.toContain('sk_test_fake');
    expect(output).not.toContain(SECRET);
  });
});
