import { NextRequest } from "next/server"
import { db } from "@/lib/db"
import { getAuth, notFound, ok, unauthorized } from "@/lib/api"
import { localDateForTimezone } from "@/lib/study"

// GET /api/study/sessions/[id]/summary
// Returns only the authenticated user's finalized, server-owned session data.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  const { id } = await params

  // The user summary and finalized session are independent reads. Fetch them
  // concurrently; on a remote database this removes one full query round trip.
  const [user, session] = await Promise.all([
    db.user.findUnique({
      where: { id: ctx.userId },
      select: {
        timezone: true,
        profile: { select: { studyHoursGoal: true } },
        streak: { select: { current: true, longest: true } },
      },
    }),
    db.studySession.findFirst({
      where: { id, userId: ctx.userId, endedAt: { not: null } },
      include: {
        room: { select: { id: true, name: true } },
        community: { select: { slug: true, name: true } },
      },
    }),
  ])
  if (!user || !session) return notFound("Finalized study session not found")

  const today = localDateForTimezone(new Date(), user.timezone)
  const [goal, todaySessions] = await Promise.all([
    db.dailyGoal.findUnique({
      where: { userId_date: { userId: ctx.userId, date: today } },
      select: { targetMin: true, achievedMin: true, completed: true },
    }),
    db.studySession.findMany({
      where: {
        userId: ctx.userId,
        endedAt: { not: null },
        startedAt: { gte: new Date(today.getTime() - 86400000), lt: new Date(today.getTime() + 2 * 86400000) },
      },
      select: { startedAt: true, durationMin: true },
    }),
  ])
  const todayTotal = todaySessions
    .filter((item) => localDateForTimezone(item.startedAt, user.timezone).getTime() === today.getTime())
    .reduce((total, item) => total + item.durationMin, 0)

  const sessionDate = localDateForTimezone(session.startedAt, user.timezone)
  const targetMin = goal?.targetMin ?? user.profile?.studyHoursGoal ?? 360
  return ok({
    session: {
      id: session.id,
      startedAt: session.startedAt,
      endedAt: session.endedAt,
      durationMin: session.durationMin,
      xpEarned: session.xpEarned,
      mode: session.mode,
      room: session.room,
      community: session.community,
      date: sessionDate,
      note: session.note,
      tags: parseTags(session.tags),
    },
    today: {
      totalMinutes: todayTotal,
      goalMin: targetMin,
      achievedMin: todayTotal,
      completed: todayTotal >= targetMin,
      contributedMin: sessionDate.getTime() === today.getTime() ? session.durationMin : 0,
    },
    streak: user.streak,
    // Participant peaks and completed Pomodoro rounds are not persisted
    // reliably, so they are intentionally not fabricated here.
  })
}

function parseTags(value: string): string[] {
  try {
    const tags: unknown = JSON.parse(value)
    return Array.isArray(tags) ? tags.filter((tag): tag is string => typeof tag === "string") : []
  } catch {
    return []
  }
}
