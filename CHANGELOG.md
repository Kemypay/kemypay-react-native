# Changelog

All notable changes to `@kemypay/react-native` are documented here. This project follows
[Semantic Versioning](https://semver.org).

## 0.1.1 — 2026-12-23

Documentation and example only: no change to the library.

- README: what you can collect (crypto worldwide first, then the mobile money countries and operators), a 10-line
  quick start, the example screen by screen with real screenshots, the hosted page, webhooks, errors, test mode,
  going live. Screenshots in `docs/screenshots/`.
- Example app: new look (Acme Shop), QR code of the crypto payment drawn with `react-native-svg`, network and crypto
  picker that folds once a payment is open, amounts shown with the decimals of their currency, paid screen with the
  order summary. The example server also sends the shop name.

## 0.1.0 — 2026-12-23
First version.

- `KemyPay(publishableKey, options)`: `retrieveSession`, `getCryptoOptions`, `payWithCrypto`, `payWithMobileMoney`,
  `pollSession`, `openCheckout` (KemyPay hosted page of the session only, through React Native `Linking` or your own
  opener). A secret key (`sk_…`) is refused before any call (`SECRET_KEY_IN_APP`).
- React hooks: `KemyPayProvider`, `useKemyPay`, `usePaymentSession` (live status, stops at a final status, cleans up on
  unmount and when the session changes, `refresh()`).
- No native module: `fetch` only. Read calls retried with growing waits on network errors, timeouts, 429 and 5xx;
  payment calls never retried. `User-Agent: KemyPay-SDK/react-native/<version>`.
- Example: a one-product shop (React Native app sources + Node.js server with verified webhooks).
