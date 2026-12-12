import { ScrollView, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Billing } from '../components/Billing';
import { Button, styles } from '../components/ui';
import { useAppColors } from '../lib/theme';

export default function Pricing() {
  const c = useAppColors();
  const { top, bottom } = useSafeAreaInsets();
  const { roomId, reason } = useLocalSearchParams<{ roomId?: string; reason?: string }>();
  const expired = reason === 'limit';
  return (
    <ScrollView
      style={{ backgroundColor: c.canvas }}
      contentContainerStyle={[styles.content, { paddingTop: top + 8, paddingBottom: bottom + 28 }]}
    >
      <View style={[styles.row, { justifyContent: 'space-between' }]}>
        <Button
          title="Back"
          variant="ghost"
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/(tabs)/rooms'))}
        />
        {expired && (
          <Button title="Study solo" variant="ghost" onPress={() => router.replace('/(tabs)/study')} />
        )}
      </View>
      <Text style={[styles.title, { color: c.ink, marginBottom: 18 }]}>Plans & payments</Text>
      <Billing
        full
        expired={expired}
        roomId={roomId}
        onReturn={() => router.replace({ pathname: '/room/[id]', params: { id: roomId } })}
      />
    </ScrollView>
  );
}
