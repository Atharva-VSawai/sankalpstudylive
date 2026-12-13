"use client"

import { GeneralStudyButton } from "../general-study-button"

import { StudyTools } from "./study-tools"
import { useEffect, useState } from "react"
import { StudyPreview } from "./study-preview"
import { studying, useGuestRooms } from "./guest-rooms"
import { useQuery } from "@tanstack/react-query"
import { api } from "@/lib/api-client"
import { useRouter, Link } from "@/lib/router"
import { useAuth } from "@/lib/auth-context"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Avatar, LiveDot } from "@/components/app/brand"
import { ArrowRight, Users, Video, Flame, ChevronRight, Timer } from "lucide-react"
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion"
import { Input } from "@/components/ui/input"

export function LandingView() {
  const { navigate, route } = useRouter()
  useEffect(() => {
    const section = route.query.get("section")
    if (!section) {
      window.scrollTo(0, 0)
      return
    }
    const block = document.getElementById(section)
    if (!block?.matches(".landing > section")) return
    block.focus({ preventScroll: true })
    block.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" })
  }, [route])
  const { me } = useAuth()
  const [examQuery, setExamQuery] = useState("")

  const communityQuery = useQuery({
    queryKey: ["communities", "landing"],
    queryFn: () => api.get<{ communities: any[] }>("/communities"),
  })
  const previews = useGuestRooms(!me)
  const roomQuery = useQuery({
    queryKey: ["rooms", "landing"],
    enabled: !!me,
    queryFn: () => api.get<{ rooms: any[] }>("/rooms", { live: true, public: true, limit: 6 }),
  })

  const communities = communityQuery.data?.communities ?? []
  const matchingCommunities = communities.filter((community) =>
    `${community.name} ${community.examGoal}`.toLowerCase().includes(examQuery.trim().toLowerCase()),
  )
  const liveRooms = me ? roomQuery.data?.rooms ?? [] : previews.data?.rooms.filter(r => r.participantCount > 0) ?? []
  const activity = me ? roomQuery : previews
  const suggestedExam = communities.find((community) => community.slug === "gate")

  return (
    <div className="landing">
      <section className="overflow-hidden px-5 pt-12 pb-16 text-center sm:pt-16 sm:pb-24">
        <div className="hero-copy">
          <h1 className="text-[clamp(2.55rem,6.65vw,6.25rem)] font-semibold leading-[1.04] tracking-[-.065em] max-lg:text-[clamp(2.45rem,11vw,5rem)]">
            Study together.{" "}
            <em className="relative inline-block whitespace-nowrap font-serif font-normal tracking-[-.055em] text-primary">
              Stay focused.
              <svg viewBox="0 0 400 22" fill="none" aria-hidden className="absolute -bottom-[.27em] left-0 w-full">
                <path d="M4 18Q190 -8 395 14" stroke="#EBA54B" strokeWidth="6" strokeLinecap="round" />
              </svg>
            </em>
          </h1>
          <p className="mx-auto mt-9 max-w-[35rem] text-lg leading-relaxed text-muted-foreground sm:text-xl">
            Join a quiet video room with students preparing for the same exam. Keep your camera on or off.
          </p>
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <GeneralStudyButton className="h-14 rounded-full text-lg has-[>svg]:px-7" />
            <Button variant="outline" className="h-14 rounded-full px-7 text-lg" onClick={() => navigate("/rooms")}>
              Browse rooms
            </Button>
          </div>
          {!me && <p className="mt-4 text-sm text-muted-foreground">10-minute guest preview · No sign-in needed</p>}
        </div>
        <StudyPreview />
      </section>

      {/* Live rooms strip */}
      <section className="border-y bg-card/40">
        <div className="mx-auto max-w-7xl px-5 sm:px-8 py-10">
          <div className="flex flex-wrap gap-3 items-center justify-between mb-4">
            <h2 className="text-3xl sm:text-4xl font-semibold flex items-center gap-2">{liveRooms.length > 0 && <LiveDot label="" />} Live right now</h2>
            <Link to="/rooms" className="text-sm text-brand-emerald hover:underline inline-flex items-center gap-1">All rooms <ChevronRight className="size-3.5" /></Link>
          </div>
          {activity.isPending ? <p role="status" className="text-sm text-muted-foreground">Checking active rooms…</p> : activity.isError || liveRooms.length === 0 ? (
            <Card className="py-0"><CardContent className="space-y-4 py-8 text-center text-sm text-muted-foreground">
              <p>{activity.isError ? "Room activity is temporarily unavailable." : "No rooms are active right now."}</p>
              <div className="flex flex-wrap justify-center gap-3">
                {!me && <Button asChild><Link to="/rooms">Choose an exam room</Link></Button>}
                {me && suggestedExam && <Button asChild variant="outline"><Link to="/communities/gate">Explore GATE</Link></Button>}
                {me && <Button asChild><Link to="/study">Open Solo Study</Link></Button>}
              </div>
            </CardContent></Card>
          ) : (
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {liveRooms.slice(0, 6).map((r: any) => (
                <Link key={r.id} to={`/rooms/${r.id}`}>
                  <Card className="py-0 h-full">
                    <CardContent className="p-4">
                      <div className="flex items-center justify-between mb-2">
                        <LiveDot label="LIVE" />
                        <span className="text-xs text-muted-foreground inline-flex items-center gap-1"><Users className="size-3" /> {r.participantCount} studying</span>
                      </div>
                      <h3 className="font-semibold truncate">{r.name}</h3>
                      <p className="text-xs text-muted-foreground truncate">{r.description || "Focus room"}</p>
                      <div className="mt-3 flex items-center justify-between">
                        {me ? <span className="text-xs inline-flex items-center gap-1.5">
                          <Avatar name={r.owner?.displayName} size={18} />
                          {r.owner?.displayName}
                        </span> : <span className="text-sm text-primary">View as guest</span>}
                        {r.community && (
                          <span className="text-sm px-1.5 py-0.5 rounded font-medium" style={{ background: `${r.community.color}22`, color: r.community.color }}>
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

      <section id="how-it-works" tabIndex={-1} className="bg-secondary/60">
        <div className="mx-auto grid max-w-7xl gap-10 px-5 py-16 sm:px-8 lg:grid-cols-2">
          <div>
            <p className="mb-4 font-medium text-primary">How it works</p>
            <h2 className="text-4xl font-semibold md:text-5xl">Your first session</h2>
            <p className="mt-5 max-w-sm text-lg leading-relaxed text-muted-foreground">Bring one task you can finish today. Try a set of ten practice questions or a chapter you want to revise.</p>
            <Button asChild className="mt-6 h-12 rounded-full px-6"><Link to="/rooms">Find a room <ArrowRight /></Link></Button>
          </div>
          <ol className="divide-y divide-foreground/15">
            {([
              [Video, "Choose a room", "Find your exam or join General Study. Everyone studies in silence."],
              [Timer, "Set a timer", "Try 25 minutes of focus followed by a five-minute break."],
              [Flame, "Come back tomorrow", "Sign in to track your study time and build a daily streak."],
            ] as const).map(([Icon, title, detail]) => (
              <li key={title} className="flex gap-5 py-6 first:pt-0 last:pb-0">
                <Icon className="mt-1 size-7 shrink-0 text-primary" />
                <div>
                  <h3 className="text-xl font-semibold">{title}</h3>
                  <p className="mt-1 text-lg text-muted-foreground">{detail}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <StudyTools />

      {/* All communities (compact grid below spotlights) */}
      <section id="communities" tabIndex={-1} className="mx-auto max-w-7xl px-5 sm:px-8 py-14">
        <div className="text-center max-w-2xl mx-auto mb-8">
          <h2 className="text-3xl md:text-5xl font-bold">Find your exam community</h2>
          <Input className="mx-auto mt-6 h-13 max-w-md rounded-full px-6 md:text-base" aria-label="Search exams" placeholder="Search exams or communities" value={examQuery} onChange={(event) => setExamQuery(event.target.value)} />
        </div>
        <div className="community-grid grid min-[500px]:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
          {matchingCommunities.map((c: any) => (
            <Link className="min-w-0" key={c.id} to={me ? `/communities/${c.slug}` : `/rooms?exam=${encodeURIComponent(c.name)}`}>
              <Card className="py-0 h-full">
                <CardContent className="p-4 flex items-center gap-3">
                  <span className="size-10 rounded-xl flex items-center justify-center text-white font-bold shrink-0" style={{ background: c.color }}>
                    {c.name.slice(0, 2).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="font-semibold truncate">{c.name}</div>
                    <div className="text-xs text-muted-foreground truncate">{me ? `${c.liveRooms > 0 ? `${c.liveRooms} live · ` : ""}${c.memberCount} members` : previews.data ? studying(previews.data.rooms.reduce((n, r) => n + ((r.community?.slug ?? "general") === c.slug ? r.participantCount : 0), 0)) : "View rooms"}</div>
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

      <section id="help" tabIndex={-1} className="mx-auto max-w-3xl px-5 py-14">
        <h2 className="text-3xl md:text-5xl font-bold text-center mb-8">Frequently asked questions</h2>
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
              <AccordionTrigger className="text-left text-lg py-6">{q}</AccordionTrigger>
              <AccordionContent className="text-muted-foreground text-base leading-relaxed">{a}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
        <p className="mt-8 text-center text-muted-foreground">Still have a question? <a className="font-medium text-primary underline underline-offset-4" href="mailto:support@sankalpstudylive.in">Contact support</a></p>
      </section>

      <section className="px-5 pb-20 text-center">
        <h2 className="text-3xl font-semibold md:text-4xl">Prefer to study alone?</h2>
        <Button className="mt-6 h-13 rounded-full px-7 text-lg" onClick={() => navigate("/study")}>
          Open Solo Study <ArrowRight />
        </Button>
      </section>
    </div>
  )
}
