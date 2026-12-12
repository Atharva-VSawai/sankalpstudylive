import type { Prisma, FreeRoomAllowance, Subscription } from "@prisma/client"
import { db } from "@/lib/db"
import { closeSession } from "@/lib/study-session"
import { isPaidPlanActive } from "@/lib/pricing"
import { FREE_ROOM_ALLOWANCE_SECONDS, FREE_ROOM_WINDOW_MS } from "@/lib/pricing"
import { resolveVideoQualityPolicy, videoQualityPolicyToResponse, VideoQualityPolicyResponse } from "@/lib/video-quality"

// The web client sends heartbeats every 20 seconds. Keep enough server-side
// grace for normal request latency while still reaping a dropped connection.
export const LIVE_ROOM_HEARTBEAT_TIMEOUT_MS = 45_000

// ─────────────────────────────────────────────────────────────────────────────
// FREE LIVE-ROOM ALLOWANCE — server-authoritative entitlement engine.
// ─────────────────────────────────────────────────────────────────────────────
// ONE global allowance per user: 30 minutes per rolling 24 hours, shared across
// ALL live study rooms on the platform. The server is the source of truth; the
// frontend countdown is purely visual and may be freely manipulated by the user
// without affecting their real entitlement.
//
// Key invariants:
//   - Only ONE active live-room session per user at a time. A join can
//     reclaim a timed-out session or wait for the existing session to leave.
//   - Consumed time is computed from server clocks (StudySession.startedAt vs
//     server now), never from client-submitted durations.
//   - The 24-hour window resets server-side when now - windowStartedAt >= 24h.
//   - Paid users (isPaidPlanActive) bypass the allowance entirely.
//
// All public functions here are safe to call from API routes. They never trust
// client-supplied time/duration values.

export type Entitlement = {
  isPaid: boolean
  canJoinLiveRoom: boolean
  remainingFreeSeconds: number // 0 if paid (unlimited) — client shows no countdown
  consumedFreeSeconds: number
  windowStartedAt: Date
  windowResetsAt: Date // windowStartedAt + 24h
  allowanceSeconds: number
  hasActiveSession: boolean
  activeSessionId: string | null
  activeRoomId: string | null
  activeSessionStartedAt: Date | null
  warningShown: boolean
  // Server-authoritative video-quality policy for the room (subscriber-side caps).
  // The client applies these via LiveKit RemoteTrackPublication.setVideoQuality.
  // The server NEVER accepts these values back as authoritative input.
  videoQuality: VideoQualityPolicyResponse
}

// ── Get-or-create the allowance row for a user, applying a 24h reset if due. ──
// This is the ONLY function that mutates the window reset. It must be called
// before any read of consumedSeconds so the window is current.
async function getAllowanceRow(userId: string) {
  const now = new Date()
  let row = await db.freeRoomAllowance.findUnique({ where: { userId } })
  if (!row) {
    await db.freeRoomAllowance.createMany({ data: { userId }, skipDuplicates: true })
    return db.freeRoomAllowance.findUniqueOrThrow({ where: { userId } })
  }
  // Reset the rolling 24h window if it has expired.
  if (now.getTime() - row.windowStartedAt.getTime() >= FREE_ROOM_WINDOW_MS) {
    // Do not clear an active session: that would make a still-connected tab
    // appear to have left and would allow another tab to claim the slot. Move
    // the active session's server start to the reset boundary so pre-window
    // usage expires while post-window usage remains billable.
    const windowsElapsed = Math.floor((now.getTime() - row.windowStartedAt.getTime()) / FREE_ROOM_WINDOW_MS)
    const resetAt = new Date(row.windowStartedAt.getTime() + windowsElapsed * FREE_ROOM_WINDOW_MS)
    await db.freeRoomAllowance.updateMany({
      where: { userId, windowStartedAt: row.windowStartedAt, activeSessionId: row.activeSessionId },
      data: {
        windowStartedAt: resetAt,
        consumedSeconds: 0,
        warningShownAt: null,
        activeSessionStartedAt: row.activeSessionId ? resetAt : null,
      },
    })
    row = (await db.freeRoomAllowance.findUnique({ where: { userId } })) ?? row
  }
  return row
}

