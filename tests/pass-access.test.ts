import { beforeEach, expect, mock, test } from "bun:test"
import { NextRequest } from "next/server"
import { newSessionToken } from "../src/lib/auth"
import { PAID_PLANS, PLANS } from "../src/lib/pricing"

let sub: any
let notice: any
const audit = mock(async () => ({}))
const allowance = mock(async () => ({}))
const save = async ({ data }: any) => {
  sub = { ...data, updatedAt: new Date() }
  return { count: 1 }
}
const tx = {
  user: { findUnique: async () => ({ subscription: sub }) },
  subscription: { create: save, updateMany: save },
  freeRoomAllowance: { findUnique: async () => null, upsert: allowance },
  auditLog: { create: audit },
  notification: {
    updateMany: async () => ({}),
    create: async ({ data }: any) => { notice = { id: "notice", read: false, ...data } },
  },
}
const db = {
  $transaction: (fn: any) => fn(tx),
  user: { findUnique: async ({ where }: any) => ({ id: where.id, role: where.id, status: "active" }) },
  subscription: { findUnique: async () => sub },
  notification: {
    findFirst: async ({ where }: any) => notice.userId === where.userId && notice.read === where.read ? notice : null,
    findUnique: async () => notice,
    update: async () => { notice.read = true },
  },
}
mock.module("../src/lib/db", () => ({ db }))
const { PATCH } = await import("../src/app/api/admin/users/[id]/pass/route")
const { GET } = await import("../src/app/api/notifications/route")
const { PATCH: read } = await import("../src/app/api/notifications/[id]/route")

beforeEach(() => {
  sub = null
  notice = null
  audit.mockClear()
  allowance.mockClear()
})
function request(actor: string, body?: object) {
  return new NextRequest("http://localhost/api/notifications?passChange=true", {
    method: body ? "PATCH" : "GET",
    headers: { authorization: "Bearer " + newSessionToken(actor) },
    body: JSON.stringify(body),
  })
}
function change(plan: string, actor = "admin", version: string | null = null) {
  return PATCH(request(actor, { action: plan === "revoke" ? "revoke_pass" : "grant_pass", plan, version }),
    { params: Promise.resolve({ id: "user" }) })
}
async function popup(actor = "user") {
  return (await (await GET(request(actor))).json()).change
}

test("only admins can grant valid passes to others", async () => {
  expect((await PATCH(request("admin", { action: "grant_pass", plan: "monthly", version: null }),
    { params: Promise.resolve({ id: "admin" }) })).status).toBe(403)
  expect((await change("monthly", "moderator")).status).toBe(403)
  expect((await change("monthly", "user")).status).toBe(403)
  expect((await change("free")).status).toBe(400)
  expect((await change("unknown")).status).toBe(400)
  expect((await change("revoke")).status).toBe(400)
  expect(audit).not.toHaveBeenCalled()
})

for (const plan of PAID_PLANS) {
  test(plan + " grants standard duration without renewal and acknowledges once", async () => {
    expect((await change(plan)).status).toBe(200)
    expect(sub.expiresAt.getTime() - sub.startedAt.getTime()).toBe(PLANS[plan].durationMs)
    expect(sub.renewsAt).toBeNull()
    expect(audit).toHaveBeenCalledTimes(1)
    expect(allowance).toHaveBeenCalledTimes(1)
    expect(await popup("other")).toBeNull()
    expect((await popup()).type).toBe("pass_reward")
    expect(notice.title).toBe("You've been rewarded!")
    await read(request("user", {}), { params: Promise.resolve({ id: notice.id }) })
    expect(await popup()).toBeNull()
  })
}

test("stale revoke fails and confirmed revoke ends access and replaces the reward", async () => {
  await change("yearly")
  expect((await change("revoke")).status).toBe(409)
  expect((await change("revoke", "admin", sub.updatedAt.toISOString())).status).toBe(200)
  expect(sub.plan).toBe("free")
  expect((await popup()).type).toBe("pass_revoked")
  expect(audit).toHaveBeenCalledTimes(2)
})

test("expired gifts do not celebrate", async () => {
  await change("focus_pass")
  sub.expiresAt = new Date(0)
  expect(await popup()).toBeNull()
})
