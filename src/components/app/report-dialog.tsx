"use client"

import { useId, useState, type ReactElement } from "react"
import { useMutation } from "@tanstack/react-query"
import { toast } from "sonner"
import { api } from "@/lib/api-client"
import { Button } from "@/components/ui/button"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"

export function ReportDialog({ target, title, trigger }: {
  target: { reportedUserId: string } | { reportedRoomId: string }
  title: string
  trigger: ReactElement
}) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState("spam")
  const [detail, setDetail] = useState("")
  const id = useId()
  const submit = useMutation({
    mutationFn: () => api.post("/reports", { ...target, reason, detail }),
    onSuccess: () => {
      setOpen(false)
      setDetail("")
      toast.success("Report submitted for moderator review.")
    },
    onError: (error) => toast.error(error.message || "Could not submit the report."),
  })

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>Reports go to Sankalp’s moderators.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor={id + "-reason"}>Reason</Label>
          <select id={id + "-reason"} value={reason} onChange={(event) => setReason(event.target.value)} className="h-9 w-full rounded-md border bg-background px-3 text-sm">
            <option value="spam">Spam</option>
            <option value="harassment">Harassment or bullying</option>
            <option value="cheating">Fake study activity</option>
            <option value="nsfw">Inappropriate content</option>
            <option value="other">Other</option>
          </select>
          <Label htmlFor={id + "-detail"}>Details (optional)</Label>
          <Textarea id={id + "-detail"} value={detail} onChange={(event) => setDetail(event.target.value)} maxLength={1000} rows={3} />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button variant="destructive" onClick={() => submit.mutate()} disabled={submit.isPending}>{submit.isPending ? "Submitting…" : "Submit report"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
