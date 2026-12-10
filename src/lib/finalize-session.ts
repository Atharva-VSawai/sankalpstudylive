import { after } from "next/server"
import type { FreeRoomAllowance, StudySession } from "@prisma/client"
import { applySessionEffects, closeSession } from "@/lib/study-session"
import { db } from "@/lib/db"
import { closeActiveLiveRoomSession, LIVE_ROOM_HEARTBEAT_TIMEOUT_MS } from "@/lib/entitlement"
import { leaveRoom, listParticipants } from "@/lib/presence"

export async function finalizeSession(
  session: Pick<StudySession, "id" | "userId" | "roomId"> & Partial<StudySession>,
  requestedEnd: Date,
  knownAllowance?: FreeRoomAllowance | null,
) {
  const { id, userId, roomId } = session
  const allowance = roomId && knownAllowance === undefined
    ? await db.freeRoomAllowance.findUnique({ where: { userId } })
    : knownAllowance ?? null
  const lastHeartbeat = allowance?.activeSessionId === id ? allowance.lastHeartbeatAt : null
  const end = lastHeartbeat
    ? new Date(Math.min(requestedEnd.getTime(), lastHeartbeat.getTime() + LIVE_ROOM_HEARTBEAT_TIMEOUT_MS))
    : requestedEnd

  const knownSession = session.startedAt && session.endedAt !== undefined
    ? session as StudySession
    : null
  const result = await closeSession(id, "Asia/Kolkata", end, { deferSideEffects: true }, knownSession)
  // closeSession returns the server-computed fields when this request wins the
  // atomic finalization claim. Avoid a follow-up read on the common path. If a
  // concurrent leave already finalized it, read the winning persisted row.
  const finalized = knownSession?.endedAt ? knownSession
    : result && "endedAt" in result && knownSession
      ? { ...knownSession, endedAt: result.endedAt, durationMin: result.durationMin, xpEarned: result.xpEarned }
      : await db.studySession.findUniqueOrThrow({ where: { id } })
  if (result && "effectsPending" in result && result.effectsPending) {
    after(async () => {
      const user = await db.user.findUnique({ where: { id: userId }, select: { timezone: true } })
      await applySessionEffects(finalized, user?.timezone ?? "Asia/Kolkata", finalized.durationMin, finalized.xpEarned)
    })
  }
  if (roomId && finalized.endedAt) {
    await closeActiveLiveRoomSession(userId, id, finalized.endedAt, allowance)
    const active = await db.freeRoomAllowance.findUnique({ where: { userId }, select: { activeRoomId: true } })
    if (active?.activeRoomId !== roomId) {
      const participant = listParticipants(roomId).find((item) => item.userId === userId)
      if (participant && participant.joinedAt <= finalized.endedAt.getTime()) leaveRoom(roomId, userId)
      await Promise.all([
        db.roomMember.updateMany({
          where: { roomId, userId, leftAt: null, lastSeenAt: { lte: finalized.endedAt } },
          data: { leftAt: finalized.endedAt },
        }),
        db.room.updateMany({ where: { id: roomId }, data: { participantCount: listParticipants(roomId).length } }),
      ])
    }
  }
  return { ...result, sessionId: id, durationMin: finalized.durationMin, xpEarned: finalized.xpEarned }
}
