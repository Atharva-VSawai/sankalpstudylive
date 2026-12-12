import { NextRequest } from "next/server"
import { db } from "@/lib/db"
import { ok, unauthorized, getAuth } from "@/lib/api"

import { isPaidPlanActive } from "@/lib/pricing"

// GET /api/notifications — list + unread count
// PATCH /api/notifications — mark all read
export async function GET(req: NextRequest) {
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  const url = new URL(req.url)
  if (url.searchParams.get("passChange") === "true") {
    const change = await db.notification.findFirst({
      where: { userId: ctx.userId, read: false, type: { in: ["pass_reward", "pass_revoked"] } },
      orderBy: { createdAt: "desc" },
      select: { id: true, type: true, title: true, body: true, createdAt: true },
    })
    if (!change) return ok({ change: null })
    const sub = await db.subscription.findUnique({ where: { userId: ctx.userId } })
    // Never celebrate a pass that expired or was replaced while the user was away.
    const current = sub?.startedAt.getTime() === change.createdAt.getTime()
      && (change.type === "pass_reward" ? isPaidPlanActive(sub) : sub.plan === "free")
    return ok({ change: current ? change : null })
  }
  const unreadOnly = url.searchParams.get("unread") === "true"
  const limit = Math.min(50, Math.max(1, Number(url.searchParams.get("limit") || 30)))
  const where = { userId: ctx.userId, ...(unreadOnly ? { read: false } : {}) }
  const [items, unreadCount] = await Promise.all([
    db.notification.findMany({ where, orderBy: { createdAt: "desc" }, take: limit }),
    db.notification.count({ where: { userId: ctx.userId, read: false } }),
  ])
  return ok({ notifications: items, unreadCount })
}

export async function PATCH(req: NextRequest) {
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  await db.notification.updateMany({ where: { userId: ctx.userId, read: false }, data: { read: true } })
  return ok({ markedAllRead: true })
}
