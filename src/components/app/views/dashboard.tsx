"use client"

import { GeneralStudyButton } from "../general-study-button"
import { useQuery } from "@tanstack/react-query"
import { ActiveStudySession, activeStudyQueryKey } from "@/lib/active-study"
import { api } from "@/lib/api-client"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Avatar, formatMinutes, timeAgo } from "@/components/app/brand"
import { Link, useRouter } from "@/lib/router"
import { useAuth } from "@/lib/auth-context"
import { ActivityHeatmap } from "@/components/app/activity-heatmap"
import { StreakFreezeCard } from "@/components/app/streak-freeze-card"
import { WeeklyStatsCard } from "@/components/app/weekly-stats-card"
import { WeeklyGoalRing } from "@/components/app/weekly-goal-ring"
import { GoalTrendSparkline } from "@/components/app/goal-trend-sparkline"
import { RoomAccessWidget } from "@/components/app/room-access-widget"
import { BuddiesOnlineWidget } from "@/components/app/buddies-online-widget"
import { AchievementsThisWeek } from "@/components/app/achievements-this-week"
import { SessionNoteDialog } from "@/components/app/session-note-dialog"
import { useState } from "react"
import { NotebookPen } from "lucide-react"
import { Flame, Target, Sparkles, Trophy, Play, Video, Users, Clock, ArrowRight, Award, BookOpen, TrendingUp } from "lucide-react"
import { BarChart, Bar, XAxis, YAxis, ResponsiveContainer, Tooltip, Cell } from "recharts"

