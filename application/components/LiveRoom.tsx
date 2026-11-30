import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import * as ReactNative from 'react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LiveKitRoom, useLocalParticipant, useTracks, VideoTrack } from '@livekit/react-native';
import { LocalVideoTrack, Track } from 'livekit-client';
import { useAppColors } from '../lib/theme';

const { Animated, PanResponder, useWindowDimensions } = ReactNative as any;

type Props = { cameraLocked?: boolean; url: string; token: string; disconnectRequested?: boolean; onConnected?: () => void; onDisconnected?: () => void; onError?: (error: Error) => void; onCameraChanged?: (enabled: boolean) => void };
export type LiveRoomHandle = { toggleCamera: () => Promise<void>; flipCamera: () => Promise<void>; };

export const LiveRoom = forwardRef<LiveRoomHandle, Props>(function LiveRoom({ url, token, disconnectRequested = false, cameraLocked = false, onConnected, onDisconnected, onError, onCameraChanged }, ref) {
  return <LiveKitRoom serverUrl={url} token={token} connect audio={false} video={false} options={{ adaptiveStream: true }} onConnected={onConnected} onDisconnected={onDisconnected} onError={onError}><RoomSurface ref={ref} cameraLocked={cameraLocked} disconnectRequested={disconnectRequested} onCameraChanged={onCameraChanged} /></LiveKitRoom>;
});

const RoomSurface = forwardRef<LiveRoomHandle, { disconnectRequested: boolean; cameraLocked: boolean; onCameraChanged?: (enabled: boolean) => void }>(function RoomSurface({ disconnectRequested, cameraLocked, onCameraChanged }, ref) {
  const c = useAppColors();
  const { width, height } = useWindowDimensions();
  const { localParticipant, isCameraEnabled } = useLocalParticipant();
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }]).filter((track: any) => Boolean(track?.publication?.track ?? track?.track));
  const localTrack = tracks.find((track: any) => Boolean(track?.participant?.isLocal));
  const remoteTracks = tracks.filter((track: any) => !track?.participant?.isLocal);
  const [busy, setBusy] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [localHidden, setLocalHidden] = useState(false);
  const pipSize = { width: 132, height: 176 };
  const pipPosition = useRef({ x: Math.max(12, width - pipSize.width - 18), y: 94 });
  const pipOffset = useRef(new Animated.ValueXY(pipPosition.current)).current;
  const dragStart = useRef(pipPosition.current);
  useEffect(() => { localParticipant?.setMicrophoneEnabled(false).catch(() => undefined); }, [localParticipant]);
  useEffect(() => { if (disconnectRequested) localParticipant?.setCameraEnabled(false).catch(() => undefined); }, [disconnectRequested, localParticipant]);
  const toggleCamera = async () => { if (!localParticipant || busy || cameraLocked) return; setBusy(true); try { const next = !isCameraEnabled; await localParticipant.setCameraEnabled(next, { facingMode }); onCameraChanged?.(next); } finally { setBusy(false); } };
  const flipCamera = async () => { if (!localParticipant || busy || !isCameraEnabled) return; setBusy(true); try { const next = facingMode === 'user' ? 'environment' : 'user'; const track = localParticipant.getTrackPublication(Track.Source.Camera)?.track; if (!(track instanceof LocalVideoTrack)) throw new Error('Camera is not ready.'); await track.restartTrack({ facingMode: next }); setFacingMode(next); } finally { setBusy(false); } };
  useImperativeHandle(ref, () => ({ toggleCamera, flipCamera }), [busy, cameraLocked, facingMode, isCameraEnabled, localParticipant, onCameraChanged]);
  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { dragStart.current = pipPosition.current; },
    onPanResponderMove: (_event: any, gesture: any) => {
      const x = Math.min(Math.max(8, dragStart.current.x + gesture.dx), Math.max(8, width - pipSize.width - 8));
      const y = Math.min(Math.max(72, dragStart.current.y + gesture.dy), Math.max(72, height - pipSize.height - 92));
      pipPosition.current = { x, y }; pipOffset.setValue({ x, y });
    },
    onPanResponderRelease: () => { dragStart.current = pipPosition.current; },
  }), [height, pipOffset, width]);
  const columns = remoteTracks.length > 1 ? 2 : 1;
  return <View style={styles.surface}>
    <View style={styles.grid}>
      {remoteTracks.length ? remoteTracks.map((track, index) => <View key={track.publication?.trackSid ?? track.participant.identity ?? index} style={[styles.tile, { width: `${100 / columns}%`, height: remoteTracks.length > 1 ? '50%' : '100%' }]}><VideoTrack trackRef={track as any} style={styles.video} /><View style={styles.name}><Text numberOfLines={1} style={styles.nameText}>{track.participant.name || track.participant.identity || 'Learner'}</Text></View></View>) : <View style={styles.empty}><Text style={styles.emptyTitle}>No other cameras yet</Text><Text style={styles.emptyText}>{isCameraEnabled ? 'You are visible in your floating video tile.' : 'Turn on your camera when you are ready.'}</Text></View>}
    </View>
    {localTrack && !localHidden && <Animated.View style={[styles.pip, { width: pipSize.width, height: pipSize.height }, { transform: pipOffset.getTranslateTransform() }]} {...panResponder.panHandlers}><VideoTrack trackRef={localTrack as any} style={styles.pipVideo} /><View style={styles.pipLabel}><Text numberOfLines={1} style={styles.pipLabelText}>You</Text></View><Pressable onPress={() => setLocalHidden(true)} style={styles.pipHide}><Text style={styles.pipHideText}>×</Text></Pressable><Text style={styles.pipHint}>Drag</Text></Animated.View>}
    {localTrack && localHidden && <Pressable onPress={() => setLocalHidden(false)} style={styles.restorePip}><Text style={styles.restorePipText}>Show my video</Text></Pressable>}
    <View style={styles.cameraPill}><View style={[styles.dot, { backgroundColor: isCameraEnabled ? c.emerald : '#f0ad4e' }]} /><Text style={styles.pillText}>{isCameraEnabled ? 'Camera on' : 'Camera off'} · audio disabled</Text></View>
    <Pressable onPress={() => void toggleCamera().catch(() => ReactNative.Alert.alert('Camera unavailable', 'Check camera permission and try again.'))} disabled={busy || cameraLocked} style={[styles.cameraButton, { backgroundColor: c.emerald, opacity: busy ? 0.6 : 1 }]}><Text style={[styles.cameraButtonText, { color: c.onAction }]}>{isCameraEnabled ? 'Turn camera off' : 'Turn camera on'}</Text></Pressable>
  </View>;
});

