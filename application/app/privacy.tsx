import { ScrollView, Text } from 'react-native';
import { router } from 'expo-router';
import { useAppColors } from '../lib/theme';
import { Button, Card, styles } from '../components/ui';

export default function Privacy() {
  const c = useAppColors();
  return (
    <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={styles.content}>
      <Button title="Back" variant="ghost" onPress={() => router.back()} />
      <Text style={[styles.title, { color: c.ink, marginBottom: 20 }]}>Privacy & guidelines</Text>
      {[
        [
          'Study rooms',
          'Your microphone stays off. Turn on video only when you are comfortable sharing it with the room. Private recordings are available in Profile.',
        ],
        [
          'Your profile',
          'Other learners can see your public name, exam goal, bio, badges and study totals. Keep personal contact details out of your profile and chat.',
        ],
        [
          'Respect other learners',
          'Keep chat focused on studying. You can block or report harassment, spam or impersonation from a learner’s profile.',
        ],
        [
          'Room access',
          'Free minutes are shared across rooms over a rolling 24 hours. Check your reset time, current plan and payments in Settings.',
        ],
      ].map(([title, body]) => (
        <Card key={title}>
          <Text style={[styles.section, { color: c.ink, marginTop: 0 }]}>{title}</Text>
          <Text style={[styles.body, { color: c.muted }]}>{body}</Text>
        </Card>
      ))}
    </ScrollView>
  );
}
