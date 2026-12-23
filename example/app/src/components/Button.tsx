import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { colors, styles } from '../styles';

export function Button(props: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  busy?: boolean;
  variant?: 'primary' | 'secondary';
}): React.JSX.Element {
  const disabled = props.disabled || props.busy;
  const secondary = props.variant === 'secondary';
  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.button,
        secondary ? styles.buttonSecondary : null,
        disabled ? styles.buttonDisabled : null,
        pressed ? { opacity: 0.85 } : null,
      ]}
    >
      {props.busy ? (
        <ActivityIndicator color={secondary ? colors.text : '#fff'} />
      ) : (
        <Text style={[styles.buttonText, secondary ? styles.buttonTextSecondary : null]}>{props.title}</Text>
      )}
    </Pressable>
  );
}

export function Chip(props: { label: string; active: boolean; onPress: () => void }): React.JSX.Element {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: props.active }}
      onPress={props.onPress}
      style={[styles.chip, props.active ? styles.chipActive : null]}
    >
      <Text style={[styles.chipText, props.active ? styles.chipTextActive : null]}>{props.label}</Text>
    </Pressable>
  );
}

/** Two or more exclusive choices, iOS style. */
export function Segmented<T extends string>(props: {
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}): React.JSX.Element {
  return (
    <View style={styles.segmented} accessibilityRole="tablist">
      {props.options.map((o) => {
        const active = o.value === props.value;
        return (
          <Pressable
            key={o.value}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => props.onChange(o.value)}
            style={[styles.segment, active ? styles.segmentActive : null]}
          >
            <Text style={[styles.segmentText, active ? styles.segmentTextActive : null]}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Small rounded label, for example "Test mode". */
export function Pill(props: { label: string; tone?: 'warning' | 'success' | 'neutral' }): React.JSX.Element {
  const tone = props.tone ?? 'neutral';
  const palette = {
    warning: { bg: colors.warningSoft, fg: colors.warning },
    success: { bg: colors.successSoft, fg: '#027a48' },
    neutral: { bg: colors.soft, fg: colors.muted },
  }[tone];
  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      <Text style={[styles.pillText, { color: palette.fg }]}>{props.label}</Text>
    </View>
  );
}

/** The shop's name and logo, at the top of each screen. */
export function Brand({ name }: { name: string }): React.JSX.Element {
  return (
    <View style={styles.brand}>
      <View style={styles.logo}>
        <Text style={styles.logoText}>{name.slice(0, 1).toUpperCase()}</Text>
      </View>
      <Text style={styles.brandName}>{name}</Text>
    </View>
  );
}
