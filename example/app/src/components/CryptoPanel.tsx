import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, Share, Text, View } from 'react-native';
import { KemyPayError, useKemyPay, type CryptoOptions, type CryptoPayment, type PaymentSession } from '@kemypay/react-native';
import { Button, Chip } from './Button';
import { styles, trimZeros } from '../styles';

/** What the customer sees while the network confirms the transfer (session.payment.crypto.status). */
const CRYPTO_STEPS: Record<string, string> = {
  created: 'Waiting for your transfer…',
  seen: 'Transfer seen on the network. Confirming…',
  accepted: 'Transfer accepted. Almost done…',
  wrong_amount_waiting: 'Less than the amount arrived: send the rest to the same address.',
  paid: 'Paid. Finishing…',
  paid_over: 'Paid. Finishing…',
  under_review: 'Your payment is being checked.',
};

export function CryptoPanel({ clientSecret, session }: { clientSecret: string; session: PaymentSession }): React.JSX.Element {
  const kemypay = useKemyPay();
  const [options, setOptions] = useState<CryptoOptions | null>(null);
  const [payment, setPayment] = useState<CryptoPayment | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    kemypay
      .getCryptoOptions(clientSecret, { signal: controller.signal })
      .then((result) => {
        setOptions(result);
        setPayment(result.payment); // a payment already opened (app restarted): show it again
      })
      .catch((e: unknown) => {
        if (e instanceof KemyPayError && e.code === 'ABORTED') return;
        setError(explain(e));
      });
    return () => controller.abort();
  }, [kemypay, clientSecret]);

  const choose = async (currency: string, network: string): Promise<void> => {
    setBusy(`${currency}:${network}`);
    setError(null);
    try {
      // Same choice = same payment. The customer can switch crypto until money arrives.
      setPayment(await kemypay.payWithCrypto(clientSecret, { currency, network }));
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(null);
    }
  };

  if (!options && !error) return <ActivityIndicator />;

  const live = session.payment.crypto;
  const moneyArrived = live && live.status !== 'created';

  return (
    <View style={styles.card}>
      {options ? <Text style={styles.muted}>About {options.amount_usd} USD</Text> : null}

      {!moneyArrived && options ? (
        <View style={{ gap: 12 }}>
          {options.networks.map((net) => (
            <View key={net.network} style={{ gap: 6 }}>
              <Text style={styles.subtitle}>{net.name}</Text>
              <View style={styles.row}>
                {net.cryptos.map((c) => (
                  <Chip
                    key={c.currency}
                    label={busy === `${c.currency}:${net.network}` ? '…' : c.currency}
                    active={payment?.currency === c.currency && payment?.network === net.network}
                    onPress={() => choose(c.currency, net.network)}
                  />
                ))}
              </View>
            </View>
          ))}
        </View>
      ) : null}

      {payment ? <PaymentDetails payment={payment} /> : null}
      {live ? <Text style={styles.text}>{CRYPTO_STEPS[live.status] ?? `Status: ${live.status}`}</Text> : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

function PaymentDetails({ payment }: { payment: CryptoPayment }): React.JSX.Element {
  const share = (): void => {
    Share.share({ message: payment.memo ? `${payment.address}\nMemo: ${payment.memo}` : payment.address }).catch(() => undefined);
  };
  return (
    <View style={{ gap: 10 }}>
      <Text style={styles.text}>Send exactly</Text>
      <Text selectable style={styles.price}>
        {trimZeros(payment.amount)} {payment.currency}
      </Text>
      <Text style={styles.muted}>
        on {payment.network}, network fee of {trimZeros(payment.network_fee)} {payment.currency} included
      </Text>

      <Text style={styles.text}>To this address</Text>
      <Text selectable style={styles.mono}>
        {payment.address}
      </Text>

      {payment.memo ? (
        // REQUIRED when present: a transfer without the memo cannot be matched to the payment.
        <View style={styles.memo}>
          <Text style={styles.subtitle}>Memo (required)</Text>
          <Text selectable style={styles.mono}>
            {payment.memo}
          </Text>
        </View>
      ) : null}

      {payment.pay_uri ? <Button title="Open in my wallet" onPress={() => Linking.openURL(payment.pay_uri as string)} /> : null}
      <Pressable onPress={share} accessibilityRole="button">
        <Text style={styles.link}>Share the address</Text>
      </Pressable>
      <Text style={styles.muted}>Pay before {new Date(payment.expires_at).toLocaleTimeString()}.</Text>
    </View>
  );
}

/** Turns an error into a message for the customer. Branch on `code`, never on `message`. */
function explain(e: unknown): string {
  if (!(e instanceof KemyPayError)) return 'Something went wrong. Please try again.';
  switch (e.code) {
    case 'PAYMENT_SESSION_CLOSED':
      if (e.details?.reason === 'money_received') return 'Money has already arrived: the crypto can no longer change.';
      if (e.details?.reason === 'unknown_crypto') return 'This crypto is not available. Choose another one.';
      if (e.details?.reason === 'above_limit') return 'This amount is above the limit of this crypto. Choose another one.';
      return 'This payment can no longer be paid.';
    case 'CRYPTO_NOT_ENABLED':
      return 'Crypto is not available for this shop yet. Please pay by mobile money.';
    case 'NETWORK_ERROR':
    case 'TIMEOUT':
      return 'No connection. Check your network and try again.';
    default:
      return e.message;
  }
}
