import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { merchant, type Checkout, type ShopConfig } from '../merchant';
import { Brand, Button, Segmented } from '../components/Button';
import { ProductArt } from '../components/ProductArt';
import { colors, styles } from '../styles';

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
      <Brand name={config.shopName} />
      <ProductArt />

      <View style={{ gap: 6 }}>
        <Text style={styles.title}>{config.product.name}</Text>
        <Text style={styles.muted}>{config.product.description}</Text>
      </View>

      <View style={styles.between}>
        <Text style={styles.price}>
          {config.prices[currency]} <Text style={styles.priceUnit}>{currency}</Text>
        </Text>
        {currencies.length > 1 ? (
          <View style={{ width: 150 }}>
            <Segmented options={currencies.map((c) => ({ value: c, label: c }))} value={currency} onChange={setCurrency} />
          </View>
        ) : null}
      </View>

      <View style={[styles.card, { gap: 14 }]}>
        <Text style={styles.label}>Ways to pay</Text>
        <WayToPay title="Crypto, from anywhere" detail="USDT, USDC, BTC, ETH… from any wallet or exchange." />
        <View style={styles.divider} />
        <WayToPay title="Mobile money" detail="Approve on your phone, where mobile money is available." />
      </View>

      <Button title="Buy now" onPress={buy} busy={busy} />
      {error ? <Text style={styles.error}>{error}</Text> : null}
      <Text style={[styles.muted, { textAlign: 'center', fontSize: 12 }]}>Payments secured by KemyPay</Text>
    </ScrollView>
  );
}

function WayToPay({ title, detail }: { title: string; detail: string }): React.JSX.Element {
  return (
    <View style={{ flexDirection: 'row', gap: 12, alignItems: 'flex-start' }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.success, marginTop: 7 }} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={styles.subtitle}>{title}</Text>
        <Text style={styles.muted}>{detail}</Text>
      </View>
    </View>
  );
}
