import React, { useState } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { api } from '../lib/api';
import { useAppColors } from '../lib/theme';
import { Button, Card, Empty, Loading, styles } from '../components/ui';
import type { Community } from '../lib/types';

type Rank = { username?:string; userId: string; rank: number; displayName: string; minutes: number; level: number };
const periods = [['daily', 'Daily'], ['weekly', 'Weekly'], ['monthly', 'Monthly'], ['alltime', 'All time']] as const;
type Period = (typeof periods)[number][0];
type Scope = 'global' | 'friends' | 'community';

export default function Leaderboard() {
  const c = useAppColors();
  const [period, setPeriod] = useState<Period>('weekly');
  const [scope, setScope] = useState<Scope>('global');
  const [communitySlug, setCommunitySlug] = useState('');
  const communities = useQuery({ queryKey: ['communities'], queryFn: () => api.get<{ communities: Community[] }>('/communities'), enabled: scope === 'community' });
  const query = useQuery({
    queryKey: ['leaderboard', scope, period, communitySlug],
    queryFn: () => api.get<{ rows: Rank[] }>('/leaderboard', { scope, period, communitySlug: scope === 'community' ? communitySlug : undefined, limit: 50 }),
    enabled: scope !== 'community' || !!communitySlug,
  });
  return <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={styles.content}>
    <Button title="Back" variant="ghost" onPress={() => router.back()} />
    <Text style={[styles.title, { color: c.ink }]}>Leaderboard</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 12 }}>
      {(['global', 'friends', 'community'] as const).map((option) => <Button key={option} title={option[0].toUpperCase() + option.slice(1)} variant={scope === option ? 'primary' : 'secondary'} onPress={() => setScope(option)} />)}
    </View>
    {scope === 'community' && <ScrollView horizontal contentContainerStyle={{ gap: 8 }}>
      {communities.isError && <Button title="Retry communities" onPress={() => void communities.refetch()} />}
      {communities.data?.communities.map((community) => <Button key={community.slug} title={community.name} variant={communitySlug === community.slug ? 'primary' : 'secondary'} onPress={() => setCommunitySlug(community.slug)} />)}
    </ScrollView>}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 12 }}>
      {periods.map(([value, label]) => <Button key={value} title={label} variant={period === value ? 'primary' : 'secondary'} onPress={() => setPeriod(value)} />)}
    </View>
    {scope === 'community' && !communitySlug && <Text style={{ color: c.muted }}>Choose a community.</Text>}
    {query.isLoading && <Loading />}
    {query.isError && <Button title="Could not load ranks · Retry" onPress={() => void query.refetch()} />}
    {query.data?.rows.length === 0 && <Empty title="No rankings yet" body="Completed study sessions appear here when they match the selected rankings." />}
    {query.data?.rows.map((row) => <Card key={row.userId}>
      <Text style={[styles.section, { color: c.ink, marginTop: 0 }]}>#{row.rank}  {row.displayName}</Text>
      <Text style={[styles.body, { color: c.muted }]}>{row.minutes} minutes · Level {row.level}</Text>
      {!!row.username && <Button title={'@'+row.username} variant="ghost" onPress={()=>router.push({pathname:'/learner',params:{username:row.username}})}/>}
    </Card>)}
  </ScrollView>;
}