// ── Compute live elapsed seconds for the current active session. ──
// Server-clock based. Capped at the allowance so a runaway session can't
// produce a negative remaining.
function liveElapsedSeconds(row: { activeSessionStartedAt: Date | null; lastHeartbeatAt: Date | null }): number {
  if (!row.activeSessionStartedAt) return 0
  const now = new Date()
  // Cap the elapsed at the last heartbeat plus the connection timeout so a
  // disconnected client doesn't keep accruing time after they drop. The clean
  // leave path will close the session with the real endedAt. This cap only
  // matters if the client never sent a leave (crash, network loss).
  const cap = row.lastHeartbeatAt ? new Date(row.lastHeartbeatAt.getTime() + LIVE_ROOM_HEARTBEAT_TIMEOUT_MS) : now
  const end = cap.getTime() < now.getTime() ? cap : now
  return Math.max(0, Math.floor((end.getTime() - row.activeSessionStartedAt.getTime()) / 1000))
}

// Load the allowance and subscription together so a check can reuse both.
async function readEntitlementState(userId: string) {
  const [sub, initialRow] = await Promise.all([
    db.subscription.findUnique({ where: { userId } }),
    getAllowanceRow(userId),
  ])
  let row = initialRow
  // Backfill the post-Focus-Pass free window for entitlements created before
  // this scheduling rule was deployed. The condition is idempotent because
  // the allowance window is moved to the pass expiry timestamp once.
  if (
    sub?.plan === "focus_pass" &&
    sub.expiresAt &&
    Date.now() >= sub.expiresAt.getTime() &&
    row.windowStartedAt.getTime() < sub.expiresAt.getTime()
  ) {
    await scheduleFreeAllowanceAfterPaidPlan(userId, sub.expiresAt)
    row = await getAllowanceRow(userId)
  }
  return { sub, row }
}

function entitlementFromState(sub: Subscription | null, row: FreeRoomAllowance): Entitlement {
  const isPaid = isPaidPlanActive(sub)
  const live = liveElapsedSeconds(row)
  const consumed = row.consumedSeconds + live
  const remaining = isPaid ? 0 : Math.max(0, FREE_ROOM_ALLOWANCE_SECONDS - consumed)
  const windowResetsAt = new Date(row.windowStartedAt.getTime() + FREE_ROOM_WINDOW_MS)
  const videoQuality = videoQualityPolicyToResponse(resolveVideoQualityPolicy(sub))
  return {
    isPaid,
    canJoinLiveRoom: isPaid || remaining > 0,
    remainingFreeSeconds: isPaid ? 0 : remaining,
    consumedFreeSeconds: isPaid ? 0 : consumed,
    windowStartedAt: row.windowStartedAt,
    windowResetsAt,
    allowanceSeconds: FREE_ROOM_ALLOWANCE_SECONDS,
    hasActiveSession: !!row.activeSessionStartedAt,
    activeSessionId: row.activeSessionId,
    activeRoomId: row.activeRoomId,
    activeSessionStartedAt: row.activeSessionStartedAt,
    warningShown: !!row.warningShownAt,
    videoQuality,
  }
}

export async function getEntitlement(userId: string): Promise<Entitlement> {
  const { sub, row } = await readEntitlementState(userId)
  return entitlementFromState(sub, row)
}

// Start a fresh free allowance at the exact moment a paid entitlement ends.
// This keeps free access from being consumed during a paid pass while making
// the post-pass 30-minute window deterministic and server-authoritative.
export async function scheduleFreeAllowanceAfterPaidPlan(userId: string, startsAt: Date, client: Prisma.TransactionClient = db): Promise<void> {
  const existing = await client.freeRoomAllowance.findUnique({
    where: { userId },
    select: { activeSessionId: true },
  })
  await client.freeRoomAllowance.upsert({
    where: { userId },
    create: {
      userId,
      windowStartedAt: startsAt,
      consumedSeconds: 0,
    },
    update: {
      windowStartedAt: startsAt,
      consumedSeconds: 0,
      warningShownAt: null,
      // If the user bought the pass while in a room, bill only the portion
      // after the pass expires when the free window begins.
      activeSessionStartedAt: existing?.activeSessionId ? startsAt : null,
    },
  })
}

