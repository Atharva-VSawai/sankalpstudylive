import React, { useRef, useState } from 'react';
import { Text, View } from 'react-native';
import Svg, { Circle, Polyline, Text as SvgText } from 'react-native-svg';
import { useMutation, useQuery } from '@tanstack/react-query';
import { api } from '../lib/api';
import { useAppColors } from '../lib/theme';
import { Button, Card, styles } from './ui';

type Point = { x: number; y: number };
type Stroke = { id: string; points: Point[]; color: string; width?: number; kind?: 'text'; text?: string };
type Touch = { nativeEvent: { locationX: number; locationY: number } };
const height = 220;

export function RoomWhiteboard({ roomId }: { roomId: string }) {
  const c = useAppColors();
  const url = `/rooms/${roomId}/whiteboard`;
  const [width, setWidth] = useState(1);
  const [preview, setPreview] = useState<Point[]>([]);
  const points = useRef<Point[]>([]);
  const query = useQuery({ queryKey: ['whiteboard', roomId], queryFn: () => api.get<{ strokes: Stroke[] }>(url), refetchInterval: 3500 });
  const update = useMutation({
    mutationFn: (body: { action: 'undo' } | { points: Point[]; color: string }) => api.post(url, body),
    onSuccess: () => query.refetch(),
    onSettled: () => setPreview([]),
  });

  const normalize = ({ nativeEvent }: Touch) => ({
    x: Math.max(0, Math.min(1, nativeEvent.locationX / width)),
    y: Math.max(0, Math.min(1, nativeEvent.locationY / height)),
  });
  const visible: Stroke[] = [...(query.data?.strokes ?? []), ...(preview.length ? [{ id: 'preview', points: preview, color: c.emerald }] : [])];
  return <Card>
    <Text style={[styles.section, { color: c.ink, marginTop: 0 }]}>Whiteboard</Text>
    <View
      onLayout={(event: { nativeEvent: { layout: { width: number } } }) => setWidth(Math.max(1, event.nativeEvent.layout.width))}
      onStartShouldSetResponder={() => !update.isPending}
      onMoveShouldSetResponder={() => !update.isPending}
      onResponderTerminationRequest={() => false}
      onResponderGrant={(event: Touch) => { points.current = [normalize(event)]; setPreview(points.current); }}
      onResponderMove={(event: Touch) => {
        if (points.current.length >= 1000) return;
        points.current = [...points.current, normalize(event)];
        setPreview(points.current);
      }}
      onResponderRelease={() => {
        const stroke = points.current;
        points.current = [];
        if (stroke.length) update.mutate({ points: stroke, color: c.emerald });
      }}
      onResponderTerminate={() => { points.current = []; setPreview([]); }}
      style={{ height, backgroundColor: c.canvas, borderRadius: 12, overflow: 'hidden' }}
    >
      <View pointerEvents="none">
        <Svg width={width} height={height}>
          {visible.map((stroke) => {
            const first = stroke.points[0];
            if (!first) return null;
            if (stroke.kind === 'text') return <SvgText key={stroke.id} x={first.x * width} y={first.y * height} fill={stroke.color}>{stroke.text}</SvgText>;
            if (stroke.points.length === 1) return <Circle key={stroke.id} cx={first.x * width} cy={first.y * height} r={2} fill={stroke.color} />;
            return <Polyline key={stroke.id} points={stroke.points.map((p) => `${p.x * width},${p.y * height}`).join(' ')} stroke={stroke.color} strokeWidth={stroke.width ?? 2.5} strokeLinecap="round" strokeLinejoin="round" fill="none" />;
          })}
        </Svg>
      </View>
    </View>
    {(update.isError || query.isError) && <Text accessibilityRole="alert" style={{ color: c.danger }}>{update.error?.message ?? query.error?.message}</Text>}
    <Button title="Undo my last stroke" variant="ghost" disabled={update.isPending} onPress={() => update.mutate({ action: 'undo' })} />
  </Card>;
}
