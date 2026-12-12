import { useEffect, useMemo, useState } from 'react';
import { FlatList, Pressable, Text, View } from 'react-native';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useIsFocused } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';
import { ChevronRight, Plus, Radio, BookOpen } from 'lucide-react-native';
import { useAccess } from '../../components/Billing';
import { api } from '../../lib/api';
import type { Room } from '../../lib/types';
import { Button, Card, Empty, FadeIn, Field, Loading, styles } from '../../components/ui';
import { useAppColors } from '../../lib/theme';

export default function Rooms() {
  const c = useAppColors();
  const { top } = useSafeAreaInsets();
  const access = useAccess();
  const focused = useIsFocused();
  const [search, setSearch] = useState('');
  const [term, setTerm] = useState('');
  const [live, setLive] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 300);
    return () => clearTimeout(timer);
  }, [search]);
  const q = useInfiniteQuery({
    queryKey: ['all-rooms', term, live],
    queryFn: ({ pageParam }) =>
      api.get<{ rooms: Room[]; page: number; limit: number; total: number }>('/rooms', {
        q: term,
        live,
        public: true,
        limit: 30,
        page: pageParam,
      }),
    initialPageParam: 1,
    enabled: focused,
    staleTime: 15000,
    refetchInterval: focused ? 45000 : false,
    getNextPageParam: (p) => (p.page * p.limit < p.total ? p.page + 1 : undefined),
  });
  const rooms = useMemo(
    () => [...new Map(q.data?.pages.flatMap((p) => p.rooms.map((r) => [r.id, r] as const))).values()],
    [q.data],
  );
  return (
    <FlatList
      style={{ backgroundColor: c.canvas }}
      contentContainerStyle={[styles.content, { paddingTop: top + 20 }]}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode="on-drag"
      data={rooms}
      keyExtractor={(room) => room.id}
      initialNumToRender={7}
      refreshing={q.isRefetching}
      onRefresh={() => void q.refetch()}
      ListHeaderComponent={
        <>
          <View style={[styles.row, { justifyContent: 'space-between', marginBottom: 18 }]}>
            <Text style={[styles.title, { color: c.ink }]}>Study rooms</Text>
            <Button
              title="New"
              icon={<Plus size={17} color={c.onAction} />}
              onPress={() => router.push('/create-room')}
            />
          </View>
          <Pressable accessibilityRole="button" onPress={() => router.push('/pricing')}>
            <Card style={[styles.row, { backgroundColor: c.hero, padding: 14, gap: 8 }]}>
              <View style={{ flex: 1, gap: 3 }}>
                <Text style={{ color: c.heroInk, fontWeight: '700' }}>
                  {access.data?.isPaid
                    ? access.data.planName
                    : access.data
                      ? Math.ceil(access.data.remainingFreeSeconds / 60) + ' free minutes left'
                      : 'Room access'}
                </Text>
                <Text style={{ color: c.heroMuted, fontSize: 12 }}>
                  {access.data?.isPaid ? 'Unlimited study rooms' : 'Shared across all rooms'}
                </Text>
              </View>
              <Text style={{ color: c.heroAccent, fontWeight: '700' }}>View plans</Text>
              <ChevronRight size={16} color={c.heroAccent} />
            </Card>
          </Pressable>
          <Field
            accessibilityLabel="Search rooms"
            placeholder="Search by room or exam"
            autoCorrect={false}
            value={search}
            onChangeText={setSearch}
            onSubmitEditing={() => setTerm(search.trim())}
            returnKeyType="search"
          />
          <View style={[styles.row, { gap: 8, marginBottom: 18 }]}>
            {['All rooms', 'Live now'].map((label, i) => (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityState={{ selected: live === !!i }}
                onPress={() => setLive(!!i)}
                style={[
                  styles.chip,
                  { paddingVertical: 11, backgroundColor: live === !!i ? c.hero : c.surface },
                ]}
              >
                <Text style={{ fontWeight: '700', color: live === !!i ? c.heroInk : c.muted }}>{label}</Text>
              </Pressable>
            ))}
          </View>
        </>
      }
      ListEmptyComponent={
        q.isLoading ? (
          <Loading />
        ) : q.isError ? (
          <Button title="Retry rooms" onPress={() => void q.refetch()} />
        ) : (
          <Empty
            title={term ? 'No matching rooms' : 'No rooms here yet'}
            body="Try another search or create your own room."
          />
        )
      }
      renderItem={({ item: r, index }) => {
        const Icon = r.isLive ? Radio : BookOpen;
        const ended = r.acceptsParticipants === false;
        return (
          <Pressable
            accessibilityRole="button"
            disabled={ended}
            onPress={() => router.push('/room/' + r.id)}
            style={({ pressed }) => ({ opacity: pressed || ended ? 0.6 : 1 })}
          >
            <FadeIn delay={Math.min(index, 4) * 45}>
              <Card style={[styles.row, { gap: 12 }]}>
                <View style={{ backgroundColor: r.isLive ? c.hero : c.tint, padding: 13, borderRadius: 16 }}>
                  <Icon color={r.isLive ? c.heroAccent : c.accent} size={21} />
                </View>
                <View style={{ flex: 1, gap: 4 }}>
                  <Text style={{ fontSize: 17, fontWeight: '700', color: c.ink }}>{r.name}</Text>
                  <Text style={{ color: r.isLive ? c.accentStrong : c.muted }}>
                    {ended
                      ? 'Ended'
                      : r.isLive
                        ? r.participantCount + ' studying now'
                        : 'Open · be the first'}
                    {r.requiresMembership ? ' · Group' : ''}
                  </Text>
                </View>
                {!ended && <ChevronRight color={c.muted} size={19} />}
              </Card>
            </FadeIn>
          </Pressable>
        );
      }}
      ListFooterComponent={
        q.hasNextPage ? (
          <Button
            title={q.isFetchNextPageError ? 'Retry more rooms' : 'More rooms'}
            loading={q.isFetchingNextPage}
            onPress={() => void q.fetchNextPage()}
          />
        ) : null
      }
    />
  );
}
