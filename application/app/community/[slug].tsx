import { Alert, ScrollView, Text } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Card, Empty, Loading, styles } from '../../components/ui';
import { api } from '../../lib/api';
import { useAppColors } from '../../lib/theme';
import type { Community, Room } from '../../lib/types';

type Detail = { community: Community; rooms: Room[]; membership: { role: string } | null };
type Scheduled = { id: string; roomId: string; startsAt: string; title: string; status: string; isJoining: boolean; planningParticipantCount: number; liveParticipantCount: number };

export default function CommunityDetail() {
  const { slug } = useLocalSearchParams<{ slug: string }>();
  const c = useAppColors();
  const cache = useQueryClient();
  const detail = useQuery({ queryKey: ['community', slug], queryFn: () => api.get<Detail>(`/communities/${slug}`), enabled: !!slug });
  const schedule = useQuery({ queryKey: ['schedule', slug], queryFn: () => api.get<{ sessions: Scheduled[] }>('/scheduled-sessions', { communitySlug: slug }), enabled: !!slug });
  const mutation = useMutation({
    mutationFn: ({ path, remove }: { path: string; remove?: boolean }) => remove ? api.del(path) : api.post(path),
    onSuccess: () => void cache.invalidateQueries(),
    onError: (error) => Alert.alert('Could not save your change', error.message),
  });

  if (detail.isLoading) return <Loading />;
  return <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={styles.content}>
    <Button title="Back" variant="ghost" onPress={() => router.back()} />
    {detail.data ? <>
      <Text style={[styles.title, { color: c.ink }]}>{detail.data.community.name}</Text>
      <Text style={[styles.body, { color: c.muted, marginVertical: 12 }]}>{detail.data.community.description}</Text>
      <Button title={detail.data.membership ? 'Leave community' : 'Join community'} loading={mutation.isPending} onPress={() => mutation.mutate({ path: `/communities/${slug}/${detail.data?.membership ? 'leave' : 'join'}` })} />
      <Text style={[styles.section, { color: c.ink }]}>Study rooms</Text>
      {!!detail.data.membership && <Button title="Create community room" variant="secondary" onPress={() => router.push({ pathname: '/create-room', params: { communitySlug: slug } })} />}
      {detail.data.rooms.length === 0 && <Empty title="No listed rooms" body="New rooms will appear here." />}
      {detail.data.rooms.map((room) => <Card key={room.id}>
        <Text style={{ color: c.ink }}>{room.name} · {room.participantCount} studying</Text>
        <Button title="Open room" variant="secondary" onPress={() => router.push({ pathname: '/room/[id]', params: { id: room.id } })} />
      </Card>)}
      <Text style={[styles.section, { color: c.ink }]}>Scheduled sessions</Text>
      {schedule.isLoading && <Text style={{ color: c.muted }}>Loading scheduled sessions…</Text>}
      {schedule.isError && <Card style={{gap:12}}>
        <Text style={[styles.body,{color:c.muted}]}>The schedule is temporarily unavailable. You can still browse rooms above.</Text>
        <Button variant="secondary" title="Retry schedule" loading={schedule.isFetching} onPress={() => void schedule.refetch()} />
      </Card>}
      {schedule.data?.sessions.length === 0 && <Empty title="No scheduled sessions" body="Upcoming study sessions will appear here." />}
      {schedule.data?.sessions.map((session) => <Card key={session.id}>
        <Text style={{ color: c.ink }}>{session.title}</Text>
        <Text style={{ color: c.muted }}>{new Date(session.startsAt).toLocaleString()} · {session.planningParticipantCount} planning to join</Text>
        {session.status === 'LIVE' && <Button title={`Open room · ${session.liveParticipantCount} studying`} onPress={() => router.push({ pathname: '/room/[id]', params: { id: session.roomId } })} />}
        {!!detail.data?.membership && (session.isJoining || Date.parse(session.startsAt) > Date.now()) && <Button variant="secondary" title={session.isJoining ? 'Cancel RSVP' : 'Plan to join'} disabled={mutation.isPending} onPress={() => mutation.mutate({ path: `/scheduled-sessions/${session.id}/intent`, remove: session.isJoining })} />}
      </Card>)}
    </> : <Button title="Community unavailable · Retry" onPress={() => void detail.refetch()} />}
  </ScrollView>;
}
