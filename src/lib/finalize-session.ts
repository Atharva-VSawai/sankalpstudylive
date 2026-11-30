import { after } from "next/server"
import { applySessionEffects, closeSession } from "@/lib/study-session"
import { db } from "@/lib/db"
import { closeActiveLiveRoomSession, LIVE_ROOM_HEARTBEAT_TIMEOUT_MS } from "@/lib/entitlement"
import { leaveRoom, listParticipants } from "@/lib/presence"

export async function finalizeSession(
  session: { id: string; userId: string; roomId: string | null },
  requestedEnd: Date,
) {
  const { id, userId, roomId } = session
  const allowance = roomId ? await db.freeRoomAllowance.findUnique({ where: { userId } }) : null
  const lastHeartbeat = allowance?.activeSessionId === id ? allowance.lastHeartbeatAt : null
  const end = lastHeartbeat
    ? new Date(Math.min(requestedEnd.getTime(), lastHeartbeat.getTime() + LIVE_ROOM_HEARTBEAT_TIMEOUT_MS))
    : requestedEnd

  const result = await closeSession(id, "Asia/Kolkata", end, { deferSideEffects: true })
  const finalized = await db.studySession.findUniqueOrThrow({ where: { id } })
  if (result && "effectsPending" in result && result.effectsPending) {
    after(async () => {
      const user = await db.user.findUnique({ where: { id: userId }, select: { timezone: true } })
      await applySessionEffects(finalized, user?.timezone ?? "Asia/Kolkata", finalized.durationMin, finalized.xpEarned)
    })
  }
  if (roomId && finalized.endedAt) {
    await closeActiveLiveRoomSession(userId, id, finalized.endedAt)
    const active = await db.freeRoomAllowance.findUnique({ where: { userId }, select: { activeRoomId: true } })
    if (active?.activeRoomId !== roomId) {
      const participant = listParticipants(roomId).find((item) => item.userId === userId)
      if (participant && participant.joinedAt <= finalized.endedAt.getTime()) leaveRoom(roomId, userId)
      await db.roomMember.updateMany({
        where: { roomId, userId, leftAt: null, lastSeenAt: { lte: finalized.endedAt } },
        data: { leftAt: finalized.endedAt },
      })
      await db.room.updateMany({ where: { id: roomId }, data: { participantCount: listParticipants(roomId).length } })
    }
  }
  return { ...result, sessionId: id, durationMin: finalized.durationMin, xpEarned: finalized.xpEarned }
}
