import { NextRequest } from "next/server"
import { db } from "@/lib/db"
import { forbidden, getAuth, notFound, ok, unauthorized } from "@/lib/api"

// POST /api/scheduled-sessions/[id]/intent — express planning intent only.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  const { id } = await params
  const session = await db.scheduledSession.findUnique({ where: { id }, select: { id: true, communityId: true, status: true, startsAt: true } })
  if (!session) return notFound("Scheduled session not found")
  if (session.status === "CANCELLED" || session.startsAt <= new Date()) return forbidden("This session is no longer accepting planning intent", "SESSION_NOT_UPCOMING")
  const membership = await db.communityMember.findUnique({ where: { communityId_userId: { communityId: session.communityId, userId: ctx.userId } }, select: { id: true } })
  if (!membership) return forbidden("Join this community before joining the session", "NOT_MEMBER")
  const participant = await db.scheduledSessionParticipant.upsert({ where: { sessionId_userId: { sessionId: id, userId: ctx.userId } }, create: { sessionId: id, userId: ctx.userId }, update: {} })
  return ok({ joining: true, participantId: participant.id })
}

// DELETE /api/scheduled-sessions/[id]/intent
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  const { id } = await params
  await db.scheduledSessionParticipant.deleteMany({ where: { sessionId: id, userId: ctx.userId } })
  return ok({ joining: false })
}
