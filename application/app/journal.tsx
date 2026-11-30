import React from 'react';
import { ScrollView, Text } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Button, Card, Empty, Loading, styles } from '../components/ui';
import { api } from '../lib/api';
import { useAppColors } from '../lib/theme';

export default function Journal() {
  const c = useAppColors();
  const sessions = useQuery({ queryKey: ['journal-sessions'], queryFn: () => api.get<{ sessions: any[] }>('/study/sessions') });
  if (sessions.isLoading) return <Loading />;
  const items = sessions.data?.sessions ?? [];
  return <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={styles.content}>
    <Button title="← Back" variant="ghost" onPress={() => router.back()} />
    <Text style={[styles.title, { color: c.ink, marginTop: 12 }]}>Study journal</Text>
    <Text style={[styles.subtitle, { color: c.muted, marginTop: 8, marginBottom: 22 }]}>Every session, note, XP reward, and room is loaded from your Sankalp account.</Text>
    {sessions.isError && <Button title="Could not load journal · Retry" onPress={() => void sessions.refetch()} />}
    {items.length ? items.map((s: any) => <Card key={s.id}>
      <Text style={[styles.section, { color: c.ink, marginTop: 0 }]}>{s.room?.name ?? 'Solo focus'}</Text>
      <Text style={[styles.body, { color: c.muted }]}>{s.startedAt ? new Date(s.startedAt).toLocaleString() : 'Session'} · {s.durationMin ?? 0} minutes · +{s.xpEarned ?? 0} XP</Text>
      {s.mode ? <Text style={[styles.body, { color: c.muted, marginTop: 4 }]}>Mode: {s.mode}</Text> : null}
      {s.note ? <Text style={[styles.body, { color: c.ink, fontStyle: 'italic', marginTop: 10 }]}>{s.note}</Text> : <Text style={[styles.body, { color: c.muted, marginTop: 10 }]}>No reflection added.</Text>}
      <Button title="Open session" variant="ghost" onPress={() => router.push({ pathname: '/session-summary/[id]', params: { id: s.id, ...(s.note ? { draft: s.note } : {}) } })} />
    </Card>) : !sessions.isError && <Empty title="No sessions yet" body="Start a focus session and your journal will appear here." />}
  </ScrollView>;
}
