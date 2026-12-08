"use client"

import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api-client"
import { useRouter, Link } from "@/lib/router"
import { useAuth } from "@/lib/auth-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Avatar, LiveDot, Logo } from "@/components/app/brand"
import { ArrowRight, Users, Video, Flame, Trophy, BookOpen, Clock, Sparkles, ChevronRight, Timer, ShieldCheck, Zap } from "lucide-react"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Input } from "@/components/ui/input"
import { ExamMarquee } from "@/components/app/exam-marquee"

export function LandingView() {
  const { navigate } = useRouter()
  const { me } = useAuth()
  const [examQuery, setExamQuery] = useState("")

  const communityQuery = useQuery({
    queryKey: ["communities", "landing"],
    queryFn: () => api.get<{ communities: any[] }>("/communities"),
  })
  const roomQuery = useQuery({
    queryKey: ["rooms", "landing"],
    queryFn: () => api.get<{ rooms: any[] }>("/rooms", { live: true, public: true, limit: 6 }),
  })

  const generalQuery = useQuery({
    queryKey: ["rooms", "landing", "general"],
    queryFn: () => api.get<{ rooms: any[] }>("/rooms", { q: "General Study", public: true, limit: 6 }),
    enabled: roomQuery.isSuccess && roomQuery.data.rooms.length === 0,
  })
  const communities = communityQuery.data?.communities ?? []
  const matchingCommunities = communities.filter((community) =>
    `${community.name} ${community.examGoal}`.toLowerCase().includes(examQuery.trim().toLowerCase()),
  )
  const liveRooms = roomQuery.data?.rooms ?? []
  const general = generalQuery.data?.rooms.find((room) => room.isDefaultRoom && room.name === "General Study Focus Room")
  const suggestedExam = communities.find((community) => community.slug === "gate")

  return (
    <div>
      {/* Hero */}
      <section className="relative overflow-hidden hero-glow">
        {/* Floating decorative orbs */}
        <div className="absolute top-20 left-10 size-32 rounded-full bg-brand-emerald/10 blur-3xl animate-float-slow" />
        <div className="absolute top-40 right-20 size-40 rounded-full bg-brand-saffron/10 blur-3xl animate-float-slower" />
        <div className="mx-auto max-w-7xl px-4 py-20 md:py-28 relative">
          <div className="grid lg:grid-cols-2 gap-12 items-center">
            <div className="fade-in">
              <span className="inline-flex items-center gap-2 rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
                <span className="size-1.5 rounded-full bg-brand-emerald" /> Built for India's exam aspirants
              </span>
              <h1 className="mt-5 text-4xl md:text-6xl font-bold tracking-tight leading-[1.05]">
                Study with people preparing for the{" "}
                <span className="text-brand-gradient">same goal.</span>
              </h1>
              <p className="mt-5 text-lg text-muted-foreground max-w-xl">
                Join live video study rooms and exam communities — GATE, JEE, NEET, UPSC, CAT, SSC, Banking, MPSC, Placements & DSA. Show up, stay accountable, and grow your streak.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Button size="lg" className="h-12 px-6 text-base" onClick={() => navigate(me ? "/communities" : "/signup?next=%2Fcommunities")}>
                  Start Studying <ArrowRight className="size-4" />
                </Button>
                <Button size="lg" variant="outline" className="h-12 px-6 text-base" onClick={() => navigate("/rooms")}>
                  Browse live rooms
                </Button>
              </div>
              <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-muted-foreground">
                <span className="inline-flex items-center gap-1.5"><ShieldCheck className="size-4 text-brand-emerald" /> Mic defaults off</span>
                <span className="inline-flex items-center gap-1.5"><Timer className="size-4 text-brand-emerald" /> Pomodoro built-in</span>
                <span className="inline-flex items-center gap-1.5"><Flame className="size-4 text-accent-foreground text-orange-500" /> Streaks</span>
              </div>
            </div>

            {/* Hero visual: mock live room grid */}
            <div className="relative fade-in">
              <div className="absolute -inset-4 bg-brand-gradient opacity-10 blur-2xl rounded-3xl" />
              <Card className="relative overflow-hidden">
                <CardContent className="p-4">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold">Example focus room</span>
                    </div>
                    <span className="text-xs text-muted-foreground inline-flex items-center gap-1"><Users className="size-3" /> 6 sample participants</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      ["Aarav", "GATE"], ["Diya", "NEET"], ["Vihaan", "UPSC"],
                      ["Ananya", "JEE"], ["Kabir", "CAT"], ["Ishita", "DSA"],
                    ].map(([n, exam], i) => (
                      <div key={i} className="aspect-[4/3] rounded-lg bg-gradient-to-br from-emerald-900/40 to-emerald-700/20 border border-emerald-500/20 flex flex-col items-center justify-center gap-1.5 relative">
                        <Avatar name={n} size={40} ring />
                        <span className="text-[10px] font-medium">{n}</span>
                        <span className="text-[9px] text-muted-foreground">{exam}</span>
                        {i === 0 && <span className="absolute top-1 right-1 text-[8px] bg-brand-emerald text-white px-1 rounded">host</span>}
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex items-center justify-between rounded-lg bg-accent/40 px-3 py-2">
                    <span className="text-xs inline-flex items-center gap-1.5"><Timer className="size-3.5 text-brand-emerald" /> Sample timer <span className="font-mono font-semibold">14:32</span></span>
                    <span className="text-xs text-muted-foreground">25 min Pomodoro</span>
                  </div>
                </CardContent>
              </Card>
            </div>
          </div>
        </div>
      </section>

      {/* Live rooms strip */}
      <section className="border-y bg-card/40">
        <div className="mx-auto max-w-7xl px-4 py-10">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-lg font-semibold flex items-center gap-2">{liveRooms.length > 0 && <LiveDot />} Live right now</h2>
            <Link to="/rooms" className="text-sm text-brand-emerald hover:underline inline-flex items-center gap-1">All rooms <ChevronRight className="size-3.5" /></Link>
          </div>
          {roomQuery.isPending ? <p role="status" className="text-sm text-muted-foreground">Checking active rooms…</p> : roomQuery.isError || liveRooms.length === 0 ? (
            <Card><CardContent className="space-y-4 py-8 text-center text-sm text-muted-foreground">
              <p>{roomQuery.isError ? "Room activity is temporarily unavailable." : "No rooms are active right now."}</p>
              <div className="flex flex-wrap justify-center gap-3">
                {general && <Button asChild variant="outline"><Link to={`/rooms/${general.id}`}>{me ? "Enter General Study" : "Sign in for General Study"}</Link></Button>}
                {suggestedExam && <Button asChild variant="outline"><Link to="/communities/gate">Explore GATE</Link></Button>}
                <Button asChild><Link to="/study">Open Solo Study</Link></Button>
              </div>
            </CardContent></Card>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {liveRooms.slice(0, 6).map((r: any) => (
                <Link key={r.id} to={`/rooms/${r.id}`}>
                  <Card className="hover:shadow-md transition-shadow h-full">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-2">
                        <LiveDot label="LIVE" />
                        <span className="text-xs text-muted-foreground inline-flex items-center gap-1"><Users className="size-3" /> {r.participantCount} studying</span>
                      </div>
                      <h3 className="font-semibold truncate">{r.name}</h3>
                      <p className="text-xs text-muted-foreground truncate">{r.description || "Focus room"}</p>
                      <div className="mt-3 flex items-center justify-between">
                        <span className="text-xs inline-flex items-center gap-1.5">
                          <Avatar name={r.owner?.displayName} size={18} />
                          {r.owner?.displayName}
                        </span>
                        {r.community && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded font-medium" style={{ background: `${r.community.color}22`, color: r.community.color }}>
                            {r.community.name}
                          </span>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Exam marquee */}
      <ExamMarquee />

      {/* All communities (compact grid below spotlights) */}
      <section className="mx-auto max-w-7xl px-4 py-14">
        <div className="text-center max-w-2xl mx-auto mb-8">
          <h2 className="text-2xl md:text-3xl font-bold">Find your exam community</h2>
          <Input className="mx-auto mt-4 max-w-sm" aria-label="Search exams" placeholder="Search exams or communities" value={examQuery} onChange={(event) => setExamQuery(event.target.value)} />
        </div>
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
          {matchingCommunities.map((c: any) => (
            <Link key={c.id} to={`/communities/${c.slug}`}>
              <Card className="hover:shadow-md transition-all hover:-translate-y-0.5 h-full">
                <CardContent className="p-4 flex items-center gap-3">
                  <span className="size-10 rounded-xl flex items-center justify-center text-white font-bold shrink-0" style={{ background: c.color }}>
                    {c.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{c.name}</div>
                    <div className="text-xs text-muted-foreground truncate">{c.liveRooms > 0 ? `${c.liveRooms} live · ` : ""}{c.memberCount} members</div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
        {communityQuery.isPending && <p role="status" className="text-center text-sm text-muted-foreground">Loading communities…</p>}
        {communityQuery.isError && <Button className="mx-auto flex" variant="outline" onClick={() => void communityQuery.refetch()}>Retry loading communities</Button>}
        {communityQuery.isSuccess && matchingCommunities.length === 0 && <p className="text-center text-sm text-muted-foreground">No communities match your search.</p>}
      </section>

      {/* How it works */}
      <section className="bg-card/40 border-y">
        <div className="mx-auto max-w-7xl px-4 py-14">
          <div className="text-center max-w-2xl mx-auto mb-10">
            <h2 className="text-2xl md:text-3xl font-bold">How Sankalp works</h2>
            <p className="mt-2 text-muted-foreground">Three steps to a better study habit.</p>
          </div>
          <div className="grid md:grid-cols-3 gap-6">
            {[
              { icon: <Users className="size-5" />, n: "1", t: "Join a community", d: "Pick your exam — GATE, NEET, UPSC, CAT and more — and meet aspirants on the same path." },
              { icon: <Video className="size-5" />, n: "2", t: "Enter a live study room", d: "Camera optional, mic off by default. A shared Pomodoro keeps everyone in sync." },
              { icon: <Trophy className="size-5" />, n: "3", t: "Build your streak", d: "Server-tracked study time earns XP, badges and leaderboard rank. Show up daily." },
            ].map((s) => (
              <Card key={s.n}>
                <CardContent className="p-6">
                  <div className="flex items-center gap-3 mb-3">
                    <span className="size-10 rounded-xl bg-brand-gradient text-white flex items-center justify-center">{s.icon}</span>
                    <span className="text-3xl font-bold text-muted-foreground/40">{s.n}</span>
                  </div>
                  <h3 className="font-semibold text-lg">{s.t}</h3>
                  <p className="mt-2 text-sm text-muted-foreground">{s.d}</p>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Study statistics */}
      <section className="mx-auto max-w-7xl px-4 py-14">
        <div className="grid sm:grid-cols-3 gap-4">
          <StudyFact icon={<Flame className="size-5 text-orange-500" />} label="Streak milestone" value="100 days" sub="Unstoppable badge" tint="bg-orange-50 dark:bg-orange-950/30" />
          <StudyFact icon={<Clock className="size-5 text-brand-emerald" />} label="Default Pomodoro" value="25 / 5 min" sub="Focus / break cycles" tint="bg-emerald-50 dark:bg-emerald-950/30" />
          <StudyFact icon={<BookOpen className="size-5 text-accent-foreground" />} label="Exam tracks available" value={communities.length ? String(communities.length) : "—"} sub="GATE, JEE, NEET, UPSC & more" tint="bg-amber-50 dark:bg-amber-950/30" />
        </div>
      </section>

      {/* FAQ */}
      <section className="mx-auto max-w-3xl px-4 py-14">
        <h2 className="text-2xl md:text-3xl font-bold text-center mb-8">Frequently asked questions</h2>
        <Accordion type="single" collapsible className="w-full">
          {[
            ["Is the microphone on by default?", "Sankalp live study rooms are silent. Your camera starts off and you can enable it after joining."],
            ["Do I need to show my face?", "No. Many aspirants study with the camera off. You still appear in the room so others know they're not studying alone."],
            ["How is study time tracked?", "When you start studying, the server records the start time. When you stop, the server computes the duration and awards XP. We never trust client-reported durations, so leaderboards stay fair."],
            ["What are streaks?", "A streak counts consecutive days you studied. Study at least one session each day to keep it alive. Time zones are respected, so your streak resets at your local midnight."],
            ["Is Sankalp free?", "Solo Study is free. You can join up to two exam communities and share 30 free minutes across all live rooms in each 24-hour window. Room time starts when admission is confirmed and continues while you are in the room, including during a personal timer pause. Your exact reset time appears in Plans."],
            ["Will there be an Android app?", "Sankalp has an Android app that shares your account, rooms and study history with the website. Contact support for current Android availability."],
          ].map(([q, a], i) => (
            <AccordionItem key={i} value={`i-${i}`}>
              <AccordionTrigger className="text-left">{q}</AccordionTrigger>
              <AccordionContent className="text-muted-foreground">{a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </section>

      {/* CTA */}
      <section className="mx-auto max-w-7xl px-4 pb-16">
        <Card className="overflow-hidden border-0">
          <CardContent className="relative p-10 md:p-16 bg-brand-gradient text-white text-center">
            <div className="absolute inset-0 opacity-20" style={{ backgroundImage: "radial-gradient(circle at 20% 20%, white 1px, transparent 1px)", backgroundSize: "24px 24px" }} />
            <div className="relative">
              <Logo className="justify-center mb-4" />
              <h2 className="text-3xl md:text-4xl font-bold">Your resolve starts today.</h2>
              <p className="mt-3 text-white/80 max-w-xl mx-auto">Open Solo Study or choose a room for your next focus session.</p>
              <Button size="lg" variant="secondary" className="mt-6 h-12 px-8 text-base" onClick={() => navigate("/study")}>
                Start Studying <ArrowRight className="size-4" />
              </Button>
            </div>
          </CardContent>
        </Card>
      </section>
    </div>
  )
}

function StudyFact({ icon, label, value, sub, tint }: { icon: React.ReactNode; label: string; value: string; sub: string; tint: string }) {
  return (
    <Card><CardContent className="p-5 flex items-center gap-4">
      <span className={`size-11 rounded-xl flex items-center justify-center ${tint}`}>{icon}</span>
      <div>
        <div className="text-xs text-muted-foreground">{label}</div>
        <div className="text-xl font-bold tabular-nums">
          {value}
        </div>
        <div className="text-xs text-muted-foreground">{sub}</div>
      </div>
    </CardContent></Card>
  )
}
