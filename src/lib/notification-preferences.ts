import { db } from "@/lib/db"

export const ALLOWED_TYPES = [
  "friend_request", "friend_accept", "badge_earned", "goal_completed",
  "streak_milestone", "room_invite", "report_update", "system",
]

export function parseNotificationPreferences(s: string): Record<string, boolean> {
  try { const v = JSON.parse(s); return typeof v === "object" && v ? v : {} } catch { return {} }
}

// Helper for other routes: should we create a notification of this type for this user?
export async function isNotifEnabled(userId: string, type: string): Promise<boolean> {
  if (!ALLOWED_TYPES.includes(type)) return true
  const profile = await db.profile.findUnique({ where: { userId }, select: { notifPrefs: true } })
  const prefs = parseNotificationPreferences(profile?.notifPrefs ?? "{}")
  return prefs[type] !== false
}
