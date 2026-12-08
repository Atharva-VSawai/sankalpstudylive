"use client"

import { Card, CardContent } from "@/components/ui/card"
import { useRouter } from "@/lib/router"
import { ArrowLeft } from "lucide-react"
import { Button } from "@/components/ui/button"

const CONTENT: Record<string, { title: string; body: { h: string; p: string }[] }> = {
  privacy: {
    title: "Privacy Policy",
    body: [
      { h: "What we collect", p: "Your email, display name, username, exam goal and study sessions. We store study durations computed server-side. We do not collect biometric data from your camera or microphone — video/audio stays on LiveKit and is not recorded by Sankalp." },
      { h: "How we use it", p: "To run your account, compute streaks/XP/leaderboards, match you with communities, and improve the product. We never sell your data. Aggregate (non-identifying) stats may be shown publicly." },
      { h: "Who sees what", p: "Your profile (display name, username, exam goal, streak, badges, total minutes) is public. Your account email stays private. Choose a public display name in Settings. Room and public profile views show a generic name if your display name is blank or contains an email address. Your study session history is private to you. Moderators can see reports you file." },
      { h: "Live rooms", p: "Other participants see your public name, avatar and camera feed when you enable it. Study rooms are silent. If you opt in to a timelapse, Sankalp stores the resulting video privately for you to play in your profile." },
      { h: "Your choices", p: "You can edit or delete your profile data anytime from Settings. You can block users. You can request full data export or account deletion by contacting support." },
      { h: "Children", p: "Sankalp is intended for learners 13+. Minors should use Sankalp with parental guidance." },
      { h: "Contact", p: "Email support@sankalpstudylive.in for any privacy questions, data requests, or account deletion requests." },
    ],
  },
  terms: {
    title: "Terms of Service",
    body: [
      { h: "Acceptance", p: "By using Sankalp, you agree to these terms. If you don't, please don't use the service." },
      { h: "Your account", p: "You must provide accurate information and keep your password secure. You're responsible for activity on your account. One person, one account." },
      { h: "Conduct", p: "No spam, harassment, hate speech, cheating (faking study time), NSFW content, or anything illegal. We may mute, kick, suspend or ban accounts that break these rules. See Community Guidelines for detail." },
      { h: "Study integrity", p: "Sankalp computes study time server-side. Attempting to inflate XP, streaks, or leaderboard rank via automation or manipulation may result in a permanent ban." },
      { h: "Rooms", p: "Room hosts are responsible for their room's environment. We may close rooms that violate policy. LiveKit media is governed by LiveKit's terms in addition to ours." },
      { h: "Plans and renewals", p: "Prices are in INR. Monthly renews automatically through Razorpay until you cancel. Access continues until the paid period ends. Focus Pass, 6 Months, and Yearly are one-time purchases lasting 24 hours, 182 days, and 365 days respectively." },
      { h: "Limits and refunds", p: "Every account can join up to two exam communities. Free accounts share 30 minutes across all live rooms per 24-hour window. Paid plans provide unlimited room time during their active term. We do not refund unused portions of a paid term except where required by law. Contact support@sankalpstudylive.in for billing questions." },
      { h: "Liability", p: "Sankalp is provided 'as is'. We're not liable for lost study time, data, or exam outcomes. Our maximum liability is limited to what you paid us in the last 12 months." },
      { h: "Changes", p: "We may update these terms. Material changes will be announced in-app. Continued use after changes means acceptance." },
    ],
  },
  guidelines: {
    title: "Community Guidelines",
    body: [
      { h: "Be kind", p: "Treat fellow aspirants with respect. Everyone's preparing for something hard. Encourage, don't belittle." },
      { h: "Stay focused", p: "Rooms are for studying. Keep chat on-topic. No promotions, no off-topic debates, no spam." },
      { h: "Silent study rooms", p: "Microphones stay off in live study rooms so everyone can focus." },
      { h: "No cheating", p: "Don't fake study time, share ways to manipulate XP, or use bots. The leaderboard exists to motivate honest effort." },
      { h: "No harassment", p: "No hate speech, bullying, threats, or sexual content. Report anyone who crosses the line — moderators review every report." },
      { h: "Reporting", p: "In a live room, use the flag button in the top bar and choose a reason. You can also report a student from their public profile. Reports go to moderators." },
      { h: "Consequences", p: "First issues usually get a warning. Repeated or severe issues lead to mute, kick, suspension, or permanent ban." },
      { h: "Help us improve", p: "Email support@sankalpstudylive.in with feedback. This is a community — help us make it a place worth showing up to." },
    ],
  },
}

export function LegalView({ doc }: { doc: "privacy" | "terms" | "guidelines" }) {
  const { navigate } = useRouter()
  const content = CONTENT[doc]
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 pb-24 md:pb-10">
      <Button variant="ghost" size="sm" onClick={() => navigate("/")} className="mb-4"><ArrowLeft className="size-4" /> Home</Button>
      <h1 className="text-3xl font-bold mb-2">{content.title}</h1>
      <p className="text-sm text-muted-foreground mb-8">Last updated: 9 December 2026</p>
      <Card><CardContent className="p-6 space-y-6">
        {content.body.map((s, i) => (
          <section key={i}>
            <h2 className="font-semibold text-lg mb-1.5">{s.h}</h2>
            <p className="text-sm text-muted-foreground leading-relaxed">{s.p}</p>
          </section>
        ))}
      </CardContent></Card>
    </div>
  )
}
