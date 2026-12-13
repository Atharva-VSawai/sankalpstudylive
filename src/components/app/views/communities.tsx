"use client"

import { useState } from "react"
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api-client"
import { Card, CardContent } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { Avatar, LiveDot } from "@/components/app/brand"
import { Link } from "@/lib/router"
import { Search, Users, Video, Check, Lock } from "lucide-react"
import { toast } from "sonner"

const MAX_MEMBERSHIPS = 2

export function CommunitiesView() {
  const [q, setQ] = useState("")
  const qc = useQueryClient()
  const { data, isPending, isError, refetch } = useQuery({
    queryKey: ["communities", q],
    queryFn: () => api.get<{ communities: any[] }>("/communities", { q: q || undefined }),
  })
  // Fetch the user's current memberships so we can show "Joined" and disable
  // Join at the max-2 limit. The server is the source of truth; this is just
  // for UI. A malicious user calling the join API directly is still rejected
  // server-side with COMMUNITY_LIMIT_REACHED.
  const { data: profile } = useQuery({ queryKey: ["profile", "me"], queryFn: () => api.get<any>("/profile") })
  const myCommunities = (profile?.memberships ?? []).map((m: any) => m.community.slug)
  const membershipCount = profile?.membershipCount ?? 0
  const atLimit = membershipCount >= MAX_MEMBERSHIPS

  const communities = data?.communities ?? []

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 pb-24 md:pb-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold">Communities</h1>
          <p className="text-muted-foreground">Join aspirants preparing for the same exam.</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="relative w-full sm:w-72">
            <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input aria-label="Search communities" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search communities…" className="pl-9" />
          </div>
          <span className={`text-xs font-medium ${atLimit ? "text-amber-600 dark:text-amber-400" : "text-muted-foreground"}`}>
            {membershipCount}/{MAX_MEMBERSHIPS} communities joined · You can join up to {MAX_MEMBERSHIPS} communities.
          </span>
        </div>
      </div>

      <div className="community-grid grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {communities.map((c) => (
          <CommunityCard
            key={c.id}
            community={c}
            isJoined={myCommunities.includes(c.slug)}
            atLimit={atLimit}
          />
        ))}
      </div>
      {isPending && <p role="status" className="py-12 text-center text-muted-foreground">Searching communities…</p>}
      {isError && <div role="alert" className="space-y-2 py-12 text-center"><p>Could not load communities.</p><Button variant="outline" onClick={() => void refetch()}>Retry</Button></div>}
      {!isPending && !isError && communities.length === 0 && (
        <div className="text-center py-20 text-muted-foreground">No communities found for "{q}".</div>
      )}
    </div>
  )
}

function CommunityCard({ community, isJoined, atLimit }: { community: any; isJoined: boolean; atLimit: boolean }) {
  const qc = useQueryClient()
  const joinMut = useMutation({
    mutationFn: () => api.post(`/communities/${community.slug}/join`),
    onSuccess: (res: any) => {
      toast.success(`Joined ${community.name}`)
      qc.invalidateQueries({ queryKey: ["communities"] })
      qc.invalidateQueries({ queryKey: ["community", community.slug] })
      qc.invalidateQueries({ queryKey: ["profile", "me"] })
    },
    onError: (e: any) => {
      if (e?.code === "COMMUNITY_LIMIT_REACHED") {
        toast.error(`You can join up to ${MAX_MEMBERSHIPS} communities. Leave one to join another.`)
      } else if (e?.code === "ALREADY_MEMBER") {
        toast.error("You are already a member")
      } else {
        toast.error(e?.message || "Failed to join")
      }
    },
  })
  return (
    <Card className="overflow-hidden gap-0 py-0 hover:shadow-md transition-shadow">
      <div className="h-20" style={{ background: `linear-gradient(135deg, ${community.color}, ${community.color}cc)` }} />
      <CardContent className="p-5 -mt-12 relative">
        <div className="size-14 rounded-2xl bg-card border-4 border-card flex items-center justify-center text-white font-bold text-lg" style={{ background: community.color }}>
          {community.name.slice(0, 2).toUpperCase()}
        </div>
        <div className="mt-3 flex items-start justify-between gap-2">
          <div>
            <h3 className="font-semibold">{community.name}</h3>
            <p className="text-xs text-muted-foreground">{community.examGoal}</p>
          </div>
          {community.isFeatured && <span className="text-xs px-1.5 py-0.5 rounded bg-accent text-accent-foreground font-medium">Featured</span>}
        </div>
        <p className="mt-2 text-sm text-muted-foreground line-clamp-2">{community.description}</p>
        <div className="mt-3 flex flex-wrap gap-1">
          {community.tags?.slice(0, 3).map((t: string) => (
            <span key={t} className="text-xs px-1.5 py-0.5 rounded bg-muted text-muted-foreground">#{t}</span>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-4 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1"><Users className="size-3" /> {community.memberCount}</span>
          {community.liveRooms > 0 && <span className="inline-flex items-center gap-1"><LiveDot /> {community.liveRooms}</span>}
        </div>
        <div className="mt-4 flex gap-2">
          <Button asChild variant="outline" className="flex-1"><Link to={`/communities/${community.slug}`}><Video className="size-4" /> View</Link></Button>
          {isJoined ? (
            <Button variant="secondary" className="flex-1" disabled><Check className="size-4" /> Joined</Button>
          ) : atLimit ? (
            <Button variant="outline" className="flex-1" disabled title={`You can join up to ${MAX_MEMBERSHIPS} communities. Leave one to join another.`}>
              <Lock className="size-4" /> Limit reached
            </Button>
          ) : (
            <Button className="flex-1" onClick={() => joinMut.mutate()} disabled={joinMut.isPending}>Join</Button>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
