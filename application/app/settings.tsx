import { useState } from 'react';
import { Alert, Appearance, Pressable, ScrollView, Text, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ArrowLeft, Moon, Sun, Smartphone } from 'lucide-react-native';
import { Billing } from '../components/Billing';
import { Button, Card, Field, styles } from '../components/ui';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth';
import { useAppColors } from '../lib/theme';

export default function Settings() {
  const c = useAppColors();
  const { top, bottom } = useSafeAreaInsets();
  const cache = useQueryClient();
  const { me, refresh } = useAuth();
  const [name, setName] = useState(me?.profile.displayName ?? '');
  const currentGoal =
    cache.getQueryData<{ targetMin: number }>(['goal'])?.targetMin ?? me?.profile.studyHoursGoal ?? 360;
  const [goal, setGoal] = useState(String(currentGoal));
  const [saving, setSaving] = useState(false);
  async function save() {
    const targetMin = Number(goal);
    if (!name.trim()) return Alert.alert('Enter a display name');
    if (targetMin !== currentGoal && (!Number.isInteger(targetMin) || targetMin < 15 || targetMin > 1440))
      return Alert.alert('Enter a daily goal from 15 to 1,440 minutes.');
    setSaving(true);
    try {
      await api.patch('/profile', {
        displayName: name.trim(),
        ...(targetMin !== currentGoal ? { studyHoursGoal: targetMin } : {}),
      });
      await refresh();
      Alert.alert('Saved', 'Your settings are updated.');
    } catch (error) {
      Alert.alert('Could not save', error instanceof Error ? error.message : 'Try again.');
    } finally {
      setSaving(false);
      for (const key of ['profile', 'goal', 'weekly', 'profile-today'])
        void cache.invalidateQueries({ queryKey: [key] });
    }
  }
  return (
    <ScrollView
      keyboardShouldPersistTaps="handled"
      style={{ backgroundColor: c.canvas }}
      contentContainerStyle={[styles.content, { paddingTop: top + 12, paddingBottom: bottom + 24 }]}
    >
      <View style={[styles.row, { gap: 12, marginBottom: 16 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back"
          onPress={() => router.back()}
          style={{ padding: 12, backgroundColor: c.surface, borderRadius: 15 }}
        >
          <ArrowLeft size={21} color={c.ink} />
        </Pressable>
        <Text style={[styles.title, { color: c.ink }]}>Settings</Text>
      </View>
      <Billing />
      <Text style={[styles.section, { color: c.ink }]}>Account & study goal</Text>
      <Card>
        <Field label="Display name" value={name} onChangeText={setName} />
        <Field
          label="Daily goal in minutes (15–1440)"
          value={goal}
          onChangeText={setGoal}
          keyboardType="number-pad"
          maxLength={4}
        />
        {Number(goal) < 15 && (
          <Text style={[styles.body, { marginBottom: 12, color: c.muted }]}>
            Your saved goal is below the current minimum. Choose 15 minutes or more to change it.
          </Text>
        )}
        <Button title="Save changes" loading={saving} onPress={save} />
      </Card>
      <Text style={[styles.section, { color: c.ink }]}>Appearance</Text>
      <Card style={[styles.row, { gap: 6 }]}>
        {(
          [
            ['Light', 'light', Sun],
            ['Dark', 'dark', Moon],
            ['Device', null, Smartphone],
          ] as const
        ).map(([title, scheme, Icon]) => (
          <Pressable
            key={title}
            accessibilityRole="button"
            onPress={() => Appearance.setColorScheme(scheme)}
            style={{
              flex: 1,
              padding: 12,
              gap: 6,
              alignItems: 'center',
              backgroundColor: c.tint,
              borderRadius: 14,
            }}
          >
            <Icon size={19} color={c.accent} />
            <Text style={{ color: c.ink, fontWeight: '600' }}>{title}</Text>
          </Pressable>
        ))}
      </Card>
      <View style={{ gap: 8 }}>
        <Button title="Notifications" variant="secondary" onPress={() => router.push('/notifications')} />
        <Button title="Friends" variant="secondary" onPress={() => router.push('/friends')} />
        <Button
          title="Privacy & community guidelines"
          variant="ghost"
          onPress={() => router.push('/privacy')}
        />
      </View>
    </ScrollView>
  );
}
