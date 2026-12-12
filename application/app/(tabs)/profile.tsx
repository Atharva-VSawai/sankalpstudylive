import {
  Settings,
  ChevronRight,
  CreditCard,
  NotebookPen,
  Trophy,
  Users,
  Bell,
  Video,
} from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAccess } from '../../components/Billing';
import { accessTitle } from '../../lib/billing';
import React, { useMemo, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, Text, View } from 'react-native';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Button, Card, Loading, styles, Field } from '../../components/ui';
import { api } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useAppColors } from '../../lib/theme';
const tierIcon: Record<string, string> = { bronze: '🥉', silver: '🥈', gold: '🥇', platinum: '💎' };
export default function Profile() {
  const c = useAppColors();
  const qc = useQueryClient();
  const { me, logout, refresh } = useAuth();
  const { top } = useSafeAreaInsets();
  const access = useAccess();
  const [brokenPhoto, setBrokenPhoto] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(me?.profile.displayName ?? '');
  const [bio, setBio] = useState(me?.profile.bio ?? '');
  const [avatarUrl, setAvatarUrl] = useState(me?.profile.avatarUrl ?? '');
  const profile = useQuery({ queryKey: ['profile'], queryFn: () => api.get<any>('/profile') });
  const sessions = useQuery({
    queryKey: ['profile-sessions'],
    queryFn: () => api.get<{ sessions: any[] }>('/study/sessions'),
  });
  const badges = useQuery({
    queryKey: ['profile-badges'],
    queryFn: () => api.get<{ badges: any[] }>('/study/badges'),
  });
  const heatmap = useQuery({
    queryKey: ['profile-heatmap'],
    queryFn: () =>
      api.get<{ days: { date: string; minutes: number }[]; totalMinutes: number; activeDays: number }>(
        '/study/heatmap',
        { weeks: 12 },
      ),
  });
  const streak = useQuery({ queryKey: ['profile-streak'], queryFn: () => api.get<any>('/study/streak') });
  const referrals = useQuery({ queryKey: ['referrals'], queryFn: () => api.get<any>('/referrals') });
  const p = profile.data?.profile ?? me?.profile;
  const memberships = profile.data?.memberships ?? [];
  const days = heatmap.data?.days ?? [];
  const byDate = useMemo(() => new Map(days.map((d) => [d.date, d.minutes])), [days]);
  const goal = useQuery({
    queryKey: ['profile-today'],
    queryFn: () => api.get<{ date: string }>('/study/goals/today'),
  });
  if (!p) return <Loading />;
  const save = async () => {
    try {
      await api.patch('/profile', { displayName: name, bio, avatarUrl });
      await refresh();
      await qc.invalidateQueries({ queryKey: ['profile'] });
      setBrokenPhoto(false);
      setEditing(false);
      Alert.alert('Saved', 'Your profile is updated.');
    } catch (e: any) {
      Alert.alert('Could not save', e.message);
    }
  };
  const signOut = async () => {
    await logout();
    qc.clear();
    router.replace('/login');
  };
  const calendarParts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const todayKey =
    goal.data?.date.slice(0, 10) ??
    ['year', 'month', 'day'].map((part) => calendarParts.find((item) => item.type === part)?.value).join('-');
  return (
    <ScrollView
      style={{ backgroundColor: c.canvas }}
      contentContainerStyle={[styles.content, { paddingTop: top + 16 }]}
    >
      <View style={[styles.row, { justifyContent: 'space-between', marginBottom: 14 }]}>
        <Text style={[styles.title, { color: c.ink }]}>Profile</Text>
        <Button
          title="Settings"
          icon={<Settings size={18} color={c.accentStrong} />}
          variant="secondary"
          onPress={() => router.push('/settings')}
        />
      </View>
      <Card style={{ gap: 14 }}>
        <View style={[styles.row, { gap: 14 }]}>
          <View
            style={{
              width: 64,
              height: 64,
              borderRadius: 32,
              backgroundColor: c.tint,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Text style={{ color: c.accentStrong, fontSize: 22, fontWeight: '800' }}>
              {p.displayName
                ?.split(/\s+/)
                .slice(0, 2)
                .map((part: string) => part[0])
                .join('')
                .toUpperCase()}
            </Text>
            {!!p.avatarUrl && !brokenPhoto && (
              <Image
                source={{ uri: p.avatarUrl }}
                onError={() => setBrokenPhoto(true)}
                style={{ position: 'absolute', width: 64, height: 64, borderRadius: 32 }}
              />
            )}
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text style={{ fontWeight: '800', fontSize: 22, color: c.ink }}>{p.displayName}</Text>
            <Text style={[styles.body, { color: c.muted }]}>
              @{p.username} · {p.examGoal ?? 'General study'} · Level {p.level}
            </Text>
          </View>
        </View>
        {!!p.bio && <Text style={[styles.body, { color: c.muted }]}>{p.bio}</Text>}
        <Button
          title={editing ? 'Cancel' : 'Edit profile'}
          variant="secondary"
          onPress={() => {
            if (!editing) {
              setName(p.displayName);
              setBio(p.bio ?? '');
              setAvatarUrl(p.avatarUrl ?? '');
            }
            setEditing((v) => !v);
          }}
        />
        {editing && (
          <View style={{ marginTop: 18 }}>
            <Field label="Display name" value={name} onChangeText={setName} />
            <Field label="Bio" value={bio} onChangeText={setBio} multiline />
            <Field
              label="Profile photo URL (direct image link)"
              value={avatarUrl}
              onChangeText={setAvatarUrl}
              autoCapitalize="none"
              placeholder="https://…"
            />
            <Button title="Save profile" onPress={save} />
          </View>
        )}
      </Card>
      <Pressable accessibilityRole="button" onPress={() => router.push('/pricing')}>
        <Card style={[styles.row, { backgroundColor: c.hero, gap: 12 }]}>
          <CreditCard color={c.heroAccent} size={23} />
          <View style={{ flex: 1, gap: 3 }}>
            <Text style={{ fontWeight: '800', color: c.heroInk, fontSize: 16 }}>Plans & payments</Text>
            <Text style={{ color: c.heroMuted }}>
              {access.data
                ? accessTitle(access.data) +
                  (access.data.isPaid
                    ? ' · Unlimited rooms'
                    : ' · ' + Math.ceil(access.data.remainingFreeSeconds / 60) + ' min left')
                : 'Check current plan'}
            </Text>
          </View>
          <ChevronRight size={20} color={c.heroInk} />
        </Card>
      </Pressable>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Stat label="Streak" value={`${streak.data?.current ?? me?.streak?.current ?? 0}d`} />
        <Stat label="XP" value={`${p.totalXp ?? 0}`} />
        <Stat label="Studied" value={`${p.totalMinutes ?? 0}m`} />
      </View>
      <Card style={{ paddingVertical: 4 }}>
        {(
          [
            ['Study journal', '/journal', NotebookPen],
            ['Leaderboard', '/leaderboard', Trophy],
            ['Friends', '/friends', Users],
            ['Notifications', '/notifications', Bell],
            ['Private recordings', '/timelapses', Video],
          ] as const
        ).map(([label, path, Icon], index) => (
          <Pressable
            key={path}
            accessibilityRole="button"
            onPress={() => router.push(path)}
            style={[
              styles.row,
              { gap: 12, minHeight: 52, borderTopWidth: index ? 1 : 0, borderColor: c.line },
            ]}
          >
            <Icon size={18} color={c.accent} />
            <Text style={{ flex: 1, color: c.ink, fontSize: 15, fontWeight: '600' }}>{label}</Text>
            <ChevronRight color={c.muted} size={17} />
          </Pressable>
        ))}
      </Card>
      <Text style={[styles.section, { color: c.ink }]}>
        Communities · {profile.data?.membershipCount ?? 0}/2
      </Text>
      <Card>
        {memberships.length ? (
          memberships.map((m: any) => (
            <View
              key={m.communityId}
              style={[styles.row, { justifyContent: 'space-between', marginBottom: 8 }]}
            >
              <Text style={[styles.body, { color: c.ink, fontWeight: '700' }]}>{m.community.name}</Text>
              <Text style={[styles.body, { color: c.muted }]}>{m.role}</Text>
            </View>
          ))
        ) : (
          <Text style={[styles.body, { color: c.muted }]}>You haven't joined any communities yet.</Text>
        )}
        <Button
          title="Browse communities"
          variant="secondary"
          onPress={() => router.push('/(tabs)/communities')}
        />
      </Card>
      <Text style={[styles.section, { color: c.ink }]}>
        Study activity · {heatmap.data?.activeDays ?? 0} active days
      </Text>
      <Card>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
          {days.map((d) => (
            <View
              key={d.date}
              accessibilityLabel={`${d.date}: ${d.minutes} minutes`}
              style={{
                width: 16,
                height: 16,
                borderRadius: 4,
                backgroundColor: d.minutes >= 60 ? c.accent : d.minutes > 0 ? c.activity : c.line,
              }}
            />
          ))}
        </View>
        <Text style={[styles.body, { color: c.muted, marginTop: 12 }]}>
          {heatmap.data?.totalMinutes ?? 0} minutes across the last 12 weeks.
        </Text>
      </Card>
      <Text style={[styles.section, { color: c.ink }]}>Streak calendar</Text>
      <Card>
        <Text style={[styles.body, { color: c.muted, marginBottom: 10 }]}>
          Highlighted dates show days you studied.
        </Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {Array.from({ length: 42 }, (_, i) => {
            const date = new Date(Date.parse(`${todayKey}T00:00:00Z`) - (41 - i) * 86400000)
              .toISOString()
              .slice(0, 10);
            const min = byDate.get(date) ?? 0;
            return (
              <View
                key={date}
                style={{
                  width: 29,
                  height: 29,
                  borderRadius: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: min ? (min >= 60 ? c.accent : c.activity) : c.line,
                }}
              >
                <Text style={{ fontSize: 10, color: min >= 60 ? c.onAction : min ? c.onActivity : c.muted }}>
                  {Number(date.slice(-2))}
                </Text>
              </View>
            );
          })}
        </View>
      </Card>
      <Text style={[styles.section, { color: c.ink }]}>
        Badges · {(badges.data?.badges ?? []).filter((b: any) => b.earned).length}/
        {badges.data?.badges?.length ?? 0} earned
      </Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {(badges.data?.badges ?? []).map((b: any) => (
          <Card
            key={b.slug}
            style={{ width: '30%', opacity: b.earned ? 1 : 0.45, alignItems: 'center', padding: 10 }}
          >
            <Text style={{ fontSize: 25 }}>{tierIcon[b.tier] ?? '🏅'}</Text>
            <Text style={[styles.body, { color: c.ink, textAlign: 'center', fontWeight: '700' }]}>
              {b.name}
            </Text>
            <Text style={[styles.body, { color: c.muted, textAlign: 'center', fontSize: 11 }]}>
              {b.earned ? 'Earned' : 'Locked'}
            </Text>
          </Card>
        ))}
      </View>

      <Text style={[styles.section, { color: c.ink }]}>Recent sessions</Text>
      {(sessions.data?.sessions ?? []).slice(0, 3).map((s: any) => (
        <Card key={s.id}>
          <View style={[styles.row, { justifyContent: 'space-between' }]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.body, { color: c.ink, fontWeight: '800' }]}>
                {s.room?.name ?? 'Solo focus'}
              </Text>
              <Text style={[styles.body, { color: c.muted }]}>
                {s.mode === 'pomodoro' ? 'Pomodoro · ' : ''}
                {s.durationMin ?? 0} {s.durationMin === 1 ? 'minute' : 'minutes'}
              </Text>
              {s.note ? (
                <Text style={[styles.body, { color: c.muted, fontStyle: 'italic' }]}>{s.note}</Text>
              ) : null}
            </View>
            <Text style={[styles.body, { color: c.accentStrong, fontWeight: '800' }]}>
              +{s.xpEarned ?? 0} XP
            </Text>
          </View>
        </Card>
      ))}
      {referrals.data?.code ? (
        <Card>
          <Text style={[styles.section, { color: c.ink, marginTop: 0 }]}>Refer a friend</Text>
          <Text style={[styles.body, { color: c.muted }]}>
            Code: {referrals.data.code} · {referrals.data.referredCount} signed up ·{' '}
            {referrals.data.firstSessionCount} first sessions
          </Text>
        </Card>
      ) : null}
      <Button
        title="Sign out"
        variant="danger"
        onPress={() =>
          Alert.alert('Sign out?', 'You can sign in again anytime.', [
            { text: 'Cancel' },
            { text: 'Sign out', style: 'destructive', onPress: () => void signOut() },
          ])
        }
      />
    </ScrollView>
  );
}
function Stat({ label, value }: { label: string; value: string }) {
  const c = useAppColors();
  return (
    <Card style={{ flex: 1, padding: 10 }}>
      <Text style={[styles.body, { color: c.muted, fontSize: 11 }]}>{label}</Text>
      <Text style={[styles.section, { color: c.ink, marginTop: 4, marginBottom: 0, fontSize: 18 }]}>
        {value}
      </Text>
    </Card>
  );
}
