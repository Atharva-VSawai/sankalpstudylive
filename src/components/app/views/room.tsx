"use client"

import { publicDisplayName } from "@/lib/public-display-name"
import { useEffect, useRef, useState, useCallback, useMemo } from "react"
import { useQuery, useQueryClient } from "@tanstack/react-query"
import { formatAccessDate, formatRoomTime as fmt } from "@/lib/pricing"
import { api, ApiError, getToken } from "@/lib/api-client"
import { ReportDialog } from "@/components/app/report-dialog"
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog"
import { Avatar } from "@/components/app/brand"
import { useRouter, Link } from "@/lib/router"
import { useAuth } from "@/lib/auth-context"
import { Flag, Video, VideoOff, PhoneOff, Play, Pause, Square, RotateCcw, Settings2, ChevronLeft, Coffee, Timer as TimerIcon, Headphones, SkipForward, Pin, PinOff, Maximize2, Minimize2, Clock, Lock, Zap, Calendar, Crown, ArrowRight, X, Sparkles, Activity, Loader2, Camera, Film } from "lucide-react"
import { toast } from "sonner"
import { cn } from "@/lib/utils"
import { AmbientSounds } from "@/components/app/ambient-sounds"
import { Room, RoomEvent, Track, Participant, ParticipantEvent, ConnectionState, RemoteTrackPublication, LocalVideoTrack } from "livekit-client"
import { buildRoomOptions, applyPolicyToAllRemoteTracks, applyRemoteQualityCap, reassertRemoteQualityCap, pauseRemoteTrack, resumeRemoteTrack, countSubscribedRemoteVideoTracks, ClientVideoPolicy } from "@/lib/video-quality-client"
import { TimelapseCapture, isTimelapseSupported } from "@/lib/timelapse-capture"
import { getPendingRoomExit, leaveLiveRoom, recordRoomExit, roomExitQuery } from "@/lib/room-exit-client"

// ── Types ──
type PomodoroConfig = { focusMin: number; breakMin: number; longBreakMin: number; rounds: number }
type PomodoroState = "ready" | "focusing" | "paused" | "short_break" | "long_break" | "completed"

const PRESETS: { label: string; config: PomodoroConfig }[] = [
  { label: "25 / 5", config: { focusMin: 25, breakMin: 5, longBreakMin: 15, rounds: 4 } },
  { label: "50 / 10", config: { focusMin: 50, breakMin: 10, longBreakMin: 20, rounds: 4 } },
  { label: "45 / 15", config: { focusMin: 45, breakMin: 15, longBreakMin: 30, rounds: 4 } },
  { label: "60 / 10", config: { focusMin: 60, breakMin: 10, longBreakMin: 20, rounds: 4 } },
  { label: "90 / 20", config: { focusMin: 90, breakMin: 20, longBreakMin: 30, rounds: 3 } },
]