// ── Public: can the user join a live room right now? (server-authoritative) ──
// Returns the entitlement so the caller can also return it to the client.
export async function canJoinLiveRoom(userId: string) {
  // A browser reload/tab close may prevent the clean leave request from
  // arriving. Reap that stale live session before checking access, otherwise
  // a new token request could see only the last heartbeat and appear free.
  let state = await readEntitlementState(userId)
  if (await reapStaleLiveRoomSession(userId, state.row)) state = await readEntitlementState(userId)
  const ent = entitlementFromState(state.sub, state.row)
  return { allowed: ent.canJoinLiveRoom, entitlement: ent, state }
}

async function reapStaleLiveRoomSession(userId: string, row: FreeRoomAllowance): Promise<boolean> {
  if (!row.activeSessionId || !row.activeSessionStartedAt) return false
  const timeoutAt = row.lastHeartbeatAt
    ? new Date(row.lastHeartbeatAt.getTime() + LIVE_ROOM_HEARTBEAT_TIMEOUT_MS)
    : new Date()
  if (timeoutAt.getTime() >= Date.now()) return false
  const session = await db.studySession.findUnique({ where: { id: row.activeSessionId } })
  const endedAt = session?.endedAt ?? timeoutAt
  try {
    if (session && !session.endedAt) {
      const user = await db.user.findUnique({ where: { id: userId }, select: { timezone: true } })
      await closeSession(session.id, user?.timezone ?? "Asia/Kolkata", endedAt, undefined, session)
    }
  } finally {
    await closeActiveLiveRoomSession(userId, row.activeSessionId, endedAt)
  }
  return true
}

// ── Public: begin a live-room session for the user. ──
// Reject concurrent active sessions and reclaim timed-out sessions before joining.
//
// `studySessionId` is the StudySession.id created by /api/study/sessions.
// `roomId` is the room being joined.
//
// Returns the updated entitlement (with the NEW session active).
export async function beginLiveRoomSession(
  userId: string,
  studySessionId: string,
  roomId: string,
  prechecked?: Awaited<ReturnType<typeof readEntitlementState>>,
): Promise<Entitlement> {
  // Admission is deliberately a conditional database write. A read followed
  // by an unconditional update lets two tabs observe the same allowance and
  // both become active. Only one row exists per user, so this is the
  // cross-tab/device lock as well as the source of truth.
  const { row: current, sub } = prechecked ?? (await canJoinLiveRoom(userId)).state
  const paid = isPaidPlanActive(sub)
  if (current.activeSessionId) {
    throw new LiveRoomAlreadyActiveError()
  }
  if (!paid && current.consumedSeconds >= FREE_ROOM_ALLOWANCE_SECONDS) {
    throw new FreeAllowanceExhaustedError()
  }

  const now = new Date()
  const claimed = await db.freeRoomAllowance.updateMany({
    where: {
      userId,
      activeSessionId: null,
      windowStartedAt: current.windowStartedAt,
      consumedSeconds: current.consumedSeconds,
    },
    data: {
      activeSessionStartedAt: now,
      activeSessionId: studySessionId,
      activeRoomId: roomId,
      lastHeartbeatAt: now,
    },
  })
  if (claimed.count !== 1) {
    const latest = await canJoinLiveRoom(userId)
    if (!latest.allowed) throw new FreeAllowanceExhaustedError()
    // An expiry/reset or a completed leave can change the snapshot without
    // claiming the slot. Retry once against the newly read state.
    if (!latest.entitlement.hasActiveSession && prechecked) {
      return beginLiveRoomSession(userId, studySessionId, roomId)
    }
    throw new LiveRoomAlreadyActiveError()
  }
  return entitlementFromState(sub, {
    ...current,
    activeSessionStartedAt: now,
    activeSessionId: studySessionId,
    activeRoomId: roomId,
    lastHeartbeatAt: now,
  })
}

export class FreeAllowanceExhaustedError extends Error {
  code = "FREE_ALLOWANCE_EXHAUSTED"
  constructor() {
    super("Free live-room allowance exhausted")
    this.name = "FreeAllowanceExhaustedError"
  }
}