export function DashboardView() {
  const { me } = useAuth()
  const { navigate } = useRouter()

  const goalQuery = useQuery({ queryKey: ["goals", "today"], queryFn: () => api.get<any>("/study/goals/today") })
  const goal = goalQuery.data
  const { data: goalsHistory } = useQuery({ queryKey: ["goals"], queryFn: () => api.get<{ goals: any[] }>("/study/goals") })
  const studySessions = useQuery({ queryKey: ["study", "sessions"], queryFn: () => api.get<{ sessions: any[] }>("/study/sessions") })
  const sessions = studySessions.data
  const { data: activeStudy } = useQuery({
    queryKey: activeStudyQueryKey,
    queryFn: () => api.get<{ session: ActiveStudySession | null }>("/study/sessions", { active: true }),
  })
  const recentRoom = sessions?.sessions.find((session) => session.room)?.room
  const studyLabel = activeStudy?.session ? "View active session" : "Start solo study"
  const badgesQuery = useQuery({ queryKey: ["badges"], queryFn: () => api.get<{ badges: any[] }>("/study/badges") })
  const badges = badgesQuery.data
  const leaderboardQuery = useQuery({ queryKey: ["leaderboard", "dashboard"], queryFn: () => api.get<{ rows: any[] }>("/leaderboard", { period: "weekly", limit: 5 }) })
  const lb = leaderboardQuery.data
  const roomsQuery = useQuery({ queryKey: ["rooms", "dashboard"], queryFn: () => api.get<{ rooms: any[] }>("/rooms", { live: true, limit: 4 }) })
  const rooms = roomsQuery.data

  const p = me?.profile
  const streak = me?.streak
  const goalPct = goal && goal.targetMin > 0 ? Math.min(100, Math.round((goal.achievedMin / goal.targetMin) * 100)) : 0
  const earnedBadges = badges?.badges.filter((b: any) => b.earned) ?? []

  const weekData = (goalsHistory?.goals ?? []).slice(-7).map((g: any) => ({
    day: new Date(g.date).toLocaleDateString("en", { weekday: "short" }),
    minutes: g.achievedMin,
    target: g.targetMin,
  }))

  return (
    <div className="dashboard mx-auto w-full min-w-0 max-w-7xl px-4 py-6 pb-24 md:pb-8 space-y-6">
      <section className="study-welcome">
        <p className="flex items-center gap-2 text-sm font-medium text-indigo-100">
          <BookOpen className="size-4" /> {p?.examGoal || "Study dashboard"}
        </p>
        <h1 className="mt-2 mb-6 font-bold">{greeting()}{p?.displayName ? `, ${p.displayName.split(" ")[0]}` : ""}</h1>
        <div className="flex flex-wrap gap-3">
          <Button className="h-11 bg-white text-indigo-950 hover:bg-indigo-50" onClick={() => navigate("/study")}><Play className="fill-current" /> {studyLabel}</Button>
          <Button className="h-11 border border-white/40 bg-indigo-950/30 text-white hover:bg-indigo-950/60" onClick={() => navigate(recentRoom ? `/rooms/${recentRoom.id}` : "/rooms")}><Video /> {recentRoom ? "Return to last room" : "Browse rooms"}</Button>
        </div>
      </section>

      {/* Stat cards */}
      <div className="stat-strip grid grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<Flame className="size-5 text-orange-500" />} label="Current streak" value={`${streak?.current ?? 0}d`} sub={`Longest: ${streak?.longest ?? 0}d`} tint="bg-orange-50 dark:bg-orange-950/30" />
        <StatCard icon={<Sparkles className="size-5 text-brand-emerald" />} label="Level" value={`${p?.level ?? 1}`} sub={`${(p?.totalXp ?? 0).toLocaleString()} XP`} tint="bg-secondary" />
        <StatCard icon={<Clock className="size-5 text-sky-600" />} label="Total studied" value={formatMinutes(p?.totalMinutes ?? 0)} sub="All time" tint="bg-sky-50 dark:bg-sky-950/30" />
        <StatCard icon={<Award className="size-5 text-amber-500" />} label="Badges" value={badgesQuery.isPending ? "…" : badgesQuery.isError ? "—" : `${earnedBadges.length}`} sub={badgesQuery.isPending ? "Loading" : badgesQuery.isError ? "Unavailable" : `${badges?.badges.length ?? 0} available`} tint="bg-amber-50 dark:bg-amber-950/30" />
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Today's goal */}
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center justify-between">
              <span className="flex items-center gap-2"><Target className="size-4 text-brand-emerald" /> Today's goal</span>
              <Button variant="ghost" size="sm" onClick={() => navigate("/settings")} className="text-xs">Adjust</Button>
            </CardTitle>
          </CardHeader>
          <CardContent>
            {goalQuery.isPending ? <p role="status" className="py-4 text-sm text-muted-foreground">Loading today's progress…</p> : goalQuery.isError ? (
              <div role="alert" className="space-y-2 py-4 text-sm"><p>Could not load today’s goal.</p><Button size="sm" variant="outline" onClick={() => void goalQuery.refetch()}>Retry goal</Button></div>
            ) : <>
              <div className="flex items-end justify-between mb-2">
                <div>
                  <span className="text-3xl font-bold">{formatMinutes(goal.achievedMin)}</span>
                  <span className="text-muted-foreground"> / {formatMinutes(goal.targetMin)}</span>
                </div>
                <span className={`text-sm font-semibold ${goal.completed ? "text-brand-emerald" : "text-muted-foreground"}`}>
                  {goal.completed ? "Goal complete! 🎉" : `${goalPct}%`}
                </span>
              </div>
              <Progress value={goalPct} className="h-2.5" />
            {weekData.length > 0 && (
              <div className="mt-5">
                <div className="text-xs text-muted-foreground mb-2">Last {weekData.length} days</div>
                <div className="h-32">
                  <ResponsiveContainer width="100%" height="100%" minWidth={0}>
                    <BarChart data={weekData}>
                      <XAxis dataKey="day" tickLine={false} axisLine={false} fontSize={13} />
                      <YAxis hide />
                      <Tooltip cursor={{ fill: "rgba(0,0,0,0.04)" }} contentStyle={{ borderRadius: 12, border: "1px solid var(--border)", background: "var(--card)", color: "var(--foreground)", fontSize: 12 }} formatter={(v: any) => [`${v} min`, "Studied"]} />
                      <Bar isAnimationActive={false} dataKey="minutes" radius={[6, 6, 0, 0]} maxBarSize={36}>
                        {weekData.map((d, i) => (
                          <Cell key={i} fill={d.minutes >= d.target ? "var(--brand-emerald)" : "color-mix(in srgb, var(--primary) 32%, transparent)"} />
                        ))}
                      </Bar>
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            )}
            </>}
          </CardContent>
        </Card>

        {/* Leaderboard preview */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base flex items-center justify-between">
              <span className="flex items-center gap-2"><Trophy className="size-4 text-accent-foreground" /> Top this week</span>
              <Link to="/leaderboard" className="text-xs text-brand-emerald inline-flex items-center gap-1">View all <ArrowRight className="size-3" /></Link>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {leaderboardQuery.isPending ? <p role="status" className="py-4 text-center text-xs text-muted-foreground">Loading weekly rankings…</p> : leaderboardQuery.isError ? (
              <div role="alert" className="space-y-2 py-4 text-center text-xs"><p>Could not load weekly rankings.</p><Button size="sm" variant="outline" onClick={() => void leaderboardQuery.refetch()}>Retry rankings</Button></div>
            ) : (lb?.rows ?? []).map((r: any, i: number) => (
              <div key={r.userId} className="flex items-center gap-3 p-2 rounded-lg hover:bg-accent">
                <span className={`size-6 rounded-full flex items-center justify-center text-xs font-bold ${i === 0 ? "bg-amber-500 text-white" : i === 1 ? "bg-slate-400 text-white" : i === 2 ? "bg-amber-700 text-white" : "bg-muted text-muted-foreground"}`}>{r.rank}</span>
                <Avatar name={r.displayName} src={r.avatarUrl} size={28} />
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium truncate">{r.displayName}{r.userId === me?.id && " (you)"}</div>
                  <div className="text-xs text-muted-foreground">{r.examGoal ?? "—"} · Lvl {r.level}</div>
                </div>
                <span className="text-xs font-semibold">{formatMinutes(r.minutes)}</span>
              </div>
            ))}
            {leaderboardQuery.isSuccess && (lb?.rows ?? []).length === 0 && <p className="text-xs text-muted-foreground text-center py-4">Finish a session to join this week’s leaderboard.</p>}
          </CardContent>
        </Card>
      </div>

      {/* Live rooms */}
      <div>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
          <h2 className="text-lg font-semibold flex items-center gap-2"><Video className="size-4 text-brand-emerald" /> Live rooms</h2>
          <div className="flex flex-wrap items-center gap-3">
            <GeneralStudyButton onlyIfAvailable />
            <Link to="/rooms" className="text-sm text-brand-emerald inline-flex items-center gap-1">Browse all <ArrowRight className="size-3.5" /></Link>
          </div>
        </div>
        {roomsQuery.isPending ? <p role="status" className="py-8 text-center text-sm text-muted-foreground">Checking for active rooms…</p> : roomsQuery.isError ? (
          <div role="alert" className="space-y-2 py-8 text-center text-sm"><p>Could not load active rooms.</p><Button size="sm" variant="outline" onClick={() => void roomsQuery.refetch()}>Retry rooms</Button></div>
        ) : (rooms?.rooms ?? []).length === 0 ? (
          <Card><CardContent className="py-8 text-center text-sm text-muted-foreground">No live rooms. <Button variant="link" onClick={() => navigate("/rooms")}>Host one →</Button></CardContent></Card>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {(rooms?.rooms ?? []).slice(0, 4).map((r: any) => (
              <Link key={r.id} to={`/rooms/${r.id}`}>
                <Card className="py-0 hover:shadow-md transition-shadow h-full">
                  <CardContent className="p-5">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-xs font-semibold text-red-600 dark:text-red-400 inline-flex items-center gap-1"><span className="size-1.5 rounded-full bg-red-500" />LIVE</span>
                      <span className="text-xs text-muted-foreground inline-flex items-center gap-0.5"><Users className="size-3" />{r.participantCount}</span>
                    </div>
                    <h3 className="text-sm font-semibold truncate">{r.name}</h3>
                    <p className="text-xs text-muted-foreground truncate">{r.owner?.displayName}</p>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </div>


      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Recent sessions */}
        <Card className="min-w-0 lg:col-span-2">
          <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Clock className="size-4" /> Recent study sessions</CardTitle></CardHeader>
          <CardContent>
            {studySessions.isPending ? <p role="status" className="py-4 text-sm text-muted-foreground">Loading recent sessions…</p> : studySessions.isError ? (
              <div role="alert" className="space-y-2 py-4 text-sm"><p>Could not load recent sessions.</p><Button size="sm" variant="outline" onClick={() => void studySessions.refetch()}>Retry sessions</Button></div>
            ) : (sessions?.sessions ?? []).length === 0 ? (
              <div className="py-8 text-center">
                <p className="text-sm text-muted-foreground mb-3">No sessions yet. Start your first study session.</p>
                <Button variant="outline" onClick={() => navigate("/study")}><Play className="size-4" /> Start studying</Button>
              </div>
            ) : (
              <div className="space-y-1">
                {(sessions?.sessions ?? []).slice(0, 8).map((s: any) => (
                  <SessionRow key={s.id} s={s} />
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Badges */}
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-base flex items-center gap-2"><Award className="size-4 text-amber-500" /> Badges</CardTitle></CardHeader>
          <CardContent>
            {badgesQuery.isPending ? <p role="status" className="py-4 text-sm text-muted-foreground">Loading badges…</p> : badgesQuery.isError ? <div role="alert" className="space-y-2 py-3 text-sm"><p>Could not load badges.</p><Button size="sm" variant="outline" onClick={() => void badgesQuery.refetch()}>Retry badges</Button></div> : <div className="grid min-w-0 grid-cols-2 gap-2">
              {!badges?.badges.length && <p className="col-span-full py-4 text-center text-sm text-muted-foreground">No badges available yet.</p>}
              {(badges?.badges ?? []).slice(0, 12).map((b: any) => (
                <div key={b.slug} className={`min-w-0 rounded-lg border flex flex-col items-center justify-center p-2 text-center ${b.earned ? "bg-accent/40" : "text-muted-foreground"}`} title={b.description}>
                  <div className="text-lg">{tierEmoji(b.tier)}</div>
                  <div className="text-xs leading-tight font-medium mt-0.5 line-clamp-2">{b.name}</div>
                </div>
              ))}
            </div>}
          </CardContent>
        </Card>
      </div>

      <details>
        <summary className="cursor-pointer rounded-xl border bg-card p-5 font-semibold">Weekly progress, achievements and activity</summary>
        <div className="mt-5 grid gap-5">
          <GoalTrendSparkline />
          <AchievementsThisWeek />
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><TrendingUp className="size-4" /> Study activity</CardTitle>
            </CardHeader>
            <CardContent><ActivityHeatmap weeks={14} /></CardContent>
          </Card>
          <div className="grid gap-5 xl:grid-cols-2">
            <WeeklyGoalRing />
            <WeeklyStatsCard />
          </div>
          <StreakFreezeCard />
        </div>
      </details>
      <div className="grid gap-5 lg:grid-cols-2">
        <RoomAccessWidget />
        <BuddiesOnlineWidget />
      </div>
    </div>
  )
}

function StatCard({ icon, label, value, sub, tint }: { icon: React.ReactNode; label: string; value: string; sub: string; tint: string }) {
  return (
    <div className="min-w-0 p-3 sm:p-5">
      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        <span className={`size-8 shrink-0 rounded-xl flex items-center justify-center sm:size-10 ${tint}`}>{icon}</span>
        <div className="min-w-0">
          <div className="text-xs text-muted-foreground">{label}</div>
          <div className="text-xl font-bold leading-tight">{value}</div>
          <div className="text-xs text-muted-foreground truncate">{sub}</div>
        </div>
      </div>
    </div>
  )
}

function greeting() {
  const h = new Date().getHours()
  if (h < 5) return "Welcome back"
  if (h < 12) return "Good morning"
  if (h < 17) return "Good afternoon"
  if (h < 21) return "Good evening"
  return "Welcome back"
}

function tierEmoji(t: string) {
  return { bronze: "🥉", silver: "🥈", gold: "🥇", platinum: "💎" }[t] || "🏅"
}

function SessionRow({ s }: { s: any }) {
  const [noteOpen, setNoteOpen] = useState(false)
  return (
    <>
      <div className="flex flex-wrap items-start gap-2 rounded-lg p-2 hover:bg-accent sm:gap-3">
        <span className="size-9 rounded-lg bg-brand-emerald/10 flex items-center justify-center text-brand-emerald shrink-0"><BookOpen className="size-4" /></span>
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium truncate">{s.room?.name ?? "Solo focus"}{s.mode === "pomodoro" && " · Pomodoro"}</div>
          <div className="text-xs text-muted-foreground">{timeAgo(s.startedAt)}{s.community?.name ? ` · ${s.community.name}` : ""}</div>
          {s.note && <div className="text-xs mt-1 line-clamp-2 italic text-muted-foreground/80">"{s.note}"</div>}
          {s.tags?.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {s.tags.map((t: string) => (
                <span key={t} className="max-w-full break-all rounded-full bg-muted px-1.5 py-0.5 text-[9px] text-muted-foreground">#{t}</span>
              ))}
            </div>
          )}
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <div className="text-sm font-semibold">{formatMinutes(s.durationMin)}</div>
          <div className="text-xs text-brand-emerald">+{s.xpEarned} XP</div>
          <button
            onClick={() => setNoteOpen(true)}
            className="text-[10px] text-muted-foreground hover:text-brand-emerald inline-flex items-center gap-0.5 mt-0.5"
            title={s.note ? "Edit note" : "Add note"}
          >
            <NotebookPen className="size-3" /> {s.note ? "Edit" : "Note"}
          </button>
        </div>
      </div>
      <SessionNoteDialog
        sessionId={s.id}
        open={noteOpen}
        onOpenChange={setNoteOpen}
        existingNote={s.note}
        existingTags={s.tags}
      />
    </>
  )
}
