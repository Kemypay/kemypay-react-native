import React, { useMemo } from 'react';
import { View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import { colors } from '../styles';

/**
 * `payment.qr` is an SVG data URI (`data:image/svg+xml;base64,…`). React Native's `<Image>` does not draw SVG, so the
 * example uses `SvgXml` from react-native-svg. Any SVG component works, or draw your own QR code from `pay_uri` /
 * `address`.
 */
export function QrCode({ dataUri, size = 152 }: { dataUri: string; size?: number }): React.JSX.Element | null {
  const xml = useMemo(() => svgFromDataUri(dataUri), [dataUri]);
  if (!xml) return null;
  return (
    <View
      style={{ padding: 12, borderRadius: 18, backgroundColor: '#fff', borderWidth: 1, borderColor: colors.border, alignSelf: 'center' }}
      accessibilityLabel="QR code of the payment address"
    >
      <SvgXml xml={xml} width={size} height={size} />
    </View>
  );
}

function svgFromDataUri(uri: string): string | null {
  const comma = uri.indexOf(',');
  if (!uri.startsWith('data:image/svg+xml') || comma < 0) return null;
  const meta = uri.slice(0, comma);
  const data = uri.slice(comma + 1);
  try {
    // atob is a global of React Native (Hermes) and of browsers.
    const atob = (globalThis as unknown as { atob: (s: string) => string }).atob;
    return meta.endsWith(';base64') ? atob(data) : decodeURIComponent(data);
  } catch {
    return null;
  }
}
