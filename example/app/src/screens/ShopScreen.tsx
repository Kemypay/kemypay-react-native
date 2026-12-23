import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { merchant, type Checkout, type ShopConfig } from '../merchant';
import { Button, Chip } from '../components/Button';
import { styles } from '../styles';

export function ShopScreen({ config, onCheckout }: { config: ShopConfig; onCheckout: (c: Checkout) => void }): React.JSX.Element {
  const currencies = Object.keys(config.prices); // USD first: crypto works worldwide
  const [currency, setCurrency] = useState(currencies[0] ?? 'USD');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const buy = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      // Your server creates the session with the secret key and returns only the client_secret (and the hosted url).
      onCheckout(await merchant.checkout(currency));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.screen}>
      <Text style={styles.title}>{config.product.name}</Text>
      <Text style={styles.text}>{config.product.description}</Text>
      <Text style={styles.price}>
        {config.prices[currency]} {currency}
      </Text>

      <View style={styles.row}>
        {currencies.map((c) => (
          <Chip key={c} label={c} active={c === currency} onPress={() => setCurrency(c)} />
        ))}
      </View>
      <Text style={styles.muted}>Pay in crypto from anywhere (USDT, USDC, BTC, ETH…) or by mobile money.</Text>

      <Button title="Buy now" onPress={buy} busy={busy} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </ScrollView>
  );
}
