# @kemypay/react-native

**Get paid in crypto by customers anywhere in the world, and by mobile money where that is how they pay, from your
React Native app. Your secret key never leaves your server.**

`@kemypay/react-native` is the official React Native library of [KemyPay](https://kemypay.com). Your server creates a
payment session; your app lets the customer pay it, on your own screens:

- **Crypto, worldwide**: stablecoins (USDT, USDC) and major coins (BTC, ETH, SOL…) on the networks your customers
  already use: Tron, Ethereum, Base, Solana, Polygon, BNB Chain, Arbitrum, Optimism, TON. You get the exact amount,
  the address, the memo when the network needs one, and a wallet link.
- **Mobile money**, in the countries where people pay from their phone: the customer approves on their phone.

You price in your own currency (USD, EUR or a local one), you choose the methods on your server (both by default), and
you get a signed webhook when the money is in.

- **No native module.** Pure TypeScript on top of `fetch`: no `pod install`, no Gradle change, works in Expo Go.
- **React hooks**: `KemyPayProvider`, `useKemyPay`, `usePaymentSession` (live status, stops by itself, cleans up).
- **Typed**: full TypeScript definitions, every API field documented.
- **Safe by design**: publishable keys only, the amount is fixed by your server, a secret key is refused at once.
- **Test mode** built in: `pk_test_` keys, no real money.

```tsx
import { KemyPayProvider, useKemyPay, usePaymentSession } from '@kemypay/react-native';

function PayScreen({ clientSecret }: { clientSecret: string }) {
  const kemypay = useKemyPay();
  const { session, isPaid } = usePaymentSession(clientSecret); // live status, stops when paid / expired

  // Crypto, from anywhere: exact amount, address, memo
  const payInCrypto = () => kemypay.payWithCrypto(clientSecret, { currency: 'USDT', network: 'TRON' });

  // Or mobile money: the customer approves on their phone
  const payByMobileMoney = () =>
    kemypay.payWithMobileMoney(clientSecret, { country: 'CMR', operator: 'MTN_CMR', phone: '670000789' });
  // …
}

export default function App() {
  return (
    <KemyPayProvider publishableKey="pk_test_…">
      <PayScreen clientSecret={clientSecret} />
    </KemyPayProvider>
  );
}
```

Prefer not to build a payment screen at all? `await kemypay.openCheckout({ url })` opens the hosted KemyPay page of
the session in the system browser, with every method you allowed.

> **See it running first:** the [example](example) is a one-product shop (React Native app + Node.js server, crypto
> first then mobile money, live status, verified webhooks).
>
> **Full documentation:** [docs.kemypay.com](https://docs.kemypay.com), starting with
> [Accept a payment](https://docs.kemypay.com/guides/checkout/accept-a-payment).

---

## Contents

- [How it works](#how-it-works)
- [Install](#install)
- [Quick start](#quick-start)
- [Hooks](#hooks)
- [API reference](#api-reference)
- [Errors](#errors)
- [Retries, timeouts and cancellation](#retries-timeouts-and-cancellation)
- [Security](#security)
- [Test mode](#test-mode)
- [Going live](#going-live)
- [Support](#support)

## How it works

```
App ──▶ your server: "checkout order 1042"
        your server ──▶ POST /v1/payment-sessions (sk_…)  ──▶ client_secret, url
App ◀── client_secret (and url)
App ──▶ @kemypay/react-native (pk_… + client_secret) ──▶ crypto or mobile money
KemyPay ──▶ your server: webhook payment_session.completed (signed) ──▶ you ship
```

1. **Your server** creates a payment session with your **secret key** (`sk_…`): amount, currency, your reference. It
   sends only the `client_secret` (and, if you want, the hosted page `url`) to the app.
2. **The app** reads the session and pays it with your **publishable key** (`pk_…`) and this library.
3. **Your server** fulfils the order from the signed webhook. Never from the app's word alone.

A session can be paid for **15 minutes**. Native apps send no `Origin` header, so their calls are accepted with the
publishable key without a domain check; they still need a `client_secret` that only your server can get.

## Install

```bash
npm install @kemypay/react-native
# or
yarn add @kemypay/react-native
```

Peer dependencies: `react` 18 or later and `react-native` 0.72 or later (Expo SDKs included). Nothing to link, no
rebuild: the library only uses `fetch` and React Native's `Linking`.

## Quick start

### 1. Create a session on your server

Your secret key stays here. The amount comes from your database, never from the app.

```bash
curl https://api.kemypay.com/v1/payment-sessions \
  -H "Authorization: Bearer sk_test_..." \
  -H "Content-Type: application/json" \
  -d '{ "amount": "9.00", "currency": "USD", "description": "Premium T-shirt", "reference": "order-1042" }'
```

```json
{
  "success": true,
  "data": {
    "id": "6f1c0c3e-8f0a-4a57-9a0e-1f4c3b2a9d10",
    "status": "open",
    "amount": "9.00",
    "currency": "USD",
    "methods": ["crypto", "mobile_money"],
    "client_secret": "6f1c0c3e-…_secret_…",
    "url": "https://kemypay.com/pay/session/6f1c0c3e-…?t=…",
    "expires_at": "2026-12-22T10:20:00+00:00"
  }
}
```

- `amount` is **always a string** in the unit of the currency (`"9.00"` USD, `"5000"` XAF), never a number.
- `reference` makes the call idempotent: a retry with the same body returns the same session.
- No `methods`: crypto **and** mobile money. Send `["crypto"]` or `["mobile_money"]` to offer only one.

Return `client_secret` to the app (a complete Node.js server is in [example/server](example/server)).

### 2. Let the customer pay in the app

Wrap your app once:

```tsx
import { KemyPayProvider } from '@kemypay/react-native';

export default function App() {
  return (
    <KemyPayProvider publishableKey="pk_test_…">
      <Navigation />
    </KemyPayProvider>
  );
}
```

**Crypto, from anywhere:**

```tsx
import { useKemyPay, usePaymentSession, type CryptoPayment } from '@kemypay/react-native';

function CryptoCheckout({ clientSecret }: { clientSecret: string }) {
  const kemypay = useKemyPay();
  const { session, isPaid } = usePaymentSession(clientSecret);
  const [payment, setPayment] = useState<CryptoPayment | null>(null);

  useEffect(() => {
    // Networks and cryptos available for this session, with the network fee paid by the customer
    kemypay.getCryptoOptions(clientSecret).then((options) => {
      // options.networks → [{ network: "TRON", name: "Tron", cryptos: [{ currency: "USDT", network_fee: "1.000000" }] }, …]
      setPayment(options.payment); // a payment already opened (app restarted): show it again
    });
  }, [clientSecret]);

  const choose = async (currency: string, network: string) => {
    setPayment(await kemypay.payWithCrypto(clientSecret, { currency, network }));
  };

  if (isPaid) return <Text>Thank you!</Text>;
  if (!payment) return <Button title="Pay with USDT on Tron" onPress={() => choose('USDT', 'TRON')} />;

  return (
    <View>
      <Text selectable>{payment.amount} {payment.currency}</Text>   {/* network fee included */}
      <Text selectable>{payment.address}</Text>
      {payment.memo && <Text selectable>Memo (required): {payment.memo}</Text>}
      {payment.pay_uri && <Button title="Open in my wallet" onPress={() => Linking.openURL(payment.pay_uri!)} />}
      {/* "seen" as soon as the network sees the transfer, before the session is paid */}
      <Text>{session?.payment.crypto?.status}</Text>
    </View>
  );
}
```

**Always show `memo` when it is not `null`** (TON): a transfer without it cannot be matched to the payment.

`payment.qr` is an SVG data URI. React Native's `<Image>` does not draw SVG: show it with the SVG component you
already use, or draw your own QR code from `pay_uri` (or `address`).

**Or by mobile money:**

```tsx
function MobileMoneyCheckout({ clientSecret }: { clientSecret: string }) {
  const kemypay = useKemyPay();
  const { session, isPaid } = usePaymentSession(clientSecret);
  const [phone, setPhone] = useState('');
  if (!session) return <ActivityIndicator />;

  // Countries and operators open for this session (in the session's language)
  const country = session.mobile_money?.countries[0];      // { code: "CMR", name: "Cameroon", dial_code: "237", operators: [...] }
  const operator = country?.operators[0];                   // { code: "MTN_CMR", name: "MTN", total: "5000.00" }
  if (!country || !operator) return <Text>Mobile money is not offered for this payment.</Text>;

  const pay = () => kemypay.payWithMobileMoney(clientSecret, { country: country.code, operator: operator.code, phone });

  if (isPaid) return <Text>Thank you!</Text>;
  if (session.payment.status === 'pending') return <Text>Approve the payment on your phone…</Text>;
  return (
    <View>
      <TextInput value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholder="Mobile money number" />
      <Button title={session.payment.status === 'failed' ? 'Try again' : 'Pay'} onPress={pay} />
      {session.payment.status === 'failed' && <Text>{session.payment.failure_reason}</Text>}
    </View>
  );
}
```

A failed attempt can be retried on the same session while it is open; `usePaymentSession` keeps following it.

**Or the hosted page**, with no payment screen to build:

```ts
await kemypay.openCheckout({ url }); // the session url returned by your server
// or: await kemypay.openCheckout({ clientSecret });
```

Keep `usePaymentSession(clientSecret)` mounted: it shows the result when the customer comes back to the app.

### 3. Fulfil the order from the webhook

Your server listens to `payment_session.completed`, checks the `X-KemyPay-Signature` header
(`t=<timestamp>,v1=<HMAC-SHA256 of "<timestamp>.<raw body>">`, refused beyond 5 minutes) and fulfils the order once
(deduplicate with `event.id`). A ready-to-copy, dependency-free verifier is in
[example/server/webhook.js](example/server/webhook.js):

```js
import { verifyWebhook } from './webhook.js';

const event = verifyWebhook(rawBody, req.headers['x-kemypay-signature'], process.env.KEMYPAY_WEBHOOK_SECRET);
if (event.type === 'payment_session.completed') fulfil(event.data.reference);
```

For crypto, read `event.data.payment.crypto_status`: `paid` and `paid_over` mean the full amount arrived; a session can
also complete with `wrong_amount` (less than asked) or `paid_late`, so decide before you ship. See
[Webhooks](https://docs.kemypay.com/guides/webhooks).

## Hooks

### `<KemyPayProvider publishableKey options?>` or `<KemyPayProvider client>`

Creates one client for the screens below it (once per key). Throws `SECRET_KEY_IN_APP` for any `sk_…` key. Pass
`client={KemyPay('pk_…', options)}` if you want to create the client yourself.

### `useKemyPay()` → `KemyPayClient`

The client of the nearest provider (every method of the [API reference](#api-reference)).

### `usePaymentSession(clientSecret, options?)` → `{ session, status, error, isPaid, refresh }`

Follows a session live: reads it every 4 seconds, **stops by itself** when it is paid, expired or cancelled, and
**stops when the component unmounts** or `clientSecret` changes (the old session is never shown for the new one).
Pass `null` to do nothing yet.

| Field | Description |
|---|---|
| `session` | Latest `PaymentSession`, `null` before the first read |
| `status` | `idle` (no client_secret), `loading`, `live`, `final` (paid, expired or cancelled), `error` |
| `error` | The `KemyPayError` that stopped the follow-up (temporary network problems never do) |
| `isPaid` | `session.payment.status === "completed"` |
| `refresh()` | Follows again: after an error, or when the app comes back to the foreground |

| Option | Default | Description |
|---|---|---|
| `interval` | `4000` | Milliseconds between reads (minimum 2000) |
| `timeout` | `3600000` | Stops with a `TIMEOUT` error after this many ms |
| `onUpdate(session)` | — | Called on every change |
| `onFinal(session)` | — | Called when the follow-up ends on a final session |

A failed mobile money attempt does **not** stop the follow-up: the customer can retry and the new attempt shows up.

Tip: JavaScript timers pause while the app is in the background. Call `refresh()` when it comes back:

```ts
useEffect(() => {
  const sub = AppState.addEventListener('change', (s) => s === 'active' && refresh());
  return () => sub.remove();
}, [refresh]);
```

## API reference

### `KemyPay(publishableKey, options?)`

Creates a client. Throws a `KemyPayError` right away if the key is not a publishable key, with `SECRET_KEY_IN_APP`
for any `sk_…` key (no network call is made).

| Option | Type | Default | Description |
|---|---|---|---|
| `locale` | `string` | device language | Language of country names: one of the 38 `LOCALES` (`pt-BR` is read as `pt`). Also opens the hosted page in this language. |
| `apiBase` | `string` | `https://api.kemypay.com/v1` | API base URL. `https://` only (`http://localhost` and `http://10.0.2.2` accepted for local tests). |
| `timeout` | `number` | `30000` | Timeout of one HTTP attempt, in ms. |
| `maxNetworkRetries` | `number` | `2` | Retries of read calls (GET) on temporary errors. `0` to disable. |
| `retryBaseDelay` | `number` | `500` | First wait before a retry, doubled at each attempt, in ms. |
| `maxRetryDelay` | `number` | `8000` | Longest wait before a retry, in ms (also caps `retry_after`). |
| `checkoutOrigins` | `string[]` | `["https://kemypay.com"]` | Hosts allowed by `openCheckout`. |
| `openURL` | `(url) => unknown` | `Linking.openURL` | How `openCheckout` opens the page (for example an in-app browser). |
| `fetch` | `typeof fetch` | global `fetch` | Custom fetch (tests, instrumentation). |

Properties: `mode` (`"test"` for `pk_test_`, `"live"` for `pk_live_`), `apiBase`, `locale`. Every method returns a
Promise and accepts `{ signal }` (an `AbortSignal`) to cancel it.

### `retrieveSession(clientSecret)` → `PaymentSession`

`id`, `status` (`open`, `completed`, `expired`, `cancelled`), `amount`, `currency`, `description`, `merchant`
(`name`, `logo_url`), `methods`, `expires_at`, `mode`, `url` (hosted page while payable), `payment` (`method`,
`status`: `none` / `pending` / `completed` / `failed`, `failure_reason`, `crypto`: live state of an open crypto
payment) and `mobile_money.countries` while payable by mobile money. Your reference, metadata, customer email and
return URLs are never returned to the app.

### `getCryptoOptions(clientSecret)` → `CryptoOptions`

`{ amount_usd, networks: [{ network, name, cryptos: [{ currency, name, network_fee }] }], payment }`: what the customer
can pay this session with, and the crypto payment already opened, if any.

### `payWithCrypto(clientSecret, { currency, network })` → `CryptoPayment`

Opens the crypto payment (the same choice returns the same payment): `address`, `memo`, `amount` (network fee
included), `amount_received`, `amount_remaining`, `network_fee`, `status`, `is_final`, `expires_at` (30 minutes at
most), `pay_uri`, `qr`, `payment_id`, `pair`, `currency`, `network`. The crypto can be changed until money arrives;
after that, `PAYMENT_SESSION_CLOSED` with `details.reason: "money_received"`. Never retried automatically.

### `payWithMobileMoney(clientSecret, { country, operator, phone })` → `PaymentState`

Sends the payment request to the customer's phone. `country` (ISO 3166-1 alpha-3) and `operator` come from
`session.mobile_money.countries`; `phone` in the national format (`670000789`) or with the country code. Returns
`{ method, status, failure_reason }`. **Never retried automatically**: a retry would send a second request to the
phone.

### `pollSession(clientSecret, options?)` → `PaymentSession`

The promise version of `usePaymentSession`, for code outside React: resolves when the session is final or, by default,
when a mobile money attempt fails (`stopOnFailure: false` to keep going). Options: `onUpdate`, `interval`, `timeout`,
`stopOnFailure`, `signal`.

### `openCheckout({ url } | { clientSecret }, { openURL?, signal? }?)` → `string`

Opens the KemyPay hosted page of the session and resolves with the URL opened. With `{ clientSecret }`, the session is
read first and its `url` is used. Only `https://kemypay.com/pay/session/<this session>?t=…` is ever opened: the
function cannot be turned into an open redirect. Rejects with `PAYMENT_SESSION_CLOSED` if the session can no longer be
paid.

### Helpers

- `sessionIdFromClientSecret(clientSecret)`: the session id, without a network call.
- `isFinalSession(session)`: `true` once the session will not change by itself.
- `LOCALES`, `normalizeLocale(value)`: the 38 supported languages, and `"pt-BR"` → `"pt"`.
- `KemyPayError`, `isKemyPayError(error)`, `VERSION`, `DEFAULT_API_BASE`.

## Errors

Every failure is a `KemyPayError`. Branch on `code`, not on `message`.

```ts
import { KemyPayError } from '@kemypay/react-native';

try {
  await kemypay.payWithCrypto(clientSecret, { currency: 'USDT', network: 'TRON' });
} catch (error) {
  if (error instanceof KemyPayError) {
    console.log(error.code, error.status, error.message, error.requestId, error.details);
  }
}
```

| Property | Description |
|---|---|
| `code` | Stable code |
| `message` | Explanation for you (not always for the customer). Never contains a key. |
| `status` | HTTP status, or `0` when the error happened before or without an answer |
| `requestId` | Same as the `X-Request-ID` of the answer. Quote it when you contact support |
| `details` | Extra data: invalid fields, `retry_after`, `reason`, `status`… |
| `fieldErrors` | For `VALIDATION_ERROR`: `{ field: message }` |
| `retryAfter` | For `RATE_LIMIT_EXCEEDED`: seconds to wait |
| `isTemporary` | `true` for network errors, timeouts, 429 and 5xx |

| HTTP | Code | What it means | What to do |
|---|---|---|---|
| 0 | `SECRET_KEY_IN_APP` | You passed an `sk_…` key | Use your `pk_…` key. **Revoke the secret key** if it was ever shipped in an app |
| 0 | `INVALID_PUBLISHABLE_KEY` | Empty or unknown key format | Copy the key from **Developers → API keys** |
| 0 | `INVALID_ARGUMENT` | A required parameter is missing or invalid | Fix the call (the message says which) |
| 0 | `NETWORK_ERROR` | No answer (offline, DNS…) | Retry. For mobile money, read the session first: the request may have reached the phone |
| 0 | `TIMEOUT` / `ABORTED` | Too slow / cancelled by your `AbortSignal` | Retry / nothing |
| 401 | `AUTHENTICATION_REQUIRED` / `AUTHENTICATION_FAILED` | No key / unknown or revoked key | Check the publishable key |
| 401 | `INVALID_CLIENT_SECRET` | Unknown session, altered `client_secret`, or a session of another account or mode | Create a new session on your server |
| 401 | `PUBLISHABLE_KEY_REQUIRED` | A secret key reached a public endpoint | Use the publishable key in the app |
| 403 | `NO_ALLOWED_DOMAIN` | Live publishable key with no allowed domain at all | Add at least your website domain in **Developers → API keys** |
| 403 | `CRYPTO_NOT_ENABLED` | Live crypto payments are not open for your business yet | Write to [hi@kemypay.com](mailto:hi@kemypay.com); meanwhile offer mobile money, test mode works |
| 409 | `PAYMENT_SESSION_CLOSED` | Paid, expired or cancelled, or the method is not offered; `details.status` / `details.reason` say why (`money_received`, `unknown_crypto`, `above_limit`, `too_many_changes`…) | Create a new session, or choose another crypto |
| 409 | `VALIDATION_ERROR` with `details.status: "in_progress"` | A mobile money payment is already waiting on a phone | Keep following the session |
| 409 | `LIVE_CRYPTO_PRODUCTION_ONLY` | A live crypto payment was asked outside the production API | Use `https://api.kemypay.com/v1` |
| 422 | `VALIDATION_ERROR` | Invalid fields (`fieldErrors`) | Show the messages, let the customer fix them |
| 422 | `CRYPTO_PAYMENT_FAILED` | The crypto payment could not be started | Retry |
| 429 | `RATE_LIMIT_EXCEEDED` | More than 600 calls per minute with this key, or 120 per minute from one IP address | Wait `retryAfter` seconds (read calls already do) |
| any | `API_ERROR` | Unexpected answer (not JSON) | Retry; contact support with `requestId` |

Full list: [Errors](https://docs.kemypay.com/guides/errors).

## Retries, timeouts and cancellation

- **Read calls** (`retrieveSession`, `getCryptoOptions`) are retried up to 2 times on a network error, a timeout, a
  `429` or a `5xx`, waiting 0.5 s, then 1 s (growing, capped by `maxRetryDelay`; at least `retry_after` for a `429`).
- **Payment calls** (`payWithCrypto`, `payWithMobileMoney`) are **never** retried automatically. After a network
  error, read the session (or let `usePaymentSession` do it) before trying again.
- Each attempt has its own timeout (`timeout`, 30 s) and its own `X-Request-ID`.
- Every method accepts `{ signal }`. `usePaymentSession` cancels its calls when the component unmounts.

## Security

- **Never put a secret key (`sk_…`) in a mobile app.** Anyone can extract it from the app package. This library refuses
  it before sending anything. A publishable key can only read and pay a session your server created.
- **The amount is fixed by your server.** The app only chooses how to pay; any amount it sends is ignored.
- **The `client_secret` travels in a header** (`X-Client-Secret`), never in a URL. It opens one session, of one
  merchant, for 15 minutes. Do not store it beyond the payment.
- **Confirm on your server.** Fulfil orders from the signed webhook (or `GET /v1/payment-sessions/{id}` with your secret
  key), never from the app's word alone. Deduplicate webhooks with `event.id`.
- **Only KemyPay pages are opened** by `openCheckout`.
- **No storage, no cookies, no logs.** The library stores nothing and never logs. Each call carries `X-Request-ID`,
  `User-Agent: KemyPay-SDK/react-native/<version>` and `X-KemyPay-Client: kemypay-react-native/<version>` (shown in the
  API logs of your space).

More: [Publishable keys](https://docs.kemypay.com/guides/publishable-keys) and
[Security](https://docs.kemypay.com/guides/checkout/security).

## Test mode

Use `pk_test_` / `sk_test_` keys: sessions, payments and webhooks behave like live, without real money.

- **Crypto** runs on public **test networks** (Tron Nile, Base Sepolia, Solana Devnet…) with free test coins: real
  delays, real events.
- **Mobile money** is simulated: the **last 3 digits** of the phone number choose the outcome — `…789` paid, `…129`
  paid after about 60 s, `…049` insufficient balance, `…039` not approved, `…029` unknown number, `…019` limit
  reached, `…069` unknown error. The number must be valid for the country (Cameroon: `670000789`).
- **Webhooks without paying**: `POST /v1/webhooks/{code}/test-event` with `{"event": "payment_session.completed"}`.

Scenarios to run before going live: [Test your integration](https://docs.kemypay.com/guides/checkout/testing).

## Going live

1. Your business is verified by our team; live crypto is opened for your account on request
   ([hi@kemypay.com](mailto:hi@kemypay.com)).
2. Live keys: `sk_live_…` on your server, `pk_live_…` in your app.
3. At least one allowed domain on the live publishable key (your website): a live key with no allowed domain at all is
   refused everywhere, apps included.
4. A live webhook endpoint (`payment_session.*`) and its `whsec_…` on your server.
5. `@kemypay/react-native` pinned to an exact version.

Full checklist: [Go live](https://docs.kemypay.com/guides/checkout/go-live).

## Compatibility

React Native 0.72 or later (Hermes or JSC), Expo (Go and development builds), React 18 or later. Built to ES2019,
CommonJS with TypeScript definitions.

## Support

- Documentation: [docs.kemypay.com](https://docs.kemypay.com)
- Example: [example](example)
- Issues: [github.com/Kemypay/kemypay-react-native/issues](https://github.com/Kemypay/kemypay-react-native/issues)
- Email: [hi@kemypay.com](mailto:hi@kemypay.com) — include the `requestId` of the failing call so we can find it fast.

## License

[MIT](LICENSE) © Kemite Group, LLC
