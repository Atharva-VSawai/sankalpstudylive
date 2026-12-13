import { useCallback, useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useIsFocused } from '@react-navigation/native';
import { useAppColors } from '../lib/theme';
import { Button, Card, styles } from './ui';

const tracks = [
  { label: 'Rain', source: require('../assets/ambient/rain.mp3') },
  { label: 'Waves', source: require('../assets/ambient/waves.mp3') },
  { label: 'Brown noise', source: require('../assets/ambient/brown.mp3') },
  { label: 'White noise', source: require('../assets/ambient/white.mp3') },
];

// Keep the player on the screen so closing its modal doesn't end playback.
export function useAmbientSounds(enabled: boolean) {
  const c = useAppColors();
  const player = useAudioPlayer(null, { updateInterval: 1000 });
  const { playing } = useAudioPlayerStatus(player);
  const [selected, setSelected] = useState<number>();
  const [volume, setVolume] = useState(4);
  const stop = useCallback(() => {
    player.pause();
    setSelected(undefined);
  }, [player]);
  const focused = useIsFocused();
  useEffect(() => { if (!enabled || !focused) stop(); }, [enabled, focused, stop]);

  function pick(index: number) {
    if (selected === index && playing) return stop();
    player.replace(tracks[index].source);
    player.loop = true;
    player.volume = volume / 10;
    player.play();
    setSelected(index);
  }
  function adjust(next: number) {
    player.volume = next / 10;
    setVolume(next);
  }

  return <Card style={{ gap: 12 }}>
    <Text style={[styles.section, { color: c.ink, marginTop: 0 }]}>Ambient sounds</Text>
    <Text style={{ color: c.muted }}>{playing && selected !== undefined ? 'Playing · ' + tracks[selected].label : 'Only you hear these sounds.'}</Text>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {tracks.map(({ label }, index) => <View key={label} style={{ flexGrow: 1, flexBasis: '45%' }}>
        <Button title={label} variant={playing && selected === index ? 'primary' : 'secondary'} onPress={() => pick(index)} />
      </View>)}
    </View>
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      <Button title="−" variant="secondary" disabled={volume <= 1} onPress={() => adjust(volume - 1)} />
      <Text style={{ color: c.ink }}>Volume {volume * 10}%</Text>
      <Button title="+" variant="secondary" disabled={volume >= 10} onPress={() => adjust(volume + 1)} />
    </View>
    {selected !== undefined && <Button title="Stop sounds" variant="ghost" onPress={stop} />}
  </Card>;
}
