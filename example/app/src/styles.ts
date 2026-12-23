import { Platform, StyleSheet } from 'react-native';

/** A neutral, light theme for the demo shop. Replace it with your own design system. */
export const colors = {
  text: '#0b1220',
  muted: '#667085',
  faint: '#98a2b3',
  border: '#e4e7ec',
  background: '#f5f6f8',
  surface: '#ffffff',
  soft: '#f2f4f7',
  primary: '#0b1220',
  accent: '#4f46e5',
  accentSoft: '#eef2ff',
  success: '#12b76a',
  successSoft: '#ecfdf3',
  danger: '#d92d20',
  dangerSoft: '#fef3f2',
  warning: '#b54708',
  warningSoft: '#fffaeb',
};

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, monospace' });

export const styles = StyleSheet.create({
  // Layout
  screen: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 56, paddingBottom: 32, backgroundColor: colors.background, gap: 16 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 10, backgroundColor: colors.background },
  card: { backgroundColor: colors.surface, borderRadius: 20, padding: 18, gap: 12, borderWidth: 1, borderColor: colors.border },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  between: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  divider: { height: 1, backgroundColor: colors.border },

  // Text
  title: { fontSize: 26, fontWeight: '700', color: colors.text, letterSpacing: -0.4 },
  subtitle: { fontSize: 16, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, color: colors.text, lineHeight: 21 },
  muted: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  label: { fontSize: 12, fontWeight: '600', color: colors.muted, letterSpacing: 0.8, textTransform: 'uppercase' },
  price: { fontSize: 34, fontWeight: '700', color: colors.text, letterSpacing: -0.8 },
  priceUnit: { fontSize: 20, fontWeight: '600', color: colors.muted },
  mono: { fontFamily: mono, fontSize: 13, color: colors.text, lineHeight: 19 },
  error: { color: colors.danger, fontSize: 14, lineHeight: 20 },
  link: { color: colors.accent, fontSize: 15, fontWeight: '600', textAlign: 'center', paddingVertical: 10 },

  // Brand header of the shop
  brand: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  logo: { width: 36, height: 36, borderRadius: 10, backgroundColor: colors.accent, alignItems: 'center', justifyContent: 'center' },
  logoText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  brandName: { fontSize: 17, fontWeight: '700', color: colors.text },

  // Pills and chips
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 10 },
  pillText: { fontSize: 12, fontWeight: '600' },
  chip: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 12, paddingVertical: 9, paddingHorizontal: 14 },
  chipActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { fontSize: 14, fontWeight: '600', color: colors.text },
  chipTextActive: { color: colors.accent },

  // Segmented control
  segmented: { flexDirection: 'row', backgroundColor: '#eaecf0', borderRadius: 14, padding: 4 },
  segment: { flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: 10 },
  segmentActive: {
    backgroundColor: colors.surface,
    shadowColor: '#101828',
    shadowOpacity: 0.08,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  segmentText: { fontSize: 15, fontWeight: '600', color: colors.muted },
  segmentTextActive: { color: colors.text },

  // Buttons and fields
  button: { backgroundColor: colors.primary, borderRadius: 14, paddingVertical: 16, alignItems: 'center' },
  buttonSecondary: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  buttonDisabled: { opacity: 0.45 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  buttonTextSecondary: { color: colors.text },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 14,
    backgroundColor: colors.surface,
    paddingHorizontal: 14,
  },
  fieldPrefix: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.muted,
    paddingRight: 10,
    marginRight: 10,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  input: { flex: 1, paddingVertical: 14, fontSize: 16, color: colors.text },
  copyBox: { backgroundColor: colors.soft, borderRadius: 12, paddingVertical: 12, paddingHorizontal: 14 },

  // Notices
  notice: { backgroundColor: colors.accentSoft, borderRadius: 14, padding: 14, gap: 4 },
  memo: { backgroundColor: colors.warningSoft, borderRadius: 14, padding: 14, gap: 4, borderWidth: 1, borderColor: '#fedf89' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.accentSoft, borderRadius: 12, padding: 12 },
  statusDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
});

/** "1.000000" → "1", "9.100000" → "9.1": for display only. Amounts stay strings, never floats. */
export function trimZeros(amount: string): string {
  return amount.includes('.') ? amount.replace(/0+$/, '').replace(/\.$/, '') : amount;
}

/**
 * "9.00" USD → "9.00", "5000.00" XAF → "5000": the decimals usual for the currency, for display only. Works on the
 * string, never through a float.
 */
export function formatAmount(amount: string, currency: string): string {
  let digits = 2;
  try {
    digits = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2;
  } catch {
    // unknown currency code: keep 2 decimals
  }
  const [whole, fraction = ''] = amount.split('.');
  return digits === 0 ? whole : `${whole}.${fraction.padEnd(digits, '0').slice(0, digits)}`;
}
