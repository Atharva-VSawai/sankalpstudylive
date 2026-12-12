import { useLayoutEffect, useState, type PropsWithChildren, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Easing, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StyleProp, TextInputProps, ViewStyle } from 'react-native';
import { useAppColors } from '../lib/theme';
import { useReducedMotion } from '../lib/motion';

type ButtonProps = {
  title: string;
  onPress: () => void;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'hero';
  icon?: ReactNode;
  loading?: boolean;
  disabled?: boolean;
};

export function Button({ title, onPress, variant = 'primary', icon, loading = false, disabled = false }: ButtonProps) {
  const c = useAppColors();
  const reduced = useReducedMotion();
  const [scale] = useState(() => new Animated.Value(1));
  const palette = {
    primary: [c.accent, c.onAction],
    secondary: [c.tint, c.accentStrong],
    ghost: ['transparent', c.accentStrong],
    danger: [c.danger, c.onDanger],
    hero: [c.heroAccent, c.hero],
  };
  const [backgroundColor, color] = palette[variant];
  const blocked = disabled || loading;

  function pressScale(toValue: number) {
    if (reduced) return;
    Animated.timing(scale, { toValue, duration: 135, easing: Easing.out(Easing.cubic), useNativeDriver: true, isInteraction: false }).start();
  }

  return <Animated.View style={{ transform: [{ scale: reduced || blocked ? 1 : scale }] }}>
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: blocked, busy: loading }}
      disabled={blocked}
      onPress={onPress}
      onPressIn={() => pressScale(0.97)}
      onPressOut={() => pressScale(1)}
      style={({ pressed }: { pressed: boolean }) => [styles.button, { backgroundColor, opacity: pressed || blocked ? 0.78 : 1 }, variant === 'ghost' && styles.ghostButton]}
    >
      {loading ? <ActivityIndicator color={color} size="small" /> : icon}
      <Text style={[styles.buttonText, { color }]}>{loading ? 'Working…' : title}</Text>
    </Pressable>
  </Animated.View>;
}

export function FadeIn({ children, delay = 0 }: PropsWithChildren<{ delay?: number }>) {
  const reduced = useReducedMotion();
  const [value] = useState(() => new Animated.Value(reduced ? 1 : 0));

  useLayoutEffect(() => {
    if (reduced) {
      value.setValue(1);
      return;
    }
    value.setValue(0);
    const entry = Animated.timing(value, { toValue: 1, delay, duration: 400, easing: Easing.out(Easing.cubic), useNativeDriver: true, isInteraction: false });
    entry.start();
    return () => entry.stop();
  }, [delay, reduced, value]);

  return <Animated.View style={{ opacity: value, transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }] }}>{children}</Animated.View>;
}

export function Card({ children, style }: PropsWithChildren<{ style?: StyleProp<ViewStyle> }>) {
  const c = useAppColors();
  return <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.line }, style]}>{children}</View>;
}

export function Field({ label, style, ...props }: TextInputProps & { label?: string }) {
  const c = useAppColors();
  const [focused, setFocused] = useState(false);
  return <View style={styles.fieldWrap}>
    {label ? <Text style={[styles.label, { color: c.muted }]}>{label}</Text> : null}
    <TextInput accessibilityLabel={label} placeholderTextColor={c.muted} {...props} onFocus={event => { setFocused(true); props.onFocus?.(event); }} onBlur={event => { setFocused(false); props.onBlur?.(event); }} selectionColor={c.accent} style={[styles.input, { color: c.ink, borderColor: focused ? c.accent : c.line, backgroundColor: c.surface }, style]} />
  </View>;
}

export function Loading() {
  const c = useAppColors();
  return <View style={[styles.center, { backgroundColor: c.canvas }]}><ActivityIndicator color={c.accent} size="large" accessibilityLabel="Loading" /></View>;
}

export function Empty({ title, body }: { title: string; body: string }) {
  const c = useAppColors();
  return <View style={[styles.empty, { borderColor: c.line }]}><Text style={[styles.emptyTitle, { color: c.ink }]}>{title}</Text><Text style={[styles.body, { color: c.muted, textAlign: 'center' }]}>{body}</Text></View>;
}

export const styles = StyleSheet.create({
  screen: { flex: 1 },
  content: { paddingHorizontal: 20, paddingTop: 44, paddingBottom: 48 },
  title: { fontSize: 32, fontWeight: '800', letterSpacing: -1.15 },
  subtitle: { fontSize: 15, lineHeight: 23 },
  section: { marginTop: 24, marginBottom: 12, fontSize: 19, fontWeight: '800', letterSpacing: -0.35 },
  card: { borderRadius: 22, borderCurve: 'continuous', borderWidth: 1, padding: 16, marginBottom: 12 },
  button: { minHeight: 48, borderRadius: 15, borderCurve: 'continuous', paddingHorizontal: 16, paddingVertical: 11, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8 },
  ghostButton: { paddingHorizontal: 8 },
  buttonText: { fontWeight: '700', fontSize: 15, flexShrink: 1, textAlign: 'center' },
  label: { fontSize: 13, fontWeight: '700', marginBottom: 7 },
  input: { borderWidth: 1, borderRadius: 14, borderCurve: 'continuous', minHeight: 52, paddingHorizontal: 15, fontSize: 16 },
  fieldWrap: { marginBottom: 14 },
  body: { fontSize: 14, lineHeight: 21 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  empty: { padding: 22, alignItems: 'center', borderWidth: 1, borderStyle: 'dashed', borderRadius: 18, borderCurve: 'continuous' },
  emptyTitle: { fontSize: 16, fontWeight: '800', marginBottom: 5 },
  chip: { borderRadius: 99, paddingHorizontal: 12, paddingVertical: 7 },
  row: { flexDirection: 'row', alignItems: 'center' },
});
