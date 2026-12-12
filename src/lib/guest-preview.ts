import { createHmac, randomUUID } from "node:crypto"
import { AccessToken } from "livekit-server-sdk"

export const guestRooms = {
  isLive: true, isListed: true, isPrivate: false, isDefaultRoom: true, roomType: "DEFAULT",
  OR: [{ communityId: { not: null } }, { name: "General Study Focus Room" }],
}

export const guestCookie = "sankalp_guest_preview"
const duration = 600_000

// Keep the spent pass after expiry. Switching rooms never mints a fresh window.
export function previewWindow(cookie: string | undefined, secret: string, now: number) {
  const sign = (end: number) => createHmac("sha256", secret).update("guest-preview:" + end).digest("base64url")
  const end = cookie === undefined ? now + duration : Number(cookie.split(".")[0])
  const value = end + "." + sign(end)
  if (!Number.isSafeInteger(end) || end > now + duration || end <= now || (cookie !== undefined && value !== cookie)) return null
  return { end, value }
}

export async function viewerToken(key: string, secret: string, room: string, end: number) {
  const ttl = Math.floor((end - Date.now()) / 1000)
  if (ttl < 1) return null
  const identity = `guest:${end}:${randomUUID()}`
  const token = new AccessToken(key, secret, { identity, name: "Guest", ttl })
  token.addGrant({
    roomJoin: true, room, hidden: true, canSubscribe: true,
    canPublish: false, canPublishData: false, canUpdateOwnMetadata: false,
  })
  return { identity, token: await token.toJwt() }
}

export function expiredGuest(identity: string, now: number) {
  const match = /^guest:(\d+):[a-f0-9-]+$/.exec(identity)
  return !!match && Number(match[1]) <= now
}
