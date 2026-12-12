import { expiredGuest } from "./guest-preview"
import { LiveKitAPI } from "livekit-server-sdk"

// Server-only LiveKit room administration. Never import this module from a
// client component; it holds the API secret through the SDK configuration.
function roomService() {
  const configuredUrl = process.env.LIVEKIT_URL
  const apiKey = process.env.LIVEKIT_API_KEY
  const secret = process.env.LIVEKIT_API_SECRET
  if (!configuredUrl || !apiKey || !secret) return

  const host = configuredUrl.replace(/^wss:/, "https:").replace(/^ws:/, "http:")
  const api = new LiveKitAPI({ host, apiKey, secret, requestTimeout: 3, failover: false })
  return api.room
}

export async function closeLiveKitRoom(roomName: string): Promise<void> {
  await roomService()?.deleteRoom(roomName)
}

// A JWT expiry alone does not evict a connected viewer. Back up the timer
// with a sweep on member heartbeats if the issuing worker was recycled.
export function scheduleGuestRemoval(room: string, identity: string, end: number) {
  setTimeout(() => {
    void roomService()?.removeParticipant(room, identity).catch(() => {
      // Normal if the viewer has already left.
    })
  }, Math.max(0, end - Date.now())).unref()
}

const checked = new Map<string, number>()
export async function sweepGuests(room: string) {
  const now = Date.now()
  if ((checked.get(room) ?? 0) > now) return
  checked.set(room, now + 15_000)
  const service = roomService()
  if (!service) return
  const participants = await service.listParticipants(room)
  await Promise.allSettled(participants.filter(p => expiredGuest(p.identity, Date.now()))
    .map(p => service.removeParticipant(room, p.identity)))
}
