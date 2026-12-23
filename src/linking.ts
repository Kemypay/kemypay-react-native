import { KemyPayError } from './errors';

declare const require: undefined | ((id: string) => unknown);

interface LinkingModule {
  Linking?: { openURL?: (url: string) => Promise<unknown> };
}

/**
 * Opens `url` with React Native's `Linking.openURL` (system browser). Loaded lazily, so importing the SDK never needs
 * React Native (tests, server rendering): pass `openURL` in the options to use something else.
 */
export async function defaultOpenURL(url: string): Promise<void> {
  let linking: LinkingModule['Linking'];
  try {
    linking = typeof require === 'function' ? (require('react-native') as LinkingModule).Linking : undefined;
  } catch {
    linking = undefined;
  }
  if (!linking || typeof linking.openURL !== 'function') {
    throw new KemyPayError({
      code: 'INVALID_ARGUMENT',
      message: 'React Native Linking is not available here: pass `openURL` in the options of KemyPay() or openCheckout().',
    });
  }
  await linking.openURL(url);
}
