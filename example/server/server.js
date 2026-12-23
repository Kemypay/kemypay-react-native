// Server side of the KemyPay React Native example: a tiny Node.js server (no framework, no dependency).
//
// The mobile app NEVER holds your secret key. It asks this server for a payment session, then pays it with the
// publishable key and @kemypay/react-native.
//
//   GET  /api/config         publishable key, shop name and product shown by the app (the publishable key is public by design)
//   POST /api/checkout       creates a payment session with your SECRET key. Optional JSON body: { "currency": "USD" | "XAF" }
//   GET  /api/orders/:ref    order status, confirmed by the webhook and by the API (never by the app)
//   POST /webhooks/kemypay   receives and verifies KemyPay webhooks
//   GET  /thanks             page shown after the hosted payment page (when the app used openCheckout)
import { createServer } from 'node:http';
import { verifyWebhook, WebhookSignatureError } from './webhook.js';

const PORT = Number(process.env.PORT || 3000);
const API_BASE = (process.env.KEMYPAY_API_BASE || 'https://api.kemypay.com/v1').replace(/\/+$/, '');
const SECRET_KEY = process.env.KEMYPAY_SECRET_KEY || '';
const PUBLISHABLE_KEY = process.env.KEMYPAY_PUBLISHABLE_KEY || '';
const WEBHOOK_SECRET = process.env.KEMYPAY_WEBHOOK_SECRET || '';
const BASE_URL = process.env.BASE_URL || `http://localhost:${PORT}`;

// What this demo shop sells. The PRICE IS SET HERE, ON THE SERVER: the app only picks the currency, never the amount.
// Amounts are always strings, in the currency's unit.
const SHOP_NAME = 'Acme Shop';
const PRODUCT = { name: 'Premium T-shirt', description: 'Heavyweight organic cotton, relaxed fit, unisex.' };
const PRICES = { USD: '9.00', XAF: '5000' }; // USD first: crypto works worldwide; XAF also offers mobile money

if (!SECRET_KEY.startsWith('sk_test_')) {
  console.error('Set KEMYPAY_SECRET_KEY to your TEST secret key (sk_test_…) in .env. This example never uses live keys.');
  process.exit(1);
}
if (!PUBLISHABLE_KEY.startsWith('pk_test_')) {
  console.error('Set KEMYPAY_PUBLISHABLE_KEY to your TEST publishable key (pk_test_…) in .env.');
  process.exit(1);
}
if (!WEBHOOK_SECRET) {
  console.warn('KEMYPAY_WEBHOOK_SECRET is not set: webhooks will be refused until you add it.');
}

// In-memory "database" of orders: reference -> order. Use your real database in production.
const orders = new Map();
// Event ids already processed: a webhook can be delivered more than once.
const processedEvents = new Set();