export function RoomView({ id }: { id: string }) {
  const { me } = useAuth()
  const userId = me?.id
  const pendingLeaveKey = `sankalp_pending_room_leave:${userId}:${id}`
  const { navigate } = useRouter()
  const qc = useQueryClient()

  const { data, isError, refetch } = useQuery({
    queryKey: ["room", id],
    queryFn: () => api.get<{ room: any }>(`/rooms/${id}`),
  })
  const room = data?.room

  // ── LiveKit state ──
  const [participants, setParticipants] = useState<Participant[]>([])
  const [connectionState, setConnectionState] = useState<ConnectionState>(ConnectionState.Disconnected)
  const [camOn, setCamOn] = useState(false)
  const [finalizing, setFinalizing] = useState(false)
  const [showSettings, setShowSettings] = useState(false)
  const settingsButtonRef = useRef<HTMLButtonElement>(null)
  const [showAmbient, setShowAmbient] = useState(false)
  const [error, setError] = useState<{ code: string; message: string } | null>(null)
  const [phase, setPhase] = useState("Checking room access…")
  const [admitted, setAdmitted] = useState(false)
  const [retry, setRetry] = useState(0)
  const [pinnedId, setPinnedId] = useState<string | null>(null)
  const lkRoomRef = useRef<Room | null>(null)
  const sessionIdRef = useRef<string | null>(null)
  const heartbeatRef = useRef<any>(null)
  const checkAllowanceRef = useRef<(() => Promise<void>) | null>(null)
  const qualityReassertRef = useRef<any>(null)
  const cleanupStartedRef = useRef(false)
  const connectionAttemptRef = useRef(0)
  const cameraToggleRef = useRef<Promise<void> | null>(null)

  // ── Free-allowance entitlement (server-authoritative) ──
  // The countdown is purely visual; the server is the source of truth. We fetch
  // the entitlement on join and refresh it via the heartbeat. The displayed
  // seconds tick locally for smooth UX but the server value overwrites it on
  // every heartbeat to prevent client-side manipulation from affecting access.
  type Ent = {
    isPaid: boolean
    canJoinLiveRoom: boolean
    remainingFreeSeconds: number
    consumedFreeSeconds: number
    allowanceSeconds: number
    windowResetsAt: string
    hasActiveSession: boolean
    warningShown: boolean
    videoQuality: ClientVideoPolicy
  }
  const [entitlement, setEntitlement] = useState<Ent | null>(null)
  const [freeTimeEndsAt, setFreeTimeEndsAt] = useState<number | null>(null)
  const [exhausted, setExhausted] = useState(false)
  const [showWarning, setShowWarning] = useState(false)
  const warningShownRef = useRef(false)

  // ── 5-minute video-quality upsell for free users ──
  // Shown ONCE per room session, 5 minutes AFTER room entry. This is DISTINCT
  // from the 5-minute-remaining free-allowance warning (showWarning above).
  // The quality upsell does NOT add minutes, reset the allowance, or interrupt
  // the room — it's a non-blocking upgrade CTA for better video quality.
  const [showQualityUpsell, setShowQualityUpsell] = useState(false)
  const qualityUpsellShownRef = useRef(false)
  const roomEnteredAtRef = useRef<number | null>(null)

  // ── Dev diagnostics (participant count, subscribed tracks, visible count) ──
  // Computed from the LiveKit room + IntersectionObserver state. Only shown in
  // development via a small overlay; no secrets are logged.
  const [visibleCount, setVisibleCount] = useState(0)
  const [subscribedTrackCount, setSubscribedTrackCount] = useState(0)

  // ── Study Timelapse (cost-first, browser-side capture) ──
  // The user is prompted on join: "Create a study timelapse?". If they opt in,
  // we start a TimelapseCapture that reuses an already-HD LiveKit camera track
  // when safe, or opens a separate native-resolution camera (no audio). On room exit / unmount,
  // we finalize the timelapse and upload it. The upload does NOT block room
  // exit — it fires in the background.
  const [showTimelapsePrompt, setShowTimelapsePrompt] = useState(false)
  const [timelapseRecording, setTimelapseRecording] = useState(false)
  const [timelapseUploading, setTimelapseUploading] = useState(false)
  const timelapseCaptureRef = useRef<TimelapseCapture | null>(null)
  const timelapsePromptShownRef = useRef(false)
  const roomEnteredAtRefTimelapse = useRef<number>(0)
  const timelapseStudySessionIdRef = useRef<string | null>(null)

  // ── Pomodoro state ──
  const { data: pomoData } = useQuery({
    queryKey: ["pomodoro", "settings"],
    queryFn: () => api.get<{ config: PomodoroConfig }>("/pomodoro/settings"),
  })
  const [config, setConfig] = useState<PomodoroConfig>(pomoData?.config ?? { focusMin: 25, breakMin: 5, longBreakMin: 15, rounds: 4 })
  const [pomoState, setPomoState] = useState<PomodoroState>("ready")
  const [completedRounds, setCompletedRounds] = useState(0)
  const [endsAt, setEndsAt] = useState<number | null>(null)
  const [pausedRemaining, setPausedRemaining] = useState<number | null>(null)
  const [now, setNow] = useState(Date.now())
  const displayedFreeSeconds = freeTimeEndsAt === null ? null : Math.max(0, Math.ceil((freeTimeEndsAt - now) / 1000))

  // The settings query resolves after the first render. Apply the persisted
  // config once it arrives so the timer never silently stays on the fallback
  // 25/5 preset.
  useEffect(() => {
    if (pomoData?.config && pomoState === "ready") setConfig(pomoData.config)
  }, [pomoData, pomoState])

  // ── Connect to LiveKit ──
  useEffect(() => {
    // The room metadata query and the LiveKit token request are independent.
    // Start the media connection as soon as auth is ready instead of waiting
    // for the decorative room-details request to finish.
    if (!userId) return
    // React Strict Mode intentionally runs an effect cleanup/setup cycle in
    // development. Reset the per-room guard on the real setup so that the
    // later Back/Leave/End action cannot be mistaken for that probe cleanup.
    cleanupStartedRef.current = false
    let cancelled = false
    const attempt = ++connectionAttemptRef.current
    const isActiveAttempt = () => !cancelled && connectionAttemptRef.current === attempt && !cleanupStartedRef.current

    async function connect() {
      if (!isActiveAttempt()) return
      try {
        setError(null)
        setAdmitted(false)
        setExhausted(false)
        setParticipants([])
        setCamOn(false)
        setPinnedId(null)
        setConnectionState(ConnectionState.Disconnected)
        setPhase("Checking room access…")
        let leftOnReload: string | null = null
        const pendingExit = userId ? getPendingRoomExit(userId) : null
        if (pendingExit && userId) {
          setPhase("Finishing your previous room session…")
          await qc.fetchQuery(roomExitQuery(userId, pendingExit.roomId, pendingExit.sessionId))
          if (!isActiveAttempt()) return
        }
        try { leftOnReload = sessionStorage.getItem(pendingLeaveKey) } catch {}
        if (leftOnReload) {
          setPhase("Finishing your previous room session…")
          await leaveLiveRoom(id, leftOnReload, AbortSignal.timeout(45_000))
          try { sessionStorage.removeItem(pendingLeaveKey) } catch {}
          if (!isActiveAttempt()) return
        }
        // 1. Request token from Sankalp backend. The server is the source of
        // truth for the free allowance — it refuses to issue a token when the
        // global 30-min/24h allowance is exhausted. The token response also
        // includes the server-authoritative entitlement so the client can
        // render the countdown.
        type TokenRes = {
          token: string
          serverUrl: string
          roomName: string
          entitlement: Ent & { activeSessionId: string | null }
          hasPaidPlan: boolean
        }
        const tokenRes = await api.post<TokenRes>("/rooms/" + id + "/token", {})

        if (!isActiveAttempt()) return
        setPhase("Connecting to study room…")
        setEntitlement(tokenRes.entitlement)
        // The server-authoritative video-quality policy. The client applies
        // these caps via LiveKit APIs; a malicious client that changes these
        // values in DevTools only affects LOCAL display quality/bandwidth,
        // not access (the server still enforces the real entitlement).
        const policy = tokenRes.entitlement.videoQuality

        // 2. Create LiveKit Room + connect.
        //    adaptiveStream + dynacast + the server-authoritative capped
        //    capture/encoding policy are configured here.
        //    configured from the server-authoritative policy. This is the ONLY
        //    place the Room is constructed — never re-create it on re-render.
        const lkRoom = new Room(buildRoomOptions(policy))
        if (!isActiveAttempt()) return
        lkRoomRef.current = lkRoom

        // 3. Connect to LiveKit Cloud (real global media transport — never
        //    localhost/127.0.0.1; the serverUrl comes from the server token
        //    response and points to LiveKit Cloud).
        await lkRoom.connect(tokenRes.serverUrl, tokenRes.token)
        if (!isActiveAttempt()) { lkRoom.disconnect(); return }

        setConnectionState(lkRoom.state)

        // 4. Listen for participant events
        const updateParticipants = () => {
          const all: Participant[] = Array.from(lkRoom.remoteParticipants.values())
          // Include local participant
          if (lkRoom.localParticipant) all.unshift(lkRoom.localParticipant as Participant)
          setParticipants(all)
          // Refresh subscribed-track count for dev diagnostics.
          setSubscribedTrackCount(countSubscribedRemoteVideoTracks(lkRoom))
        }
        updateParticipants()

        lkRoom.on(RoomEvent.ParticipantConnected, updateParticipants)
        lkRoom.on(RoomEvent.ParticipantDisconnected, updateParticipants)
        lkRoom.on(RoomEvent.TrackSubscribed, (_track, pub) => {
          updateParticipants()
          // Apply the subscriber-side quality cap to every newly subscribed
          // remote camera track. This is the key bandwidth/cost control: each
          // subscriber receives at most the policy's max quality layer, not the
          // publisher's full HD stream.
          applyRemoteQualityCap(pub as unknown as RemoteTrackPublication, policy)
        })
        lkRoom.on(RoomEvent.TrackUnsubscribed, updateParticipants)
        // ── Re-assert quality caps when Adaptive Stream changes the stream state ──
        // Adaptive Stream fires TrackStreamStateChanged when it pauses/resumes a
        // layer. We re-assert our cap here so Adaptive Stream can never push the
        // subscribed layer above the policy max (which would increase LiveKit
        // billing). This is the critical fix for "starts low, then goes back to
        // original quality" — without this, Adaptive Stream overrides the
        // one-time setVideoQuality call after a few seconds.
        lkRoom.on(RoomEvent.TrackStreamStateChanged, (pub, _streamState, _p) => {
          reassertRemoteQualityCap(pub as unknown as RemoteTrackPublication, policy)
        })
        lkRoom.on(RoomEvent.ConnectionStateChanged, (state) => {
          if (!isActiveAttempt()) return
          setConnectionState(state)
          if (state === ConnectionState.Disconnected && sessionIdRef.current) {
            const sessionId = sessionIdRef.current
            clearInterval(heartbeatRef.current)
            clearInterval(qualityReassertRef.current)
            setFreeTimeEndsAt(null)
            setAdmitted(false)
            setError({ code: "DISCONNECTED", message: "Disconnected from the room." })
            void leaveLiveRoom(id, sessionId).catch(() => {})
          }
        })
        lkRoom.on(RoomEvent.Reconnecting, () => setConnectionState(ConnectionState.Reconnecting))
        lkRoom.on(RoomEvent.Reconnected, () => {
          setConnectionState(ConnectionState.Connected)
          // Re-apply the quality caps after reconnect (tracks may have been
          // re-subscribed; re-assert the policy so the server forwards the
          // correct layer).
          applyPolicyToAllRemoteTracks(lkRoom, policy)
        })

        // Re-sync connection state AFTER all listeners are registered.
        setConnectionState(lkRoom.state)

        // Apply the quality cap to all remote tracks that already existed
        // before our TrackSubscribed listener was registered (race safety).
        applyPolicyToAllRemoteTracks(lkRoom, policy)

        // Study controls become available only after the server confirms attendance.
        setPhase("Confirming room entry…")
        const presenceRes = await api.post<{ sessionId: string; entitlement: Ent }>("/rooms/" + id + "/presence", { camOn: false })
        if (!isActiveAttempt() || lkRoom.state === ConnectionState.Disconnected) {
          // Close only this stale attempt's session. A participant-wide leave
          // here could accidentally remove a newer connection for the same user.
          void leaveLiveRoom(id, presenceRes.sessionId).catch(() => {})
          void lkRoom.disconnect()
          if (isActiveAttempt()) setError({ code: "DISCONNECTED", message: "The connection ended during room entry." })
          return
        }
        sessionIdRef.current = presenceRes.sessionId
        setAdmitted(true)
        timelapseStudySessionIdRef.current = presenceRes.sessionId
        setEntitlement(presenceRes.entitlement)
        warningShownRef.current = presenceRes.entitlement.warningShown
        setFreeTimeEndsAt(presenceRes.entitlement.isPaid ? null : Date.now() + presenceRes.entitlement.remainingFreeSeconds * 1000)

        // ── Periodic quality-cap re-assertion (every 3s) ──
        // Defense-in-depth against Adaptive Stream silently overriding the cap.
        // setVideoDimensions/setVideoQuality are no-ops when the values haven't
        // changed, so this does NOT cause extra API traffic — it just guarantees
        // the server always forwards the capped layer. This is the fix for the
        // "quality goes back to original after a few seconds" billing issue.
        qualityReassertRef.current = setInterval(() => {
          if (lkRoomRef.current) {
            applyPolicyToAllRemoteTracks(lkRoomRef.current, policy)
          }
        }, 3000)

        // 5. Record room-entry time for the 5-min video-quality upsell (free
        //    users only). Paid users never see the upsell.
        if (!tokenRes.hasPaidPlan) {
          roomEnteredAtRef.current = Date.now()
        }

        // 5b. Show the timelapse opt-in prompt ONCE per room session (only if
        // the browser supports it). The user can accept (start capture) or
        // dismiss (no capture, no camera request).
        roomEnteredAtRefTimelapse.current = Date.now()
        if (!timelapsePromptShownRef.current && isTimelapseSupported()) {
          setShowTimelapsePrompt(true)
          timelapsePromptShownRef.current = true
        }

        // 6. Heartbeat: pings the server every 20s. The server recomputes the
        // entitlement and returns it so the client can re-sync its countdown.
        // If the server reports exhausted=true (free allowance hit 0), the
        // client disconnects from LiveKit and shows the purchase screen — this
        // is the server-authoritative "00:00 closes the room" enforcement.
        let checking = false
        const checkAllowance = async () => {
          if (checking || !isActiveAttempt() || sessionIdRef.current !== presenceRes.sessionId) return
          checking = true
          try {
            const hb = await api.post<{ exhausted?: boolean; timedOut?: boolean } & Ent>(
              "/rooms/" + id + "/heartbeat", { sessionId: presenceRes.sessionId },
            )
            if (!isActiveAttempt() || sessionIdRef.current !== presenceRes.sessionId) return
            setEntitlement(hb)
            if (hb.exhausted || hb.timedOut) {
              sessionIdRef.current = null
              setAdmitted(false)
              clearInterval(heartbeatRef.current)
              clearInterval(qualityReassertRef.current)
              setFreeTimeEndsAt(null)
              setExhausted(!!hb.exhausted)
              if (!hb.exhausted) setError({ code: "DISCONNECTED", message: "The room connection timed out." })
              void lkRoom.disconnect()
              return
            }
            setFreeTimeEndsAt(hb.isPaid ? null : Date.now() + hb.remainingFreeSeconds * 1000)
          } catch (error: any) {
            if (isActiveAttempt() && sessionIdRef.current === presenceRes.sessionId && error?.code === "NOT_IN_ROOM") {
              void lkRoom.disconnect()
            }
          } finally {
            checking = false
          }
        }
        checkAllowanceRef.current = checkAllowance
        heartbeatRef.current = setInterval(checkAllowance, 20000)

        toast.success("Connected to study room")
      } catch (e) {
        // Ignore failures from stale attempts during a route/auth remount.
        // Only the currently active connection may update the error banner.
        if (!isActiveAttempt()) return
        void lkRoomRef.current?.disconnect()
        if (e instanceof ApiError && e.code === "FREE_ALLOWANCE_EXHAUSTED") {
          toast.error("Your 30 free minutes are over. Get a pass to join live rooms.")
          setExhausted(true)
        } else {
          setError({
            code: e instanceof ApiError ? e.code : "DISCONNECTED",
            message: e instanceof ApiError ? e.message : "Could not connect to the room.",
          })
        }
      }
    }

    queueMicrotask(() => void connect())

    return () => {
      cancelled = true
      if (connectionAttemptRef.current === attempt) connectionAttemptRef.current++
      if (lkRoomRef.current) {
        lkRoomRef.current.disconnect()
        lkRoomRef.current = null
      }
      if (heartbeatRef.current) clearInterval(heartbeatRef.current)
      if (qualityReassertRef.current) clearInterval(qualityReassertRef.current)
      checkAllowanceRef.current = null
      const sessionId = sessionIdRef.current
      sessionIdRef.current = null
      if (sessionId) void leaveLiveRoom(id, sessionId).catch(() => {})
    }
  }, [userId, id, retry, pendingLeaveKey, qc])

  // ── Cleanup on unmount ──
  useEffect(() => {
    const onUnload = () => {
      const sessionId = sessionIdRef.current
      if (sessionId) {
        // A reload can outrun keepalive. Replay only the exact previous tab's
        // leave before requesting a fresh admission.
        try { sessionStorage.setItem(pendingLeaveKey, sessionId) } catch {}
        void leaveLiveRoom(id, sessionId).catch(() => {})
      }
      void lkRoomRef.current?.disconnect()
    }
    window.addEventListener("pagehide", onUnload)
    return () => window.removeEventListener("pagehide", onUnload)
  }, [id, pendingLeaveKey])

  // ── Tick for Pomodoro display ──
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now()), 500)
    return () => clearInterval(i)
  }, [])

  // ── 5-minute warning (shown ONCE per allowance window) ──
  // Triggers when the displayed countdown crosses 5:00 and the server hasn't
  // already marked the warning as shown for this window. After showing, we
  // mark it on the server so it doesn't reappear on refresh/rejoin.
  useEffect(() => {
    if (!entitlement || entitlement.isPaid) return
    if (warningShownRef.current) return
    if (displayedFreeSeconds === null) return
    if (displayedFreeSeconds > 0 && displayedFreeSeconds <= 300) {
      setShowWarning(true)
      warningShownRef.current = true
      // Tell the server the warning was shown for this window (idempotent).
      api.post("/entitlement/warning-shown", {}).catch(() => {})
    }
  }, [displayedFreeSeconds, entitlement])

  // ── 5-minute video-quality upsell for free users (shown ONCE per room session) ──
  // This is DISTINCT from the 5-minute-remaining free-allowance warning above.
  // This triggers 5 minutes AFTER room entry (roomEnteredAtRef), NOT based on
  // remaining allowance. It's a non-blocking upgrade CTA for better video
  // quality — it does NOT add minutes, reset the allowance, or interrupt the
  // room. Paid users never see it. It shows at most once per room session.
  useEffect(() => {
    if (!entitlement || entitlement.isPaid) return
    if (qualityUpsellShownRef.current) return
    if (roomEnteredAtRef.current === null) return
    // 5 minutes after entry = 300_000 ms
    const elapsed = Date.now() - roomEnteredAtRef.current
    if (elapsed >= 300_000) {
      setShowQualityUpsell(true)
      qualityUpsellShownRef.current = true
    }
  }, [entitlement, displayedFreeSeconds]) // re-check on the 1s countdown tick

  useEffect(() => {
    if (displayedFreeSeconds === 0) void checkAllowanceRef.current?.()
  }, [displayedFreeSeconds])

  // ── Timelapse: upload the finalized blob (background, post-exit) ──
  const uploadTimelapse = useCallback(async (video: Blob, thumb: Blob | null, width: number, height: number) => {
    try {
      // 1. Create the Timelapse row (PROCESSING).
      const createRes = await api.post<{ id: string }>("/timelapses/create", {
        studySessionId: timelapseStudySessionIdRef.current,
        roomId: id,
      })
      const tlId = createRes.id
      // 2. Upload the video + thumbnail via multipart to /complete.
      const form = new FormData()
      form.append("video", video, "video.webm")
      if (thumb) form.append("thumb", thumb, "thumb.webp")
      form.append("width", String(width))
      form.append("height", String(height))
      let lastError = "Upload failed"
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const res = await fetch(`/api/timelapses/${tlId}/complete`, {
            method: "POST",
            headers: { Authorization: `Bearer ${getToken()}` },
            body: form,
          })
          if (res.ok) {
            toast.success("Study timelapse saved to your profile.")
            return
          }
          const errBody = await res.json().catch(() => null)
          lastError = errBody?.error?.message || `Upload failed (${res.status})`
          // Configuration and validation errors will not improve with retries.
          const code = errBody?.error?.code
          if (code === "STORAGE_NOT_CONFIGURED" || code === "BUCKET_NOT_FOUND" || res.status < 500) break
        } catch (e: any) {
          lastError = e?.message || "Network error while uploading timelapse"
        }
        await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)))
      }
      console.error("[timelapse] upload failed:", lastError)
      toast.error(lastError, { duration: 10000 })
    } catch (e: any) {
      console.error("[timelapse] save failed:", e)
      toast.error(e?.message || "Could not save timelapse. Please try again.", { duration: 10000 })
    } finally {
      setTimelapseUploading(false)
    }
  }, [id])

  // ── Timelapse: start capture (called when the user clicks "Enable Timelapse") ──
  const startTimelapse = useCallback(async () => {
    setShowTimelapsePrompt(false)
    // Reuse the LiveKit local camera track only when it is already HD. The
    // room's low-res publication must not restrict the timelapse; otherwise
    // TimelapseCapture requests a separate native-resolution video track.
    let existingTrack: MediaStreamTrack | null = null
    if (lkRoomRef.current?.localParticipant) {
      const pub = lkRoomRef.current.localParticipant.getTrackPublication(Track.Source.Camera)
      if (pub?.track instanceof LocalVideoTrack) {
        try { existingTrack = (pub.track as any).mediaStreamTrack ?? null } catch {}
      }
    }
    const capture = new TimelapseCapture({
      startedAt: roomEnteredAtRefTimelapse.current || Date.now(),
      existingCameraTrack: existingTrack,
      onError: (reason) => {
        toast.error(reason)
        setTimelapseRecording(false)
        setTimelapseUploading(false)
      },
      onFinalized: async (result) => {
        // Upload the finalized blob to the server (which forwards it to
        // Supabase Storage). This runs in the background after room exit.
        await uploadTimelapse(result.blob, result.thumbnail, result.width, result.height)
      },
    })
    timelapseCaptureRef.current = capture
    const ok = await capture.start()
    if (ok) setTimelapseRecording(true)
  }, [uploadTimelapse])

  // ── Timelapse: finalize + upload (called on room exit / unmount) ──
  const finalizeTimelapseAndUpload = useCallback(async () => {
    const capture = timelapseCaptureRef.current
    if (!capture) return
    // stop() triggers onFinalized → uploadTimelapse. We clear the ref so it
    // doesn't get destroyed twice.
    timelapseCaptureRef.current = null
    setTimelapseRecording(false)
    setTimelapseUploading(true)
    try { await capture.stop() } catch (e: any) {
      setTimelapseUploading(false)
      toast.error(e?.message || "Could not encode timelapse")
    }
  }, [])

  // ── Timelapse: cancel prompt (Not Now) ──
  const dismissTimelapsePrompt = useCallback(() => {
    setShowTimelapsePrompt(false)
  }, [])

  // ── Timelapse: cleanup on unmount (safety net) ──
  useEffect(() => {
    return () => {
      if (timelapseCaptureRef.current) {
        try { timelapseCaptureRef.current.destroy() } catch {}
        timelapseCaptureRef.current = null
      }
    }
  }, [])

  // ── Leave room ──
  const leave = useCallback(async (rejoin = false) => {
    if (cleanupStartedRef.current) return
    cleanupStartedRef.current = true
    const attempt = connectionAttemptRef.current
    const sessionId = sessionIdRef.current
    clearInterval(heartbeatRef.current)
    clearInterval(qualityReassertRef.current)
    setFreeTimeEndsAt(null)
    setAdmitted(false)
    setShowTimelapsePrompt(false)
    setShowWarning(false)
    setShowQualityUpsell(false)
    setShowSettings(false)
    setShowAmbient(false)
    void finalizeTimelapseAndUpload()
    void lkRoomRef.current?.disconnect()
    lkRoomRef.current = null
    if (!rejoin && userId && sessionId) {
      recordRoomExit(userId, { roomId: id, sessionId })
      sessionIdRef.current = null
      void qc.fetchQuery(roomExitQuery(userId, id, sessionId)).then(() => {
        void qc.invalidateQueries({ queryKey: ["rooms"] })
        void qc.invalidateQueries({ queryKey: ["room-usage"] })
      }, () => { /* The exit screen owns error feedback and retry. */ })
      navigate(`/session-summary/${encodeURIComponent(sessionId)}?leavingRoom=${encodeURIComponent(id)}`, { replace: true })
      return
    }
    try {
      if (sessionId) {
        setFinalizing(true)
        await leaveLiveRoom(id, sessionId, AbortSignal.timeout(45_000))
        if (sessionIdRef.current === sessionId) sessionIdRef.current = null
      }
    } catch {
      if (connectionAttemptRef.current === attempt) {
        cleanupStartedRef.current = false
        setFinalizing(false)
        setError({ code: "SAVE_FAILED", message: "We couldn’t confirm your session was saved. Retry to finish leaving the room." })
      }
      return
    }
    void qc.invalidateQueries({ queryKey: ["rooms"] })
    void qc.invalidateQueries({ queryKey: ["room-usage"] })
    if (connectionAttemptRef.current !== attempt) return
    setFinalizing(false)
    if (rejoin) {
      setPomoState("ready")
      setEndsAt(null)
      setPausedRemaining(null)
      setCompletedRounds(0)
      roomEnteredAtRef.current = null
      qualityUpsellShownRef.current = false
      timelapsePromptShownRef.current = false
      setError(null)
      setRetry((value) => value + 1)
    } else {
      navigate("/rooms")
    }
  }, [id, userId, navigate, qc, finalizeTimelapseAndUpload])

  const canEndRoom = room?.owner?.id === me?.id || me?.role === "admin" || me?.role === "moderator"
  const endRoom = useCallback(() => {
    // The server remains the authority for owner/moderator authorization.
    void api.del(`/rooms/${id}`).catch((e: any) => toast.error(e?.message || "Failed to end room"))
    leave()
  }, [id, leave])

  // ── Camera toggle ──
  const toggleCam = async () => {
    if (cameraToggleRef.current) return
    const lkRoom = lkRoomRef.current
    if (!lkRoom || lkRoom.state !== ConnectionState.Connected) {
      toast.error("Room is reconnecting. Please try video again in a moment.")
      return
    }
    const nextEnabled = !camOn
    const toggle = (async () => {
      try {
        await lkRoom.localParticipant.setCameraEnabled(nextEnabled)
        if (lkRoomRef.current === lkRoom && lkRoom.state === ConnectionState.Connected) {
          setCamOn(nextEnabled)
        }
      } catch (e: any) {
        if (lkRoomRef.current !== lkRoom || lkRoom.state === ConnectionState.Disconnected) return
        toast.error(e?.message || "Could not change camera state. Please try again.")
      } finally {
        cameraToggleRef.current = null
      }
    })()
    cameraToggleRef.current = toggle
  }

  // ── Timelapse toggle (on/off button in the controls bar) ──
  // When turning ON: starts the timelapse capture AND auto-turns-on the camera
  // (so the first timelapse has video to record). When turning OFF mid-session:
  // stops the capture and saves the timelapse immediately (doesn't wait for
  // room exit). The user can turn it back on later for another timelapse.
  const toggleTimelapse = useCallback(async () => {
    if (timelapseRecording) {
      // ── Turning OFF: stop + save immediately ──
      finalizeTimelapseAndUpload()
      toast.info("Saving timelapse…")
    } else {
      // ── Turning ON: start capture + auto-enable camera ──
      // If the camera is off, turn it on first so the timelapse has video.
      if (!camOn && lkRoomRef.current) {
        try {
          await lkRoomRef.current.localParticipant.setCameraEnabled(true)
          setCamOn(true)
        } catch {
          toast.error("Camera permission denied. Please allow camera access in your browser.")
          return
        }
      }
      // Reset the prompt-shown flag so startTimelapse doesn't get blocked by
      // a stale prompt state.
      setShowTimelapsePrompt(false)
      await startTimelapse()
    }
  }, [timelapseRecording, camOn, finalizeTimelapseAndUpload, startTimelapse])

  // ── Pomodoro: timestamp-based remaining calculation ──
  const remainingMs = useMemo((): number => {
    if (pomoState === "ready") return config.focusMin * 60_000
    if (pomoState === "paused") return pausedRemaining ?? 0
    if (endsAt) return Math.max(0, endsAt - now)
    return 0
  }, [pomoState, endsAt, pausedRemaining, now, config])

  const mm = String(Math.floor(remainingMs / 60000)).padStart(2, "0")
  const ss = String(Math.floor((remainingMs % 60000) / 1000)).padStart(2, "0")

  const startFocus = () => {
    setPomoState("focusing")
    setEndsAt(Date.now() + config.focusMin * 60_000)
    setPausedRemaining(null)
  }
  const pause = () => { if (endsAt) setPausedRemaining(Math.max(0, endsAt - Date.now())); setPomoState("paused"); setEndsAt(null) }
  const resume = () => { if (pausedRemaining && pausedRemaining > 0) { setEndsAt(Date.now() + pausedRemaining); setPomoState("focusing"); setPausedRemaining(null) } else startFocus() }
  const reset = () => { setPomoState("ready"); setEndsAt(null); setPausedRemaining(null); setCompletedRounds(0) }
  const skipBreak = () => { setPomoState("ready"); setEndsAt(null); setPausedRemaining(null) }

  // ── Pomodoro: auto-transition on zero ──
  useEffect(() => {
    if (pomoState !== "focusing" && pomoState !== "short_break" && pomoState !== "long_break") return
    if (remainingMs > 0) return
    if (pomoState === "focusing") {
      const newRounds = completedRounds + 1
      setCompletedRounds(newRounds)
      playChime()
      if (newRounds % config.rounds === 0) { setPomoState("long_break"); setEndsAt(Date.now() + config.longBreakMin * 60_000); toast.success("Focus complete! Long break (" + config.longBreakMin + " min)") }
      else { setPomoState("short_break"); setEndsAt(Date.now() + config.breakMin * 60_000); toast.success("Focus complete! Break (" + config.breakMin + " min)") }
    } else if (pomoState === "short_break" || pomoState === "long_break") {
      playChime()
      setPomoState("ready"); setEndsAt(null); setPausedRemaining(null)
      if (pomoState === "long_break") { setCompletedRounds(0); toast.success("Pomodoro cycle complete!") }
      else toast.success("Break over. Ready for next focus?")
    }
  }, [remainingMs, pomoState, completedRounds, config])

  const saveConfig = async (cfg: PomodoroConfig) => { setConfig(cfg); setShowSettings(false); try { await api.put("/pomodoro/settings", cfg); toast.success("Pomodoro settings saved") } catch (e: any) { toast.error(e.message) } }

  if (isError && !room && !admitted && !error && !finalizing && connectionState !== ConnectionState.Connected) return (
    <div className="space-y-4 p-10 text-center">
      <p role="alert">Could not load room details.</p>
      <button type="button" className="underline" onClick={() => void refetch()}>Retry loading room</button>
      <Link className="ml-4 text-brand-emerald" to="/rooms">Back to rooms</Link>
    </div>
  )

  const count = participants.length
  const mediaConnected = !error && !finalizing && !exhausted && connectionState === ConnectionState.Connected
  const isConnected = admitted && mediaConnected
  const status = connectionState === ConnectionState.Reconnecting || connectionState === ConnectionState.SignalReconnecting
    ? "Reconnecting…"
    : phase
  const community = room?.community

  return (
    <div className="flex flex-col h-dvh bg-background">
      {/* ── Minimal header ── */}
      <div className="flex items-center justify-between px-4 h-14 border-b bg-card/60 backdrop-blur">
        <div className="flex items-center gap-3">
          <button onClick={() => void leave()} disabled={finalizing} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
            <ChevronLeft className="size-4" /> Back
          </button>
          {/* ── Free-user countdown (top-left, server-authoritative) ── */}
          {entitlement && !entitlement.isPaid && displayedFreeSeconds !== null && (
            <span
              className={cn(
                "inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-xs font-mono tabular-nums font-semibold",
                displayedFreeSeconds <= 60
                  ? "bg-destructive/15 text-destructive"
                  : displayedFreeSeconds <= 300
                  ? "bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400"
                  : "bg-muted text-muted-foreground"
              )}
              title={`Free study time: ${fmt(displayedFreeSeconds)} · resets ${formatAccessDate(entitlement.windowResetsAt)}`}
            >
              <Clock className="size-3.5" />
              Free study time: {fmt(displayedFreeSeconds)}
            </span>
          )}
        </div>
        <div className="text-center min-w-0 flex-1 px-2">
          <h1 className="font-semibold truncate text-sm md:text-base">{room?.name ?? "Study room"}</h1>
          <p className="text-[10px] text-muted-foreground">
            {isConnected ? `${count} ${count === 1 ? "student" : "students"} studying · ` : ""}Silent focus room{room?.isDefaultRoom && !room?.isPrivate && " · Guests can watch for 10 minutes"}
          </p>
        </div>
        <div className="flex items-center justify-end gap-2 min-w-16">
          {isConnected && <ReportDialog title="Report room" target={{ reportedRoomId: id }} trigger={<button type="button" aria-label="Report room" title="Report room" className="rounded-md p-2 text-muted-foreground hover:bg-accent"><Flag className="size-4" /></button>} />}
          {isConnected && canEndRoom && (
            <button onClick={endRoom} className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs text-destructive hover:bg-destructive/10" aria-label="End room" title="End room">
              <Square className="size-3.5" /> <span className="hidden sm:inline">End room</span>
            </button>
          )}
          {isConnected && count > 0 && <span className="size-2 rounded-full bg-brand-emerald animate-pulse" />}
        </div>
      </div>

      {/* ── Participant grid (real LiveKit participants, virtualized) ── */}
      {mediaConnected && !admitted && <p role="status" className="px-4 py-2 text-center text-sm text-muted-foreground">Confirming room entry…</p>}
      <div className="flex-1 overflow-hidden p-2 md:p-3">
        {!mediaConnected ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 px-4 text-center text-sm">
            {finalizing ? (
              <p role="status" className="inline-flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Saving your session…</p>
            ) : error ? (
              <>
                <p role="alert" className="max-w-sm text-destructive">{error.message}</p>
                {error.code === "LIVE_ROOM_ALREADY_ACTIVE" && <p className="max-w-sm text-muted-foreground">End the session in the other tab or device, then retry. If it disconnected, retry after its heartbeat expires.</p>}
                <div className="flex flex-wrap justify-center gap-3">
                  {error.code === "NOT_MEMBER" && community ? (
                    <Link to={`/communities/${community.slug}?room=${encodeURIComponent(id)}`} className="rounded-lg bg-primary px-4 py-2 text-primary-foreground">Join {community.name}</Link>
                  ) : error.code === "SAVE_FAILED" ? (
                    <button onClick={() => void leave()} className="rounded-lg bg-primary px-4 py-2 text-primary-foreground">Retry saving session</button>
                  ) : (
                    <button onClick={() => void leave(true)} className="rounded-lg bg-primary px-4 py-2 text-primary-foreground">Retry connection</button>
                  )}
                  {error.code !== "SAVE_FAILED" && <button onClick={() => void leave()} className="rounded-lg border px-4 py-2">Back to rooms</button>}
                </div>
              </>
            ) : !exhausted && <p role="status" className="text-muted-foreground">{status}</p>}
          </div>
        ) : count === 0 ? (
          <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
            You're the first one here. Start studying!
          </div>
        ) : pinnedId && participants.some((p) => p.identity === pinnedId) ? (
          /* ── Pinned layout: featured tile fills the stage, others are a thumbnail strip ── */
          <PinnedLayout
            participants={participants}
            pinnedId={pinnedId}
            myId={me?.id}
            onUnpin={() => setPinnedId(null)}
            onPin={(pid) => setPinnedId(pid)}
          />
        ) : (
          /* ── Default responsive grid (virtualized for large rooms) ──
              For up to 8 participants, render a responsive two-row grid
              (simple, and IntersectionObserver handles off-screen pausing).
              For larger rooms, render only the visible window + overscan so
              we never create 1000+ <video> DOM elements. The participant count
              in the header still reflects the REAL LiveKit count. */
          <VirtualizedParticipantGrid
            participants={participants}
            myId={me?.id}
            onPin={(pid) => setPinnedId(pid)}
            onUnpin={() => setPinnedId(null)}
            onVisibleCountChange={setVisibleCount}
            policy={entitlement?.videoQuality}
          />
        )}
      </div>

      {/* ── Pomodoro + controls bar ── */}
      {isConnected && <div className="border-t bg-card/80 backdrop-blur">
        <div className="flex items-center justify-center gap-4 py-2 px-4">
          <div className="text-center">
            <div className={cn("text-[10px] font-bold tracking-widest uppercase",
              pomoState === "focusing" && "text-brand-emerald", pomoState === "paused" && "text-amber-500",
              (pomoState === "short_break" || pomoState === "long_break") && "text-sky-500", pomoState === "ready" && "text-muted-foreground")}>
              {pomoState === "ready" ? "Ready" : pomoState === "focusing" ? "Focus" : pomoState === "paused" ? "Paused" : pomoState === "short_break" ? "Short Break" : pomoState === "long_break" ? "Long Break" : "Done"}
            </div>
            <div className="text-3xl md:text-4xl font-bold tabular-nums font-mono">{mm}:{ss}</div>
            <div className="text-[10px] text-muted-foreground">{config.focusMin}m focus · {config.breakMin}m break{completedRounds > 0 ? " · Round " + completedRounds : ""}</div>
          </div>
        </div>
        <div className="flex items-center justify-center gap-2 pb-1">
          {pomoState === "ready" && <button onClick={startFocus} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-brand-emerald text-white text-sm font-medium hover:opacity-90"><Play className="size-4" /> Start Focus</button>}
          {pomoState === "focusing" && <button onClick={pause} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-amber-500 text-white text-sm font-medium hover:opacity-90"><Pause className="size-4" /> Pause</button>}
          {pomoState === "paused" && <button onClick={resume} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-brand-emerald text-white text-sm font-medium hover:opacity-90"><Play className="size-4" /> Resume</button>}
          {(pomoState === "short_break" || pomoState === "long_break") && <button onClick={skipBreak} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-muted text-muted-foreground text-sm font-medium hover:bg-accent"><SkipForward className="size-4" /> Skip Break</button>}
          {pomoState !== "ready" && <button onClick={reset} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-muted-foreground text-sm hover:bg-accent" title="Reset timer" aria-label="Reset timer"><RotateCcw className="size-4" /></button>}
          <button ref={settingsButtonRef} onClick={() => setShowSettings(true)} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-muted-foreground text-sm hover:bg-accent" title="Customize Pomodoro" aria-label="Customize Pomodoro"><Settings2 className="size-4" /></button>
        </div>
        <div className="flex items-center justify-center gap-3 py-2 border-t" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
          <ControlBtn active={camOn} onClick={toggleCam} on={<Video className="size-5" />} off={<VideoOff className="size-5" />} label={camOn ? "Stop video" : "Camera"} />
          <ControlBtn active={timelapseRecording} onClick={toggleTimelapse} on={<Film className="size-5" />} off={<Film className="size-5" />} label={timelapseRecording ? "Stop timelapse" : "Timelapse"} />
          <ControlBtn active={showAmbient} onClick={() => setShowAmbient(!showAmbient)} on={<Headphones className="size-5" />} off={<Headphones className="size-5" />} label="Sounds" />
          <button onClick={() => void leave()} disabled={finalizing} className="inline-flex items-center justify-center size-11 rounded-full bg-destructive text-white hover:bg-destructive/90 transition-colors disabled:cursor-wait disabled:opacity-60" title="End Session" aria-label="End Session"><PhoneOff className="size-5" /></button>
        </div>
      </div>}

      {/* ── Ambient sounds popover ── */}
      {isConnected && <div hidden={!showAmbient} className="absolute bottom-24 right-3 w-80 max-w-[92vw] z-30"><AmbientSounds compact /></div>}
      {/* ── Pomodoro settings dialog ── */}
      {isConnected && showSettings && <PomodoroSettings config={config} onSave={saveConfig} onClose={() => setShowSettings(false)} onRestoreFocus={() => settingsButtonRef.current?.focus()} />}

      {/* ── 5-minute free-allowance warning (shown ONCE per window) ── */}
      {isConnected && showWarning && !entitlement?.isPaid && (
        <FreeWarningModal
          remaining={displayedFreeSeconds ?? 0}
          resetsAt={entitlement?.windowResetsAt}
          onClose={() => setShowWarning(false)}
          onUpgrade={() => { setShowWarning(false); navigate("/pricing") }}
        />
      )}

      {/* ── Study Timelapse opt-in prompt (shown ONCE on join, if supported) ── */}
      {isConnected && showTimelapsePrompt && (
        <TimelapsePromptModal onEnable={startTimelapse} onDismiss={dismissTimelapsePrompt} />
      )}

      {/* ── Timelapse recording indicator (top-center, transparency) ── */}
      {timelapseRecording && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-30 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-600/90 text-white text-xs font-medium backdrop-blur shadow-lg pointer-events-none">
          <span className="size-2 rounded-full bg-white animate-pulse" />
          Timelapse recording
        </div>
      )}
      {/* ── Timelapse uploading indicator (after room exit) ── */}
      {timelapseUploading && (
        <div className="fixed bottom-20 left-1/2 -translate-x-1/2 z-40 inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-card border shadow-lg text-sm">
          <Loader2 className="size-4 animate-spin text-brand-emerald" />
          Saving timelapse…
        </div>
      )}

      {/* ── 5-minute video-quality upsell (free users, shown ONCE per room session) ── */}
      {/* DISTINCT from the 5-min-remaining warning above. Non-blocking; does NOT
          add minutes, reset the allowance, or interrupt the room. */}
      {isConnected && showQualityUpsell && !entitlement?.isPaid && !exhausted && !showWarning && (
        <QualityUpsellModal
          onClose={() => setShowQualityUpsell(false)}
          onUpgrade={() => { setShowQualityUpsell(false); navigate("/pricing") }}
        />
      )}

      {/* ── Dev diagnostics overlay (dev only, no secrets) ── */}
      {process.env.NODE_ENV !== "production" && entitlement && (
        <DevDiagnostics
          connectionState={connectionState}
          participantCount={count}
          subscribedTrackCount={subscribedTrackCount}
          visibleCount={visibleCount}
          tier={entitlement.videoQuality.tier}
          remoteMax={entitlement.videoQuality.remoteGridMaxQuality}
          localPreset={`${entitlement.videoQuality.captureWidthPx}x${entitlement.videoQuality.captureHeightPx}@${entitlement.videoQuality.maxFramerate}`}
        />
      )}

      {/* ── Exhausted free-allowance purchase overlay (server-enforced) ── */}
      {exhausted && !entitlement?.isPaid && (
        <ExhaustedOverlay
          resetsAt={entitlement?.windowResetsAt}
          onPlan={() => navigate("/pricing")}
          onSolo={() => navigate("/study")}
        />
      )}
    </div>
  )
}

// ── Real LiveKit participant tile ──
// Renders a real LiveKit camera track. Handles both local (LocalVideoTrack)
// and remote (RemoteVideoTrack) participants. Listens to participant track
// events so the tile updates when the user toggles their camera on/off.
// Pin/unpin controls appear on hover; pinning promotes the tile to full stage.
export function ParticipantTile({
  participant,
  isMe,
  isPinned = false,
  onPin,
  onUnpin,
  fill = false,
}: {
  participant: Participant
  isMe?: boolean
  isPinned?: boolean
  onPin?: (id: string) => void
  onUnpin?: () => void
  fill?: boolean // when true (pinned stage / thumbnails), show a larger avatar placeholder
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [hasVideo, setHasVideo] = useState(false)

  useEffect(() => {
    const el = videoRef.current
    if (!el) return

    let attachedTrack: any = null

    // Re-evaluate the camera publication and attach/detach the track.
    const syncTrack = () => {
      const pub = participant.getTrackPublication(Track.Source.Camera)
      const track = pub?.track ?? null
      if (track === attachedTrack) return // no change
      // detach previous
      if (attachedTrack) {
        try { attachedTrack.detach(el) } catch {}
        attachedTrack = null
      }
      // attach new
      if (track) {
        try {
          track.attach(el)
          attachedTrack = track
          setHasVideo(true)
        } catch {
          setHasVideo(false)
        }
      } else {
        setHasVideo(false)
      }
    }

    // Initial sync (camera may already be on)
    syncTrack()

    // Re-sync on track lifecycle events (covers both local and remote)
    const events = [
      ParticipantEvent.TrackPublished,
      ParticipantEvent.TrackUnpublished,
      ParticipantEvent.TrackSubscribed,
      ParticipantEvent.TrackUnsubscribed,
      ParticipantEvent.LocalTrackPublished,
      ParticipantEvent.LocalTrackUnpublished,
    ]
    const handler = () => syncTrack()
    for (const ev of events) participant.on(ev as any, handler)

    // Also poll briefly as a safety net for track readiness races
    const poll = setInterval(syncTrack, 2000)

    return () => {
      clearInterval(poll)
      for (const ev of events) participant.off(ev as any, handler)
      if (attachedTrack) {
        try { attachedTrack.detach(el) } catch {}
        attachedTrack = null
      }
    }
  }, [participant])

  const name = publicDisplayName(participant.name)
  const initials = name.split(" ").map((n) => n[0]).slice(0, 2).join("").toUpperCase()
  const canPin = !!onPin && !!onUnpin

  return (
    <div
      className={cn(
        "group relative rounded-xl overflow-hidden border bg-gradient-to-br from-emerald-950/30 to-emerald-800/10 flex items-center justify-center min-h-0 w-full h-full",
        isPinned && "ring-2 ring-brand-emerald"
      )}
    >
      {/* Always render the <video> element so ref is available for track attach.
          Hidden via opacity when no video, so the placeholder shows underneath. */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted={isMe /* avoid echo for local preview; remote has no audio anyway */}
        className={cn("w-full h-full object-cover transition-opacity", hasVideo ? "opacity-100" : "opacity-0 absolute inset-0")}
      />
      {!hasVideo && (
        <div className="absolute inset-0 flex flex-col items-center gap-2 justify-center">
          <Avatar name={name} size={fill ? 96 : 64} />
          <span className="text-xs text-muted-foreground">Camera off</span>
        </div>
      )}
      {/* Name label (bottom-left) */}
      <div className="absolute bottom-1.5 left-1.5 right-1.5 flex items-center justify-between pointer-events-none">
        <span className="text-xs font-medium text-white bg-black/40 backdrop-blur px-1.5 py-0.5 rounded truncate max-w-full">
          {name}{isMe && " (you)"}
        </span>
      </div>
      {/* Pin / Unpin button (top-right, visible on hover) */}
      {canPin && (
        <button
          onClick={() => (isPinned ? onUnpin!() : onPin!(participant.identity))}
          className={cn(
            "absolute top-1.5 right-1.5 inline-flex items-center justify-center size-8 rounded-lg bg-black/40 backdrop-blur text-white opacity-0 group-hover:opacity-100 transition-opacity hover:bg-black/60",
            isPinned && "opacity-100 bg-brand-emerald/80"
          )}
          title={isPinned ? "Unpin" : "Pin to full screen"}
          aria-label={isPinned ? "Unpin participant" : "Pin participant to full screen"}
        >
          {isPinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}
        </button>
      )}
    </div>
  )
}

// ── Pinned layout (horizontal): pinned video big on the LEFT, self + others on the RIGHT ──
// The pinned participant fills the left side (large rectangle, full height).
// The right side is a vertical strip: the local user's self-view tile at the
// top, then the other (non-pinned, non-self) participants below in a scrollable
// vertical list. This matches the user's requested layout: pinned big-left,
// self + others on the right.
function PinnedLayout({
  participants,
  pinnedId,
  myId,
  onUnpin,
  onPin,
}: {
  participants: Participant[]
  pinnedId: string
  myId?: string
  onUnpin: () => void
  onPin: (id: string) => void
}) {
  const pinned = participants.find((p) => p.identity === pinnedId) ?? participants[0]
  const self = myId ? participants.find((p) => p.identity === myId) ?? null : null
  // Others = everyone except the pinned participant. Self is rendered at the
  // top of the right strip (if self exists and isn't the pinned one).
  const others = participants.filter((p) => p.identity !== pinned.identity)
  const showSelfInStrip = self && self.identity !== pinned.identity

  return (
    <div className="flex h-full w-full gap-2">
      {/* ── Left: big pinned video (takes most of the width, full height) ── */}
      <div className="flex-1 min-w-0 min-h-0 relative">
        <ParticipantTile
          participant={pinned}
          isMe={pinned.identity === myId}
          isPinned
          onPin={onPin}
          onUnpin={onUnpin}
          fill
        />
      </div>
      {/* ── Right: vertical strip — self video at top, other participants below ── */}
      {others.length > 0 && (
        <div className="flex-shrink-0 w-[120px] sm:w-[150px] md:w-[200px] lg:w-[240px] flex flex-col gap-2 h-full overflow-hidden">
          {/* Self video at the top of the right strip (only if self isn't pinned) */}
          {showSelfInStrip && self && (
            <div className="flex-shrink-0 aspect-video w-full">
              <ParticipantTile
                participant={self}
                isMe
                isPinned={false}
                onPin={onPin}
                onUnpin={onUnpin}
                fill
              />
            </div>
          )}
          {/* Other participants (excluding pinned + self) in a vertical scroll list */}
          <div className="flex-1 min-h-0 overflow-y-auto scroll-thin flex flex-col gap-2">
            {others
              .filter((p) => !showSelfInStrip || p.identity !== myId)
              .map((p) => (
                <div key={p.identity} className="flex-shrink-0 aspect-video w-full">
                  <ParticipantTile
                    participant={p}
                    isMe={p.identity === myId}
                    isPinned={false}
                    onPin={onPin}
                    onUnpin={onUnpin}
                    fill
                  />
                </div>
              ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ── Virtualized participant grid ──
// For rooms up to VIRTUALIZATION_THRESHOLD participants, render every tile in
// a CSS grid. IntersectionObserver (via VisibleTile) pauses off-screen remote
// tracks so LiveKit Adaptive Stream + our explicit pause keep bandwidth low.
//
// For larger rooms, render ONLY the visible window of tiles (with a small
// overscan) inside a scroll container. The participant count in the header
// still reflects the REAL LiveKit count; only the rendered <video> elements
// are windowed. This prevents 1000+ <video> DOM elements from crashing the
// browser. Remote tracks for off-screen tiles are explicitly paused via
// pauseRemoteTrack so LiveKit stops forwarding their media.
const VIRTUALIZATION_THRESHOLD = 8 // first 8 tiles stay in the main two-row grid
const OVERSCAN = 2 // keep nearby rows ready for instant scroll-in playback

function VirtualizedParticipantGrid({
  participants,
  myId,
  onPin,
  onUnpin,
  onVisibleCountChange,
  policy,
}: {
  participants: Participant[]
  myId?: string
  onPin: (id: string) => void
  onUnpin: () => void
  onVisibleCountChange: (n: number) => void
  policy?: ClientVideoPolicy
}) {
  const count = participants.length
  const containerRef = useRef<HTMLDivElement>(null)

  // ── Large-room windowing state (always declared; only used when count > threshold) ──
  const cols = useMemo(() => columnsForCount(count), [count])
  const rows = Math.ceil(count / cols)
  const [visibleRange, setVisibleRange] = useState<{ start: number; end: number }>({ start: 0, end: Math.min(rows, OVERSCAN * 2 + 1) })

  // Scroll handler for large-room windowing. Only attaches the listener when
  // count > threshold (the effect is a no-op otherwise — containerRef is null
  // because the small-room branch doesn't use it).
  useEffect(() => {
    if (count <= VIRTUALIZATION_THRESHOLD) return
    const el = containerRef.current
    if (!el) return
    const onScroll = () => {
      const rowHeight = Math.max(1, el.scrollHeight / Math.max(1, rows))
      const firstVisible = Math.max(0, Math.floor(el.scrollTop / Math.max(1, rowHeight)) - OVERSCAN)
      const lastVisible = Math.min(rows, firstVisible + Math.ceil(el.clientHeight / Math.max(1, rowHeight)) + OVERSCAN * 2)
      setVisibleRange((prev) => (prev.start === firstVisible && prev.end === lastVisible ? prev : { start: firstVisible, end: lastVisible }))
    }
    onScroll()
    el.addEventListener("scroll", onScroll, { passive: true })
    return () => el.removeEventListener("scroll", onScroll)
  }, [rows, count])

  // Count visible tiles for diagnostics. For small rooms, all tiles are visible.
  useEffect(() => {
    if (count <= VIRTUALIZATION_THRESHOLD) {
      onVisibleCountChange(count)
      return
    }
    const visibleTiles = (visibleRange.end - visibleRange.start) * cols
    onVisibleCountChange(Math.min(visibleTiles, count))
  }, [visibleRange, cols, count, onVisibleCountChange])

  // Windowing removes off-screen tiles from the DOM, but a track that was
  // already subscribed may otherwise keep consuming bandwidth. Explicitly
  // pause every remote tile outside the current viewport window and resume it
  // as soon as its row enters the overscanned range.
  useEffect(() => {
    if (count <= VIRTUALIZATION_THRESHOLD) return
    for (const [index, participant] of participants.entries()) {
      if (participant.identity === myId) continue
      const publication = participant.getTrackPublication(Track.Source.Camera) as RemoteTrackPublication | undefined
      if (!publication) continue
      const row = Math.floor(index / cols)
      const inWindow = row >= visibleRange.start && row < visibleRange.end
      if (inWindow) resumeRemoteTrack(publication, policy ?? VIDEO_QUALITY_FALLBACK)
      else pauseRemoteTrack(publication)
    }
  }, [participants, myId, cols, visibleRange, count, policy])

  // ── Per-tile visibility callback (shared by both branches) ──
  const handleTileVisible = useCallback((p: Participant, visible: boolean) => {
    const pub = p.getTrackPublication(Track.Source.Camera) as RemoteTrackPublication | undefined
    if (!pub || p.identity === myId) return
    if (visible) resumeRemoteTrack(pub, policy ?? VIDEO_QUALITY_FALLBACK)
    else pauseRemoteTrack(pub)
  }, [policy, myId])

  // ── Up to 8 participants: keep the full two-row stage visible. ──
  // IntersectionObserver (via VisibleTile) pauses off-screen remote tracks so
  // LiveKit Adaptive Stream + our explicit pause keep bandwidth low.
  if (count <= VIRTUALIZATION_THRESHOLD) {
    return (
    <div className="h-full w-full overflow-hidden">
        <div className={cn("grid h-full w-full mx-auto gap-2 md:gap-3 auto-rows-fr", responsiveGridClass(count))}>
          {participants.map((p) => (
            <VisibleTile
              key={p.identity}
              participant={p}
              isMe={p.identity === myId}
              onPin={onPin}
              onUnpin={onUnpin}
              onVisibleChange={(visible) => handleTileVisible(p, visible)}
            />
          ))}
        </div>
      </div>
    )
  }

  // ── Large rooms: render only the visible window + overscan. ──
  // Off-screen rows are spacer divs (no <video> elements). The participant
  // count in the header still reflects the REAL LiveKit count; only the
  // rendered <video> elements are windowed.
  return (
    <div ref={containerRef} data-participant-scroll className="h-full w-full overflow-y-auto scroll-thin">
      <div className={cn("grid w-full mx-auto gap-2 md:gap-3", responsiveGridClass(count))} style={{ gridAutoRows: "minmax(180px, calc((100vh - 220px) / 2))" }}>
        {Array.from({ length: rows }).map((_, rowIdx) => {
          const startTile = rowIdx * cols
          const endTile = Math.min(count, startTile + cols)
          if (rowIdx < visibleRange.start || rowIdx >= visibleRange.end) {
            return Array.from({ length: cols }).map((_, c) => (
              <div key={`spacer-${rowIdx}-${c}`} className="rounded-xl border bg-card/30" />
            ))
          }
          return Array.from({ length: cols }).map((_, c) => {
            const idx = startTile + c
            if (idx >= endTile) return <div key={`empty-${rowIdx}-${c}`} />
            const p = participants[idx]
            return (
              <VisibleTile
                key={p.identity}
                participant={p}
                isMe={p.identity === myId}
                onPin={onPin}
                onUnpin={onUnpin}
                onVisibleChange={(visible) => handleTileVisible(p, visible)}
              />
            )
          })
        })}
      </div>
    </div>
  )
}

// Fallback policy used when the server policy isn't loaded yet (e.g. during
// the brief window between connect and the first token response). Defaults to
// the free (most conservative) cap.
const VIDEO_QUALITY_FALLBACK: ClientVideoPolicy = {
  tier: "free",
  remoteGridMaxQuality: "LOW",
  remoteGridMaxHeightPx: 240,
  captureWidthPx: 426,
  captureHeightPx: 240,
  maxBitrateBps: 250_000,
  maxFramerate: 15,
  remoteGridMaxWidthPx: 426,
}

// ── VisibleTile: wraps ParticipantTile with an IntersectionObserver. ──
// Reports visibility changes to the parent so the parent can pause/resume the
// remote LiveKit track. This COMPLEMENTS (does not replace) LiveKit Adaptive
// Stream — Adaptive Stream pauses delivery when the <video> element is not
// visible (display:none / detached); this observer also handles "in the DOM
// but scrolled out of the viewport" which Adaptive Stream may not catch.
function VisibleTile({
  participant,
  isMe,
  isPinned = false,
  onPin,
  onUnpin,
  onVisibleChange,
}: {
  participant: Participant
  isMe?: boolean
  isPinned?: boolean
  onPin?: (id: string) => void
  onUnpin?: () => void
  onVisibleChange?: (visible: boolean) => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === "undefined") {
      // SSR / no IntersectionObserver: assume visible.
      onVisibleChange?.(true)
      return
    }
    let stable = true
    const scrollRoot = el.closest("[data-participant-scroll]")
    const io = new IntersectionObserver(
      (entries) => {
        if (!stable) return
        for (const e of entries) {
          // Use a small threshold so tiny viewport scrolls don't flap.
          onVisibleChange?.(e.isIntersecting && e.intersectionRatio > 0.05)
        }
      },
      { root: scrollRoot, threshold: [0, 0.05, 0.5, 1] }
    )
    io.observe(el)
    return () => { stable = false; io.disconnect() }
  }, [onVisibleChange])
  return (
    <div ref={ref} className="min-h-0 w-full h-full">
      <ParticipantTile
        participant={participant}
        isMe={isMe}
        isPinned={isPinned}
        onPin={onPin}
        onUnpin={onUnpin}
      />
    </div>
  )
}

// ── Columns for a participant count (mirrors responsiveGridClass for large counts) ──
function columnsForCount(n: number): number {
  if (n <= 1) return 1
  if (n === 2) return 2
  if (n <= 4) return 2
  return 4
}

// ── 5-minute video-quality upsell modal (free users only) ──
// Shown ONCE per room session, 5 minutes AFTER room entry. Non-blocking — does
// NOT add minutes, reset the allowance, or interrupt the room. The user can
// close it and continue studying. Paid users never see it.
function QualityUpsellModal({ onClose, onUpgrade }: {
  onClose: () => void
  onUpgrade: () => void
}) {
  return (
    <div className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4 pointer-events-auto" onClick={onClose}>
      <div className="bg-card rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div className="size-12 rounded-xl bg-brand-emerald/10 flex items-center justify-center">
            <Sparkles className="size-6 text-brand-emerald" />
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <h3 className="text-lg font-bold">Enjoy better video quality with Premium</h3>
        <p className="text-sm text-muted-foreground">Upgrade for a better study-room experience.</p>
        <div className="rounded-lg bg-muted px-3 py-2 text-center">
          <span className="text-2xl font-bold text-brand-emerald">₹14</span>
          <span className="text-xs text-muted-foreground"> / day</span>
        </div>
        <div className="flex flex-col gap-2">
          <button onClick={onUpgrade} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-brand-emerald text-white text-sm font-medium hover:opacity-90">
            <Zap className="size-4" /> Get Daily Pass
          </button>
          <button onClick={onUpgrade} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border text-sm font-medium hover:bg-accent">
            View Other Plans
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Dev diagnostics overlay (dev only, no secrets) ──
// Small fixed-position overlay showing participant count, subscribed tracks,
// visible count, connection state, and the active video-quality tier. Helps
// verify that virtualization + off-screen pausing are working. Never logs
// tokens, secrets, or user data.
function DevDiagnostics({
  connectionState,
  participantCount,
  subscribedTrackCount,
  visibleCount,
  tier,
  remoteMax,
  localPreset,
}: {
  connectionState: ConnectionState
  participantCount: number
  subscribedTrackCount: number
  visibleCount: number
  tier: "free" | "paid"
  remoteMax: "LOW" | "MEDIUM" | "HIGH"
  localPreset: string
}) {
  const [open, setOpen] = useState(false)
  return (
    <div className="fixed bottom-20 left-3 z-30 text-[10px] font-mono">
      <button
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-black/60 text-white backdrop-blur hover:bg-black/80"
        title="Toggle dev diagnostics"
      >
        <Activity className="size-3" /> {open ? "Hide" : "Stats"}
      </button>
      {open && (
        <div className="mt-1 px-2 py-1.5 rounded-md bg-black/70 text-white backdrop-blur space-y-0.5">
          <div>conn: <span className={cn(connectionState === ConnectionState.Connected ? "text-emerald-400" : "text-amber-400")}>{connectionState}</span></div>
          <div>participants: <span className="text-emerald-400">{participantCount}</span></div>
          <div>subscribed video: <span className="text-emerald-400">{subscribedTrackCount}</span></div>
          <div>visible tiles: <span className="text-emerald-400">{visibleCount}</span></div>
          <div>tier: <span className="text-emerald-400">{tier}</span> · remote≤{remoteMax} · local={localPreset}</div>
        </div>
      )}
    </div>
  )
}

// ── Control button ──
function ControlBtn({ active, onClick, on, off, label }: { active: boolean; onClick: () => void; on: React.ReactNode; off: React.ReactNode; label: string }) {
  return (
    <button onClick={onClick} className="inline-flex flex-col items-center gap-1" title={label}>
      <span className={cn("inline-flex items-center justify-center size-11 rounded-full transition-colors", active ? "bg-brand-emerald text-white" : "bg-muted text-muted-foreground hover:bg-accent")}>
        {active ? on : off}
      </span>
      <span className="text-[10px] text-muted-foreground">{label}</span>
    </button>
  )
}

// ── Responsive grid class (Google Meet / Zoom style) ──
// Tiles shrink as participant count grows, but never become unusably small.
// Each tile keeps an aspect-video shape so faces stay visible.
// Breakpoints: mobile (sm/md) uses fewer columns; desktop (lg+) uses more.
// The grid fills the full stage height so tiles auto-shrink to fit.
function responsiveGridClass(n: number): string {
  // 1 participant: single tile, centered, capped to a sensible max width.
  if (n <= 1) return "grid-cols-1 max-w-3xl mx-auto"
  // 2 participants: side-by-side on all sizes.
  if (n === 2) return "grid-cols-1 sm:grid-cols-2 max-w-5xl mx-auto"
  // 3–4 participants: 2 per row on mobile, up to 2 on desktop.
  if (n <= 4) return "grid-cols-2 max-w-5xl mx-auto"
  // 5–8 participants: exactly two rows on laptop/desktop.
  if (n <= 8) return "grid-cols-2 sm:grid-cols-4 max-w-7xl mx-auto"
  // Larger rooms use a fixed four-column scrollable grid. Keeping the
  // JavaScript column count aligned with CSS makes windowing reliable.
  return "grid-cols-4 max-w-7xl mx-auto"
}

// ── Pomodoro settings dialog ──
function PomodoroSettings({ config, onSave, onClose, onRestoreFocus }: { config: PomodoroConfig; onSave: (c: PomodoroConfig) => void; onClose: () => void; onRestoreFocus: () => void }) {
  const [focusMin, setFocusMin] = useState(String(config.focusMin))
  const [breakMin, setBreakMin] = useState(String(config.breakMin))
  const [longBreakMin, setLongBreakMin] = useState(String(config.longBreakMin))
  const [rounds, setRounds] = useState(String(config.rounds))
  const [error, setError] = useState("")

  const applyPreset = (preset: PomodoroConfig) => { setFocusMin(String(preset.focusMin)); setBreakMin(String(preset.breakMin)); setLongBreakMin(String(preset.longBreakMin)); setRounds(String(preset.rounds)); setError("") }
  const save = () => {
    const f = parseInt(focusMin, 10), b = parseInt(breakMin, 10), lb = parseInt(longBreakMin, 10), r = parseInt(rounds, 10)
    if (isNaN(f) || f < 1 || f > 180) return setError("Focus must be 1-180 min")
    if (isNaN(b) || b < 1 || b > 60) return setError("Short break must be 1-60 min")
    if (isNaN(lb) || lb < 1 || lb > 60) return setError("Long break must be 1-60 min")
    if (isNaN(r) || r < 1 || r > 12) return setError("Rounds must be 1-12")
    onSave({ focusMin: f, breakMin: b, longBreakMin: lb, rounds: r })
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open) onClose() }}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-md" onCloseAutoFocus={(event) => { event.preventDefault(); onRestoreFocus() }}>
        <DialogTitle className="flex items-center gap-2"><Settings2 className="size-5 text-brand-emerald" /> Pomodoro settings</DialogTitle>
        <DialogDescription>Pause and reset control your personal timer. Room attendance and free room time continue until you leave.</DialogDescription>
        <div><div className="text-xs text-muted-foreground mb-1.5">Presets</div><div className="flex flex-wrap gap-1.5">{PRESETS.map((p) => <button key={p.label} onClick={() => applyPreset(p.config)} className="text-xs px-2.5 py-1.5 rounded-lg border hover:bg-accent transition-colors">{p.label}</button>)}</div></div>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1"><label htmlFor="room-focusMin" className="text-xs text-muted-foreground">Focus (min)</label><input id="room-focusMin" type="number" value={focusMin} onChange={(e) => setFocusMin(e.target.value)} min={1} max={180} className="w-full h-9 rounded-md border bg-background px-3 text-sm" /></div>
          <div className="space-y-1"><label htmlFor="room-breakMin" className="text-xs text-muted-foreground">Short Break (min)</label><input id="room-breakMin" type="number" value={breakMin} onChange={(e) => setBreakMin(e.target.value)} min={1} max={60} className="w-full h-9 rounded-md border bg-background px-3 text-sm" /></div>
          <div className="space-y-1"><label htmlFor="room-longBreakMin" className="text-xs text-muted-foreground">Long Break (min)</label><input id="room-longBreakMin" type="number" value={longBreakMin} onChange={(e) => setLongBreakMin(e.target.value)} min={1} max={60} className="w-full h-9 rounded-md border bg-background px-3 text-sm" /></div>
          <div className="space-y-1"><label htmlFor="room-rounds" className="text-xs text-muted-foreground">Long break after</label><input id="room-rounds" type="number" value={rounds} onChange={(e) => setRounds(e.target.value)} min={1} max={12} className="w-full h-9 rounded-md border bg-background px-3 text-sm" /></div>
        </div>
        {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        <div className="flex justify-end gap-2"><button onClick={onClose} className="px-4 py-2 rounded-lg text-sm hover:bg-accent">Cancel</button><button onClick={save} className="px-4 py-2 rounded-lg bg-brand-emerald text-white text-sm font-medium hover:opacity-90">Save Settings</button></div>
      </DialogContent>
    </Dialog>
  )
}

// ── Chime ──
function playChime() { try { const ctx = new (window.AudioContext || (window as any).webkitAudioContext)(); const o = ctx.createOscillator(); const g = ctx.createGain(); o.connect(g); g.connect(ctx.destination); o.frequency.value = 660; o.type = "sine"; g.gain.setValueAtTime(0.0001, ctx.currentTime); g.gain.exponentialRampToValueAtTime(0.15, ctx.currentTime + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.8); o.start(); o.stop(ctx.currentTime + 0.8) } catch {} }

// ── 5-minute free-allowance warning modal ──
// Shown ONCE per 24h window when the countdown crosses 5:00. The server marks
// warningShown so it doesn't reappear on refresh/rejoin. Closing it doesn't
// re-trigger it (warningShownRef prevents local re-show too).
function FreeWarningModal({ remaining, resetsAt, onClose, onUpgrade }: {
  remaining: number
  resetsAt?: string
  onClose: () => void
  onUpgrade: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-card rounded-xl shadow-2xl w-full max-w-md p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div className="size-12 rounded-xl bg-amber-50 dark:bg-amber-950/30 flex items-center justify-center">
            <Clock className="size-6 text-amber-500" />
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>
        <h3 className="text-lg font-bold">5 minutes of free study time remaining today</h3>
        <p className="text-sm text-muted-foreground">
          Continue studying with a paid plan. Your free allowance resets at{" "}
            {resetsAt ? formatAccessDate(resetsAt) : "24 hours"}.
        </p>
        <div className="rounded-lg bg-muted px-3 py-2 text-center">
          <span className="font-mono tabular-nums text-2xl font-bold text-amber-600 dark:text-amber-400">{fmt(remaining)}</span>
          <span className="block text-xs text-muted-foreground mt-1">remaining in this window</span>
        </div>
        <div className="flex flex-col gap-2">
          <button onClick={onUpgrade} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-brand-emerald text-white text-sm font-medium hover:opacity-90">
            <Zap className="size-4" /> Get Focus Pass · ₹14 for 24 hours
          </button>
          <button onClick={onUpgrade} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg border text-sm font-medium hover:bg-accent">
            View Other Plans
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Study Timelapse opt-in prompt ──
// Shown ONCE on room join (if the browser supports capture). The user can
// enable (start capture + camera permission) or dismiss (no capture, no
// camera request). Dismissing does NOT re-prompt in the same session.
function TimelapsePromptModal({ onEnable, onDismiss }: {
  onEnable: () => void
  onDismiss: () => void
}) {
  return (
    <div className="fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4" onClick={onDismiss}>
      <div className="bg-card rounded-xl shadow-2xl w-full max-w-sm p-6 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="size-12 rounded-xl bg-brand-emerald/10 flex items-center justify-center">
          <Film className="size-6 text-brand-emerald" />
        </div>
        <div className="space-y-1">
          <h3 className="text-lg font-bold">Create a study timelapse?</h3>
          <p className="text-sm text-muted-foreground">
            Turn on your camera to create a short timelapse of your study session. It's saved to your profile — private, only you can see it.
          </p>
        </div>
        <div className="flex flex-col gap-2">
          <button onClick={onEnable} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-brand-emerald text-white text-sm font-medium hover:opacity-90">
            <Camera className="size-4" /> Enable Timelapse
          </button>
          <button onClick={onDismiss} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm text-muted-foreground hover:bg-accent">
            Not now
          </button>
        </div>
      </div>
    </div>
  )
}

// ── Exhausted free-allowance purchase overlay ──
// Shown when the server reports the free allowance is exhausted (00:00). The
// room has already been closed by the server (heartbeat returned exhausted=true
// or the token request was refused). The user must upgrade or wait for the
// 24h reset. This overlay blocks the room view until dismissed via navigation.
function ExhaustedOverlay({ resetsAt, onPlan, onSolo }: {
  resetsAt?: string
  onPlan: () => void
  onSolo: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 bg-background/95 backdrop-blur flex items-center justify-center p-4">
      <div className="w-full max-w-md text-center space-y-5">
        <div className="size-16 rounded-2xl bg-amber-50 dark:bg-amber-950/30 flex items-center justify-center mx-auto">
          <Lock className="size-8 text-amber-500" />
        </div>
        <div className="space-y-2">
          <h1 className="text-2xl md:text-3xl font-bold">Your 30 minutes of free study time are over.</h1>
          <p className="text-muted-foreground">Get back to your study room with a plan.</p>
          {resetsAt && (
            <p className="text-xs text-muted-foreground">
              Free access resets {formatAccessDate(resetsAt)}.
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <button onClick={onPlan} className="inline-flex items-center justify-center gap-2 px-4 py-3 rounded-lg bg-brand-emerald text-white text-sm font-medium hover:opacity-90">
            <Zap className="size-4" /> Get Focus Pass · ₹14 for 24 hours
          </button>
          <button onClick={onPlan} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg border text-sm font-medium hover:bg-accent">
            <ArrowRight className="size-4" /> View Other Plans
          </button>
          <button onClick={onSolo} className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm text-muted-foreground hover:text-foreground">
            Continue with Solo Study (free) →
          </button>
        </div>
      </div>
    </div>
  )
}
