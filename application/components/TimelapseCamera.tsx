import React, { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';

export type TimelapseCameraHandle = { stop: () => void };
type Props = { onComplete: (uri: string) => void; onError: (message: string) => void };

export const TimelapseCamera = forwardRef<TimelapseCameraHandle, Props>(function TimelapseCamera({ onComplete, onError }, ref) {
  const camera = useRef<CameraView>(null);
  const active = useRef(true);
  const started = useRef(false);
  const [permission, requestPermission] = useCameraPermissions();
  const callbacks = useRef({ onComplete, onError });
  useEffect(() => { callbacks.current = { onComplete, onError }; }, [onComplete, onError]);

  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      if (started.current) camera.current?.stopRecording();
    };
  }, []);

  useEffect(() => {
    if (!permission || permission.granted) return;
    let current = true;
    void requestPermission().then((result) => {
      if (current && !result.granted) callbacks.current.onError('Camera permission is required.');
    }).catch(() => {
      if (current) callbacks.current.onError('Could not request camera permission.');
    });
    return () => { current = false; };
  }, [permission?.granted, requestPermission]);

  useImperativeHandle(ref, () => ({
    stop() {
      if (started.current) camera.current?.stopRecording();
      else callbacks.current.onError('Camera was stopped before it was ready.');
    },
  }), []);

  const record = async () => {
    if (!camera.current || started.current) return;
    started.current = true;
    try {
      const file = await camera.current.recordAsync({ maxDuration: 60 });
      if (!active.current) return;
      if (file?.uri) callbacks.current.onComplete(file.uri);
      else callbacks.current.onError('The camera returned no recording.');
    } catch (error) {
      if (active.current) callbacks.current.onError(error instanceof Error ? error.message : 'Could not record.');
    }
  };

  return <View style={panel.frame}>
    {permission?.granted && <CameraView ref={camera} style={StyleSheet.absoluteFill} facing="front" mode="video" videoQuality="480p" mute onCameraReady={record} onMountError={({ message }: { message: string }) => callbacks.current.onError(message)} />}
    <Text accessibilityRole="text" style={panel.label}>Private camera recording</Text>
  </View>;
});

const panel = StyleSheet.create({
  frame: { height: 190, borderRadius: 16, overflow: 'hidden', backgroundColor: '#071411' },
  label: { margin: 10, color: '#fff', fontWeight: '700' },
});
