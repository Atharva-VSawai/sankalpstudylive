import { useAmbientSounds } from "../../components/AmbientSounds";
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Hourglass, Play, Square, Timer } from 'lucide-react-native';
import { Button, Card, FadeIn, Field, styles } from '../../components/ui';
import { router, useFocusEffect } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { api } from '../../lib/api';
import { useAppColors } from '../../lib/theme';

type Pomodoro = { focusMin: number; breakMin: number; longBreakMin: number; rounds: number };
const defaults: Pomodoro = { focusMin: 25, breakMin: 5, longBreakMin: 15, rounds: 4 };
export default function Study() {
  const queryClient = useQueryClient();
  const { top } = useSafeAreaInsets();
  const busy = useRef(false);
  const [mode, setMode] = useState<'focus' | 'pomodoro'>('focus');
  const c = useAppColors(); const [running, setRunning] = useState(false); const [seconds, setSeconds] = useState(0); const [note, setNote] = useState(''); const [starting, setStarting] = useState(false); const [stopping, setStopping] = useState(false);
  const sessionIdRef = useRef<string | null>(null); const startedAtRef = useRef<number | null>(null);
  const [config, setConfig] = useState<Pomodoro>(defaults); const [draft, setDraft] = useState<Pomodoro>(defaults); const [saving, setSaving] = useState(false);
  useEffect(() => { api.get<{ config: Pomodoro }>('/pomodoro/settings').then(r => { setConfig(r.config); setDraft(r.config); }).catch(() => undefined); }, []);
  useEffect(() => { if (!running) return; const tick = () => { const at = startedAtRef.current; if (at) setSeconds(Math.max(0, Math.floor((Date.now() - at) / 1000))); }; tick(); const id = setInterval(tick, 1000); return () => clearInterval(id); }, [running]);
  const sounds = useAmbientSounds(running);
  const [checking,setChecking]=useState(true);
  const [activeRoom,setActiveRoom]=useState<string>();
  useFocusEffect(React.useCallback(()=>{
    let current=true;
    setChecking(true);
    api.get<{session:{id:string;startedAt:string;roomId:string|null}|null}>('/study/sessions',{active:true}).then(({session})=>{
      if(!current||busy.current)return;
      setActiveRoom(session?.roomId??undefined);
      if(!session || session.roomId){
        sessionIdRef.current=null;
        startedAtRef.current=null;
        setRunning(false);
        setSeconds(0);
      }else{
        if(session.id!==sessionIdRef.current)setMode('focus');
        sessionIdRef.current=session.id;
        startedAtRef.current=Date.parse(session.startedAt);
        setSeconds(Math.max(0,Math.floor((Date.now()-startedAtRef.current)/1000)));
        setRunning(true);
      }
    }).catch(()=>{if(current) Alert.alert('Session unavailable','Check your connection and reopen Study to sync.');})
      .finally(()=>{if(current)setChecking(false);});
    return ()=>{current=false;};
  },[]));
  const start = async () => {
    if (busy.current || sessionIdRef.current) return;
    busy.current = true;
    setStarting(true);
    try {
      const result = await api.post<{ sessionId: string; startedAt: string }>('/study/sessions', { mode, preventOverlap:true });
      sessionIdRef.current = result.sessionId;
      startedAtRef.current = Date.parse(result.startedAt);
      setSeconds(0);
      setRunning(true);
    } catch (error) {
      Alert.alert('Could not start session', error instanceof Error ? error.message : 'Try again.');
    } finally {
      busy.current = false;
      setStarting(false);
    }
  };

  const stop = async () => {
    const sessionId = sessionIdRef.current;
    if (!sessionId || busy.current) return;
    busy.current = true;
    setStopping(true);
    try {
      await api.post(`/study/sessions/${sessionId}/stop`);
      sessionIdRef.current = null;
      startedAtRef.current = null;
      setRunning(false);
      setSeconds(0);
      let reflectionPending = false;
      if (note.trim()) {
        try {
          await api.patch(`/study/sessions/${sessionId}/note`, { note: note.trim() });
        } catch {
          reflectionPending = true;
        }
      }
      void queryClient.invalidateQueries();
      setNote('');
      router.push({ pathname: '/session-summary/[id]', params: { id: sessionId, ...(reflectionPending ? { draft: note.trim() } : {}) } });
    } catch (error) {
      Alert.alert('Could not finish session', error instanceof Error ? error.message : 'Try ending the session again.');
    } finally {
      busy.current = false;
      setStopping(false);
    }
  };
  const savePomodoro = async () => { setSaving(true); try { const r = await api.put<{ config: Pomodoro }>('/pomodoro/settings', draft); setConfig(r.config); Alert.alert('Pomodoro saved', 'These settings are used for your next focus cycle.'); } catch (e: any) { Alert.alert('Could not save Pomodoro', e.message); } finally { setSaving(false); } };
  const clock = mode === 'pomodoro' ? Math.max(0, config.focusMin * 60 - seconds) : seconds;
  const time = `${String(Math.floor(clock / 3600)).padStart(2, '0')}:${String(Math.floor(clock / 60) % 60).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')}`;
  const status = !running ? 'Ready when you are' : mode === 'pomodoro' && clock === 0 ? 'Focus interval complete' : 'Session in progress';
  const modeLocked = running || starting || stopping;
  return <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={[styles.content, { paddingTop: top + 22 }]} keyboardShouldPersistTaps="handled">
    <FadeIn>
      <Text accessibilityRole="header" style={[styles.title, { color: c.ink }]}>Study timer</Text>
      <Text style={[styles.subtitle, { color: c.muted, marginTop: 4 }]}>Choose an open timer or a timed focus block.</Text>
      <View style={[study.selector, { backgroundColor: c.tint }]}>
        {(['focus', 'pomodoro'] as const).map((option) => {
          const selected = mode === option;
          const Icon = option === 'focus' ? Timer : Hourglass;
          const color = selected ? c.accentStrong : c.muted;
          return <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected, disabled: modeLocked }}
            disabled={modeLocked}
            onPress={() => setMode(option)}
            style={({ pressed }: { pressed: boolean }) => [study.mode, { opacity: pressed ? 0.75 : 1, backgroundColor: selected ? c.surface : 'transparent' }]}
          >
            <Icon size={17} color={color} />
            <Text style={[study.modeLabel, { color }]}>{option === 'focus' ? 'Open timer' : 'Pomodoro'}</Text>
          </Pressable>;
        })}
      </View>
    </FadeIn>
    {activeRoom && <Button title="View active study room" onPress={()=>router.push('/room/'+activeRoom)} />}
    <FadeIn delay={60}>
      <View style={[study.timer, { backgroundColor: c.hero }]}>
        <View style={[study.clockFace, { borderColor: running ? c.heroAccent : c.heroLine }]}>
          <Timer size={25} color={c.heroAccent} />
          <Text style={[study.clock, { color: c.heroInk }]} adjustsFontSizeToFit numberOfLines={1} minimumFontScale={0.6}>{time}</Text>
          <Text style={[styles.body, { color: c.heroMuted, textAlign: 'center' }]}>{mode === 'pomodoro' ? 'Time remaining' : 'Time elapsed'}</Text>
        </View>
        <FadeIn key={status}>
          <Text accessibilityLiveRegion="polite" style={[study.status, { color: running ? c.heroAccent : c.heroMuted }]}>{status}</Text>
        </FadeIn>
        <Button title={running ? 'Finish session' : 'Start focus'} variant="hero" icon={running ? <Square size={16} color={c.hero} /> : <Play size={16} color={c.hero} />} onPress={running ? stop : start} disabled={checking||!!activeRoom} loading={starting || stopping} />
      </View>
    </FadeIn>
    {running && sounds}
    <Text accessibilityRole="header" style={[styles.section, { color: c.ink }]}>Session reflection</Text>
    <Field label="Notes (optional)" value={note} onChangeText={setNote} multiline placeholder="What did you work on?" />
    {mode==="pomodoro" && !running && <><Text accessibilityRole="header" style={[styles.section, { color: c.ink }]}>Pomodoro settings</Text><Card><Text style={[styles.body, { color: c.muted, marginBottom: 12 }]}>Focus {config.focusMin}m · break {config.breakMin}m · long break {config.longBreakMin}m · {config.rounds} rounds</Text><Field label="Focus minutes" value={String(draft.focusMin)} onChangeText={(v: string) => setDraft({ ...draft, focusMin: Number(v) || 0 })} keyboardType="number-pad" /><Field label="Break minutes" value={String(draft.breakMin)} onChangeText={(v: string) => setDraft({ ...draft, breakMin: Number(v) || 0 })} keyboardType="number-pad" /><Field label="Long break minutes" value={String(draft.longBreakMin)} onChangeText={(v: string) => setDraft({ ...draft, longBreakMin: Number(v) || 0 })} keyboardType="number-pad" /><Field label="Rounds" value={String(draft.rounds)} onChangeText={(v: string) => setDraft({ ...draft, rounds: Number(v) || 0 })} keyboardType="number-pad" /><Button title="Save Pomodoro settings" variant="secondary" onPress={savePomodoro} loading={saving} /></Card></>}
  </ScrollView>;
}

const study = StyleSheet.create({
  selector: { flexDirection: 'row', borderRadius: 17, borderCurve: 'continuous', padding: 4, gap: 4, marginTop: 20, marginBottom: 14 },
  mode: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 46, paddingHorizontal: 6, paddingVertical: 8, borderRadius: 13, borderCurve: 'continuous' },
  modeLabel: { fontSize: 14, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  timer: { borderRadius: 26, borderCurve: 'continuous', padding: 18, gap: 16 },
  clockFace: { width: '100%', maxWidth: 240, minHeight: 200, alignSelf: 'center', borderWidth: 1, borderRadius: 25, borderCurve: 'continuous', padding: 12, gap: 7, justifyContent: 'center', alignItems: 'center' },
  clock: { fontSize: 44, fontVariant: ['tabular-nums'], fontWeight: '800', letterSpacing: -1, textAlign: 'center', alignSelf: 'stretch' },
  status: { fontSize: 14, fontWeight: '700', textAlign: 'center' },
});
