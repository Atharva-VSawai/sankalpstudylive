import { expect, test } from "bun:test"
import { expiredGuest, guestRooms, previewWindow, viewerToken } from "../src/lib/guest-preview"

const secret = "test-only-secret-for-guest-preview-tests"
test("one ten-minute window survives re-entry and rejects edits and expiry", () => {
  const pass = previewWindow(undefined, secret, 1000)!
  expect(pass.end).toBe(601000)
  expect(previewWindow(pass.value, secret, 600000)).toEqual(pass)
  expect(previewWindow(pass.value, secret, pass.end)).toBeNull()
  expect(previewWindow(pass.value.replace("601000", "602000"), secret, 3000)).toBeNull()
  expect(previewWindow("", secret, 1000)).toBeNull()
})

test("guest credentials cannot publish, and expire with the original window", async () => {
  const end = Date.now() + 31000
  const viewer = (await viewerToken("key", secret, "gate", end))!
  const payload = JSON.parse(Buffer.from(viewer.token.split(".")[1], "base64url").toString())
  expect(payload.video).toMatchObject({
    room: "gate", roomJoin: true, canSubscribe: true, canPublish: false,
    canPublishData: false, hidden: true, canUpdateOwnMetadata: false,
  })
  expect(payload.exp * 1000).toBeLessThanOrEqual(end)
  expect(expiredGuest(viewer.identity, end - 1)).toBe(false)
  expect(expiredGuest(viewer.identity, end)).toBe(true)
  expect(expiredGuest("signed-in-member", end)).toBe(false)
  expect(await viewerToken("key", secret, "gate", Date.now())).toBeNull()
})

test("only listed, open public official rooms permit previews", () => {
  expect(guestRooms).toMatchObject({ isListed: true, isPrivate: false, isLive: true, isDefaultRoom: true, roomType: "DEFAULT" })
})
