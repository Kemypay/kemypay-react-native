import React, { useEffect, useState } from 'react';
import { ActivityIndicator, AppState, Pressable, ScrollView, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useKemyPay, usePaymentSession, type PaymentMethod, type PaymentSession } from '@kemypay/react-native';
import { merchant, type Checkout, type OrderStatus } from '../merchant';
import { Brand, Button, Pill, Segmented } from '../components/Button';
import { CryptoPanel } from '../components/CryptoPanel';
import { MobileMoneyPanel } from '../components/MobileMoneyPanel';
import { colors, formatAmount, styles } from '../styles';

const METHOD_LABELS: Record<PaymentMethod, string> = { crypto: 'Crypto', mobile_money: 'Mobile money' };

export function CheckoutScreen({ checkout, onDone }: { checkout: Checkout; onDone: () => void }): React.JSX.Element {
  const kemypay = useKemyPay();
  // Live status of the session: read every few seconds, stops by itself when paid, expired or cancelled,
  // and when this screen goes away.
  const { session, status, error, isPaid, refresh } = usePaymentSession(checkout.client_secret);
  const [method, setMethod] = useState<PaymentMethod | null>(null);
  const [openError, setOpenError] = useState<string | null>(null);

  // Crypto first (worldwide), then mobile money: only the methods your server allowed for this session.
  const methods = session ? (['crypto', 'mobile_money'] as const).filter((m) => session.methods.includes(m)) : [];
  const selected = method ?? methods[0] ?? null;

  // Back from the wallet app or the browser: read the session at once instead of waiting for the next tick.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => state === 'active' && refresh());
    return () => sub.remove();
  }, [refresh]);

  if (status === 'loading' || !session) {
    if (status === 'error' && error) return <ErrorView message={error.message} onRetry={refresh} onBack={onDone} />;
    return (
      <View style={styles.centered}>
        <ActivityIndicator />
      </View>
    );
  }

  if (status === 'final') {
    return isPaid ? (
      <PaidView order={checkout.order} session={session} onDone={onDone} />
    ) : (
      <ClosedView status={session.status} onDone={onDone} />
    );
  }

  const openHostedPage = async (): Promise<void> => {
    setOpenError(null);
    try {
      // Opens only the KemyPay hosted page of this session (checked by the SDK), in the system browser.
      await kemypay.openCheckout({ url: checkout.url });
    } catch (e) {
      setOpenError((e as Error).message);
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.screen} keyboardShouldPersistTaps="handled">
      <View style={styles.between}>
        <Brand name={session.merchant.name} />
        {session.mode === 'test' ? <Pill label="Test mode" tone="warning" /> : null}
      </View>

      <View style={[styles.card, { gap: 4 }]}>
        <Text style={styles.label}>Total</Text>
        <Text style={styles.price}>
          {formatAmount(session.amount, session.currency)} <Text style={styles.priceUnit}>{session.currency}</Text>
        </Text>
        {session.description ? <Text style={styles.muted}>{session.description}</Text> : null}
      </View>
      {status === 'error' && error ? <Text style={styles.error}>{error.message}</Text> : null}

      {methods.length > 1 && selected ? (
        <Segmented options={methods.map((m) => ({ value: m, label: METHOD_LABELS[m] }))} value={selected} onChange={setMethod} />
      ) : null}

      {selected === 'crypto' ? <CryptoPanel clientSecret={checkout.client_secret} session={session} /> : null}
      {selected === 'mobile_money' ? <MobileMoneyPanel clientSecret={checkout.client_secret} session={session} /> : null}

      <Pressable onPress={openHostedPage} accessibilityRole="link">
        <Text style={styles.link}>Or pay on the KemyPay page</Text>
      </Pressable>
      {openError ? <Text style={styles.error}>{openError}</Text> : null}
      <Pressable onPress={onDone} accessibilityRole="button">
        <Text style={[styles.link, { color: colors.muted, paddingTop: 0 }]}>Cancel</Text>
      </Pressable>
    </ScrollView>
  );
}

