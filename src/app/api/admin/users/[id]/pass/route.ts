import { NextRequest } from "next/server"
import { db } from "@/lib/db"
import { ok, unauthorized, forbidden, getAuth, isAdmin, badRequest, notFound } from "@/lib/api"

import { PLANS, isValidPlan, isPaidPlanActive, formatAccessDate } from "@/lib/pricing"
import { scheduleFreeAllowanceAfterPaidPlan } from "@/lib/entitlement"

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  if (!isAdmin(ctx)) return forbidden()
  const { id: userId } = await params
  if (userId === ctx.userId) return forbidden("You cannot change your own pass.")
  const body = await req.json().catch(() => null)
  const grant = body?.action === "grant_pass"
  if (!grant && body?.action !== "revoke_pass") return badRequest("Invalid pass action")
  const plan: string = grant ? body.plan : "free"
  if (typeof plan !== "string" || !isValidPlan(plan) || (grant && plan === "free")) {
    return badRequest("Choose a paid pass.")
  }

  const conflict = () => ok({ error: { code: "PASS_CHANGED", message: "Access changed. Review the current pass and try again." } }, 409)
  try {
    return await db.$transaction(async tx => {
      const user = await tx.user.findUnique({ where: { id: userId }, select: { subscription: true } })
      if (!user) return notFound("User not found")
      const previous = user.subscription
      if ((previous?.updatedAt.toISOString() ?? null) !== body.version) return conflict()
      if (!grant && !isPaidPlanActive(previous)) return badRequest("No active pass to revoke.")

      const now = new Date()
      const end = new Date(now.getTime() + PLANS[plan].durationMs)
      const fields = {
        plan, status: "active", startedAt: now, expiresAt: grant ? end : null,
        renewsAt: null, razorpaySubscriptionId: null,
      }
      // Keep checkout history on Payment. A gift never initiates a charge.
      if (previous) {
        const result = await tx.subscription.updateMany({
          where: { userId, updatedAt: previous.updatedAt }, data: fields,
        })
        if (!result.count) return conflict()
      } else {
        await tx.subscription.create({ data: { userId, ...fields } })
      }
      await scheduleFreeAllowanceAfterPaidPlan(userId, end, tx)
      await tx.notification.updateMany({
        where: { userId, type: { in: ["pass_reward", "pass_revoked"] }, read: false },
        data: { read: true },
      })
      await tx.notification.create({ data: {
        userId, createdAt: now, type: grant ? "pass_reward" : "pass_revoked",
        title: grant ? "You've been rewarded!" : "Pass access ended",
        body: grant
          ? `Your admin gifted you ${PLANS[plan].name} access. Enjoy unlimited live rooms until ${formatAccessDate(end)}.`
          : "An admin revoked your pass. Your free room allowance is available now.",
      } })
      await tx.auditLog.create({ data: {
        actorId: ctx.userId, action: body.action, targetType: "user", targetId: userId,
        metadata: JSON.stringify({ previousPlan: previous?.plan, previousExpiry: previous?.expiresAt, plan, expiresAt: fields.expiresAt }),
      } })
      return ok({ plan, expiresAt: fields.expiresAt })
    })
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "P2002") return conflict()
    throw error
  }
}
