import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StatusBar, Text, View } from 'react-native';
import { KemyPayProvider } from '@kemypay/react-native';
import { merchant, type Checkout, type ShopConfig } from './src/merchant';
import { ShopScreen } from './src/screens/ShopScreen';
import { CheckoutScreen } from './src/screens/CheckoutScreen';
import { styles } from './src/styles';

/**
 * A one-product shop:
 * 1. the app asks YOUR server for its config (publishable key, product, prices);
 * 2. "Buy" asks YOUR server for a payment session (it uses the secret key, the app never sees it);
 * 3. the customer pays in crypto (worldwide) or by mobile money with @kemypay/react-native;
 * 4. the order is confirmed by YOUR server (webhook), never on the app's word.
 */
export default function App(): React.JSX.Element {
  const [config, setConfig] = useState<ShopConfig | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checkout, setCheckout] = useState<Checkout | null>(null);

  useEffect(() => {
    merchant.config().then(setConfig, (e: Error) => setError(e.message));
  }, []);

  if (error) {
    return (
      <View style={styles.centered}>
        <Text style={styles.title}>Cannot reach your server</Text>
        <Text style={styles.muted}>{error}</Text>
        <Text style={styles.muted}>Start example/server and check MERCHANT_SERVER in src/config.ts.</Text>
      </View>
    );
  }
  if (!config) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    // One client for the whole app. The publishable key is public by design: alone, it can only read or pay a
    // session your server created.
    <KemyPayProvider publishableKey={config.publishableKey}>
      <StatusBar barStyle="dark-content" />
      {checkout ? (
        <CheckoutScreen checkout={checkout} onDone={() => setCheckout(null)} />
      ) : (
        <ShopScreen config={config} onCheckout={setCheckout} />
      )}
    </KemyPayProvider>
  );
}
