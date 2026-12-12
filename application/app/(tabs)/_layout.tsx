import { Tabs } from 'expo-router';
import { BookOpen, Timer, Video, Users, UserRound, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppColors } from '../../lib/theme';
import { useReducedMotion } from '../../lib/motion';

const tabs = [
  { name: 'index', title: 'Today', Icon: BookOpen },
  { name: 'study', title: 'Study', Icon: Timer },
  { name: 'rooms', title: 'Rooms', Icon: Video },
  { name: 'communities', title: 'Groups', Icon: Users },
  { name: 'profile', title: 'Profile', Icon: UserRound },
];

export default function TabsLayout() {
  const c = useAppColors();
  const reduced = useReducedMotion();
  const { bottom } = useSafeAreaInsets();
  return <Tabs screenOptions={{
    headerShown: false,
    animation: reduced ? 'none' : 'fade',
    sceneStyle: { backgroundColor: c.canvas },
    tabBarActiveTintColor: c.accentStrong,
    tabBarInactiveTintColor: c.muted,
    tabBarStyle: { height: 61 + bottom, paddingBottom: bottom + 3, backgroundColor: c.surface, borderTopColor: c.line },
    tabBarLabelStyle: nav.label,
    tabBarLabelPosition: 'below-icon',
  }}>
    {tabs.map(({ name, title, Icon }) => <Tabs.Screen key={name} name={name} options={{
      title,
      tabBarAccessibilityLabel: name === 'communities' ? 'Communities' : title,
      tabBarIcon: ({ color, focused }) => <TabIcon Icon={Icon} color={color} background={focused ? c.tint : 'transparent'} />,
    }} />)}
  </Tabs>;
}

function TabIcon({ Icon, color, background }: { Icon: LucideIcon; color: string; background: string }) {
  return <View style={[nav.icon, { backgroundColor: background }]}><Icon color={color} size={19} strokeWidth={2} /></View>;
}

const nav = StyleSheet.create({
  icon: { width: 48, height: 29, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  label: { fontSize: 11, fontWeight: '700' },
});
