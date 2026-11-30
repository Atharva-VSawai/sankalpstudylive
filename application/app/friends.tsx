import React, { useState } from 'react';
import { Alert, ScrollView, Text } from 'react-native';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { api } from '../lib/api';
import { useAppColors } from '../lib/theme';
import { Button, Card, Empty, Field, Loading, styles } from '../components/ui';

type Learner = { userId: string; username?: string; displayName?: string };
type FriendsData = { friends: Learner[]; incoming: Learner[]; outgoing: Learner[] };

export default function Friends() {
  const c = useAppColors();
  const cache = useQueryClient();
  const [username, setUsername] = useState('');
  const query = useQuery({ queryKey: ['friends'], queryFn: () => api.get<FriendsData>('/friends') });
  const update = useMutation({
    mutationFn: ({ userId, action }: { userId?: string; action: 'request' | 'accept' | 'decline' | 'remove' }) => {
      if (action === 'request') return api.post('/friends', { username: username.trim() });
      if (action === 'remove') return api.del(`/friends/${userId}`);
      return api.patch(`/friends/${userId}`, { action });
    },
    onSuccess: (_, variables) => {
      if (variables.action === 'request') setUsername('');
      void cache.invalidateQueries({ queryKey: ['friends'] });
    },
    onError: (error) => Alert.alert('Could not update friends', error.message),
  });
  if (query.isLoading) return <Loading />;
  return <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={styles.content}>
    <Button title="Back" variant="ghost" onPress={() => router.back()} />
    <Text style={[styles.title, { color: c.ink }]}>Friends</Text>
    <Card style={{ marginTop: 16 }}>
      <Field label="Username" value={username} autoCapitalize="none" onChangeText={setUsername} />
      <Button title="Send request" disabled={!username.trim() || update.isPending} onPress={() => update.mutate({ action: 'request' })} />
    </Card>
    {query.isError && <Button title="Reload friends" onPress={() => void query.refetch()} />}
    {query.data && (['incoming', 'outgoing', 'friends'] as const).map((group) => <React.Fragment key={group}>
      <Text style={[styles.section, { color: c.ink }]}>{group === 'incoming' ? 'Incoming requests' : group === 'outgoing' ? 'Sent requests' : 'Study friends'}</Text>
      {!query.data[group].length && <Empty title="No learners here yet" body="Connect using a Sankalp username." />}
      {query.data[group].map((friend) => <Card key={friend.userId}>
        <Text style={{ color: c.ink }}>{friend.displayName ?? friend.username ?? 'Learner'}</Text>
        {group === 'incoming' && <Button title="Accept request" disabled={update.isPending} onPress={() => update.mutate({ userId: friend.userId, action: 'accept' })} />}
        <Button title={group === 'incoming' ? 'Decline' : group === 'outgoing' ? 'Cancel request' : 'Remove friend'} variant="ghost" disabled={update.isPending} onPress={() => update.mutate({ userId: friend.userId, action: group === 'incoming' ? 'decline' : 'remove' })} />
      </Card>)}
    </React.Fragment>)}
  </ScrollView>;
}
