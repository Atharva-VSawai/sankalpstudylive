import { useQuery } from "@tanstack/react-query"
import { Video } from "lucide-react"
import { api } from "@/lib/api-client"
import { useAuth } from "@/lib/auth-context"
import { useRouter } from "@/lib/router"
import { Button } from "@/components/ui/button"
import { useGuestRooms } from "./views/guest-rooms"

type Room = { id: string; name: string; isDefaultRoom: boolean; acceptsParticipants: boolean }

export function GeneralStudyButton({ className, onlyIfAvailable }: { className?: string; onlyIfAvailable?: boolean }) {
  const { me } = useAuth()
  const { navigate } = useRouter()
  const guest = useGuestRooms(!me)
  const member = useQuery({
    queryKey: ["rooms", "general"],
    queryFn: () => api.get<{ rooms: Room[] }>("/rooms", { q: "General Study", public: true }),
    enabled: !!me,
  })
  const query = me ? member : guest
  const rooms = me ? member.data?.rooms.filter(r => r.isDefaultRoom && r.acceptsParticipants) : guest.data?.rooms
  const general = rooms?.find(r => r.name === "General Study Focus Room")
  if (onlyIfAvailable && !general) return null
  return (
    <Button className={className} disabled={query.isPending}
      onClick={() => general ? navigate(`/rooms/${general.id}`) : void query.refetch()}>
      <Video />{query.isPending || general ? "Join General Study" : "Retry General Study"}
    </Button>
  )
}
