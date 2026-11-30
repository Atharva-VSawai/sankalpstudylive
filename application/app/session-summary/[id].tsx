import React, { useState } from 'react';
import { Alert, ScrollView, Text } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { api } from '../../lib/api';
import { useAppColors } from '../../lib/theme';
import { Button, Card, Field, Loading, styles } from '../../components/ui';

type Session = { durationMin: number; xpEarned: number; note?: string; room?: { name: string } };

function Reflection({ id, initial }: { id: string; initial: string }) {
  const queryClient = useQueryClient();
  const [note, setNote] = useState(initial);
  const [saving, setSaving] = useState(false);
  const save = async () => {
    setSaving(true);
    try {
      await api.patch(`/study/sessions/${id}/note`, { note });
      void queryClient.invalidateQueries();
      Alert.alert('Reflection saved');
    } catch (error) {
      Alert.alert('Could not save reflection', error instanceof Error ? error.message : 'Try again.');
    } finally { setSaving(false); }
  };
  return <Card><Field label="Reflection" value={note} onChangeText={setNote} multiline maxLength={1000} /><Button title="Save reflection" disabled={!note.trim() && !initial} loading={saving} onPress={save} /></Card>;
}

export default function Summary() {
  const c = useAppColors();
  const { id, draft } = useLocalSearchParams<{ id: string; draft?: string }>();
  const query = useQuery({ queryKey: ['summary', id], queryFn: () => api.get<{ session: Session }>(`/study/sessions/${id}/summary`), enabled: !!id });
  if (query.isLoading) return <Loading />;
  const session = query.data?.session;
  return <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={styles.content}>
    <Text style={[styles.title, { color: c.ink }]}>{session ? 'Session complete' : 'Summary unavailable'}</Text>
    {session ? <>
      <Card style={{ marginTop: 24 }}>
        <Text style={[styles.title, { color: c.ink }]}>{session.durationMin} min</Text>
        <Text style={[styles.body, { color: c.muted }]}>{session.xpEarned} XP · {session.room?.name ?? 'Solo focus'}</Text>
      </Card>
      <Reflection id={id} initial={draft ?? session.note ?? ''} />
    </> : <><Text style={{ color: c.muted }}>{query.error?.message ?? 'The session could not be loaded.'}</Text><Button title="Retry" onPress={() => void query.refetch()} /></>}
    <Button title="Back to dashboard" variant="ghost" onPress={() => router.replace('/(tabs)')} />
  </ScrollView>;
}
