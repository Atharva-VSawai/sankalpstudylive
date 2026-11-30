import { NextRequest } from "next/server"
import { db } from "@/lib/db"
import { ok, unauthorized, notFound, badRequest, getAuth } from "@/lib/api"
import { finalizeSession } from "@/lib/finalize-session"

// POST /api/study/sessions/[id]/stop — stop using the server clock.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const endedAt = new Date()
  const ctx = await getAuth(req)
  if (!ctx) return unauthorized()
  const { id } = await params
  const session = await db.studySession.findUnique({ where: { id } })
  if (!session) return notFound("Session not found")
  if (session.userId !== ctx.userId) return badRequest("Not your session", "FORBIDDEN")

  const finalized = await finalizeSession(session, endedAt)
  return ok({ ...(session.endedAt ? { alreadyStopped: true } : { stopped: true }), ...finalized })
}
