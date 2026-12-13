"use client"

import { useEffect, useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { Film, Headphones, Clock, LockKeyhole, Timer, VideoOff, ArrowLeft, ArrowRight } from "lucide-react"
import { Room, RoomEvent, Track, type RemoteParticipant } from "livekit-client"
import { api, ApiError } from "@/lib/api-client"
import { Link, useRouter } from "@/lib/router"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog"
import { AmbientSounds } from "../ambient-sounds"
import { ParticipantTile } from "./room"

type Preview = {
  id: string
  name: string
  participantCount: number
  community: { name: string; slug: string; color: string; examGoal: string } | null
}

export function useGuestRooms(enabled = true) {
  return useQuery({
    queryKey: ["rooms", "guest"],
    queryFn: () => api.get<{ rooms: Preview[] }>("/rooms", { guest: true }),
    refetchInterval: 15_000, enabled,
  })
}

export function studying(count: number) {
  return `${count} student${count === 1 ? "" : "s"} studying`
}

export function GuestRooms() {
  const { route } = useRouter()
  const [search, setSearch] = useState(route.query.get("exam") ?? "")
  const query = useGuestRooms()
  const rooms = query.data?.rooms ?? []
  const sections = new Map<string, Preview[]>()
  for (const room of rooms) {
    const name = room.community?.name ?? "General Study"
    if (!`${name} ${room.community?.examGoal ?? ""} ${room.name}`.toLowerCase().includes(search.trim().toLowerCase())) continue
    sections.set(name, [...(sections.get(name) ?? []), room])
  }
  return <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8">
    <p className="flex items-center gap-2 text-sm font-medium text-primary"><Clock className="size-4" /> 10-minute guest preview</p>
    <h1 className="mt-3 text-4xl sm:text-5xl font-bold tracking-tight">Choose your exam room</h1>
    <p className="mt-4 max-w-2xl text-lg text-muted-foreground">Watch without signing in. Your time starts when you open a room and continues across rooms. Sign in to use your camera or other study tools.</p>
    <Input className="my-8 h-13 rounded-full px-5 md:text-base max-w-md" aria-label="Search exam rooms" placeholder="Search exams or rooms" value={search} onChange={e => setSearch(e.target.value)} />
    {query.isPending ? <p role="status">Checking rooms…</p> : query.isError ? <Button onClick={() => void query.refetch()}>Retry loading rooms</Button> :
      !sections.size && <p role="status">{rooms.length ? "No matching rooms." : "No guest rooms available right now."}</p>}
    <div className="room-grid grid gap-5 md:grid-cols-2 xl:grid-cols-3">
      {Array.from(sections, ([name, group]) => {
        const count = group.reduce((n, room) => n + room.participantCount, 0)
        return <section key={name} className="rounded-2xl border bg-card p-5 shadow-sm">
          <h2 className="text-lg font-semibold">{name}</h2>
          <p className="mt-1 mb-4 flex items-center gap-2 text-sm text-muted-foreground">
            <span className={count ? "size-2 rounded-full bg-emerald-500" : "size-2 rounded-full bg-muted-foreground/50"} />{studying(count)}
          </p>
          {group.map(room => <Link key={room.id} to={`/rooms/${room.id}`} className="flex items-center justify-between gap-3 rounded-lg border-t py-4 text-base hover:text-primary">
            <span>{room.name}{group.length > 1 && <small className="block">{studying(room.participantCount)}</small>}</span>
            <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-primary">View room <ArrowRight className="size-4" /></span>
          </Link>)}
        </section>
      })}
    </div>
  </div>
}

type Ticket = { name: string; token: string; serverUrl: string; remainingMs: number }
const controls = [["Camera", VideoOff], ["Timer", Timer], ["Timelapse", Film]] as const

export function GuestRoom({ id }: { id: string }) {
  const [sounds, setSounds] = useState(false)
  const [prompt, setPrompt] = useState(false)
  const [people, setPeople] = useState<RemoteParticipant[]>([])
  const [name, setName] = useState("Study room")
  const [seconds, setSeconds] = useState<number>()
  const [connected, setConnected] = useState(false)
  const [error, setError] = useState("")
  const login = "/login?next=" + encodeURIComponent("/rooms/" + id)
  useEffect(() => {
    const abort = new AbortController()
    const room = new Room({ adaptiveStream: true })
    let interval: ReturnType<typeof setInterval>
    let deadline = Infinity
    let wallDeadline = Infinity
    function stop() {
      abort.abort()
      clearInterval(interval)
      document.removeEventListener("visibilitychange", tick)
      window.removeEventListener("pagehide", stop)
      room.removeAllListeners()
      void room.disconnect()
    }
    function tick() {
      const left = Math.max(0, Math.ceil(Math.min(deadline - performance.now(), wallDeadline - Date.now()) / 1000))
      setSeconds(left)
      if (!left) {
        stop()
        setPeople([])
        setPrompt(false)
      }
    }
    const sync = () => setPeople(Array.from(room.remoteParticipants.values()))
    async function start() {
      const started = performance.now()
      const ticket = await api.post<Ticket>(`/rooms/${encodeURIComponent(id)}/token?guest=true`, undefined, { signal: abort.signal })
      if (abort.signal.aborted) return
      setName(ticket.name)
      deadline = started + ticket.remainingMs
      wallDeadline = Date.now() + ticket.remainingMs
      tick()
      if (abort.signal.aborted) return
      interval = setInterval(tick, 250)
      document.addEventListener("visibilitychange", tick)
      window.addEventListener("pagehide", stop)
      room.on(RoomEvent.ParticipantConnected, sync).on(RoomEvent.ParticipantDisconnected, sync)
        .on(RoomEvent.TrackPublished, pub => {
          if (pub.source === Track.Source.Camera) pub.setSubscribed(true)
        })
        .on(RoomEvent.Disconnected, () => {
          tick()
          if (!abort.signal.aborted) {
            setError("The room disconnected. Reopen it to try again.")
            stop()
          }
        })
      await room.connect(ticket.serverUrl, ticket.token, { autoSubscribe: false })
      if (abort.signal.aborted) return void room.disconnect()
      for (const person of room.remoteParticipants.values()) person.getTrackPublication(Track.Source.Camera)?.setSubscribed(true)
      sync()
      setConnected(true)
    }
    void start().catch(e => {
      if (abort.signal.aborted) return
      stop()
      if (e instanceof ApiError && e.code === "GUEST_EXPIRED") setSeconds(0)
      else setError(e instanceof ApiError ? e.message : "Could not connect to the room.")
    })
    return stop
  }, [id])

  const signIn = <Button asChild><Link to={login}>Sign in</Link></Button>
  const back = <Button asChild variant="outline"><Link to="/rooms"><ArrowLeft /> Rooms</Link></Button>
  if (seconds === 0 || error) return <main className="m-auto max-w-lg space-y-5 p-6 text-center">
    <h1 className="text-2xl font-bold">{error || "Your 10-minute guest preview has ended"}</h1>
    <p className="text-muted-foreground">Sign in to join a study room.</p>
    <div className="flex justify-center gap-3">{back}{signIn}</div>
  </main>
  return <main className="flex min-h-dvh flex-col">
    <header className="flex flex-wrap items-center gap-3 border-b p-4">
      {back}
      <div className="min-w-0 flex-1"><h1 className="truncate font-semibold">{name}</h1>
        <p className="text-xs text-muted-foreground">Guest · View only {connected && "· " + studying(people.length)}</p>
      </div>
      {seconds !== undefined && <span role="timer" className="rounded-full bg-muted px-3 py-2 text-sm font-semibold tabular-nums">
        {Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, "0")} left
      </span>}
      {signIn}
    </header>
    {!people.length ? <p role="status" className="m-auto p-8 text-center text-muted-foreground">{connected ? "No students here yet. You can choose another room." : "Connecting to the room…"}</p> :
      <div className="grid flex-1 content-start gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
        {people.map(person => <div className="aspect-video min-w-0" key={person.sid}><ParticipantTile participant={person} /></div>)}
      </div>}
    {connected && <div className="fixed bottom-20 right-3 z-30 w-80 max-w-[92vw]" hidden={!sounds}><AmbientSounds compact /></div>}
    <footer className="sticky bottom-0 flex gap-2 overflow-x-auto border-t bg-background p-3 [&>button:first-child]:ml-auto [&>button:last-child]:mr-auto">
      <Button aria-expanded={sounds} disabled={!connected} onClick={() => setSounds(!sounds)}><Headphones />Sounds</Button>
      {controls.map(([label, Icon]) => <Button key={label} variant="outline" onClick={() => setPrompt(true)}><Icon />{label}<LockKeyhole className="size-3" /></Button>)}
    </footer>
    <Dialog open={prompt} onOpenChange={setPrompt}>
      <DialogContent><DialogTitle>Sign in to participate</DialogTitle>
        <DialogDescription>Guests can only watch. Sign in to use your camera and study tools.</DialogDescription>
        {signIn}
      </DialogContent>
    </Dialog>
  </main>
}
