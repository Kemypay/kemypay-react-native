# Changelog

All notable changes to `@kemypay/react-native` are documented here. This project follows
[Semantic Versioning](https://semver.org).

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
