import { after } from "next/server"
import { sweepGuests } from "@/lib/livekit-admin"
import { NextRequest } from "next/server"
import { db } from "@/lib/db"
import { ok, unauthorized, notFound, forbidden, getAuth } from "@/lib/api"
import { heartbeatLiveRoomSession, getEntitlement, entitlementToResponse, LIVE_ROOM_HEARTBEAT_TIMEOUT_MS } from "@/lib/entitlement"
import { finalizeSession } from "@/lib/finalize-session"
import { heartbeat } from "@/lib/presence"

// POST /api/rooms/[id]/heartbeat
// Called by the client every ~20s while connected to a live room. The server:
//   1. Updates lastHeartbeatAt (used to cap runaway live-elapsed after a drop).
//   2. Recomputes the entitlement (server-authoritative remaining seconds).
//   3. If the free allowance is EXHAUSTED (remaining <= 0), the server closes
//      the active session (accrues final time) and returns exhausted=true so
//      the client disconnects from LiveKit and shows the purchase screen.
//      This is the server-side enforcement that closes the room at 00:00 — the
//      client cannot stay past 30 minutes even if it manipulates its timer.
//
// Token requests do NOT replenish free time. This heartbeat does NOT add time
// either; it only accrues when the session closes. The live-elapsed is
// computed from the server clock, not from any client-supplied value.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const requestedAt = new Date()
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  const { id } = await params
  const body = await req.json().catch(() => ({}))

  // Confirm the room exists (lightweight check).
  const room = await db.room.findUnique({ where: { id }, select: { id: true, livekitRoom: true, isDefaultRoom: true } })
  if (!room) return notFound("Room not found")

  const allowance = await db.freeRoomAllowance.findUnique({ where: { userId: ctx.userId } })
  if (!allowance?.activeSessionId || allowance.activeRoomId !== id || body?.sessionId !== allowance.activeSessionId) {
    if (!allowance?.activeSessionId && typeof body?.sessionId === "string") {
      const ended = await db.studySession.findFirst({
        where: { id: body.sessionId, userId: ctx.userId, roomId: id, endedAt: { not: null } },
        select: { id: true },
      })
      if (ended) {
        const ent = await getEntitlement(ctx.userId)
        if (!ent.canJoinLiveRoom) return ok({ ...entitlementToResponse(ent), exhausted: true, reason: "FREE_ALLOWANCE_EXHAUSTED" })
      }
    }
    return forbidden("No active presence in this room.", "NOT_IN_ROOM")
  }
  const session = { id: allowance.activeSessionId, userId: ctx.userId, roomId: id }

  // Finalize at the last observed server heartbeat after a network/browser
  // loss. Do not let the later request time inflate the study session.
  const timeoutAt = allowance.lastHeartbeatAt
    ? new Date(allowance.lastHeartbeatAt.getTime() + LIVE_ROOM_HEARTBEAT_TIMEOUT_MS)
    : null
  if (timeoutAt && timeoutAt < requestedAt) {
    await finalizeSession(session, timeoutAt)
    const refreshed = await getEntitlement(ctx.userId)
    return ok({ exhausted: !refreshed.canJoinLiveRoom, timedOut: true, ...entitlementToResponse(refreshed) })
  }

  const ent = await heartbeatLiveRoomSession(ctx.userId, id, session.id)
  if (ent.activeSessionId !== session.id) return forbidden("No active presence in this room.", "NOT_IN_ROOM")

  // ── Server-side exhaustion: if free and remaining <= 0, close the session ──
  // The client must disconnect from LiveKit on exhausted=true. Even if it
  // doesn't, the next /presence or /token call will refuse. This is the
  // authoritative "00:00 closes the room" enforcement.
  if (!ent.isPaid && ent.remainingFreeSeconds <= 0 && ent.hasActiveSession) {
    const previouslyUsed = ent.windowStartedAt.getTime() === allowance.windowStartedAt.getTime()
      ? allowance.consumedSeconds
      : 0
    const exhaustedAt = new Date(ent.activeSessionStartedAt!.getTime() + (ent.allowanceSeconds - previouslyUsed) * 1000)
    await finalizeSession(session, exhaustedAt)
    const refreshed = await getEntitlement(ctx.userId)
    return ok({
      ...entitlementToResponse(refreshed),
      exhausted: true,
      reason: "FREE_ALLOWANCE_EXHAUSTED",
    })
  }

  if (room.isDefaultRoom) after(() => sweepGuests(room.livekitRoom).catch(() => console.warn("Guest expiry check unavailable")))
  heartbeat(id, ctx.userId)
  await db.roomMember.updateMany({
    where: { roomId: id, userId: ctx.userId, leftAt: null, lastSeenAt: { lt: requestedAt } },
    data: { lastSeenAt: requestedAt },
  })
  return ok({
    ...entitlementToResponse(ent),
    exhausted: false,
  })
}
