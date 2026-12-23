import { StyleSheet } from 'react-native';

export const colors = {
  text: '#0f172a',
  muted: '#64748b',
  border: '#e2e8f0',
  primary: '#1d4ed8',
  success: '#15803d',
  danger: '#b91c1c',
  warning: '#b45309',
  background: '#ffffff',
  soft: '#f1f5f9',
};

export const styles = StyleSheet.create({
  screen: { flexGrow: 1, padding: 24, paddingTop: 64, backgroundColor: colors.background, gap: 16 },
  centered: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 8, backgroundColor: colors.background },
  title: { fontSize: 24, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 17, fontWeight: '600', color: colors.text },
  text: { fontSize: 15, color: colors.text },
  muted: { fontSize: 14, color: colors.muted, textAlign: 'center' },
  price: { fontSize: 32, fontWeight: '700', color: colors.text },
  card: { borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 16, gap: 10 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 14 },
  chipActive: { borderColor: colors.primary, backgroundColor: '#eff6ff' },
  chipText: { fontSize: 14, color: colors.text },
  button: { backgroundColor: colors.primary, borderRadius: 10, paddingVertical: 14, alignItems: 'center' },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  link: { color: colors.primary, fontSize: 15, textAlign: 'center', paddingVertical: 8 },
  input: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 12, fontSize: 16, flex: 1, color: colors.text },
  mono: { fontFamily: 'Courier', fontSize: 15, color: colors.text },
  error: { color: colors.danger, fontSize: 14 },
  notice: { backgroundColor: colors.soft, borderRadius: 10, padding: 12, gap: 4 },
  memo: { backgroundColor: '#fef3c7', borderRadius: 10, padding: 12, gap: 4 },
});

/** "1.000000" → "1", "9.100000" → "9.1": for display only. Amounts stay strings, never floats. */
export function trimZeros(amount: string): string {
  return amount.includes('.') ? amount.replace(/0+$/, '').replace(/\.$/, '') : amount;
}
