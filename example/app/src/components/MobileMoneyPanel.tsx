import React, { useState } from 'react';
import { ActivityIndicator, Text, TextInput, View } from 'react-native';
import { KemyPayError, useKemyPay, type PaymentSession } from '@kemypay/react-native';
import { Button, Chip } from './Button';
import { colors, formatAmount, styles } from '../styles';

export function MobileMoneyPanel({ clientSecret, session }: { clientSecret: string; session: PaymentSession }): React.JSX.Element {
  const kemypay = useKemyPay();
  const countries = session.mobile_money?.countries ?? [];
  const [countryCode, setCountryCode] = useState(countries[0]?.code ?? '');
  const country = countries.find((c) => c.code === countryCode) ?? countries[0];
  const [operatorCode, setOperatorCode] = useState('');
  const operator = country?.operators.find((o) => o.code === operatorCode) ?? country?.operators[0];
  const [phone, setPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!country || !operator) {
    return (
      <View style={styles.card}>
        <Text style={styles.muted}>Mobile money is not offered for this payment. Please pay in crypto.</Text>
      </View>
    );
  }

  const { payment } = session;
  const waiting = payment.method === 'mobile_money' && payment.status === 'pending';

  const pay = async (): Promise<void> => {
    setBusy(true);
    setError(null);
    try {
      // Sends the request to the customer's phone. The amount always comes from the session (set by your server).
      // Never retried automatically: one tap = one request on the phone.
      await kemypay.payWithMobileMoney(clientSecret, { country: country.code, operator: operator.code, phone });
    } catch (e) {
      setError(explain(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={[styles.card, { gap: 14 }]}>
      <View style={{ gap: 8 }}>
        <Text style={styles.label}>Country</Text>
        <View style={styles.row}>
          {countries.map((c) => (
            <Chip key={c.code} label={c.name} active={c.code === country.code} onPress={() => setCountryCode(c.code)} />
          ))}
        </View>
      </View>
      <View style={{ gap: 8 }}>
        <Text style={styles.label}>Operator</Text>
        <View style={styles.row}>
          {country.operators.map((o) => (
            <Chip key={o.code} label={o.name} active={o.code === operator.code} onPress={() => setOperatorCode(o.code)} />
          ))}
        </View>
      </View>
      {operator.total ? (
        <Text style={styles.muted}>
          You pay {operator.total} {session.currency} with {operator.name}
        </Text>
      ) : null}

      <View style={{ gap: 8 }}>
        <Text style={styles.label}>Mobile money number</Text>
        <View style={[styles.field, waiting ? { backgroundColor: colors.soft } : null]}>
          <Text style={styles.fieldPrefix}>+{country.dial_code}</Text>
          <TextInput
            style={styles.input}
            value={phone}
            onChangeText={setPhone}
            placeholder="Phone number"
            placeholderTextColor={colors.faint}
            keyboardType="phone-pad"
            textContentType="telephoneNumber"
            autoComplete="tel"
            editable={!waiting}
          />
        </View>
      </View>

      {waiting ? (
        <View style={[styles.notice, { flexDirection: 'row', gap: 12, alignItems: 'center' }]}>
          <ActivityIndicator color={colors.accent} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={styles.subtitle}>Approve the payment on your phone</Text>
            <Text style={styles.muted}>Enter your PIN in the message from {operator.name}. This screen updates by itself.</Text>
          </View>
        </View>
      ) : (
        <Button
          title={payment.status === 'failed' ? 'Try again' : `Pay ${formatAmount(session.amount, session.currency)} ${session.currency}`}
          onPress={pay}
          busy={busy}
          disabled={phone.trim() === ''}
        />
      )}

      {payment.method === 'mobile_money' && payment.status === 'failed' && payment.failure_reason ? (
        <Text style={styles.error}>{payment.failure_reason}</Text>
      ) : null}
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {waiting ? null : (
        <Text style={[styles.muted, { textAlign: 'center', fontSize: 13 }]}>You confirm the payment on your phone with your PIN.</Text>
      )}
    </View>
  );
}

/** Turns an error into a message for the customer. Branch on `code`, never on `message`. */
function explain(e: unknown): string {
  if (!(e instanceof KemyPayError)) return 'Something went wrong. Please try again.';
  if (e.code === 'VALIDATION_ERROR') {
    if (e.details?.status === 'in_progress') return 'A payment is already waiting for approval on a phone.';
    const fields = Object.values(e.fieldErrors);
    return fields.length > 0 ? fields.join('\n') : e.message;
  }
  if (e.code === 'PAYMENT_SESSION_CLOSED') return 'This payment can no longer be paid.';
  if (e.code === 'NETWORK_ERROR' || e.code === 'TIMEOUT') {
    // The request may have reached the phone: do not send it again blindly, the screen shows the status.
    return 'No connection. If you received a message on your phone, approve it; otherwise try again.';
  }
  return e.message;
}
