import { api } from "@/lib/api-client"

type PendingRoomExit = { roomId: string; sessionId: string }

export function getPendingRoomExit(userId: string): PendingRoomExit | null {
  try {
    const value = JSON.parse(sessionStorage.getItem(`sankalp_room_exit:${userId}`) ?? "null")
    if (typeof value?.roomId === "string" && typeof value.sessionId === "string") return value
  } catch {}
  return null
}

export function recordRoomExit(userId: string, exit: PendingRoomExit) {
  try { sessionStorage.setItem(`sankalp_room_exit:${userId}`, JSON.stringify(exit)) } catch {}
}

export function leaveLiveRoom(roomId: string, sessionId: string, signal?: AbortSignal) {
  return api.post<{ durationMin?: number }>(
    `/rooms/${encodeURIComponent(roomId)}/presence`,
    { action: "leave", sessionId },
    { keepalive: true, signal },
  )
}

export function roomExitQuery(userId: string, roomId: string, sessionId: string) {
  return {
    queryKey: ["room-exit", userId, roomId, sessionId] as const,
    queryFn: async () => {
      const result = await leaveLiveRoom(roomId, sessionId, AbortSignal.timeout(45_000))
      if (getPendingRoomExit(userId)?.sessionId === sessionId) {
        try { sessionStorage.removeItem(`sankalp_room_exit:${userId}`) } catch {}
      }
      return result
    },
    staleTime: Infinity,
    retry: false as const,
  }
}
