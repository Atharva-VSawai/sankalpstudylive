import { Alert, ScrollView, Text } from 'react-native';
import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useInfiniteQuery, useMutation } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAppColors } from '../lib/theme';
import { Button, Card, Empty, Loading, styles } from '../components/ui';

type Recording = { id: string; status: string; createdAt: string; failureReason?: string };
type Page = { timelapses: Recording[]; nextCursor: string | null };

export default function Timelapses() {
  const c = useAppColors();
  const records = useInfiniteQuery({
    queryKey: ['timelapses'],
    queryFn: ({ pageParam }) => api.get<Page>('/timelapses', { cursor: pageParam }),
    initialPageParam: '',
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const playback = useMutation({
    mutationFn: async (id: string) => {
      const { url } = await api.get<{ url: string }>(`/timelapses/${id}/signed-url`);
      await Linking.openURL(url);
    },
    onError: (error) => Alert.alert('Could not open recording', error.message),
  });
  if (records.isLoading) return <Loading />;
  const items = records.data?.pages.flatMap((page) => page.timelapses) ?? [];
  return <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={styles.content}>
    <Button title="Back" variant="ghost" onPress={() => router.back()} />
    <Text style={[styles.title, { color: c.ink }]}>Private recordings</Text>
    <Text style={[styles.body,{color:c.muted,marginVertical:14}]}>Only you can play these clips. Record a timelapse from the controls in a live room.</Text>
    {records.isError && <Button title="Retry recordings" onPress={() => void records.refetch()} />}
    {!records.isError && !items.length && <Empty title="No recordings yet" body="Record a private clip in a live study room." />}
    {items.map((recording) => <Card key={recording.id}>
      <Text style={{ color: c.ink }}>{new Date(recording.createdAt).toLocaleString()}</Text>
      <Text style={[styles.body,{marginTop:6,color:recording.status==='FAILED'?c.danger:c.muted}]}>{recording.status==='FAILED'?'This clip could not be saved. Start a new recording in your next session.':recording.status==='READY'?'Ready to watch':'Processing your clip…'}</Text>
      {recording.status === 'READY' && <Button title="Open recording" disabled={playback.isPending} onPress={() => playback.mutate(recording.id)} />}
    </Card>)}
    {records.hasNextPage && <Button title="Load more" loading={records.isFetchingNextPage} onPress={() => void records.fetchNextPage()} />}
  </ScrollView>;
}
