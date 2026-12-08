import { NextRequest } from "next/server"
import { localDateForTimezone } from "@/lib/study"
import { db } from "@/lib/db"
import { ok, unauthorized, badRequest, getAuth } from "@/lib/api"

// GET /api/profile — current user's profile (full)
// PATCH /api/profile — update profile
export async function GET(req: NextRequest) {
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  const [user, memberships, sessionCount] = await Promise.all([
    db.user.findUnique({
      where: { id: ctx.userId },
      include: { profile: true, streak: true, subscription: true, badges: { include: { badge: true } } },
    }),
    db.communityMember.findMany({
      where: { userId: ctx.userId },
      include: { community: { select: { id: true, slug: true, name: true, description: true, examGoal: true, color: true, memberCount: true } } },
      orderBy: { joinedAt: "asc" },
    }),
    db.studySession.count({ where: { userId: ctx.userId, endedAt: { not: null } } }),
  ])
  return ok({
    id: user!.id,
    email: user!.email,
    role: user!.role,
    timezone: user!.timezone,
    profile: {
      ...user!.profile,
      badges: (user!.badges ?? []).map((b) => ({
        slug: b.badge.slug,
        name: b.badge.name,
        description: b.badge.description,
        tier: b.badge.tier,
        awardedAt: b.awardedAt,
      })),
    },
    streak: user!.streak,
    subscription: user!.subscription,
    // The user's actual community memberships (max 2 enforced server-side).
    // Profile → Communities renders these. The count is also used by the
    // Communities page to disable Join at the limit.
    memberships: memberships.map((m) => ({
      communityId: m.communityId,
      role: m.role,
      joinedAt: m.joinedAt,
      community: m.community,
    })),
    membershipCount: memberships.filter((m) => m.community.slug !== "general").length,
    maxMemberships: 2,
    sessionCount,
  })
}

export async function PATCH(req: NextRequest) {
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  const body = await req.json().catch(() => ({}))
  const data: any = {}
  if (typeof body?.displayName === "string" && body.displayName.trim().length >= 2) data.displayName = body.displayName.trim()
  if (typeof body?.bio === "string") data.bio = body.bio.slice(0, 500)
  if (typeof body?.avatarUrl === "string") data.avatarUrl = body.avatarUrl
  if (typeof body?.username === "string") {
    const username = body.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, "")
    if (username.length < 3) return badRequest("Username must be at least 3 characters")
    const taken = await db.profile.findFirst({ where: { username, userId: { not: ctx.userId } } })
    if (taken) return badRequest("That username is taken", "USERNAME_TAKEN")
    data.username = username
  }
  if (body?.examGoal) data.examGoal = String(body.examGoal)
  if (body?.targetYear) data.targetYear = Number(body.targetYear)
  if (body?.studyHoursGoal !== undefined) {
    const goal = Number(body.studyHoursGoal)
    if (!Number.isFinite(goal)) return badRequest("Enter a valid daily goal in minutes.")
    data.studyHoursGoal = Math.min(1440, Math.max(15, Math.round(goal)))
  }
  if (body?.sessionTimeoutMin !== undefined) {
    const t = Number(body.sessionTimeoutMin)
    if (Number.isFinite(t) && t >= 0 && t <= 1440) data.sessionTimeoutMin = t
  }
  const timezone = typeof body?.timezone === "string" ? body.timezone : undefined
  if (timezone) {
    try {
      new Intl.DateTimeFormat("en", { timeZone: timezone })
    } catch {
      return badRequest("Choose a valid time zone.")
    }
  }
  const profile = await db.$transaction(async (tx) => {
    const user = await tx.user.update({
      where: { id: ctx.userId },
      data: { ...(timezone ? { timezone } : {}), profile: { update: data } },
      select: { timezone: true, profile: true },
    })
    if (data.studyHoursGoal !== undefined) {
      const date = localDateForTimezone(new Date(), user.timezone)
      await tx.dailyGoal.updateMany({ where: { userId: ctx.userId, date }, data: { targetMin: data.studyHoursGoal } })
    }
    return user.profile
  })
  return ok({ profile })
}
