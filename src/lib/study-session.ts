import { db } from "@/lib/db"
import type { StudySession } from "@prisma/client"
import { isNotifEnabled } from "@/lib/notification-preferences"
import { trackEvent, MAX_SESSION_MIN, XP_PER_MINUTE, awardXp, bumpStreak, bumpDailyGoal, evaluateBadges } from "@/lib/study"

export async function closeSession(
  sessionId: string,
  timezone: string,
  requestedEndedAt?: Date,
  options?: { deferSideEffects?: boolean },
  knownSession?: StudySession | null,
) {
  // Room leave already loaded and authorized this exact user-owned session.
  // Reuse it there instead of issuing another identical database read.
  const session = knownSession ?? await db.studySession.findUnique({ where: { id: sessionId } })
  if (!session || session.endedAt) return null
  const endedAt = requestedEndedAt && requestedEndedAt.getTime() < Date.now() ? requestedEndedAt : new Date()
  const durationMin = Math.min(
    MAX_SESSION_MIN,
    Math.max(0, Math.round((endedAt.getTime() - session.startedAt.getTime()) / 60000))
  )
  if (durationMin < 1) {
    // Keep very short sessions so End Session can navigate immediately to a
    // valid server-owned summary. They earn no XP and do not advance goals or
    // streaks, but deleting the row would leave the client with a summary ID
    // that can never be loaded.
    const claimed = await db.studySession.updateMany({
      where: { id: sessionId, endedAt: null },
      data: { endedAt, activeKey: null, durationMin: 0, xpEarned: 0, isVerified: true },
    })
    if (claimed.count === 0) return { durationMin: 0, xpEarned: 0, awardedBadges: [] }
    return { durationMin: 0, xpEarned: 0, awardedBadges: [], endedAt }
  }
  const xp = durationMin * XP_PER_MINUTE
  const claimed = await db.studySession.updateMany({
    where: { id: sessionId, endedAt: null },
    data: { endedAt, activeKey: null, durationMin, xpEarned: xp, isVerified: true },
  })
  if (claimed.count === 0) return { durationMin: session.durationMin, xpEarned: session.xpEarned, awardedBadges: [] }
  if (options?.deferSideEffects) {
    return { durationMin, xpEarned: xp, effectsPending: true, endedAt }
  }

  return applySessionEffects(session, timezone, durationMin, xp)
}

// XP, streak, goal, badges, and analytics are intentionally separate from the
// authoritative StudySession claim. This lets the room exit response return as
// soon as the finalized row and live allowance are persisted.
export async function applySessionEffects(session: any, timezone: string, durationMin: number, xp: number) {
  const { level, oldLevel, leveledUp } = await awardXp(session.userId, durationMin)
  const streak = await bumpStreak(session.userId, timezone)
  const goal = await bumpDailyGoal(session.userId, timezone, durationMin)
  const awardedBadges = await evaluateBadges(session.userId, durationMin, session.startedAt, {
    communityId: session.communityId,
    roomId: session.roomId,
  })
  await trackEvent(session.userId, "study_completed", { sessionId: session.id, durationMin, xp })
  await trackEvent(session.userId, "study_duration", { durationMin })
  if (goal.completed) await trackEvent(session.userId, "goal_completed", { date: goal.date })
  if (streak.current > 0 && streak.current % 7 === 0) await trackEvent(session.userId, "streak_milestone", { streak: streak.current })
  if (awardedBadges.length) {
    for (const b of awardedBadges) {
      if (await isNotifEnabledSafe(session.userId, "badge_earned")) {
        await db.notification.create({
          data: {
            userId: session.userId,
            type: "badge_earned",
            title: `Badge earned: ${b.name}`,
            body: b.description,
            link: "#/dashboard",
          },
        })
      }
      await trackEvent(session.userId, "badge_earned", { slug: b.slug })
    }
  }

  // ── Free live-room allowance accounting is now handled by the entitlement
  // engine (src/lib/entitlement.ts) via the active session on FreeRoomAllowance.
  // closeActiveLiveRoomSession accrues the live-elapsed seconds into
  // consumedSeconds. We do NOT increment roomMinutesUsed here anymore — that
  // field is the legacy lifetime counter and is no longer the source of truth
  // for the free allowance. Kept for backward-compat display only.
  void session.roomId
  void durationMin

  return { durationMin, xpEarned: xp, level, oldLevel, leveledUp, streak: streak.current, goal, awardedBadges }
}

// Preserve the default notification behavior if loading preferences fails.
async function isNotifEnabledSafe(userId: string, type: string): Promise<boolean> {
  try {
    return await isNotifEnabled(userId, type)
  } catch {
    return true
  }
}
