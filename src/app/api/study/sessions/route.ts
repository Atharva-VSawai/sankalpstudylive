import { NextRequest, NextResponse } from "next/server"
import { Prisma } from "@prisma/client"
import { db } from "@/lib/db"
import { ok, unauthorized, badRequest, getAuth, forbidden } from "@/lib/api"
import { trackEvent } from "@/lib/study"
import { closeSession } from "@/lib/study-session"


// POST /api/study/sessions — start a study session (server records startedAt)
// Body: { roomId?, communityId?, mode?: "focus"|"pomodoro" }
export async function POST(req: NextRequest) {
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  const body = await req.json().catch(() => ({}))
  const user = await db.user.findUnique({ where: { id: ctx.userId } })
  if (!user) return unauthorized()
  const mode = body?.mode === "pomodoro" ? "pomodoro" : "focus"

  // Only one active (un-ended) session per user allowed.
  const active = await db.studySession.findFirst({
    where: { userId: ctx.userId, endedAt: null },
    orderBy: { startedAt: "desc" },
  })
  if (active && body?.preventOverlap === true) return studyAlreadyActive()
  if (active) {
    // Auto-close any dangling session with a capped duration.
    await closeSession(active.id, user.timezone)
  }

  // If a room is specified, ensure the user is a member of it.
  let room: { id: string; communityId: string | null } | null = null
  if (body?.roomId) {
    room = await db.room.findUnique({ where: { id: String(body.roomId) } })
    if (!room) return badRequest("Unknown room")
    const member = await db.roomMember.findUnique({
      where: { roomId_userId: { roomId: room.id, userId: ctx.userId } },
    })
    if (!member) return forbidden("Join the room before starting a session in it", "NOT_MEMBER")
  }
  let communityId: string | null = null
  if (body?.communityId) {
    const cm = await db.community.findUnique({ where: { id: String(body.communityId) } })
    if (cm) communityId = cm.id
  } else if (room?.communityId) {
    communityId = room.communityId
  }

  const session = await db.studySession.create({
    data: {
      userId: ctx.userId,
      activeKey: ctx.userId,
      roomId: room?.id ?? null,
      communityId,
      mode,
      note: !room && typeof body?.intention === "string" ? body.intention.trim().slice(0, 280) || null : null,
      startedAt: new Date(),
    },
  }).catch((error: unknown) => {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return null
    throw error
  })
  if (!session) return studyAlreadyActive()
  await trackEvent(ctx.userId, "study_started", { sessionId: session.id, mode })
  return ok({ sessionId: session.id, startedAt: session.startedAt })
}

// GET /api/study/sessions — history for the authed user (with optional tag + date filters)
export async function GET(req: NextRequest) {
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  const url = new URL(req.url)
  if (url.searchParams.get("active") === "true") {
    const session = await db.studySession.findFirst({
      where: { userId: ctx.userId, endedAt: null },
      select: { id: true, roomId: true, startedAt: true, room: { select: { name: true } } },
      orderBy: { startedAt: "desc" },
    })
    return ok({ session })
  }
  const limit = Math.min(200, Math.max(1, Number(url.searchParams.get("limit") || 30)))
  const tag = url.searchParams.get("tag")
  const from = url.searchParams.get("from") // ISO date
  const to = url.searchParams.get("to") // ISO date
  const hasNote = url.searchParams.get("hasNote") === "true"

  const where: any = { userId: ctx.userId, endedAt: { not: null } }
  if (from || to) {
    where.startedAt = {}
    if (from) where.startedAt.gte = new Date(from)
    if (to) where.startedAt.lte = new Date(to + "T23:59:59.999Z")
  }
  if (hasNote) where.note = { not: null }

  const sessions = await db.studySession.findMany({
    where,
    orderBy: { startedAt: "desc" },
    take: limit,
    include: { room: { select: { id: true, name: true } }, community: { select: { slug: true, name: true } } },
  })

  // Tag filter is applied in-memory because tags is a JSON string in SQLite.
  let filtered = sessions
  if (tag) {
    filtered = filtered.filter((s) => {
      const tags = safeParse(s.tags)
      return tags.includes(tag)
    })
  }

  return ok({
    sessions: filtered.map((s) => ({
      id: s.id,
      startedAt: s.startedAt,
      endedAt: s.endedAt,
      durationMin: s.durationMin,
      xpEarned: s.xpEarned,
      mode: s.mode,
      note: s.note,
      tags: safeParse(s.tags),
      room: s.room,
      community: s.community,
    })),
  })
}

function studyAlreadyActive() {
  return NextResponse.json({ error: { code: "STUDY_ALREADY_ACTIVE", message: "A study session is already active on your account." } }, { status: 409 })
}

function safeParse(s: string): string[] {
  try { const v = JSON.parse(s); return Array.isArray(v) ? v : [] } catch { return [] }
}
