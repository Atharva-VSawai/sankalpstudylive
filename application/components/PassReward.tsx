import { useEffect, useRef } from "react"
import { Animated, AppState, Modal, StyleSheet, Text, View } from "react-native"
import { api } from "../lib/api"
import { useAuth } from "../lib/auth"
import { useReducedMotion } from "../lib/motion"
import { useAppColors } from "../lib/theme"
import { Button } from "./ui"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

type Change = { id: string; type: "pass_reward" | "pass_revoked"; title: string; body: string }

export function PassReward({ userId }: { userId: string }) {
  const cache = useQueryClient()
  const { refresh } = useAuth()
  const key = ["notifications", "pass", userId]
  const { data, refetch } = useQuery({
    queryKey: key,
    queryFn: () => api.get<{ change: Change | null }>("/notifications", { passChange: true }),
    refetchInterval: 30000,
    staleTime: 0,
    gcTime: 0,
  })
  const change = data?.change
  const reward = change?.type === "pass_reward"
  const dismiss = useMutation({
    mutationFn: (id: string) => api.patch(`/notifications/${id}`),
    retry: 2,
    onSettled: (_, __, id) => {
      cache.setQueryData<{ change: Change | null }>(key, current =>
        current?.change?.id === id ? { change: null } : current)
      void cache.invalidateQueries({ queryKey: ["notifications"] })
    },
  })
  useEffect(() => {
    if (!change) return
    void refresh()
    for (const name of ["subscription", "profile", "room-usage", "entitlement"]) {
      void cache.invalidateQueries({ queryKey: [name] })
    }
  }, [change, cache, refresh])
  const colors = useAppColors()
  const reduced = useReducedMotion()
  const pop = useRef(new Animated.Value(1)).current
  useEffect(() => {
    const listener = AppState.addEventListener("change", state => {
      if (state === "active") void refetch()
    })
    return () => listener.remove()
  }, [refetch])
  useEffect(() => {
    if (!reward || reduced) { pop.setValue(1); return }
    pop.setValue(0)
    const animation = Animated.spring(pop, { toValue: 1, friction: 4, tension: 65, useNativeDriver: true })
    animation.start()
    return () => animation.stop()
  }, [change?.id, pop, reduced, reward])
  if (!change || (dismiss.isError && dismiss.variables === change.id)) return null
  const close = () => { if (!dismiss.isPending) dismiss.mutate(change.id) }
  return <Modal transparent animationType={reduced ? "none" : "fade"} onRequestClose={close}>
    <View style={styles.backdrop}>
      <View style={[styles.card, { backgroundColor: colors.surface }]}>
        {reward && <Animated.Text accessible={false} style={[styles.gift, { transform: [
          { scale: pop }, { rotate: pop.interpolate({ inputRange: [0, 1], outputRange: ["-35deg", "0deg"] }) },
        ] }]}>✨ 🎁 ✨</Animated.Text>}
        <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>{change.title}</Text>
        <Text style={[styles.body, { color: colors.muted }]}>{change.body}</Text>
        <Button title={reward ? "Awesome!" : "Got it"} onPress={close} loading={dismiss.isPending} />
      </View>
    </View>
  </Modal>
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: "center", justifyContent: "center", padding: 22, backgroundColor: "rgba(13,17,43,.65)" },
  card: { width: "100%", maxWidth: 380, borderRadius: 26, padding: 24, gap: 16 },
  gift: { textAlign: "center", fontSize: 42 },
  title: { textAlign: "center", fontSize: 24, fontWeight: "800" },
  body: { textAlign: "center", fontSize: 16, lineHeight: 24 },
})
