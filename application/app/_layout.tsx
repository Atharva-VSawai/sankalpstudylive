import { PassReward } from '../components/PassReward';
import { MotionProvider, useReducedMotion } from '../lib/motion';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Stack, usePathname } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { AuthProvider, useAuth } from '../lib/auth';
import { useAppColors } from '../lib/theme';
import { Loading } from '../components/ui';
import '../lib/polyfills';
import { registerGlobals } from '@livekit/react-native';
registerGlobals();
const client = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: 1 } } });
function Navigation() {
  const c = useAppColors();
  const { top } = useSafeAreaInsets();
  const inRoom = usePathname().startsWith('/room/');
  const reduced = useReducedMotion();
  const { me, loading } = useAuth();
  if (loading) return <Loading />;
  return <>
    <StatusBar style={c.dark ? 'light' : 'dark'} />
    <Stack screenOptions={{ headerShown: false, animation: reduced ? 'none' : 'fade_from_bottom', contentStyle: { backgroundColor: c.canvas } }}>
      <Stack.Screen name="index" />
      <Stack.Screen name="login" />
      <Stack.Screen name="privacy" />
      <Stack.Protected guard={!!me}>
        <Stack.Screen name="onboarding" />
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="room/[id]" />
        <Stack.Screen name="community/[slug]" />
        <Stack.Screen name="session-summary/[id]" />
        <Stack.Screen name="create-room" />
        <Stack.Screen name="settings" />
        <Stack.Screen name="notifications" />
        <Stack.Screen name="pricing" />
        <Stack.Screen name="leaderboard" />
        <Stack.Screen name="journal" />
        <Stack.Screen name="friends" />
        <Stack.Screen name="learner" />
        <Stack.Screen name="timelapses" />
      </Stack.Protected>
    </Stack>
    {!inRoom && <View pointerEvents="none" style={{position:'absolute',top:0,left:0,right:0,height:top,backgroundColor:c.canvas}}/>}
    {me && <PassReward key={me.id} userId={me.id} />}
  </>;
}

export default function Layout() {
  return <QueryClientProvider client={client}><AuthProvider><MotionProvider><Navigation /></MotionProvider></AuthProvider></QueryClientProvider>;
}
