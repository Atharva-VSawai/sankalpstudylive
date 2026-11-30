import React, { useState } from 'react';
import { ScrollView, Text } from 'react-native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { api } from '../../lib/api';
import { Room } from '../../lib/types';
import { Button, Card, Empty, Field, Loading, styles } from '../../components/ui';
import { useAppColors } from '../../lib/theme';

export default function Rooms() {
  const c = useAppColors();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [onlyLive, setOnlyLive] = useState(false);
  const q = useInfiniteQuery({
    queryKey: ['all-rooms', term, onlyLive],
    queryFn: ({ pageParam }) => api.get<{ rooms: Room[]; page: number; limit: number; total: number }>('/rooms', { q: term, live: onlyLive, limit: 30, page: pageParam }),
    initialPageParam: 1,
    getNextPageParam: (page) => page.page * page.limit < page.total ? page.page + 1 : undefined,
  });
  const rooms = [...new Map(q.data?.pages.flatMap((page) => page.rooms.map((room) => [room.id, room] as const))).values()];
  return <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={styles.content}>
    <Text style={[styles.title, { color: c.ink }]}>Live rooms</Text>
    <Text style={[styles.subtitle, { color: c.muted, marginTop: 8, marginBottom: 22 }]}>Study alongside people who are showing up today.</Text>
    <Button title="Membership passes" variant="secondary" onPress={() => router.push('/pricing')} />
    <Field label="Find a room" value={search} onChangeText={setSearch} onSubmitEditing={() => setTerm(search.trim())} returnKeyType="search" />
    <Button title="Search rooms" variant="secondary" onPress={() => setTerm(search.trim())} />
    <Button title={onlyLive ? 'Show all rooms' : 'Show live only'} variant="ghost" onPress={() => setOnlyLive(!onlyLive)} />
    {q.isLoading ? <Loading /> : q.isError ? <Card><Text style={[styles.section, { color: c.ink, marginTop: 0 }]}>Rooms are unavailable</Text><Text style={[styles.body, { color: c.muted, marginBottom: 12 }]}>Check your connection and try again.</Text><Button title="Retry" variant="secondary" onPress={() => q.refetch()} loading={q.isFetching} /></Card> : rooms.length ? rooms.map(r => <Card key={r.id}><Text style={[styles.section, { color: c.ink, marginTop: 0 }]}>{r.name}</Text><Text style={[styles.body, { color: c.muted, marginBottom: 10 }]}>{r.description ?? 'A quiet room for focused study.'}</Text><Text style={[styles.body, { color: c.emeraldDark, marginBottom: 12 }]}>{r.isLive ? '● Live' : '○ Offline'} · {r.participantCount} participants</Text><Button title="View room" variant="secondary" onPress={() => router.push(`/room/${r.id}`)} /></Card>) : <Empty title="Nothing live right now" body="Create or browse a room when you are ready." />}
    {q.hasNextPage && <Button title="Load more rooms" loading={q.isFetchingNextPage} onPress={() => void q.fetchNextPage()} />}
    <Button title="Create a room" onPress={() => router.push('/create-room')} />
  </ScrollView>;
}
