import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { db } from "@/lib/db"
import { badRequest, forbidden, getAuth, notFound, ok, unauthorized } from "@/lib/api"

const SESSION_STATUSES = ["SCHEDULED", "LIVE", "COMPLETED", "CANCELLED"] as const

// GET /api/scheduled-sessions?communitySlug=gate&limit=10
// Counts are split between real live presence and explicit planning intent.
export async function GET(req: NextRequest) {
  const url = new URL(req.url)
  const communitySlug = url.searchParams.get("communitySlug")
  const requestedLimit = Number(url.searchParams.get("limit") || 10)
  const limit = Number.isFinite(requestedLimit) ? Math.min(20, Math.max(1, Math.floor(requestedLimit))) : 10
  const now = new Date()
  const activeSince = new Date(now.getTime() - 60_000)
  const ctx = await getAuth(req)

  const sessions = await db.scheduledSession.findMany({
    where: {
      ...(communitySlug ? { community: { slug: communitySlug } } : {}),
      startsAt: { gte: new Date(now.getTime() - 2 * 60 * 60 * 1000) },
      status: { not: "CANCELLED" },
    },
    orderBy: { startsAt: "asc" },
    take: limit,
    include: {
      community: { select: { slug: true, name: true, color: true, examGoal: true } },
      room: {
        select: {
          id: true,
          isLive: true,
          endedAt: true,
          members: { where: { leftAt: null, lastSeenAt: { gt: activeSince } }, select: { id: true } },
        },
      },
      participants: ctx ? { where: { userId: ctx.userId }, select: { id: true } } : false,
      _count: { select: { participants: true } },
    },
  }).catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021") return null
    throw error
  })
  if (!sessions) {
    return NextResponse.json({ error: { code: "SCHEDULE_UNAVAILABLE", message: "Scheduled sessions are temporarily unavailable." } }, { status: 503 })
  }

  return ok({ sessions: sessions.map((session) => ({
    id: session.id,
    title: session.title,
    description: session.description,
    examLabel: session.examLabel,
    targetYear: session.targetYear,
    startsAt: session.startsAt,
    expectedDurationMin: session.expectedDurationMin,
    status: deriveStatus(session.status, session.startsAt, session.room.isLive, session.room.endedAt, now),
    roomId: session.room.id,
    community: session.community,
    liveParticipantCount: session.room.members.length,
    planningParticipantCount: session._count.participants,
    isJoining: Array.isArray(session.participants) && session.participants.length > 0,
  })) })
}

// POST /api/scheduled-sessions — create metadata for an existing room.
// The creator must own the room and belong to the selected community.
export async function POST(req: NextRequest) {
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  const body = await req.json().catch(() => null)
  const communitySlug = String(body?.communitySlug || "").trim().toLowerCase()
  const roomId = String(body?.roomId || "").trim()
  const title = String(body?.title || "").trim()
  const startsAt = new Date(String(body?.startsAt || ""))
  const expectedDurationMin = Number(body?.expectedDurationMin || 0)
  const targetYear = body?.targetYear == null || body.targetYear === "" ? null : Number(body.targetYear)
  const examLabel = body?.examLabel ? String(body.examLabel).trim().slice(0, 80) : null
  const description = body?.description ? String(body.description).trim().slice(0, 240) : null

  if (!communitySlug || !roomId || title.length < 3 || title.length > 100) return badRequest("Community, room, and a 3–100 character title are required")
  if (!Number.isFinite(startsAt.getTime()) || startsAt.getTime() <= Date.now()) return badRequest("Session must start in the future")
  if (!Number.isInteger(expectedDurationMin) || expectedDurationMin < 15 || expectedDurationMin > 720) return badRequest("Expected duration must be 15–720 minutes")
  if (targetYear !== null && (!Number.isInteger(targetYear) || targetYear < 2024 || targetYear > 2035)) return badRequest("Invalid target year")

  const [community, room] = await Promise.all([
    db.community.findUnique({ where: { slug: communitySlug }, select: { id: true } }),
    db.room.findUnique({ where: { id: roomId }, select: { id: true, ownerId: true, communityId: true, endedAt: true } }),
  ])
  if (!community || !room) return notFound("Community or room not found")
  if (room.ownerId !== ctx.userId) return forbidden("Only the room host can schedule a session")
  if (room.communityId !== community.id) return badRequest("Room does not belong to this community")
  if (room.endedAt) return badRequest("This room has ended")

  const membership = await db.communityMember.findUnique({ where: { communityId_userId: { communityId: community.id, userId: ctx.userId } }, select: { id: true } })
  if (!membership) return forbidden("Join this community before scheduling a session", "NOT_MEMBER")

  const session = await db.scheduledSession.create({
    data: { communityId: community.id, roomId: room.id, creatorId: ctx.userId, title, description, examLabel, targetYear, startsAt, expectedDurationMin },
  })
  return ok({ session }, 201)
}

function deriveStatus(status: string, startsAt: Date, isLive: boolean, endedAt: Date | null, now: Date) {
  if (SESSION_STATUSES.includes(status as (typeof SESSION_STATUSES)[number])) {
    if (status === "CANCELLED" || status === "COMPLETED") return status
  }
  if (endedAt || startsAt.getTime() + 12 * 60 * 60 * 1000 < now.getTime()) return "COMPLETED"
  if (startsAt <= now && isLive) return "LIVE"
  return "SCHEDULED"
}
