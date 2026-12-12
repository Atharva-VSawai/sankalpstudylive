"use client"

import { useEffect } from "react"
import { Gift } from "lucide-react"
import { api } from "@/lib/api-client"
import { useAuth } from "@/lib/auth-context"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { useConfetti } from "./confetti"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"

type Change = { id: string; type: "pass_reward" | "pass_revoked"; title: string; body: string }

export function PassReward({ userId }: { userId: string }) {
  const cache = useQueryClient()
  const { refresh } = useAuth()
  const key = ["notifications", "pass", userId]
  const { data } = useQuery({
    queryKey: key,
    queryFn: () => api.get<{ change: Change | null }>("/notifications", { passChange: true }),
    refetchInterval: 30000,
    staleTime: 0,
    gcTime: 0,
  })
  const change = data?.change
  const reward = change?.type === "pass_reward"
  const dismiss = useMutation({
    mutationFn: (id: string) => api.patch(`/notifications/${id}`),
    retry: 2,
    onSettled: (_, __, id) => {
      cache.setQueryData<{ change: Change | null }>(key, current =>
        current?.change?.id === id ? { change: null } : current)
      void cache.invalidateQueries({ queryKey: ["notifications"] })
    },
  })
  useEffect(() => {
    if (!change) return
    void refresh()
    for (const name of ["subscription", "profile", "room-usage", "entitlement"]) {
      void cache.invalidateQueries({ queryKey: [name] })
    }
  }, [change, cache, refresh])
  const { burst, ConfettiLayer } = useConfetti()
  useEffect(() => {
    if (reward) burst()
  }, [reward, change?.id, burst])
  if (!change || (dismiss.isError && dismiss.variables === change.id)) return null
  const close = () => { if (!dismiss.isPending) dismiss.mutate(change.id) }
  return <>
    {reward && ConfettiLayer}
    <Dialog open onOpenChange={open => { if (!open) close() }}>
      <DialogContent className="sm:max-w-sm text-center overflow-hidden p-8">
        {reward && <div className="mx-auto grid size-20 place-items-center rounded-full bg-amber-100 text-amber-700 ring-8 ring-amber-400/10 mb-2">
          <Gift className="size-10 motion-safe:animate-bounce [animation-iteration-count:3]" />
        </div>}
        <DialogTitle className="text-2xl">{change.title}</DialogTitle>
        <DialogDescription className="leading-relaxed">{change.body}</DialogDescription>
        <Button onClick={close} disabled={dismiss.isPending}>{reward ? "Awesome!" : "Got it"}</Button>
      </DialogContent>
    </Dialog>
  </>
}
