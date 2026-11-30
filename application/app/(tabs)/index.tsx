import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ArrowRight, Award, BookOpen, Clock3, Flame, Layers3, Users, type LucideIcon } from 'lucide-react-native';
import { GoalProgress } from '../../components/GoalProgress';
import { Button, Card, Empty, FadeIn, Loading, styles } from '../../components/ui';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useAppColors } from '../../lib/theme';
import type { Room } from '../../lib/types';

type Goal = { targetMin: number; achievedMin: number; completed: boolean };
type RecentSession = { id: string; durationMin?: number; xpEarned?: number; room?: { name: string } | null };
type Leader = { userId: string; rank: number; displayName: string; minutes: number };

export default function Dashboard() {
  const c = useAppColors();
  const { top } = useSafeAreaInsets();
  const { me } = useAuth();
  const goal = useQuery({ queryKey: ['goal'], queryFn: () => api.get<Goal>('/study/goals/today') });
  const streak = useQuery({ queryKey: ['streak'], queryFn: () => api.get<{ current: number }>('/study/streak') });
  const rooms = useQuery({ queryKey: ['rooms'], queryFn: () => api.get<{ rooms: Room[] }>('/rooms', { live: true, limit: 4 }) });
  const badges = useQuery({ queryKey: ['dashboard-badges'], queryFn: () => api.get<{ badges: { earned: boolean }[] }>('/study/badges') });
  const sessions = useQuery({ queryKey: ['dashboard-sessions'], queryFn: () => api.get<{ sessions: RecentSession[] }>('/study/sessions') });
  const heatmap = useQuery({ queryKey: ['dashboard-heatmap'], queryFn: () => api.get<{ days: { date: string; minutes: number }[] }>('/study/heatmap', { weeks: 8 }) });
  const leaderboard = useQuery({ queryKey: ['dashboard-leaderboard'], queryFn: () => api.get<{ rows: Leader[] }>('/leaderboard', { period: 'weekly', limit: 5 }) });
  const percent = goal.data?.targetMin ? Math.max(0, Math.min(100, Math.round(goal.data.achievedMin / goal.data.targetMin * 100))) : 0;
  const earned = (badges.data?.badges ?? []).filter((badge) => badge.earned).length;
  const streakDays = streak.data?.current ?? me?.streak?.current ?? 0;
  const firstName = me?.profile.displayName?.trim().split(/\s+/)[0] || 'Learner';

  return <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={[styles.content, { paddingTop: top + 22 }]}>
    <FadeIn>
      <View style={dashboard.header}>
        <Text accessibilityRole="header" style={[styles.title, { color: c.ink }]}>Hi, {firstName}</Text>
        {me?.profile.examGoal ? <Text style={[styles.subtitle, { color: c.muted }]}>{me.profile.examGoal}{me.profile.targetYear ? ` · ${me.profile.targetYear}` : ''}</Text> : null}
      </View>
      <View style={[dashboard.hero, { backgroundColor: c.hero }]}>
        <View pointerEvents="none" style={[dashboard.outerCircle, { borderColor: c.heroLine }]} />
        <View pointerEvents="none" style={[dashboard.innerCircle, { borderColor: c.heroLine }]} />
        <View style={[dashboard.iconTile, { backgroundColor: c.heroLine }]}><BookOpen color={c.heroAccent} size={21} /></View>
        <Text accessibilityRole="header" style={[dashboard.heroTitle, { color: c.heroInk }]}>Make time to focus</Text>
        <Text style={[styles.body, { color: c.heroMuted }]}>Study at your own pace or start a Pomodoro.</Text>
        <Button title="Solo study" variant="hero" icon={<ArrowRight size={18} color={c.hero} />} onPress={() => router.navigate('/(tabs)/study')} />
      </View>
    </FadeIn>
    <FadeIn delay={60}>
      <Button title="Browse study rooms" variant="secondary" icon={<Users size={18} color={c.emeraldDark} />} onPress={() => router.navigate('/(tabs)/rooms')} />
      <Text accessibilityRole="header" style={[styles.section, { color: c.ink }]}>Today’s goal</Text>
      <Card>
        {goal.isLoading ? <View style={dashboard.loading}><ActivityIndicator color={c.emerald} accessibilityLabel="Loading daily goal" /></View> : goal.isError ? <Button title="Retry daily goal" variant="secondary" onPress={() => void goal.refetch()} /> : <>
          <View style={[styles.row, dashboard.spread]}>
            <Text style={[dashboard.goalValue, { color: c.ink }]}>{goal.data?.achievedMin ?? 0} <Text style={[styles.body, { color: c.muted }]}>/ {goal.data?.targetMin ?? 360} min</Text></Text>
            <Text style={[styles.chip, dashboard.percent, { color: c.emeraldDark, backgroundColor: c.mint }]}>{percent}%</Text>
          </View>
          <GoalProgress percent={percent} />
          <Text style={[styles.body, { color: c.muted }]}>{goal.data?.completed ? 'Daily goal complete' : `${Math.max(0, (goal.data?.targetMin ?? 360) - (goal.data?.achievedMin ?? 0))} min to go`}</Text>
        </>}
      </Card>
      <Button title="Membership passes" variant="ghost" onPress={() => router.push('/pricing')} />
    </FadeIn>
    <Text accessibilityRole="header" style={[styles.section, { color: c.ink }]}>Your progress</Text>
    <View style={dashboard.stats}>
      <Stat label="Current streak" value={`${streakDays} ${streakDays === 1 ? 'day' : 'days'}`} Icon={Flame} color={c.amber} />
      <Stat label="Total studied" value={`${me?.profile.totalMinutes ?? 0} min`} Icon={Clock3} color={c.emeraldDark} />
    </View>
    <View style={dashboard.stats}>
      <Stat label="Level" value={`${me?.profile.level ?? 1}`} Icon={Layers3} color={c.violet} />
      <Stat label="Badges" value={`${earned}`} Icon={Award} color={c.amber} />
    </View>
    <Text accessibilityRole="header" style={[styles.section, { color: c.ink }]}>Study activity</Text>
    <Card>
      <Text style={[styles.body, { color: c.muted, marginBottom: 11 }]}>Last 8 weeks</Text>
      <View accessible accessibilityLabel="Daily study activity for the last eight weeks" style={dashboard.heatmap}>
        {(heatmap.data?.days ?? []).slice(-56).map((day) => <View key={day.date} style={[dashboard.day, { backgroundColor: day.minutes >= 60 ? c.emerald : day.minutes > 0 ? c.activity : c.line }]} />)}
      </View>
    </Card>
    <Text accessibilityRole="header" style={[styles.section, { color: c.ink }]}>Live rooms</Text>
    {rooms.isError ? <Button title="Retry live rooms" onPress={() => void rooms.refetch()} /> : rooms.data?.rooms?.length ? rooms.data.rooms.map((room) => <Card key={room.id} style={dashboard.listCard}>
      <Text style={[dashboard.itemTitle, { color: c.ink }]}>{room.name}</Text>
      <Text style={[styles.body, { color: c.muted }]}>{room.participantCount} studying now{room.community ? ` · ${room.community.name}` : ''}</Text>
      <Button title="Join room" variant="secondary" onPress={() => router.push(`/room/${room.id}`)} />
    </Card>) : rooms.isLoading ? <View style={dashboard.loading}><Loading /></View> : <Empty title="No live rooms yet" body="Start a solo session or check back soon." />}
    <Text accessibilityRole="header" style={[styles.section, { color: c.ink }]}>Recent sessions</Text>
    {sessions.data?.sessions?.length ? sessions.data.sessions.slice(0, 5).map((session) => <Card key={session.id}>
      <Text style={[dashboard.itemTitle, { color: c.ink }]}>{session.room?.name ?? 'Solo focus'}</Text>
      <Text style={[styles.body, { color: c.muted }]}>{session.durationMin ?? 0} minutes · +{session.xpEarned ?? 0} XP</Text>
    </Card>) : sessions.isLoading ? null : <Empty title="No sessions yet" body="Finished study sessions appear here." />}
    <Text accessibilityRole="header" style={[styles.section, { color: c.ink }]}>Weekly leaderboard</Text>
    <Card style={dashboard.listCard}>
      {(leaderboard.data?.rows ?? []).map((row) => <View key={row.userId} style={[styles.row, dashboard.spread]}>
        <Text style={[dashboard.itemTitle, { color: c.ink }]}>{row.rank}. {row.displayName}{row.userId === me?.id ? ' (you)' : ''}</Text>
        <Text style={[styles.body, { color: c.muted }]}>{row.minutes}m</Text>
      </View>)}
      {!leaderboard.data?.rows?.length && !leaderboard.isLoading ? <Text style={[styles.body, { color: c.muted }]}>No rankings this week yet.</Text> : null}
      <Button title="View leaderboard" variant="secondary" onPress={() => router.push('/leaderboard')} />
    </Card>
  </ScrollView>;
}

