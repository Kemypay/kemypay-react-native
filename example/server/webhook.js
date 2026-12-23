// Verification of KemyPay webhook signatures (Node.js, no dependency).
//
// Every delivery carries the header:  X-KemyPay-Signature: t=<unix timestamp>,v1=<hex>
// where v1 = HMAC_SHA256(key = your endpoint secret "whsec_…", message = <timestamp> + "." + <raw body>)
//
// Always verify the RAW body (the exact bytes received), never a re-encoded JSON.
import { createHmac, timingSafeEqual } from 'node:crypto';

/** Deliveries older (or newer) than this are refused, to block replayed requests. */
export const DEFAULT_TOLERANCE_SECONDS = 300;

export class WebhookSignatureError extends Error {
  constructor(message) {
    super(message);
    this.name = 'WebhookSignatureError';
  }
}

/** Parses "t=1766401200,v1=abc…" into { timestamp, signatures }. */
export function parseSignatureHeader(header) {
  const parts = { timestamp: null, signatures: [] };
  for (const item of String(header ?? '').split(',')) {
    const [key, ...rest] = item.trim().split('=');
    const value = rest.join('=');
    if (key === 't' && /^\d+$/.test(value)) parts.timestamp = Number(value);
    if (key === 'v1' && /^[0-9a-f]{64}$/i.test(value)) parts.signatures.push(value.toLowerCase());
  }
  return parts;
}

/** The v1 signature KemyPay computes for this body and timestamp. */
export function computeSignature(rawBody, timestamp, secret) {
  return createHmac('sha256', secret).update(`${timestamp}.`).update(rawBody).digest('hex');
}

/**
 * Checks the signature and the age of a delivery, then returns the parsed event
 * ({ id, type, created_at, data, mode }). Throws WebhookSignatureError otherwise.
 *
 * @param {Buffer|string} rawBody  exact body received
 * @param {string|undefined} header value of X-KemyPay-Signature
 * @param {string} secret          your endpoint secret (whsec_…)
 */
export function verifyWebhook(rawBody, header, secret, { tolerance = DEFAULT_TOLERANCE_SECONDS, now = Date.now() / 1000 } = {}) {
  if (!secret) throw new WebhookSignatureError('Missing webhook secret (KEMYPAY_WEBHOOK_SECRET).');
  const { timestamp, signatures } = parseSignatureHeader(header);
  if (timestamp === null || signatures.length === 0) {
    throw new WebhookSignatureError('Missing or malformed X-KemyPay-Signature header.');
  }
  if (Math.abs(now - timestamp) > tolerance) {
    throw new WebhookSignatureError('Timestamp outside the tolerance: replayed or delayed delivery.');
  }
  const expected = Buffer.from(computeSignature(rawBody, timestamp, secret), 'hex');
  const valid = signatures.some((sig) => {
    const given = Buffer.from(sig, 'hex');
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
  if (!valid) throw new WebhookSignatureError('Signature mismatch.');
  return JSON.parse(Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : rawBody);
}
