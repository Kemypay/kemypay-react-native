import React from 'react';
import { View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '../styles';

/** Picture of the demo product (a T-shirt), drawn in SVG so the example ships no image file. */
export function ProductArt(): React.JSX.Element {
  return (
    <View style={{ height: 220, borderRadius: 24, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={150} height={150} viewBox="0 0 24 24">
        <Path
          d="M8.2 3.2 4 5.1c-.6.3-.9.9-.7 1.5l1 3c.2.6.8.9 1.4.7l1.3-.4V19c0 .8.7 1.5 1.5 1.5h7c.8 0 1.5-.7 1.5-1.5V9.9l1.3.4c.6.2 1.2-.1 1.4-.7l1-3c.2-.6-.1-1.2-.7-1.5l-4.2-1.9c-.3-.1-.6 0-.8.3C14.7 4.6 13.4 5.3 12 5.3s-2.7-.7-3-1.8c-.2-.3-.5-.4-.8-.3Z"
          fill={colors.accent}
        />
        <Path d="M9.6 3.4c.5 1 1.4 1.6 2.4 1.6s1.9-.6 2.4-1.6" stroke="#c7d2fe" strokeWidth={0.6} fill="none" strokeLinecap="round" />
      </Svg>
    </View>
  );
}
