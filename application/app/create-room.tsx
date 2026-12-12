import React, { useRef, useState } from 'react';
import { Alert, ScrollView, Switch, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAppColors } from '../lib/theme';
import { Button, Card, Field, styles } from '../components/ui';

export default function CreateRoom() {
  const c = useAppColors();
  const { communitySlug } = useLocalSearchParams<{ communitySlug?: string }>();
  const cache = useQueryClient();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [capacity, setCapacity] = useState('12');
  const [isPrivate, setPrivate] = useState(false);
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    if (busy.current) return;
    const maxParticipants = Number(capacity);
    if (!Number.isInteger(maxParticipants) || maxParticipants < 2 || maxParticipants > 500) {
      Alert.alert('Check the room capacity', 'Enter a whole number between 2 and 500.');
      return;
    }
    busy.current = true;
    setSaving(true);
    try {
      const { room } = await api.post<{ room: { id: string } }>('/rooms', {
        name: name.trim(), description: description.trim(), communitySlug, isPrivate, maxParticipants,
      });
      void cache.invalidateQueries();
      router.replace({ pathname: '/room/[id]', params: { id: room.id } });
    } catch (error) {
      Alert.alert('Could not create room', error instanceof Error ? error.message : 'Try again.');
    } finally {
      busy.current = false;
      setSaving(false);
    }
  };
  return <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={styles.content}>
    <Button title="Back" variant="ghost" onPress={() => router.back()} />
    <Text style={[styles.title, { color: c.ink }]}>Create a room</Text>
    <Card style={{ marginTop: 24 }}>
      <Field label="Room name" value={name} onChangeText={setName} maxLength={80} placeholder="Quiet evening focus" />
      <Field label="Description" value={description} onChangeText={setDescription} multiline maxLength={500} />
      <Field label="Participant limit" value={capacity} onChangeText={setCapacity} keyboardType="number-pad" />
      <View style={[styles.row, { marginBottom: 16 }]}>
        <Text style={[styles.body, {flex: 1, color:c.ink}]}>Private · hide from discovery</Text>
        <Switch accessibilityLabel="Private room" value={isPrivate} onValueChange={setPrivate} trackColor={{true:c.accent}} />
      </View>
      <Button title="Create room" onPress={submit} loading={saving} disabled={name.trim().length < 3} />
    </Card>
  </ScrollView>;
}