/** Calls the KemyPay API with the secret key. Returns `data`, throws with the API error otherwise. */
async function kemypay(method, path, body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${SECRET_KEY}`,
      'User-Agent': 'kemypay-react-native-example-server/0.1.0',
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    // Only the code, message and request id: never the request headers (they carry the secret key).
    const error = new Error(json?.error?.message || `KemyPay answered HTTP ${res.status}`);
    error.code = json?.error?.code || 'API_ERROR';
    error.status = res.status;
    error.requestId = json?.meta?.request_id;
    throw error;
  }
  return json.data;
}

function badRequest(message) {
  return Object.assign(new Error(message), { code: 'BAD_REQUEST', status: 400 });
}

async function createCheckout(input) {
  const currency = input?.currency ?? 'USD';
  if (!Object.hasOwn(PRICES, currency)) throw badRequest(`Unknown currency. Use one of: ${Object.keys(PRICES).join(', ')}.`);
  const reference = `order-${Date.now()}`;
  // No `methods`: the session offers crypto AND mobile money (the default). The reference makes the call idempotent.
  const session = await kemypay('POST', '/payment-sessions', {
    amount: PRICES[currency],
    currency,
    description: PRODUCT.name,
    reference,
    return_url: `${BASE_URL}/thanks?order=${encodeURIComponent(reference)}`,
    cancel_url: `${BASE_URL}/thanks?order=${encodeURIComponent(reference)}&cancelled=1`,
    metadata: { product: PRODUCT.name, channel: 'mobile-app' },
  });
  orders.set(reference, { reference, sessionId: session.id, status: 'pending', paidAt: null });
  // Only the order reference, the client_secret and the hosted page url go to the app. Never the secret key.
  return { order: reference, client_secret: session.client_secret, url: session.url, expires_at: session.expires_at };
}

async function orderStatus(reference) {
  const order = orders.get(reference);
  if (!order) return null;
  if (order.status === 'pending') {
    // The webhook is the main signal; reading the session with the secret key is the safety net.
    const session = await kemypay('GET', `/payment-sessions/${order.sessionId}`);
    if (session.status === 'completed') fulfil(order, 'api');
    else if (session.status === 'expired' || session.status === 'cancelled') order.status = session.status;
  }
  return { order: order.reference, status: order.status, paid_at: order.paidAt };
}

function fulfil(order, source) {
  if (order.status === 'paid') return; // already done: never ship twice
  order.status = 'paid';
  order.paidAt = new Date().toISOString();
  console.log(`Order ${order.reference} paid (confirmed by ${source}). Ship it!`);
}

function handleWebhook(rawBody, signature) {
  const event = verifyWebhook(rawBody, signature, WEBHOOK_SECRET);
  if (processedEvents.has(event.id)) return; // duplicate delivery
  processedEvents.add(event.id);

  const reference = event.data?.reference;
  const order = reference ? orders.get(reference) : undefined;
  console.log(`Webhook ${event.type} (${event.mode}) for ${reference ?? 'unknown order'}`);

  switch (event.type) {
    case 'payment_session.completed': {
      // Crypto: `paid` / `paid_over` = the full amount arrived. `wrong_amount` (less than asked) and `paid_late` also
      // complete the session (the money is on your balance): decide yourself, here we only flag it.
      const payment = event.data?.payment;
      if (payment?.method === 'crypto' && !['paid', 'paid_over'].includes(payment.crypto_status)) {
        console.warn(`Order ${reference}: crypto payment ${payment.crypto_status}. Check the amount received before shipping.`);
      }
      if (order) fulfil(order, 'webhook');
      break;
    }
    case 'payment_session.expired':
    case 'payment_session.cancelled':
      if (order && order.status === 'pending') order.status = event.type.split('.')[1];
      break;
    case 'payment_session.payment_failed':
      // The session stays open: the customer can try again.
      break;
    default:
      break;
  }
}

// ── Tiny HTTP plumbing ──

function sendJson(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) throw new Error('Body too large');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const THANKS_PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Back to the app</title><body style="font-family:system-ui;text-align:center;padding:48px 24px">
<h1>Thank you</h1><p>You can go back to the app: it shows the status of your order.</p></body>`;

const server = createServer(async (req, res) => {
  const url = new URL(req.url, BASE_URL);
  try {
    if (req.method === 'GET' && url.pathname === '/api/config') {
      // The publishable key is public by design: alone, it can only read or pay a session your server created.
      return sendJson(res, 200, { publishableKey: PUBLISHABLE_KEY, shopName: SHOP_NAME, product: PRODUCT, prices: PRICES });
    }
    if (req.method === 'POST' && url.pathname === '/api/checkout') {
      const raw = (await readBody(req)).toString('utf8').trim();
      let input = {};
      try {
        input = raw ? JSON.parse(raw) : {};
      } catch {
        return sendJson(res, 400, { error: 'The body must be JSON.' });
      }
      return sendJson(res, 200, await createCheckout(input));
    }
    if (req.method === 'GET' && url.pathname.startsWith('/api/orders/')) {
      const status = await orderStatus(decodeURIComponent(url.pathname.slice('/api/orders/'.length)));
      return status ? sendJson(res, 200, status) : sendJson(res, 404, { error: 'Unknown order' });
    }
    if (req.method === 'POST' && url.pathname === '/webhooks/kemypay') {
      const raw = await readBody(req); // raw bytes: needed to check the signature
      try {
        handleWebhook(raw, req.headers['x-kemypay-signature']);
      } catch (error) {
        if (error instanceof WebhookSignatureError || error instanceof SyntaxError) {
          console.warn(`Webhook refused: ${error.message}`);
          return sendJson(res, 400, { error: 'Invalid signature' });
        }
        throw error;
      }
      return sendJson(res, 200, { received: true }); // answer 2xx fast, or KemyPay retries
    }
    if (req.method === 'GET' && url.pathname === '/thanks') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(THANKS_PAGE);
    }
    sendJson(res, 404, { error: 'Not found' });
  } catch (error) {
    console.error(`Error: ${error.code ?? ''} ${error.message}${error.requestId ? ` (request id ${error.requestId})` : ''}`);
    sendJson(res, error.status && error.status < 500 ? 400 : 502, { error: error.message, code: error.code });
  }
});

server.listen(PORT, () => {
  console.log(`KemyPay React Native example server on ${BASE_URL} (test mode)`);
});