/** The session is paid: your server confirms the order (webhook, or the API with the secret key). */
function PaidView({ order, session, onDone }: { order: string; session: PaymentSession; onDone: () => void }): React.JSX.Element {
  const [state, setState] = useState<OrderStatus | null>(null);
  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const check = async (attempt: number): Promise<void> => {
      try {
        const next = await merchant.order(order);
        if (!active) return;
        setState(next);
        if (next.status === 'pending' && attempt < 10) timer = setTimeout(() => check(attempt + 1), 2000);
      } catch {
        if (active && attempt < 10) timer = setTimeout(() => check(attempt + 1), 2000);
      }
    };
    check(0);
    return () => {
      active = false;
      if (timer) clearTimeout(timer);
    };
  }, [order]);

  const confirmed = state?.status === 'paid';
  const crypto = session.payment.crypto;
  const paidWith =
    session.payment.method === 'crypto' && crypto?.currency
      ? `${crypto.currency}${crypto.network ? ` · ${crypto.network}` : ''}`
      : session.payment.method
        ? METHOD_LABELS[session.payment.method]
        : '—';

  return (
    <ScrollView contentContainerStyle={[styles.screen, { justifyContent: 'center' }]}>
      <View style={{ alignItems: 'center', gap: 12 }}>
        <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: colors.successSoft, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 52, height: 52, borderRadius: 26, backgroundColor: colors.success, alignItems: 'center', justifyContent: 'center' }}>
            <Svg width={28} height={28} viewBox="0 0 24 24">
              <Path d="M5 12.5l4.2 4.2L19 7" stroke="#fff" strokeWidth={2.6} fill="none" strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
          </View>
        </View>
        <Text style={styles.title}>Thank you!</Text>
        <Text style={[styles.muted, { textAlign: 'center' }]}>
          {confirmed ? 'Your order is paid and on its way.' : 'Payment received. Confirming your order…'}
        </Text>
      </View>

      <View style={[styles.card, { gap: 14 }]}>
        <SummaryRow label="Amount" value={`${formatAmount(session.amount, session.currency)} ${session.currency}`} />
        <SummaryRow label="Paid with" value={paidWith} />
        <SummaryRow label="Order" value={order} />
        <View style={styles.between}>
          <Text style={styles.muted}>Status</Text>
          {confirmed ? <Pill label="Confirmed by the shop" tone="success" /> : <ActivityIndicator />}
        </View>
      </View>

      <Button title="Back to the shop" onPress={onDone} />
    </ScrollView>
  );
}

function SummaryRow({ label, value }: { label: string; value: string }): React.JSX.Element {
  return (
    <View style={styles.between}>
      <Text style={styles.muted}>{label}</Text>
      <Text style={[styles.subtitle, { flexShrink: 1, textAlign: 'right' }]} numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function ClosedView({ status, onDone }: { status: string; onDone: () => void }): React.JSX.Element {
  return (
    <View style={styles.centered}>
      <Text style={styles.title}>{status === 'expired' ? 'This payment has expired' : 'This payment was cancelled'}</Text>
      <Text style={[styles.muted, { textAlign: 'center' }]}>Nothing was charged. You can start again.</Text>
      <Button title="Back to the shop" onPress={onDone} />
    </View>
  );
}

function ErrorView(props: { message: string; onRetry: () => void; onBack: () => void }): React.JSX.Element {
  return (
    <View style={styles.centered}>
      <Text style={styles.title}>Something went wrong</Text>
      <Text style={[styles.muted, { textAlign: 'center' }]}>{props.message}</Text>
      <Button title="Try again" onPress={props.onRetry} />
      <Pressable onPress={props.onBack}>
        <Text style={styles.link}>Back to the shop</Text>
      </Pressable>
    </View>
  );
}