function Stat({ label, value, Icon, color }: { label: string; value: string; Icon: LucideIcon; color: string }) {
  const c = useAppColors();
  return <Card style={dashboard.stat}>
    <Icon size={19} color={color} />
    <Text style={[dashboard.statValue, { color: c.ink }]}>{value}</Text>
    <Text style={[styles.body, { color: c.muted }]}>{label}</Text>
  </Card>;
}

const dashboard = StyleSheet.create({
  header: { gap: 3, marginBottom: 17 },
  hero: { overflow: 'hidden', borderRadius: 26, borderCurve: 'continuous', padding: 20, gap: 12, marginBottom: 12 },
  heroTitle: { fontSize: 26, fontWeight: '800', letterSpacing: -0.6 },
  iconTile: { width: 42, height: 42, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  outerCircle: { position: 'absolute', right: -66, top: -86, width: 235, height: 235, borderRadius: 118, borderWidth: 1 },
  innerCircle: { position: 'absolute', right: -33, top: -53, width: 169, height: 169, borderRadius: 85, borderWidth: 1 },
  spread: { justifyContent: 'space-between', gap: 10 },
  goalValue: { fontSize: 26, fontWeight: '800', flexShrink: 1 },
  percent: { fontSize: 13, fontWeight: '800', overflow: 'hidden' },
  stats: { flexDirection: 'row', gap: 10 },
  stat: { flex: 1, gap: 5 },
  statValue: { fontSize: 20, fontWeight: '800', marginTop: 2 },
  heatmap: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  day: { width: 12, height: 12, borderRadius: 3 },
  listCard: { gap: 9 },
  itemTitle: { fontSize: 15, fontWeight: '700', flexShrink: 1 },
  loading: { minHeight: 60, justifyContent: 'center' },
});
