import { publicDisplayName } from "@/lib/public-display-name"
import { NextRequest } from "next/server"
import { db } from "@/lib/db"
import { ok, notFound, getAuth } from "@/lib/api"

// GET /api/communities/[slug]
export async function GET(req: NextRequest, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const activeSince = new Date(Date.now() - 60_000)
  const community = await db.community.findUnique({ where: { slug } })
  if (!community) return notFound("Community not found")

  const rooms = await db.room.findMany({
    where: { communityId: community.id, isListed: true },
    orderBy: [{ isLive: "desc" }, { participantCount: "desc" }, { createdAt: "desc" }],
    take: 30,
    include: {
      owner: { include: { profile: true } },
      _count: {
        select: {
          members: { where: { leftAt: null, lastSeenAt: { gt: activeSince } } },
        },
      },
    },
  })

  // membership status if authed
  let membership: { role: string; joinedAt: Date } | null = null
  const ctx = await getAuth(req)
  if (ctx) {
    const m = await db.communityMember.findUnique({
      where: { communityId_userId: { communityId: community.id, userId: ctx.userId } },
    })
    if (m) membership = { role: m.role, joinedAt: m.joinedAt }
  }

  return ok({
    community: {
      ...community,
      tags: safeParse(community.tags),
    },
    rooms: rooms.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isLive: r.isLive && r._count.members > 0,
      isPrivate: r.isPrivate,
      participantCount: r._count.members,
      maxParticipants: r.maxParticipants,
      focusMode: r.focusMode,
      tags: safeParse(r.tags),
      owner: {
        id: r.owner.id,
        username: r.owner.profile?.username,
        displayName: publicDisplayName(r.owner.profile?.displayName, "Host"),
        avatarUrl: r.owner.profile?.avatarUrl ?? null,
      },
    })),
    membership,
  })
}

function safeParse(s: string) {
  try { return JSON.parse(s) } catch { return [] }
}
