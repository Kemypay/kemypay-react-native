import React from 'react';
import { ActivityIndicator, Pressable, Text } from 'react-native';
import { styles } from '../styles';

export function Button(props: { title: string; onPress: () => void; disabled?: boolean; busy?: boolean }): React.JSX.Element {
  const disabled = props.disabled || props.busy;
  return (
    <Pressable
      accessibilityRole="button"
      onPress={props.onPress}
      disabled={disabled}
      style={[styles.button, disabled ? styles.buttonDisabled : null]}
    >
      {props.busy ? <ActivityIndicator color="#fff" /> : <Text style={styles.buttonText}>{props.title}</Text>}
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
      <Text style={styles.chipText}>{props.label}</Text>
    </Pressable>
  );
}
