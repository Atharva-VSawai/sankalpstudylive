import { guestCookie, guestRooms, previewWindow, viewerToken } from "@/lib/guest-preview"
import { scheduleGuestRemoval } from "@/lib/livekit-admin"
import { publicDisplayName } from "@/lib/public-display-name"
import { NextRequest } from "next/server"
import { db } from "@/lib/db"
import { ok, notFound, unauthorized, forbidden, badRequest, getAuth } from "@/lib/api"
import { rateLimit } from "@/lib/ratelimit"
import { AccessToken, VideoGrant } from "livekit-server-sdk"
import { canJoinLiveRoom, entitlementToResponse } from "@/lib/entitlement"
import { isGeneralStudyRoom, isUnassignedNonGeneralRoom } from "@/lib/room-access"

// POST /api/rooms/[id]/token
// Issues a REAL LiveKit access token using livekit-server-sdk.
// Token is camera-only (canPublish video, canPublishAudio=false — SILENT study room).
// Short-lived (6 hours). Scoped to exactly one room.
// Server determines identity, room name, and permissions.
//
// ── FREE ALLOWANCE ENFORCEMENT ──
// The server is the source of truth for the free live-room allowance
// (30 min / rolling 24h, global across all rooms). Before issuing a token,
// the server checks the user's entitlement. If the user is free AND their
// global remaining seconds <= 0, the token is REFUSED with
// FREE_ALLOWANCE_EXHAUSTED — no LiveKit token is issued. This is the
// authoritative gate; the frontend cannot bypass it by manipulating state.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuth(req)
  if (req.nextUrl.searchParams.get("guest") === "true") {
    if (ctx) return forbidden("Please open the signed-in room.")
    if (!rateLimit(req, { limit: 20, windowMs: 60000, key: "guest-token" }).ok)
      return badRequest("Too many requests. Please wait.", "RATE_LIMITED")
    const { id } = await params
    const room = await db.room.findFirst({ where: { ...guestRooms, id }, select: { livekitRoom: true, name: true } })
    if (!room) return notFound("Guest viewing is unavailable for this room.")
    const { LIVEKIT_URL: serverUrl, LIVEKIT_API_KEY: key, LIVEKIT_API_SECRET: secret } = process.env
    if (!serverUrl || !key || !secret) return badRequest("Video is unavailable.", "LIVEKIT_NOT_CONFIGURED")
    const pass = previewWindow(req.cookies.get(guestCookie)?.value, secret, Date.now())
    const viewer = pass && await viewerToken(key, secret, room.livekitRoom, pass.end)
    if (!pass || !viewer) return forbidden("Your 10-minute preview has ended. Sign in to continue.", "GUEST_EXPIRED")
    scheduleGuestRemoval(room.livekitRoom, viewer.identity, pass.end)
    const response = ok({ token: viewer.token, serverUrl, name: room.name, remainingMs: pass.end - Date.now() })
    response.cookies.set(guestCookie, pass.value, {
      httpOnly: true, sameSite: "lax", secure: req.nextUrl.protocol === "https:", path: "/", maxAge: 365 * 86400,
    })
    response.headers.set("Cache-Control", "private, no-store")
    return response
  }
  if (!ctx) return unauthorized()

  // Rate limit: 20 token requests per minute. Token requests do NOT reset or
  // replenish free time — they only check it.
  const rl = rateLimit(req, { limit: 20, windowMs: 60000, key: "lk-token" })
  if (!rl.ok) return badRequest("Too many requests. Please wait.", "RATE_LIMITED")

  const { id } = await params
  // These lookups are independent. Run them together so token issuance does
  // not pay separate network round trips for room metadata and the profile.
  const [room, profile, access] = await Promise.all([
    db.room.findUnique({
      where: { id },
      include: { community: { select: { slug: true } } },
    }),
    db.profile.findUnique({
      where: { userId: ctx.userId },
      select: { username: true, displayName: true, avatarUrl: true, onboardingComplete: true },
    }),
    canJoinLiveRoom(ctx.userId),
  ])
  if (!room) return notFound("Room not found")
  if (!room.isLive) return badRequest("This room has ended.", "ROOM_ENDED")
  if (!profile) return badRequest("Profile missing")
  const generalStudyRoom = isGeneralStudyRoom(room)
  if (isUnassignedNonGeneralRoom(room)) {
    return forbidden("This room is not assigned to a community.", "ROOM_ACCESS_NOT_CONFIGURED")
  }
  if (!profile.onboardingComplete && room.communityId !== null && !generalStudyRoom) {
    return forbidden("Complete onboarding before joining community rooms.", "ONBOARDING_REQUIRED")
  }

  // Community rooms are gated by the persisted CommunityMember relation. The
  // browser cannot override this with communityId, isMember, or local state.
  const membership = room.communityId !== null && !generalStudyRoom
      ? await db.communityMember.findUnique({
          where: { communityId_userId: { communityId: room.communityId, userId: ctx.userId } },
          select: { id: true },
        })
      : { id: "general-room" }
  if (!membership) return forbidden("Join this community before entering its focus room.", "NOT_MEMBER")
  if (!access.allowed) {
    return forbidden(
      "Your 30 minutes of free study time are over. Get back to your study room with a plan.",
      "FREE_ALLOWANCE_EXHAUSTED",
      entitlementToResponse(access.entitlement)
    )
  }
  const entitlement = access.entitlement

  // A token is a usable room credential, so do not issue one to a free user
  // while another live-room session is still active. Presence admission has
  // the same database-backed guard, but this gate prevents token-before-
  // admission from becoming a second-tab bypass.
  if (entitlement.hasActiveSession) {
    return forbidden(
      "This account is already connected to a live room.",
      "LIVE_ROOM_ALREADY_ACTIVE",
      entitlementToResponse(entitlement),
    )
  }

  // ── Validate LiveKit env vars ──
  const livekitUrl = process.env.LIVEKIT_URL
  const livekitApiKey = process.env.LIVEKIT_API_KEY
  const livekitApiSecret = process.env.LIVEKIT_API_SECRET
  if (!livekitUrl || !livekitApiKey || !livekitApiSecret) {
    console.error("[livekit] Missing env vars: LIVEKIT_URL, LIVEKIT_API_KEY, or LIVEKIT_API_SECRET")
    return badRequest("LiveKit is not configured. Contact the administrator.", "LIVEKIT_NOT_CONFIGURED")
  }

  // ── Create a RoomMember row for the participant ──
  await db.roomMember.upsert({
    where: { roomId_userId: { roomId: id, userId: ctx.userId } },
    create: {
      roomId: id,
      userId: ctx.userId,
      role: room.ownerId === ctx.userId ? "host" : "participant",
      muted: true,    // SILENT — mic always off
      cameraOff: true, // camera defaults off, user can toggle
    },
    update: { leftAt: null, lastSeenAt: new Date() },
  })

  // Token issuance authorizes LiveKit only. Study time starts after the client
  // connects and calls the presence endpoint.

  // ── Generate REAL LiveKit access token ──
  // Identity: Sankalp user ID (opaque, stable)
  // Name: display name for UI
  // Room: stable LiveKit room name from DB
  const at = new AccessToken(livekitApiKey, livekitApiSecret, {
    identity: ctx.userId,
    name: publicDisplayName(profile.displayName),
    metadata: JSON.stringify({
      username: profile.username,
      avatarUrl: profile.avatarUrl ?? null,
    }),
    // Short-lived token: 6 hours. For free users, the server-side allowance
    // still kicks them out at 00:00 regardless of token TTL — the heartbeat
    // endpoint refuses to issue further presence and the client is told to
    // disconnect.
    ttl: 6 * 3600,
  })

  // ── Camera-only grant: canPublish video, canSubscribe, NO audio ──
  const grant: VideoGrant = {
    roomJoin: true,
    room: room.livekitRoom,
    canPublish: true,         // camera video publish
    canSubscribe: true,        // see other participants
    canPublishData: false,     // no screen share / data
    // SILENT STUDY ROOM: audio publish is disabled
  }
  at.addGrant(grant)

  const token = await at.toJwt()

  // Return ONLY safe data to the client. The entitlement is included so the
  // frontend can show the countdown, but the server NEVER accepts these values
  // back as authoritative.
  return ok({
    token,
    serverUrl: livekitUrl,
    roomName: room.livekitRoom,
    identity: ctx.userId,
    entitlement: entitlementToResponse(entitlement),
    hasPaidPlan: entitlement.isPaid,
  })
}
