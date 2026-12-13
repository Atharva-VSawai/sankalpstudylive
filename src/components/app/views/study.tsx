"use client"

import { useEffect, useRef, useState } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { api } from "@/lib/api-client"
import { Input } from "@/components/ui/input"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { useAuth } from "@/lib/auth-context"
import { useRouter } from "@/lib/router"
import { Play, Pause, Square, RotateCcw, Coffee, Timer as TimerIcon, Zap, Target, Flame, Sparkles, Headphones } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { useConfetti } from "@/components/app/confetti"
import { studyPresets } from "../study-presets"
import { AmbientSounds } from "@/components/app/ambient-sounds"
import { ActiveStudySession, activeStudyQueryKey } from "@/lib/active-study"

export function StudyView() {
  const { me } = useAuth()
  const confetti = useConfetti()
  const [saving, setSaving] = useState(false)
  const [intention, setIntention] = useState("")
  const { navigate, route } = useRouter()
  const [focus, rest] = studyPresets.find(([minutes]) => String(minutes) === route.query.get("focus")) ?? studyPresets[1]
  const qc = useQueryClient()

  const { data: goal } = useQuery({ queryKey: ["goals", "today"], queryFn: () => api.get<any>("/study/goals/today") })

  const active = useQuery({
    queryKey: activeStudyQueryKey,
    queryFn: () => api.get<{ session: ActiveStudySession | null }>("/study/sessions", { active: true }),
    refetchInterval: 5000,
  })
  const [mode, setMode] = useState<"focus" | "break">("focus")
  const [focusMin, setFocusMin] = useState<number>(focus)
  const [breakMin, setBreakMin] = useState<number>(rest)
  const [remaining, setRemaining] = useState(focus * 60)
  const [running, setRunning] = useState(false)
  const [round, setRound] = useState(0)
  const [sessionStartedAt, setSessionStartedAt] = useState<number | null>(null)
  const [accrued, setAccrued] = useState(0) // minutes accrued this session (display)
  const sessionIdRef = useRef<string | null>(null)
  const startInFlightRef = useRef(false)
  const stopInFlightRef = useRef(false)
  const startRequestRef = useRef<Promise<void> | null>(null)
  const phaseEndInFlightRef = useRef(false)
  const endsAtRef = useRef<number | null>(null)
  const phaseEndRef = useRef<() => void>(() => {})

  const handlePhaseEnd = async () => {
    if (phaseEndInFlightRef.current) return
    phaseEndInFlightRef.current = true
    endsAtRef.current = null
    setRunning(false)
    if (mode === "focus") {
      setRound((r) => r + 1)
      setAccrued((a) => a + focusMin)
      // auto-flip to break
      setMode("break")
      setRemaining(breakMin * 60)
      toast.success(`Focus complete. Take a ${breakMin}m break.`, { icon: <Coffee className="size-4" /> })
      playChime()
    } else {
      setMode("focus")
      setRemaining(focusMin * 60)
      toast.success("Break over. Back to focus!", { icon: <TimerIcon className="size-4" /> })
      playChime()
    }
    phaseEndInFlightRef.current = false
  }
  // keep ref current so the interval always calls the latest closure
  useEffect(() => {
    phaseEndRef.current = handlePhaseEnd
  })

  // Timestamp-based ticking keeps the timer accurate when the tab is throttled,
  // backgrounded, or React batches interval updates. The old decrement loop
  // could also call the phase transition from inside a state updater more than
  // once in React Strict Mode.
  useEffect(() => {
    if (!running) return
    const tick = () => {
      const end = endsAtRef.current
      if (!end) return
      const next = Math.max(0, Math.ceil((end - Date.now()) / 1000))
      setRemaining(next)
      if (next === 0) phaseEndRef.current()
    }
    tick()
    const interval = window.setInterval(tick, 250)
    return () => window.clearInterval(interval)
  }, [running])

  const start = async () => {
    if (startInFlightRef.current || saving || active.isPending || active.isError || (active.data?.session && !sessionIdRef.current)) return
    startInFlightRef.current = true
    const startedAt = Date.now()

    // Start the local countdown immediately. The API request remains the
    // authority for recording the session, but it should not add perceived
    // latency to the timer button.
    endsAtRef.current = startedAt + remaining * 1000
    setSessionStartedAt((value) => value ?? startedAt)
    setRunning(true)

    if (!sessionIdRef.current) {
      const request = api.post<{ sessionId: string }>("/study/sessions", { mode: "pomodoro", preventOverlap: true, intention })
        .then((res) => {
          sessionIdRef.current = res.sessionId
          qc.setQueryData(activeStudyQueryKey, { session: { id: res.sessionId, roomId: null, startedAt: new Date(startedAt).toISOString() } })
        })
        .catch((e: any) => {
          // Do not leave a timer running if the server rejected the session.
          endsAtRef.current = null
          setRunning(false)
          setSessionStartedAt(null)
          void qc.invalidateQueries({ queryKey: activeStudyQueryKey })
          toast.error(e.message || "Could not start study session")
        })
      startRequestRef.current = request
      await request
      startRequestRef.current = null
    }
    startInFlightRef.current = false
  }
  const pause = () => {
    if (endsAtRef.current) {
      setRemaining(Math.max(0, Math.ceil((endsAtRef.current - Date.now()) / 1000)))
    }
    endsAtRef.current = null
    setRunning(false)
  }
  const stop = async (recoveredId?: string) => {
    if (stopInFlightRef.current) return
    stopInFlightRef.current = true
    setSaving(true)
    setRunning(false)
    endsAtRef.current = null
    if (startRequestRef.current) await startRequestRef.current
    const sessionId = sessionIdRef.current ?? recoveredId
    try {
      if (sessionId) {
        const res = await api.post<{ durationMin: number; xpEarned: number; streak: number; awardedBadges: any[]; level: number; leveledUp: boolean }>(`/study/sessions/${sessionId}/stop`)
        const xp = res.xpEarned ?? 0
        toast.success(`Studied ${res.durationMin ?? 0}m · +${xp} XP${res.streak ? ` · 🔥 ${res.streak}d streak` : ""}`)
        if (res.awardedBadges?.length) {
          for (const b of res.awardedBadges) toast(`Badge earned: ${b.name}`, { description: b.description })
          confetti.burst(120) // celebrate badge(s)
        } else if ((res.durationMin ?? 0) >= 25) {
          confetti.burst(60) // small celebration for a solid session
        }
        sessionIdRef.current = null
        qc.setQueryData(activeStudyQueryKey, { session: null })
        void qc.invalidateQueries({ queryKey: ["goals"] })
        void qc.invalidateQueries({ queryKey: ["study", "sessions"] })
        void qc.invalidateQueries({ queryKey: ["journal"] })
        void qc.invalidateQueries({ queryKey: ["profile", "me"] })
        navigate(`/session-summary/${sessionId}`)
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not save the session. Try again.")
      return
    } finally {
      stopInFlightRef.current = false
      setSaving(false)
    }
    setSessionStartedAt(null)
    setAccrued(0)
    setRound(0)
    setMode("focus")
    setRemaining(focusMin * 60)
  }
  const reset = () => {
    setRunning(false)
    endsAtRef.current = null
    setRemaining((mode === "focus" ? focusMin : breakMin) * 60)
  }

  const otherSession = sessionStartedAt === null ? active.data?.session : null
  const mm = String(Math.floor(remaining / 60)).padStart(2, "0")
  const ss = String(remaining % 60).padStart(2, "0")
  const totalSec = (mode === "focus" ? focusMin : breakMin) * 60
  const pct = totalSec > 0 ? ((totalSec - remaining) / totalSec) * 100 : 0
  const goalPct = goal && goal.targetMin > 0 ? Math.min(100, (goal.achievedMin / goal.targetMin) * 100) : 0

  return (
    <div className="min-h-[calc(100vh-4rem)] solo-study flex items-start justify-center px-4 py-8 pb-24 md:pb-8">
      <div className="w-full max-w-3xl">
        <div className="text-center mb-6">
          <h1 className="text-2xl font-bold">Solo study</h1>
          <p className="text-muted-foreground">Choose a focus time and a break length.</p>
        </div>

        {active.isError && (
          <div role="alert" className="mb-4 flex flex-wrap items-center justify-center gap-3 text-sm">
            <p>Could not check for an active session.</p>
            <Button variant="outline" size="sm" onClick={() => void active.refetch()}>Retry</Button>
          </div>
        )}
        {otherSession && (
          <div role="status" className="mb-4 space-y-2 rounded-lg border bg-card p-4 text-center text-sm">
            <p>{otherSession.roomId ? `You have an active session in ${otherSession.room?.name ?? "a live room"}.` : "A solo session is already active on your account. Save it here to finish and record it."}</p>
            {!otherSession.roomId && <Button variant="outline" size="sm" onClick={() => void stop(otherSession.id)} disabled={saving}>{saving ? "Saving…" : "Save active session"}</Button>}
          </div>
        )}
        <Card className="overflow-hidden py-0">
          <CardContent className="p-4 sm:p-6 md:p-8">
            {/* Mode toggle */}
            <div className="flex justify-center mb-6">
              <div className="relative isolate grid grid-cols-2 rounded-full bg-muted p-1">
                <span aria-hidden className={cn("absolute inset-y-1 left-1 -z-10 w-[calc(50%-0.25rem)] rounded-full shadow-sm motion-safe:transition-transform motion-safe:duration-300", mode === "focus" ? "bg-primary" : "translate-x-full bg-brand-saffron")} />
                <button aria-pressed={mode === "focus"} onClick={() => { setMode("focus"); setRemaining(focusMin * 60); setRunning(false) }} className={cn("px-4 py-1.5 rounded-full text-sm font-medium transition", mode === "focus" ? "text-primary-foreground" : "text-muted-foreground")}>
                  <TimerIcon className="size-4 inline mr-1.5" /> Focus
                </button>
                <button aria-pressed={mode === "break"} onClick={() => { setMode("break"); setRemaining(breakMin * 60); setRunning(false) }} className={cn("px-4 py-1.5 rounded-full text-sm font-medium transition", mode === "break" ? "text-primary-foreground" : "text-muted-foreground")}>
                  <Coffee className="size-4 inline mr-1.5" /> Break
                </button>
              </div>
            </div>

            {/* Timer ring */}
            <div className="relative mx-auto aspect-square w-full max-w-48 sm:max-w-60 rounded-full bg-gradient-to-b from-secondary/50 to-card">
              <svg viewBox="0 0 200 200" className="size-full -rotate-90">
                <circle cx="100" cy="100" r="88" fill="none" stroke="var(--muted)" strokeWidth="6" />
                <circle
                  cx="100" cy="100" r="88" fill="none"
                  stroke={mode === "focus" ? "var(--primary)" : "var(--brand-saffron)"}
                  strokeWidth="6" strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 88}
                  strokeDashoffset={2 * Math.PI * 88 * (1 - pct / 100)}
                  className="motion-safe:transition-[stroke-dashoffset,stroke] duration-500"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <div className="text-[2.65rem] sm:text-6xl font-semibold tracking-[-.055em] tabular-nums">{mm}:{ss}</div>
                <div className="text-sm text-muted-foreground mt-1">{mode === "focus" ? "Focus" : "Break"}{round > 0 && ` · ${round} completed`}</div>
                {running && <div className="text-xs text-brand-emerald mt-1 inline-flex items-center gap-1"><span className="size-1.5 rounded-full bg-brand-emerald animate-pulse" /> tracking</div>}
              </div>
            </div>

            {!sessionStartedAt && !otherSession && <div className="mx-auto mt-5 max-w-sm space-y-1.5"><label htmlFor="study-intention" className="text-sm font-medium">Private focus task <span className="font-normal text-muted-foreground">(optional)</span></label><Input id="study-intention" maxLength={280} placeholder="What will you work on?" value={intention} onChange={(event) => setIntention(event.target.value)} /></div>}
            {sessionStartedAt && intention && <p className="mx-auto mt-4 max-w-sm break-words text-center text-sm">{intention}</p>}
            {/* Controls */}
            <div className="mt-6 flex flex-wrap justify-center gap-3 max-sm:gap-1.5 max-sm:[&>button]:px-2 max-sm:[&>button]:gap-1 max-sm:[&>button]:text-xs max-sm:[&>button>svg]:size-4">
              {!running ? (
                <Button size="lg" className="h-12 px-8 bg-brand-emerald hover:opacity-90" disabled={active.isPending || active.isError || Boolean(otherSession) || saving} onClick={start}><Play className="size-5" /> {sessionStartedAt ? "Resume" : "Start"}</Button>
              ) : (
                <Button size="lg" variant="outline" className="h-12 px-8" onClick={pause}><Pause className="size-5" /> Pause</Button>
              )}
              <Button size="lg" variant="ghost" className="h-12 px-6" onClick={reset}><RotateCcw className="size-5" /> Reset</Button>
              <Button size="lg" variant="destructive" className="h-12 px-8" onClick={() => void stop()} disabled={!sessionStartedAt || saving}><Square className="size-5" /> {saving ? "Saving…" : "Stop & save"}</Button>
            </div>

            {/* Presets */}
            <p className="mt-6 mb-2 text-center text-xs text-muted-foreground">Focus / break in minutes</p>
            <div className="grid grid-cols-3 gap-2">
              {studyPresets.map(([f, b]) => (
                <button key={f} aria-pressed={focusMin === f} onClick={() => { setFocusMin(f); setBreakMin(b); setRemaining(f * 60); setRunning(false); setMode("focus") }} className={cn("rounded-lg border p-2 text-center transition", focusMin === f ? "border-primary bg-primary/5" : "hover:bg-accent")}>
                  <div className="text-sm font-semibold">{f} / {b}</div>
                </button>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Live stats */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 mt-6">
          <MiniStat icon={<TimerIcon className="size-4 text-brand-emerald" />} label="This session" value={`${accrued + (mode === "focus" && running ? Math.floor((totalSec - remaining) / 60) : 0)}m`} />
          <MiniStat icon={<Target className="size-4 text-sky-600" />} label="Today's goal" value={`${goalPct.toFixed(0)}%`} />
          <MiniStat icon={<Flame className="size-4 text-orange-500" />} label="Streak" value={`${me?.streak?.current ?? 0}d`} />
        </div>

        <Card className="mt-6 border-dashed bg-card/40">
          <CardContent className="p-4 flex items-center gap-3">
            <Headphones className="size-5 text-brand-emerald shrink-0" />
            <p className="text-sm text-muted-foreground">
              Prefer company? <button onClick={() => navigate("/rooms")} className="text-brand-emerald font-medium hover:underline">Join a live study room</button> and study alongside others — same server-tracked timer, more accountability.
            </p>
          </CardContent>
        </Card>

        {/* Ambient focus sounds */}
        <div className="mt-6">
          <h3 className="text-sm font-semibold mb-2 flex items-center gap-2"><Headphones className="size-4 text-brand-emerald" /> Focus sounds</h3>
          <AmbientSounds />
        </div>
      </div>
      {confetti.ConfettiLayer}
    </div>
  )
}

function MiniStat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <Card><CardContent className="p-3 flex items-center gap-2">
      <span className="size-8 rounded-lg bg-muted flex items-center justify-center">{icon}</span>
      <div>
        <div className="text-[10px] text-muted-foreground">{label}</div>
        <div className="text-sm font-bold">{value}</div>
      </div>
    </CardContent></Card>
  )
}

function playChime() {
  try {
    const ctx = new (window.AudioContext || (window as any).webkitAudioContext)()
    const o = ctx.createOscillator()
    const g = ctx.createGain()
    o.connect(g); g.connect(ctx.destination)
    o.frequency.value = 880
    o.type = "sine"
    g.gain.setValueAtTime(0.0001, ctx.currentTime)
    g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.6)
    o.start(); o.stop(ctx.currentTime + 0.6)
  } catch {}
}