const styles = StyleSheet.create({
  surface: { flex: 1, backgroundColor: '#071411', minHeight: 420 },
  grid: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'stretch' },
  tile: { height: '50%', padding: 2, backgroundColor: '#071411' },
  video: { flex: 1, width: '100%', height: '100%', backgroundColor: '#0c211a' },
  pip: { position: 'absolute', borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: '#fff', backgroundColor: '#0c211a', elevation: 12, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  pipVideo: { width: '100%', height: '100%', backgroundColor: '#0c211a' },
  pipLabel: { position: 'absolute', left: 8, bottom: 8, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 8, backgroundColor: 'rgba(0,0,0,.7)' },
  pipLabelText: { color: '#fff', fontSize: 11, fontWeight: '800' },
  pipHide: { position: 'absolute', top: 6, right: 6, width: 27, height: 27, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,.72)' },
  pipHideText: { color: '#fff', fontSize: 20, lineHeight: 22, fontWeight: '700' },
  pipHint: { position: 'absolute', right: 8, bottom: 8, color: '#fff', fontSize: 9, fontWeight: '700', opacity: 0.8 },
  restorePip: { position: 'absolute', right: 14, bottom: 96, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, backgroundColor: 'rgba(0,0,0,.78)' },
  restorePipText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  name: { position: 'absolute', left: 12, bottom: 12, maxWidth: '78%', paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: 'rgba(0,0,0,.62)' },
  nameText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { color: '#fff', fontSize: 22, fontWeight: '800' },
  emptyText: { color: '#b7c8c0', marginTop: 8 },
  cameraPill: { position: 'absolute', top: 14, left: 14, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: 'rgba(0,0,0,.62)' },
  dot: { width: 8, height: 8, borderRadius: 8, marginRight: 7 },
  pillText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  // Keep the camera control below the room header overlay so it remains visible
  // in the native participant grid on smaller Android screens.
  cameraButton: { position: 'absolute', right: 14, top: 64, paddingHorizontal: 13, paddingVertical: 10, borderRadius: 20 },
  cameraButtonText: { fontSize: 12, fontWeight: '800' },
});
