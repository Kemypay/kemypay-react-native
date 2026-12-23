# Example: a one-product shop paid in crypto or by mobile money

A complete integration of `@kemypay/react-native`, in test mode:

- **`server/`**: your server (Node.js, no dependency). Creates the payment session with your **secret key**, gives the
  app only the `client_secret`, verifies the webhooks and confirms the order.
- **`app/`**: a small React Native app (source code only). A product, a currency, then the payment: **crypto first**
  (networks, exact amount, address, memo, wallet link, live status), **then mobile money** (country, operator, phone,
  "approve on your phone", retry after a failure), or the hosted KemyPay page. The order is confirmed by the server.

```
app ──▶ server: POST /api/checkout { currency }      (the server sets the amount)
        server ──▶ KemyPay: POST /v1/payment-sessions (sk_test_…)
app ◀── { order, client_secret, url }
app ──▶ KemyPay: public endpoints (pk_test_… + client_secret)  — crypto or mobile money
KemyPay ──▶ server: POST /webhooks/kemypay (signed)  ──▶ order paid, shipped once
app ──▶ server: GET /api/orders/:ref                  ──▶ "paid"
```

## 1. Run the server

Requires Node.js 20.6 or later.

```bash
cd example/server
cp .env.example .env      # then put your TEST keys in .env (Developers → API keys)
npm start
```

`.env` holds `KEMYPAY_SECRET_KEY` (`sk_test_…`), `KEMYPAY_PUBLISHABLE_KEY` (`pk_test_…`) and
`KEMYPAY_WEBHOOK_SECRET` (`whsec_…`, from **Developers → Webhooks**). The server refuses to start with live keys.

To receive webhooks on your laptop, expose the port with a tunnel and register `https://<tunnel>/webhooks/kemypay`
for the `payment_session.*` events:

```bash
npx localtunnel --port 3000
# or: cloudflared tunnel --url http://localhost:3000
```

Without a tunnel the example still works: the server confirms the order by reading the session with the secret key.

## 2. Run the app

The `app/` folder holds the JavaScript/TypeScript sources of a React Native app (no `ios/` or `android/` folder). To
run it, create an app with the React Native CLI or Expo, then copy `App.tsx`, `index.js` and `src/` into it and add
the library:

```bash
npx @react-native-community/cli init KemyPayExample
cd KemyPayExample
npm install @kemypay/react-native react-native-svg
cd ios && pod install && cd ..   # react-native-svg draws the QR code (with Expo: npx expo install react-native-svg)
# copy App.tsx and src/ from example/app, then:
npm run ios     # or: npm run android
```

`@kemypay/react-native` itself has no native module. `react-native-svg` is used by the example only, to draw the QR
code of a crypto payment (`payment.qr` is an SVG data URI): use any SVG component you already have.

Set the address of your server in `src/config.ts` (`http://localhost:3000` on the iOS simulator,
`http://10.0.2.2:3000` on the Android emulator, your computer's LAN address on a real phone). Plain `http://` to a
local server may need the usual development exceptions of iOS (App Transport Security) and Android (cleartext
traffic).

## 3. Pay

- **Crypto**: choose a network and a crypto (for example USDT on Tron, which runs on the Nile test network in test
  mode), send the **exact** amount to the address from a test wallet. The screen shows "Transfer seen" within seconds,
  then "Thank you".
- **Mobile money** (choose XAF in the shop): type `670000789` (paid), `670000129` (paid after about 60 s) or
  `670000049` (insufficient balance, then retry with `670000789`).

## What you will see

<table>
  <tr>
    <td align="center"><img src="../docs/screenshots/app-shop.png" alt="Shop" width="220"></td>
    <td align="center"><img src="../docs/screenshots/app-crypto-pay.png" alt="Crypto payment" width="220"></td>
    <td align="center"><img src="../docs/screenshots/app-mobile-money-approve.png" alt="Mobile money: approve on the phone" width="220"></td>
    <td align="center"><img src="../docs/screenshots/app-paid.png" alt="Paid" width="220"></td>
  </tr>
  <tr>
    <td><sub>The shop (USD first)</sub></td>
    <td><sub>Crypto: QR code, exact amount, address</sub></td>
    <td><sub>Mobile money (XAF): approve on the phone</sub></td>
    <td><sub>Paid, confirmed by your server</sub></td>
  </tr>
</table>

<sub>Rendered from the React Native source on the web, in test mode, with a fake address.</sub>

## Files

| File | What it shows |
|---|---|
| `server/server.js` | Session creation with the secret key (amount set by the server, `reference` for idempotency), order status, webhook handling (deduplication, crypto `crypto_status`) |
| `server/webhook.js` | Webhook signature check: HMAC-SHA256 of `"<t>.<raw body>"`, constant-time comparison, refused beyond 5 minutes |
| `app/App.tsx` | `KemyPayProvider` with the publishable key from your server |
| `app/src/screens/CheckoutScreen.tsx` | `usePaymentSession` (live status), methods in the order crypto then mobile money, `openCheckout`, back to foreground |
| `app/src/components/CryptoPanel.tsx` | `getCryptoOptions`, `payWithCrypto`, QR code, memo, wallet link, live crypto steps, error codes |
| `app/src/components/QrCode.tsx` | Draws `payment.qr` (an SVG data URI) with `react-native-svg` |
| `app/src/components/MobileMoneyPanel.tsx` | Countries and operators of the session, `payWithMobileMoney`, pending / failed / retry, field errors |
