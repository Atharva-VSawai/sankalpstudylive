"use client"

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api-client"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Avatar, LiveDot, formatMinutes } from "@/components/app/brand"
import { Link, useRouter } from "@/lib/router"
import { ArrowLeft, Users, Video, Check, LogOut, Plus, CalendarClock, Clock3 } from "lucide-react"
import { toast } from "sonner"
import { useAuth } from "@/lib/auth-context"

export function CommunityDetailView({ slug }: { slug: string }) {
  const qc = useQueryClient()
  const { navigate, route } = useRouter()
  const { me } = useAuth()
  const { data, isLoading } = useQuery({
    queryKey: ["community", slug],
    queryFn: () => api.get<{ community: any; rooms: any[]; membership: any }>(`/communities/${slug}`),
  })
  const schedule = useQuery({
    queryKey: ["scheduled-sessions", slug],
    queryFn: () => api.get<{ sessions: any[] }>("/scheduled-sessions", { communitySlug: slug }),
    refetchInterval: 30_000,
    retry: false,
  })

  const joinMut = useMutation({
    mutationFn: () => api.post(`/communities/${slug}/join`),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["community", slug] }); void qc.invalidateQueries({ queryKey: ["profile", "me"] }); toast.success("Joined!") },
    onError: (error) => toast.error(error.message),
  })
  const leaveMut = useMutation({
    mutationFn: () => api.post(`/communities/${slug}/leave`),
    onSuccess: () => { void qc.invalidateQueries({ queryKey: ["community", slug] }); void qc.invalidateQueries({ queryKey: ["profile", "me"] }); toast.success("Left community") },
    onError: (error) => toast.error(error.message),
  })

  if (isLoading) return <div className="p-8 text-center text-muted-foreground">Loading…</div>
  if (!data) return <div className="p-8 text-center text-muted-foreground">Community not found.</div>

  const { community, rooms, membership } = data
  const isMember = Boolean(membership)
  const selectedRoom = rooms.find((room) => room.id === route.query.get("room"))
  const liveRooms = rooms.filter((r: any) => r.isLive)
  const upcoming = rooms.filter((r: any) => !r.isLive)
  const scheduledSessions = schedule.data?.sessions ?? []

  return (
    <div className="pb-24 md:pb-8">
      <div className="h-32" style={{ background: `linear-gradient(135deg, ${community.color}, ${community.color}aa)` }} />
      <div className="mx-auto max-w-5xl px-4 -mt-12">
        <Button variant="ghost" size="sm" onClick={() => navigate("/communities")} className="mb-3 text-white hover:bg-white/10">
          <ArrowLeft className="size-4" /> Communities
        </Button>
        <Card className="overflow-hidden">
          <CardContent className="p-6">
            <div className="flex flex-col sm:flex-row gap-4 items-start">
              <div className="size-20 rounded-2xl flex items-center justify-center text-white font-bold text-2xl shrink-0" style={{ background: community.color }}>
                {community.name.slice(0, 2).toUpperCase()}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <h1 className="text-2xl font-bold">{community.name}</h1>
                  {community.isFeatured && <span className="text-xs px-2 py-0.5 rounded bg-accent text-accent-foreground font-medium">Featured</span>}
                </div>
                <p className="text-muted-foreground mt-1">{community.description}</p>
                <div className="mt-3 flex items-center gap-4 text-sm text-muted-foreground">
                  <span className="inline-flex items-center gap-1"><Users className="size-4" /> {community.memberCount} members</span>
                  {liveRooms.length > 0 && <span className="inline-flex items-center gap-1"><LiveDot /> {liveRooms.length} live</span>}
                </div>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {safeTags(community.tags).map((t: string) => (
                    <span key={t} className="text-xs px-2 py-0.5 rounded-full bg-muted text-muted-foreground">#{t}</span>
                  ))}
                </div>
              </div>
              <div className="shrink-0">
                {isMember ? (
                  <Button variant="outline" onClick={() => leaveMut.mutate()} disabled={leaveMut.isPending}>
                    <LogOut className="size-4" /> Leave
                  </Button>
                ) : (
                  <Button onClick={() => joinMut.mutate()} disabled={joinMut.isPending}>
                    <Plus className="size-4" /> Join community
                  </Button>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        {selectedRoom && <section className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border bg-card p-4">
          <p className="text-sm">{isMember ? `Ready to enter ${selectedRoom.name}.` : `Join ${community.name} to enter ${selectedRoom.name}.`}</p>
          {isMember && <Button asChild size="sm"><Link to={`/rooms/${selectedRoom.id}`}>Enter selected room</Link></Button>}
        </section>}

        <ScheduledSessions sessions={scheduledSessions} isMember={isMember} loading={schedule.isPending || (schedule.isError && schedule.isFetching)} failed={schedule.isError} onRetry={() => void schedule.refetch()} onChanged={() => qc.invalidateQueries({ queryKey: ["scheduled-sessions", slug] })} />

        <div className="mt-6 flex items-center justify-between">
          <h2 className="text-lg font-semibold">Live study rooms</h2>
          {isMember && (
            <Button size="sm" onClick={() => navigate(`/rooms?new=1&community=${slug}`)}><Plus className="size-4" /> Host a room</Button>
          )}
        </div>

        {liveRooms.length === 0 ? (
          <Card className="mt-3"><CardContent className="py-8 text-center text-sm text-muted-foreground">
            No live rooms right now. {isMember ? "Host one to get the room going." : "Join the community to host rooms."}
          </CardContent></Card>
        ) : (
          <div className="mt-3 grid sm:grid-cols-2 gap-4">
            {liveRooms.map((r: any) => <RoomCard key={r.id} room={r} />)}
          </div>
        )}

        {upcoming.length > 0 && (
          <>
            <h2 className="mt-8 text-lg font-semibold">All rooms in {community.name}</h2>
            <div className="mt-3 grid sm:grid-cols-2 gap-4">
              {upcoming.map((r: any) => <RoomCard key={r.id} room={r} />)}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

function ScheduledSessions({ sessions, isMember, loading, failed, onRetry, onChanged }: { sessions: any[]; isMember: boolean; loading: boolean; failed: boolean; onRetry: () => void; onChanged: () => void }) {
  const { navigate } = useRouter()
  const intentMut = useMutation({
    mutationFn: ({ id, joining }: { id: string; joining: boolean }) => joining
      ? api.del(`/scheduled-sessions/${id}/intent`)
      : api.post(`/scheduled-sessions/${id}/intent`),
    onSuccess: onChanged,
    onError: (e: any) => toast.error(e?.message || "Could not update your plan"),
  })

  return (
    <section className="mt-8">
      <div className="flex items-center gap-2 mb-3">
        <CalendarClock className="size-4 text-brand-emerald" />
        <h2 className="text-lg font-semibold">Upcoming sessions</h2>
      </div>
      {loading ? <p role="status" className="text-sm text-muted-foreground">Loading scheduled sessions…</p> : failed ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <p>Could not load scheduled sessions.</p>
          <Button size="sm" variant="outline" onClick={onRetry}>Retry schedule</Button>
        </div>
      ) : sessions.length === 0 ? <p className="text-sm text-muted-foreground">No upcoming sessions.</p> : null}
      <div className="grid gap-3 sm:grid-cols-2">
        {sessions.map((session: any) => {
          const live = session.status === "LIVE"
          const start = new Date(session.startsAt)
          return (
            <Card key={session.id}>
              <CardContent className="p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <h3 className="font-semibold truncate">{session.title}</h3>
                      {live && <LiveDot label="LIVE" />}
                    </div>
                    {(session.examLabel || session.targetYear) && (
                      <p className="text-xs text-muted-foreground mt-1">{session.examLabel || session.community.examGoal}{session.targetYear ? ` ${session.targetYear}` : ""}</p>
                    )}
                  </div>
                  <Clock3 className="size-4 text-muted-foreground shrink-0" />
                </div>
                <p className="mt-3 text-sm text-muted-foreground">
                  {start.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })} · {session.expectedDurationMin} min
                </p>
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
                  <span>Live now: {session.liveParticipantCount}</span>
                  <span>Planning to join: {session.planningParticipantCount}</span>
                </div>
                <div className="mt-4 flex gap-2">
                  {live ? (
                    <Button className="flex-1" onClick={() => navigate(`/rooms/${session.roomId}`)}>Join session</Button>
                  ) : (
                    <Button variant={session.isJoining ? "secondary" : "default"} className="flex-1" disabled={!isMember || intentMut.isPending} onClick={() => intentMut.mutate({ id: session.id, joining: session.isJoining })}>
                      {session.isJoining ? "Planning to join" : "I'm joining"}
                    </Button>
                  )}
                </div>
                {!isMember && <p className="mt-2 text-[11px] text-muted-foreground">Join this community to plan for the session.</p>}
              </CardContent>
            </Card>
          )
        })}
      </div>
    </section>
  )
}

function RoomCard({ room }: { room: any }) {
  return (
    <Link to={`/rooms/${room.id}`}>
      <Card className="hover:shadow-md transition-shadow h-full">
        <CardContent className="p-4">
          <div className="flex items-center justify-between mb-2">
            {room.isLive ? <LiveDot /> : <span className="text-xs text-muted-foreground">Idle</span>}
            <span className="text-xs text-muted-foreground inline-flex items-center gap-1"><Users className="size-3" /> {room.participantCount} {room.participantCount === 1 ? "student" : "students"} studying</span>
          </div>
          <h3 className="font-semibold truncate">{room.name}</h3>
          <p className="text-xs text-muted-foreground truncate">{room.description || "Focus room"}</p>
          <div className="mt-3 flex items-center justify-between">
            <span className="text-xs inline-flex items-center gap-1.5">
              <Avatar name={room.owner?.displayName} size={18} /> {room.owner?.displayName}
            </span>
            {room.focusMode && <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted">Focus mode</span>}
          </div>
        </CardContent>
      </Card>
    </Link>
  )
}

function safeTags(s: any): string[] {
  try { return Array.isArray(s) ? s : JSON.parse(s) } catch { return [] }
}
