import { publicDisplayName } from "@/lib/public-display-name"
import { NextRequest } from "next/server"
import { Prisma } from "@prisma/client"
import { db } from "@/lib/db"
import { ok, notFound, unauthorized, forbidden, getAuth } from "@/lib/api"
import { joinRoom, leaveRoom, listParticipants, heartbeat, reapStale, updateParticipant } from "@/lib/presence"
import { isGeneralStudyRoom, isUnassignedNonGeneralRoom } from "@/lib/room-access"
import { closeSession } from "@/lib/study-session"
import { finalizeSession } from "@/lib/finalize-session"
import { beginLiveRoomSession, canJoinLiveRoom, entitlementToResponse, FreeAllowanceExhaustedError, LiveRoomAlreadyActiveError } from "@/lib/entitlement"

// GET /api/rooms/[id]/presence
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await getAuth(req))) return unauthorized()
  const { id } = await params
  reapStale(id)
  return ok({ participants: listParticipants(id) })
}

// POST /api/rooms/[id]/presence — join (register in presence) + heartbeat
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const requestedAt = new Date()
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  const { id } = await params
  const body = await req.json().catch(() => ({}))
  if (body?.action === "leave") {
    if (typeof body.sessionId === "string" && body.sessionId) {
      const [session, allowance] = await Promise.all([
        db.studySession.findFirst({ where: { id: body.sessionId, userId: ctx.userId, roomId: id } }),
        db.freeRoomAllowance.findUnique({ where: { userId: ctx.userId } }),
      ])
      if (session) {
        const finalized = await finalizeSession(session, requestedAt, allowance)
        return ok({ left: true, remaining: listParticipants(id).length, ...finalized })
      }
    }
    // A normal leave already has a room-scoped, user-owned session ID. Avoid
    // an extra room lookup on this latency-sensitive path. Keep the lookup for
    // legacy clients that leave without a session ID.
    if (body.sessionId) return ok({ left: true, remaining: listParticipants(id).length })
    const room = await db.room.findUnique({ where: { id }, select: { id: true } })
    if (!room) return notFound("Room not found")
    // Older clients can still clear presence when no live session owns it.
    const allowance = await db.freeRoomAllowance.findUnique({ where: { userId: ctx.userId } })
    if (!body.sessionId && allowance?.activeRoomId !== id) {
      leaveRoom(id, ctx.userId)
      await db.roomMember.updateMany({
        where: { roomId: id, userId: ctx.userId, leftAt: null },
        data: { leftAt: requestedAt },
      })
      await db.room.update({ where: { id }, data: { participantCount: listParticipants(id).length } })
    }
    return ok({ left: true, remaining: listParticipants(id).length })
  }

  if (body?.action === "heartbeat") {
    const room = await db.room.findUnique({ where: { id }, select: { id: true } })
    if (!room) return notFound("Room not found")
    heartbeat(id, ctx.userId)
    const allowance = await db.freeRoomAllowance.findUnique({ where: { userId: ctx.userId } })
    if (allowance?.activeRoomId === id) {
      await db.roomMember.updateMany({ where: { roomId: id, userId: ctx.userId, leftAt: null }, data: { lastSeenAt: new Date() } })
    }
    reapStale(id)
    return ok({ ok: true })
  }

  const [room, profile, member, access, previous] = await Promise.all([
    db.room.findUnique({ where: { id }, include: { community: { select: { slug: true } } } }),
    db.profile.findUnique({ where: { userId: ctx.userId }, select: { username: true, displayName: true, avatarUrl: true, onboardingComplete: true } }),
    db.roomMember.findUnique({ where: { roomId_userId: { roomId: id, userId: ctx.userId } }, select: { role: true } }),
    canJoinLiveRoom(ctx.userId),
    db.studySession.findFirst({ where: { userId: ctx.userId, endedAt: null }, orderBy: { startedAt: "desc" } }),
  ])
  if (!room) return notFound("Room not found")
  if (!profile) return notFound("Profile missing")
  const role = member?.role ?? "participant"

  const generalStudyRoom = isGeneralStudyRoom(room)
  if (!room.isLive) return forbidden("This room has ended.", "ROOM_ENDED")
  if (isUnassignedNonGeneralRoom(room)) {
    return forbidden("This room is not assigned to a community.", "ROOM_ACCESS_NOT_CONFIGURED")
  }
  if (!profile.onboardingComplete && room.communityId !== null && !generalStudyRoom) {
    return forbidden("Complete onboarding before joining community rooms.", "ONBOARDING_REQUIRED")
  }
  // Presence is an independent join boundary after LiveKit token issuance.
  // Enforce the allowance here too so it cannot be bypassed or raced.
  const requiresMembership = room.communityId !== null && !generalStudyRoom
  const membership = requiresMembership
      ? await db.communityMember.findUnique({
          where: { communityId_userId: { communityId: room.communityId!, userId: ctx.userId } },
          select: { id: true },
        })
      : { id: "general-room" }
  if (!membership) return forbidden("Join this community before entering its focus room.", "NOT_MEMBER")
  if (!access.allowed) {
    return forbidden(
      "Your 30 minutes of free study time are over. Get a pass to continue in live rooms.",
      "FREE_ALLOWANCE_EXHAUSTED",
      entitlementToResponse(access.entitlement),
    )
  }
  if (access.entitlement.hasActiveSession) {
    return forbidden("This account is already connected to a live room.", "LIVE_ROOM_ALREADY_ACTIVE")
  }

  // Only verified application presence starts a live study session. Token
  // issuance and room existence are intentionally not time boundaries.
  if (previous) {
    if (previous.roomId && previous.startedAt >= requestedAt) {
      return forbidden("This account is already connected to a live room.", "LIVE_ROOM_ALREADY_ACTIVE")
    }
    const user = await db.user.findUnique({ where: { id: ctx.userId }, select: { timezone: true } })
    await closeSession(previous.id, user?.timezone ?? "Asia/Kolkata", undefined, undefined, previous)
  }
  const session = await db.studySession.create({
    data: {
      userId: ctx.userId,
      activeKey: ctx.userId,
      roomId: id,
      communityId: generalStudyRoom ? null : room.communityId,
      mode: "pomodoro",
    },
  }).catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return null
    throw error
  })
  if (!session) return forbidden("This account is already connected to a live room.", "LIVE_ROOM_ALREADY_ACTIVE")
  let entitlement: Awaited<ReturnType<typeof beginLiveRoomSession>>
  try {
    // beginLiveRoomSession performs a second check after closing any previous
    // session, preventing the final seconds from being bypassed by a race.
    entitlement = await beginLiveRoomSession(ctx.userId, session.id, id, access.state)
  } catch (error) {
    if (error instanceof LiveRoomAlreadyActiveError) {
      await db.studySession.deleteMany({ where: { id: session.id, endedAt: null } })
      return forbidden("This account is already connected to a live room.", "LIVE_ROOM_ALREADY_ACTIVE")
    }
    if (!(error instanceof FreeAllowanceExhaustedError)) throw error
    await db.studySession.deleteMany({ where: { id: session.id, endedAt: null } })
    await db.roomMember.updateMany({ where: { roomId: id, userId: ctx.userId, leftAt: null }, data: { leftAt: new Date() } })
    await db.room.update({ where: { id }, data: { participantCount: listParticipants(id).length } })
    const current = await canJoinLiveRoom(ctx.userId)
    return forbidden(
      "Your 30 minutes of free study time are over. Get a pass to continue in live rooms.",
      "FREE_ALLOWANCE_EXHAUSTED",
      entitlementToResponse(current.entitlement),
    )
  }
  const p = joinRoom(id, {
    userId: ctx.userId,
    username: profile.username,
    displayName: publicDisplayName(profile.displayName),
    avatarUrl: profile.avatarUrl ?? undefined,
    micOn: false,
    camOn: body?.camOn ?? false,
    isSpeaking: false,
    role: role as any,
    joinedAt: Date.now(),
  })
  const count = listParticipants(id).length
  await Promise.all([
    db.roomMember.updateMany({ where: { roomId: id, userId: ctx.userId }, data: { leftAt: null, lastSeenAt: new Date() } }),
    db.room.update({ where: { id }, data: { participantCount: count } }),
  ])
  return ok({ participant: p, count, sessionId: session.id, startedAt: session.startedAt, entitlement: entitlementToResponse(entitlement) })
}

// PATCH /api/rooms/[id]/presence — update camOn only (mic is always off)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  const { id } = await params
  const body = await req.json().catch(() => ({}))
  // In the silent study room, only camOn can be toggled. micOn is always false.
  const patch: any = {}
  if (typeof body?.camOn === "boolean") patch.camOn = body.camOn
  // micOn is forced to false — rooms are silent
  patch.micOn = false
  const p = updateParticipant(id, ctx.userId, patch)
  if (!p) return notFound("Not in room")
  return ok({ participant: p })
}
