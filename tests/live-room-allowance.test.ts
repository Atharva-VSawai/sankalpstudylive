import { afterEach, expect, mock, setSystemTime, test } from "bun:test"
import type { FreeRoomAllowance, Prisma, StudySession } from "@prisma/client"

const db = {
  subscription: { findUnique: mock(async () => null) },
  freeRoomAllowance: {
    findUnique: mock(async (): Promise<FreeRoomAllowance | null> => null),
    updateMany: mock(async (_args: Prisma.FreeRoomAllowanceUpdateManyArgs) => ({ count: 0 })),
  },
  studySession: {
    findUnique: mock(async (): Promise<StudySession | null> => null),
    findUniqueOrThrow: mock(async (): Promise<StudySession | null> => null),
    updateMany: mock(async (_args: Prisma.StudySessionUpdateManyArgs) => ({ count: 0 })),
  },
  roomMember: { updateMany: mock(async () => ({ count: 1 })) },
  room: { updateMany: mock(async () => ({ count: 1 })) },
}
mock.module("../src/lib/db", () => ({ db }))
const { beginLiveRoomSession, canJoinLiveRoom, closeActiveLiveRoomSession, getEntitlement, heartbeatLiveRoomSession } = await import("../src/lib/entitlement")
const { finalizeSession } = await import("../src/lib/finalize-session")

const userId = "free-test-user"
const windowStartedAt = new Date("2026-11-30T00:00:00Z")

function mockAllowance(overrides: Partial<FreeRoomAllowance> = {}) {
  const row: FreeRoomAllowance = {
    id: "allowance",
    userId,
    windowStartedAt,
    consumedSeconds: 0,
    activeSessionStartedAt: null,
    activeSessionId: null,
    activeRoomId: null,
    lastHeartbeatAt: null,
    warningShownAt: null,
    createdAt: windowStartedAt,
    updatedAt: windowStartedAt,
    ...overrides,
  }

  db.freeRoomAllowance.findUnique.mockImplementation(async () => ({ ...row }))
  db.freeRoomAllowance.updateMany.mockImplementation(async ({ where, data }) => {
    if (where?.activeSessionId !== undefined && where.activeSessionId !== row.activeSessionId) {
      return { count: 0 }
    }
    for (const [key, value] of Object.entries(data)) {
      if (key === "consumedSeconds" && typeof value === "object" && value && "increment" in value) {
        row.consumedSeconds += Number(value.increment)
      } else {
        Object.assign(row, { [key]: value })
      }
    }
    return { count: 1 }
  })
}

afterEach(() => {
  setSystemTime()
})

test("admission reuses the checked allowance without accepting a second claim", async () => {
  mockAllowance({ consumedSeconds: 120 })
  setSystemTime(new Date("2026-11-30T01:00:00Z"))
  const { state } = await canJoinLiveRoom(userId)
  db.freeRoomAllowance.findUnique.mockClear()
  db.subscription.findUnique.mockClear()

  const entered = await beginLiveRoomSession(userId, "first", "room-a", state)
  expect(entered.activeSessionId).toBe("first")
  expect(entered.remainingFreeSeconds).toBe(1680)
  expect(db.freeRoomAllowance.findUnique).not.toHaveBeenCalled()
  expect(db.subscription.findUnique).not.toHaveBeenCalled()

  await expect(beginLiveRoomSession(userId, "second", "room-b", state)).rejects.toThrow("already has an active live-room session")
  expect((await getEntitlement(userId)).activeSessionId).toBe("first")
})

test("leaving freezes the shared allowance and rejoining another room resumes it", async () => {
  mockAllowance()
  setSystemTime(new Date("2026-11-30T01:00:00Z"))
  await beginLiveRoomSession(userId, "first", "room-a")

  const endedAt = new Date("2026-11-30T01:03:00Z")
  setSystemTime(new Date("2026-11-30T01:02:40Z"))
  await heartbeatLiveRoomSession(userId, "room-a", "first")
  setSystemTime(endedAt)
  await closeActiveLiveRoomSession(userId, "first", endedAt)

  setSystemTime(new Date("2026-11-30T05:00:00Z"))
  expect((await getEntitlement(userId)).remainingFreeSeconds).toBe(27 * 60)
  expect((await beginLiveRoomSession(userId, "second", "room-b")).remainingFreeSeconds).toBe(27 * 60)
  expect(await closeActiveLiveRoomSession(userId, "first", endedAt)).toBe(0)
  expect((await getEntitlement(userId)).activeSessionId).toBe("second")
})

test("lost connections stop spending time at the heartbeat timeout", async () => {
  const start = new Date("2026-11-30T01:00:00Z")
  mockAllowance({
    activeSessionId: "first",
    activeRoomId: "room-a",
    activeSessionStartedAt: start,
    lastHeartbeatAt: new Date("2026-11-30T01:00:20Z"),
  })
  const later = new Date("2026-11-30T02:00:00Z")
  setSystemTime(later)
  expect(await closeActiveLiveRoomSession(userId, "first", later)).toBe(65)
  expect((await getEntitlement(userId)).remainingFreeSeconds).toBe(1800 - 65)
})

test("a short room session finalizes and charges allowance even without summary minutes", async () => {
  const start = new Date("2026-11-30T01:00:00Z")
  const end = new Date("2026-11-30T01:00:10Z")
  mockAllowance({
    activeSessionId: "short",
    activeRoomId: "room-a",
    activeSessionStartedAt: start,
    lastHeartbeatAt: start,
  })
  const session: StudySession = {
    id: "short", userId, roomId: "room-a", activeKey: userId, communityId: null, startedAt: start,
    endedAt: null, durationMin: 0, xpEarned: 0, mode: "pomodoro", isVerified: true,
    note: null, tags: "[]", createdAt: start,
  }
  db.studySession.findUnique.mockImplementation(async () => ({ ...session }))
  db.studySession.findUniqueOrThrow.mockImplementation(async () => ({ ...session }))
  db.studySession.updateMany.mockImplementation(async ({ data }) => {
    Object.assign(session, data)
    return { count: 1 }
  })

  setSystemTime(end)
  expect(await finalizeSession(session, end)).toMatchObject({ sessionId: "short", durationMin: 0, xpEarned: 0 })
  expect(session.endedAt).toEqual(end)
  const entitlement = await getEntitlement(userId)
  expect(entitlement.hasActiveSession).toBe(false)
  expect(entitlement.remainingFreeSeconds).toBe(1790)
})

test("an expired allowance resets on the first request even after several days away", async () => {
  mockAllowance({ consumedSeconds: 1800 })
  setSystemTime(new Date("2026-12-04T03:00:00Z"))
  const entitlement = await getEntitlement(userId)
  expect(entitlement.remainingFreeSeconds).toBe(1800)
  expect(entitlement.windowResetsAt.toISOString()).toBe("2026-12-05T00:00:00.000Z")
})

test("using the last free second blocks another room until the window resets", async () => {
  mockAllowance({ consumedSeconds: 1799 })
  setSystemTime(new Date("2026-11-30T01:00:00Z"))
  expect((await beginLiveRoomSession(userId, "first", "room-a")).remainingFreeSeconds).toBe(1)

  const endedAt = new Date("2026-11-30T01:00:01Z")
  setSystemTime(endedAt)
  expect((await heartbeatLiveRoomSession(userId, "room-a", "first")).canJoinLiveRoom).toBe(false)
  expect(await closeActiveLiveRoomSession(userId, "first", endedAt)).toBe(1)
  await expect(beginLiveRoomSession(userId, "second", "room-b")).rejects.toThrow("Free live-room allowance exhausted")
})