export class LiveRoomAlreadyActiveError extends Error {
  code = "LIVE_ROOM_ALREADY_ACTIVE"
  constructor() {
    super("This account already has an active live-room session")
    this.name = "LiveRoomAlreadyActiveError"
  }
}

// ── Public: close the user's current live-room session (if any). ──
// Accrues the elapsed time into consumedSeconds. Idempotent: safe to call when
// there is no active session. Returns the accrued seconds (0 if no session).
//
// Round a completed session up to the next second so repeated short joins
// still spend time from the global allowance.
export async function closeActiveLiveRoomSession(
  userId: string, sessionId: string, endedAt: Date, knownAllowance?: FreeRoomAllowance | null,
): Promise<number> {
  let snapshot = knownAllowance && Date.now() - knownAllowance.windowStartedAt.getTime() < FREE_ROOM_WINDOW_MS
    ? knownAllowance : null
  for (;;) {
    const row = snapshot ?? await getAllowanceRow(userId)
    snapshot = null
    if (row.activeSessionId !== sessionId || !row.activeSessionStartedAt) return 0
    const timeoutAt = row.lastHeartbeatAt ? row.lastHeartbeatAt.getTime() + LIVE_ROOM_HEARTBEAT_TIMEOUT_MS : Infinity
    const cappedEnd = Math.min(endedAt.getTime(), timeoutAt)
    const elapsed = Math.max(0, Math.ceil((cappedEnd - row.activeSessionStartedAt.getTime()) / 1000))
    const remainingBefore = Math.max(0, FREE_ROOM_ALLOWANCE_SECONDS - row.consumedSeconds)
    const accrual = Math.min(elapsed, remainingBefore)
    const closed = await db.freeRoomAllowance.updateMany({
      where: {
        userId, activeSessionId: sessionId, activeSessionStartedAt: row.activeSessionStartedAt,
        windowStartedAt: row.windowStartedAt, lastHeartbeatAt: row.lastHeartbeatAt,
      },
      data: {
        consumedSeconds: { increment: accrual },
        activeSessionStartedAt: null,
        activeSessionId: null,
        activeRoomId: null,
        lastHeartbeatAt: null,
      },
    })
    if (closed.count) return accrual
    // A window reset can change the active start while a leave is in flight.
    // Re-read it and close only if this session still owns the slot.
  }
}

// ── Public: record a heartbeat from the client while in a room. ──
// This does NOT accrue time (time accrues on close). It only updates
// lastHeartbeatAt so the live-elapsed cap stays accurate. The heartbeat also
// returns the current entitlement so the client can detect exhaustion and
// disconnect itself.
export async function heartbeatLiveRoomSession(userId: string, roomId: string, sessionId: string): Promise<Entitlement> {
  await db.freeRoomAllowance.updateMany({
    where: { userId, activeSessionId: sessionId, activeRoomId: roomId },
    data: { lastHeartbeatAt: new Date() },
  })
  return getEntitlement(userId)
}

// ── Public: mark the 5-minute warning as shown for this window. ──
// Idempotent: setting it again is a no-op. The warning is shown ONCE per
// window; the flag clears on the 24h reset.
export async function markWarningShown(userId: string): Promise<void> {
  await db.freeRoomAllowance.update({
    where: { userId },
    data: { warningShownAt: new Date() },
  })
}

// ── Public: helper to format an entitlement for API responses. ──
// This is the shape the Android app and the web client both consume. The
// server NEVER accepts these values back as authoritative input.
export function entitlementToResponse(ent: Entitlement) {
  return {
    canJoinLiveRoom: ent.canJoinLiveRoom,
    isPaid: ent.isPaid,
    remainingFreeSeconds: ent.remainingFreeSeconds,
    consumedFreeSeconds: ent.consumedFreeSeconds,
    allowanceSeconds: ent.allowanceSeconds,
    windowStartedAt: ent.windowStartedAt.toISOString(),
    windowResetsAt: ent.windowResetsAt.toISOString(),
    hasActiveSession: ent.hasActiveSession,
    activeSessionId: ent.activeSessionId,
    activeRoomId: ent.activeRoomId,
    warningShown: ent.warningShown,
    videoQuality: ent.videoQuality,
  }
}
