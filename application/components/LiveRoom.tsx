import React, { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { Animated, PanResponder, useWindowDimensions, ScrollView, PermissionsAndroid, Platform } from 'react-native';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { LiveKitRoom, useLocalParticipant, useTracks, VideoTrack } from '@livekit/react-native';
import { LocalVideoTrack, Track } from 'livekit-client';
import { useAppColors } from '../lib/theme';

export type VideoPolicy = { captureWidthPx:number; captureHeightPx:number; maxFramerate:number; maxBitrateBps:number };

type Props = { policy?:VideoPolicy; cameraLocked?: boolean; url: string; token: string; disconnectRequested?: boolean; onConnected?: () => void; onDisconnected?: () => void; onError?: (error: Error) => void; onCameraChanged?: (enabled: boolean) => void };
export type LiveRoomHandle = { toggleCamera: () => Promise<void>; flipCamera: () => Promise<void>; };

export const LiveRoom = forwardRef<LiveRoomHandle, Props>(function LiveRoom({ policy, url, token, disconnectRequested = false, cameraLocked = false, onConnected, onDisconnected, onError, onCameraChanged }, ref) {
  const roomOptions = useMemo(()=>({
    adaptiveStream:true,
    dynacast:true,
    videoCaptureDefaults:policy?{resolution:{width:policy.captureWidthPx,height:policy.captureHeightPx,frameRate:policy.maxFramerate}}:undefined,
    publishDefaults:policy?{videoEncoding:{maxBitrate:policy.maxBitrateBps,maxFramerate:policy.maxFramerate}}:undefined,
  }),[policy]);
  return <LiveKitRoom serverUrl={url} token={token} connect audio={false} video={false} options={roomOptions} onConnected={onConnected} onDisconnected={onDisconnected} onError={onError}><RoomSurface ref={ref} cameraLocked={cameraLocked} disconnectRequested={disconnectRequested} onCameraChanged={onCameraChanged} /></LiveKitRoom>;
});

const RoomSurface = forwardRef<LiveRoomHandle, { disconnectRequested: boolean; cameraLocked: boolean; onCameraChanged?: (enabled: boolean) => void }>(function RoomSurface({ disconnectRequested, cameraLocked, onCameraChanged }, ref) {
  const c = useAppColors();
  const { width } = useWindowDimensions();
  const [height, setHeight] = useState(400);
  const { localParticipant, isCameraEnabled } = useLocalParticipant();
  const tracks = useTracks([{ source: Track.Source.Camera, withPlaceholder: true }]);
  const localTrack = tracks.find((track: any) => track.participant.isLocal && track.publication?.track && isCameraEnabled);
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
  const toggleCamera = async () => { if (!localParticipant || busy || cameraLocked) return; setBusy(true); try { const next = !isCameraEnabled;
    if (next && Platform.OS === 'android' && await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.CAMERA) !== PermissionsAndroid.RESULTS.GRANTED) {
      throw new Error('Allow camera access in Android settings to share video.');
    }
    if (next) setLocalHidden(false); await localParticipant.setCameraEnabled(next, { facingMode }); onCameraChanged?.(next); } finally { setBusy(false); } };
  const flipCamera = async () => { if (!localParticipant || busy || !isCameraEnabled) return; setBusy(true); try { const next = facingMode === 'user' ? 'environment' : 'user'; const track = localParticipant.getTrackPublication(Track.Source.Camera)?.track; if (!(track instanceof LocalVideoTrack)) throw new Error('Camera is not ready.'); await track.restartTrack({ facingMode: next }); setFacingMode(next); } finally { setBusy(false); } };
  useImperativeHandle(ref, () => ({ toggleCamera, flipCamera }), [busy, cameraLocked, facingMode, isCameraEnabled, localParticipant, onCameraChanged]);
  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => true,
    onPanResponderGrant: () => { dragStart.current = pipPosition.current; },
    onPanResponderMove: (_event: any, gesture: any) => {
      const x = Math.min(Math.max(8, dragStart.current.x + gesture.dx), Math.max(8, width - pipSize.width - 8));
      const y = Math.min(Math.max(72, dragStart.current.y + gesture.dy), Math.max(72, height - pipSize.height - 8));
      pipPosition.current = { x, y }; pipOffset.setValue({ x, y });
    },
    onPanResponderRelease: () => { dragStart.current = pipPosition.current; },
  }), [height, pipOffset, width]);
  const columns = remoteTracks.length > 1 ? 2 : 1;
  return <View style={styles.surface} onLayout={event=>setHeight(event.nativeEvent.layout.height)}>
    <ScrollView contentContainerStyle={[styles.grid,{minHeight:height}]}>
      {remoteTracks.length ? remoteTracks.map((track, index) => <View key={track.publication?.trackSid ?? track.participant.identity ?? index} style={[styles.tile, { width: `${100 / columns}%`, height: remoteTracks.length > 1 ? Math.max(155,height/2) : height }]}>{track.publication?.track && !track.publication.isMuted ? <VideoTrack trackRef={track as any} style={styles.video} /> : <View style={[styles.empty,{backgroundColor:'#232849'}]}><Text style={styles.emptyTitle}>{(track.participant.name || 'Learner').slice(0,1)}</Text><Text style={styles.emptyText}>Camera off</Text></View>}<View style={styles.name}><Text numberOfLines={1} style={styles.nameText}>{track.participant.name || track.participant.identity || 'Learner'}</Text></View></View>) : <View style={styles.empty}><Text style={styles.emptyTitle}>You’re first here</Text><Text style={styles.emptyText}>{isCameraEnabled ? 'You are visible in your floating video tile.' : 'Others will appear here as they join.'}</Text></View>}
    </ScrollView>
    {localTrack && !localHidden && <Animated.View style={[styles.pip, { width: pipSize.width, height: pipSize.height }, { transform: pipOffset.getTranslateTransform() }]} {...panResponder.panHandlers}><VideoTrack trackRef={localTrack as any} style={styles.pipVideo} /><View style={styles.pipLabel}><Text numberOfLines={1} style={styles.pipLabelText}>You</Text></View><Pressable onPress={() => setLocalHidden(true)} style={styles.pipHide}><Text style={styles.pipHideText}>×</Text></Pressable><Text style={styles.pipHint}>Drag</Text></Animated.View>}
    {localTrack && localHidden && <Pressable onPress={() => setLocalHidden(false)} style={styles.restorePip}><Text style={styles.restorePipText}>Show my video</Text></Pressable>}
    <View style={styles.cameraPill}><View style={[styles.dot, { backgroundColor: isCameraEnabled ? c.accent : '#f0ad4e' }]} /><Text style={styles.pillText}>{isCameraEnabled ? 'Camera on' : 'Camera off'} · audio disabled</Text></View>
  </View>;
});

const styles = StyleSheet.create({
  surface: { flex: 1, backgroundColor: '#12162E' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', alignContent: 'stretch' },
  tile: { height: '50%', padding: 2, backgroundColor: '#12162E' },
  video: { flex: 1, width: '100%', height: '100%', backgroundColor: '#232849' },
  pip: { position: 'absolute', borderRadius: 16, overflow: 'hidden', borderWidth: 2, borderColor: '#fff', backgroundColor: '#232849', elevation: 12, shadowColor: '#000', shadowOpacity: 0.35, shadowRadius: 8, shadowOffset: { width: 0, height: 3 } },
  pipVideo: { width: '100%', height: '100%', backgroundColor: '#232849' },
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
  emptyText: { color: '#C2C8E8', marginTop: 8 },
  cameraPill: { position: 'absolute', top: 14, left: 14, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 20, backgroundColor: 'rgba(0,0,0,.62)' },
  dot: { width: 8, height: 8, borderRadius: 8, marginRight: 7 },
  pillText: { color: '#fff', fontSize: 12, fontWeight: '700' },
});
