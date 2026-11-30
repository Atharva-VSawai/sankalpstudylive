import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useReducedMotion } from '../lib/motion';
import { useAppColors } from '../lib/theme';

export function GoalProgress({ percent }: { percent: number }) {
  const c = useAppColors();
  const reduced = useReducedMotion();
  const [value] = useState(() => new Animated.Value(reduced ? percent / 100 : 0));

  useEffect(() => {
    if (reduced) {
      value.setValue(percent / 100);
      return;
    }
    const transition = Animated.timing(value, { toValue: percent / 100, duration: 420, easing: Easing.out(Easing.cubic), useNativeDriver: true, isInteraction: false });
    transition.start();
    return () => transition.stop();
  }, [percent, reduced, value]);

  return <View accessibilityRole="progressbar" accessibilityLabel="Daily study goal" accessibilityValue={{ min: 0, max: 100, now: percent }} style={[progressStyles.track, { backgroundColor: c.line }]}>
    <Animated.View style={[progressStyles.fill, { backgroundColor: c.emerald, transform: [{ scaleX: value }] }]} />
  </View>;
}

const progressStyles = StyleSheet.create({
  track: { height: 8, borderRadius: 4, overflow: 'hidden', marginVertical: 14 },
  fill: { height: '100%', borderRadius: 4, transformOrigin: 'left center' },
});
