export type ActiveStudySession = {
  id: string
  startedAt: string
  roomId: string | null
  room?: { name: string } | null
}

export const activeStudyQueryKey = ["study", "active-session"] as const
