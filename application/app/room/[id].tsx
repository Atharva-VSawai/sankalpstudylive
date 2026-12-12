import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Video, VideoOff, Timer, Clapperboard, LayoutGrid, LogOut, ArrowLeft } from "lucide-react-native";
import { RoomWhiteboard } from "../../components/RoomWhiteboard";
import { useReducedMotion } from "../../lib/motion";
import React, { useEffect, useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";
import * as ReactNative from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import { Button, Card, Field, Loading, styles } from "../../components/ui";
import { API_URL, api, tokenStore, ApiError } from "../../lib/api";
import { useAppColors } from "../../lib/theme";
import { limitReached } from "../../lib/billing";
import { LiveRoom, type LiveRoomHandle, type VideoPolicy } from "../../components/LiveRoom";
import {
  TimelapseCamera,
  type TimelapseCameraHandle,
} from "../../components/TimelapseCamera";

const Modal = (ReactNative as any).Modal;

type Entitlement = {
  remainingFreeSeconds: number;
  isPaid: boolean;
  warningShown?: boolean;
  windowResetsAt?: string;
  videoQuality?: { tier?: string };
};
type RoomTimer = {
  mode?: "focus" | "break";
  endsAt?: string;
  startedAt?: string;
  durationSec?: number;
  running?: boolean;
} | null;
type RoomData = {
  id: string;
  name: string;
  description?: string;
  participantCount?: number;
  isLive: boolean;
  community?: { slug: string; name: string };
  pomodoroConfig?: {
    focusMin?: number;
    breakMin?: number;
    longBreakMin?: number;
    rounds?: number;
  };
  timer?: RoomTimer;
};
type PersonalPomodoroState =
  "ready" | "focusing" | "paused" | "short_break" | "long_break";
type PomodoroConfig = {
  focusMin: number;
  breakMin: number;
  longBreakMin: number;
  rounds: number;
};

function formatTime(seconds: number) {
  const safe = Math.max(0, Math.floor(seconds));
  return `${String(Math.floor(safe / 60)).padStart(2, "0")}:${String(safe % 60).padStart(2, "0")}`;
}

export default function Room() {
  const c = useAppColors();
  const { top, bottom } = useSafeAreaInsets();
  const [needsGroup, setNeedsGroup] = useState(false);
  const qc = useQueryClient();
  const reduced = useReducedMotion();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [room, setRoom] = useState<RoomData>();
  const [showTools, setShowTools] = useState(false);
  const [roomNotice, setRoomNotice] = useState<string>();
  const [detailAttempt, setDetailAttempt] = useState(0);
  const [policy,setPolicy]=useState<VideoPolicy>();
  const [token, setToken] = useState<string>();
  const [livekitUrl, setLivekitUrl] = useState<string>();
  const [sessionId, setSessionId] = useState<string>();
  const [freeTimeEndsAt, setFreeTimeEndsAt] = useState<number>();
  const redirecting=useRef(false);
  const warned=useRef(false);
  const [leaving, setLeaving] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joined, setJoined] = useState(false);
  const [disconnectRequested, setDisconnectRequested] = useState(false);
  const [startedAt, setStartedAt] = useState<number>();
  const [roomNow, setRoomNow] = useState(Date.now());
  const [cameraOn, setCameraOn] = useState(false);
  const cleanedUp = useRef(false);
  const activeSession = useRef<string | undefined>(undefined);
  const roomScreen = useRef(id);
  const checkAllowanceRef = useRef<(() => Promise<void>) | null>(null);
  const [sharedTimer, setSharedTimer] = useState<RoomTimer>(null);
  const [sharedNow, setSharedNow] = useState(Date.now());
  const [timerBusy, setTimerBusy] = useState(false);
  const [timelapseRecording, setTimelapseRecording] = useState(false);
  const [timelapseUploading, setTimelapseUploading] = useState(false);
  const [timelapseError, setTimelapseError] = useState<string>();
  const [handRaised, setHandRaised] = useState(false);
  const [chat, setChat] = useState("");
  const [inviteUsername, setInviteUsername] = useState("");
  const [messages, setMessages] = useState<any[]>([]);
  const admissionStarted = useRef(false);
  const timelapseRef = useRef<TimelapseCameraHandle>(null);
  const liveRoomRef = useRef<LiveRoomHandle>(null);
  const [pomoConfig, setPomoConfig] = useState<PomodoroConfig>({
    focusMin: 25,
    breakMin: 5,
    longBreakMin: 15,
    rounds: 4,
  });
  const [pomoState, setPomoState] = useState<PersonalPomodoroState>("ready");
  const [pomoEndsAt, setPomoEndsAt] = useState<number | null>(null);
  const [pomoPausedRemaining, setPomoPausedRemaining] = useState<number | null>(
    null,
  );
  const [pomoRounds, setPomoRounds] = useState(0);
  const [pomoNow, setPomoNow] = useState(Date.now());
  const [showPersonalPomo, setShowPersonalPomo] = useState(false);

  useEffect(() => {
    let current = true;
    setRoom(undefined);
    setRoomNotice(undefined);
    api.get<{ room: RoomData; timer: RoomTimer }>(`/rooms/${id}`)
      .then((result) => {
        if (!current) return;
        setRoom(result.room);
        setSharedTimer(result.timer);
      })
      .catch((error) => { if (current) setRoomNotice(error.message); });
    return () => { current = false; };
  }, [id, detailAttempt]);
  useEffect(() => {
    api
      .get<{ config: PomodoroConfig }>("/pomodoro/settings")
      .then((result) => setPomoConfig(result.config))
      .catch(() => undefined);
  }, []);
  useEffect(() => {
    if (!startedAt) return;
    const timer = setInterval(() => setRoomNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [startedAt]);
  const elapsed = startedAt ? Math.max(0, (roomNow - startedAt) / 1000) : 0;
  const remaining = freeTimeEndsAt === undefined ? undefined : Math.max(0, Math.ceil((freeTimeEndsAt - roomNow) / 1000));
  const syncAllowance = (entitlement: Entitlement) => {
    const now = Date.now();
    if(entitlement.warningShown)warned.current=true;
    else if(entitlement.remainingFreeSeconds>300)warned.current=false;
    setRoomNow(now);
    setFreeTimeEndsAt(entitlement.isPaid ? undefined : now + entitlement.remainingFreeSeconds * 1000);
  };
  useEffect(() => {
    if (!showTools) return;
    const timer = setInterval(() => setSharedNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [showTools]);
  const leave = async (navigate = true, notice?: string, openSummary = false, serverFinalized = false) => {
    if (cleanedUp.current) {
      if (navigate && !activeSession.current) router.replace("/(tabs)/rooms");
      return;
    }
    cleanedUp.current = true;
    const currentSession = activeSession.current;
    setTimelapseRecording(false);
    setDisconnectRequested(true);
    setToken(undefined);
    setLivekitUrl(undefined);
    setSessionId(undefined);
    setStartedAt(undefined);
    setFreeTimeEndsAt(undefined);
    setJoined(false);
    setJoining(false);
    setCameraOn(false);
    setShowTools(false);
    setRoomNotice(notice);
    let summaryId: string | undefined;
    if (currentSession && !serverFinalized) {
      setLeaving(true);
      try {
        const result = await api.post<{ durationMin?: number }>(
          `/rooms/${id}/presence`, { action: "leave", sessionId: currentSession }, { timeoutMs: 8000 },
        );
        if (activeSession.current === currentSession) activeSession.current = undefined;
        if (openSummary && result.durationMin && result.durationMin > 0) summaryId = currentSession;
      } catch {
        void api.post(`/study/sessions/${currentSession}/stop`).catch(() => undefined);
        if (openSummary && roomScreen.current === id) {
          Alert.alert("Room left", "We couldn't confirm that your session was saved.");
        }
        if (activeSession.current === currentSession) activeSession.current = undefined;
      } finally {
        if (roomScreen.current === id) setLeaving(false);
      }
    } else {
      activeSession.current = undefined;
    }
    if (currentSession) void qc.invalidateQueries();
    if (roomScreen.current !== id) return;
    if (summaryId) router.replace({ pathname: "/session-summary/[id]", params: { id: summaryId } });
    else if (navigate) router.replace("/(tabs)/rooms");
  };

  const offerPass = () => {
    if (redirecting.current || roomScreen.current !== id) return;
    redirecting.current=true;
    setShowPersonalPomo(false);
    setShowTools(false);
    if(ReactNative.Platform.OS==='android')ReactNative.ToastAndroid.show('Free room time ended. Choose a plan or study solo.',ReactNative.ToastAndroid.LONG);
    void qc.invalidateQueries({queryKey:['subscription']});
    router.replace({pathname:'/pricing',params:{reason:'limit',roomId:id}});
  };

  useEffect(() => {
    roomScreen.current = id;
    return () => {
      roomScreen.current = "";
      cleanedUp.current = true;
      const currentSession = activeSession.current;
      activeSession.current = undefined;
      if (currentSession) void api.post(`/rooms/${id}/presence`, { action: "leave", sessionId: currentSession }).catch(() => undefined);
    };
  }, [id]);

  useEffect(() => {
    if (!sessionId) return;
    let pending = false;
    let current = true;
    const tick = async () => {
      if (pending || cleanedUp.current) return;
      pending = true;
      try {
        const result = await api.post<Entitlement & { exhausted?: boolean; timedOut?: boolean }>(
          `/rooms/${id}/heartbeat`, { sessionId },
        );
        if (!current || cleanedUp.current || activeSession.current !== sessionId) return;
        if (limitReached(result) || result.timedOut) {
          void leave(false, limitReached(result) ? "Your free room time has ended." : "Connection timed out. Join again to continue.", false, true);
          if (limitReached(result)) offerPass();
          return;
        }
        syncAllowance(result);
      } catch (error) {
        if (current && !cleanedUp.current && activeSession.current === sessionId && error instanceof ApiError && [401, 403, 404].includes(error.status)) {
          if(error.code==='FREE_ALLOWANCE_EXHAUSTED'){
            void leave(false,undefined,false,true);
            offerPass();
            return;
          }
          void leave(false, "Your room admission expired. Join again to continue.");
        }
      } finally { pending = false; }
    };
    const heartbeat = setInterval(tick, 15000);
    checkAllowanceRef.current = tick;
    return () => { current = false; checkAllowanceRef.current = null; clearInterval(heartbeat); };
  }, [id, sessionId]);
  useEffect(() => {
    if (remaining === 0) {
      // Confirm with the server at zero, including when a previous heartbeat is still in flight.
      void checkAllowanceRef.current?.();
      const retry=setInterval(()=>void checkAllowanceRef.current?.(),2500);
      return ()=>clearInterval(retry);
    }
    if (remaining !== undefined && remaining <= 300 && !warned.current) {
      warned.current=true;
      if (ReactNative.Platform.OS==='android') ReactNative.ToastAndroid.show("Less than five minutes of free room time left",ReactNative.ToastAndroid.LONG);
      void api.post('/entitlement/warning-shown').catch(()=>undefined);
    }
  }, [remaining]);
  useEffect(()=>{
    if(!sessionId)return;
    const listener=ReactNative.AppState.addEventListener('change',state=>{
      if(state==='active')void checkAllowanceRef.current?.();
    });
    return ()=>listener.remove();
  },[sessionId]);

  useEffect(() => {
    if (!joined || !showTools) return;
    let current = true;
    let pending = false;
    const read = async () => {
      const [chatResult, detail] = await Promise.all([
        api.get<{ messages: typeof messages }>(`/rooms/${id}/messages`),
        api.get<{ timer: RoomTimer }>(`/rooms/${id}`),
      ]);
      if (!current) return;
      setMessages(chatResult.messages);
      setSharedTimer(detail.timer);
    };
    const refresh = () => {
      if (pending) return;
      pending = true;
      void read().catch(() => undefined).finally(() => { pending = false; });
    };
    refresh();
    const interval = setInterval(refresh, 3500);
    return () => { current = false; clearInterval(interval); };
  }, [id, joined, showTools]);

  const join = async () => {
    if (joining || leaving || joined || activeSession.current) return;
    setRoomNotice(undefined);
    warned.current=false;
    setDisconnectRequested(false);
    setJoining(true);
    cleanedUp.current = false;
    admissionStarted.current = false;
    try {
      const result = await api.post<{
        token: string;
        entitlement?: {videoQuality?:VideoPolicy};
        serverUrl?: string;
        url?: string;
      }>(`/rooms/${id}/token`, {});
      const serverUrl =
        result.serverUrl ?? result.url ?? process.env.EXPO_PUBLIC_LIVEKIT_URL;
      if (!serverUrl)
        throw new Error("LiveKit server URL was not returned by the backend.");
      if (cleanedUp.current) return;
      setPolicy(result.entitlement?.videoQuality);
      setToken(result.token);
      setLivekitUrl(serverUrl);
    } catch (e: any) {
      if (cleanedUp.current) return;
      setJoining(false);
      if (e instanceof ApiError && e.code === "FREE_ALLOWANCE_EXHAUSTED") {
        offerPass();
        return;
      }
      if (e.code === "NOT_MEMBER" && room?.community) setNeedsGroup(true);
      setRoomNotice(e.message);
    }
  };
  const handleConnected = async () => {
    if (cleanedUp.current || admissionStarted.current || sessionId || joined) return;
    admissionStarted.current = true;
    try {
      const presence = await api.post<{
        sessionId: string;
        startedAt: string;
        entitlement: Entitlement;
      }>(`/rooms/${id}/presence`, { camOn: false }, { timeoutMs: 30000 });
      if (cleanedUp.current) {
        void api.post(`/rooms/${id}/presence`, { action: "leave", sessionId: presence.sessionId }).catch(() => undefined);
        return;
      }
      activeSession.current = presence.sessionId;
      setSessionId(presence.sessionId);
      setStartedAt(new Date(presence.startedAt).getTime());
      syncAllowance(presence.entitlement);
      setJoined(true);
      setJoining(false);
    } catch (e: any) {
      if (cleanedUp.current) return;
      admissionStarted.current = false;
      void leave(false, e.message || "The room could not be admitted.");
      if (e instanceof ApiError && e.code === "FREE_ALLOWANCE_EXHAUSTED") offerPass();
    }
  };
  const sharedSeconds = sharedTimer?.endsAt
    ? Math.max(
        0,
        Math.floor((new Date(sharedTimer.endsAt).getTime() - sharedNow) / 1000),
      )
    : 0;
  const startSharedTimer = async (mode: "focus" | "break") => {
    setTimerBusy(true);
    try {
      const minutes =
        mode === "focus"
          ? (room?.pomodoroConfig?.focusMin ?? 25)
          : (room?.pomodoroConfig?.breakMin ?? 5);
      const result = await api.post<{ timer: RoomTimer }>(
        `/rooms/${id}/timer`,
        { action: "start", mode, minutes },
      );
      setSharedTimer(result.timer);
    } catch (e: any) {
      Alert.alert("Shared timer", e.message);
    } finally {
      setTimerBusy(false);
    }
  };
  const stopSharedTimer = async () => {
    setTimerBusy(true);
    try {
      const result = await api.post<{ timer: RoomTimer }>(
        `/rooms/${id}/timer`,
        { action: "stop" },
      );
      setSharedTimer(result.timer);
    } catch (e: any) {
      Alert.alert("Shared timer", e.message);
    } finally {
      setTimerBusy(false);
    }
  };
  useEffect(() => {
    if (pomoState === "ready" || pomoState === "paused") return;
    const timer = setInterval(() => setPomoNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [pomoState]);
  const personalRemainingMs =
    pomoState === "ready"
      ? pomoConfig.focusMin * 60000
      : pomoState === "paused"
        ? (pomoPausedRemaining ?? 0)
        : pomoEndsAt
          ? Math.max(0, pomoEndsAt - pomoNow)
          : 0;
  const personalSeconds = Math.max(0, Math.ceil(personalRemainingMs / 1000));
  useEffect(() => {
    if (
      !pomoEndsAt ||
      personalRemainingMs > 0 ||
      (pomoState !== "focusing" &&
        pomoState !== "short_break" &&
        pomoState !== "long_break")
    )
      return;
    if (pomoState === "focusing") {
      const rounds = pomoRounds + 1;
      setPomoRounds(rounds);
      setPomoState(
        rounds % pomoConfig.rounds === 0 ? "long_break" : "short_break",
      );
      setPomoEndsAt(
        Date.now() +
          (rounds % pomoConfig.rounds === 0
            ? pomoConfig.longBreakMin
            : pomoConfig.breakMin) *
            60000,
      );
    } else {
      setPomoState("ready");
      setPomoEndsAt(null);
      setPomoPausedRemaining(null);
      if (pomoState === "long_break") setPomoRounds(0);
    }
  }, [personalRemainingMs, pomoEndsAt, pomoState, pomoRounds, pomoConfig]);
  const startPersonalFocus = () => {
    setPomoState("focusing");
    setPomoEndsAt(Date.now() + pomoConfig.focusMin * 60000);
    setPomoPausedRemaining(null);
  };
  const pausePersonal = () => {
    setPomoPausedRemaining(Math.max(0, personalRemainingMs));
    setPomoEndsAt(null);
    setPomoState("paused");
  };
  const resumePersonal = () => {
    if (pomoPausedRemaining && pomoPausedRemaining > 0) {
      setPomoEndsAt(Date.now() + pomoPausedRemaining);
      setPomoPausedRemaining(null);
      setPomoState("focusing");
    } else startPersonalFocus();
  };
  const resetPersonal = () => {
    setPomoState("ready");
    setPomoEndsAt(null);
    setPomoPausedRemaining(null);
    setPomoRounds(0);
  };
  const toggleHand = async () => {
    try {
      const result = await api.post<{ handRaised: boolean }>(
        `/rooms/${id}/hand`,
        { raised: !handRaised },
      );
      setHandRaised(result.handRaised);
    } catch (e: any) {
      Alert.alert("Hand raise", e.message);
    }
  };
  const sendChat = async () => {
    if (!chat.trim()) return;
    try {
      const result = await api.post<{ message: any }>(`/rooms/${id}/messages`, {
        text: chat.trim(),
      });
      setMessages((current) => [...current, result.message]);
      setChat("");
    } catch (e: any) {
      Alert.alert("Chat", e.message);
    }
  };
  const react = async (emoji: string) => {
    try {
      await api.post(`/rooms/${id}/reactions`, { emoji });
    } catch (e: any) {
      Alert.alert("Reaction", e.message);
    }
  };
  const invite = async () => {
    if (!inviteUsername.trim()) return;
    try {
      await api.post(`/rooms/${id}/invite`, {
        username: inviteUsername.trim(),
      });
      setInviteUsername("");
      Alert.alert(
        "Invite sent",
        `@${inviteUsername.trim()} will see a room invitation.`,
      );
    } catch (e: any) {
      Alert.alert("Invite", e.message);
    }
  };
  const uploadTimelapse = async (uri: string) => {
    setTimelapseUploading(true);
    setTimelapseError(undefined);
    try {
      const created = await api.post<{ id: string }>("/timelapses/create", {
        studySessionId: sessionId,
        roomId: id,
      });
      const auth = await tokenStore.get();
      const body = new FormData();
      body.append("video", {
        uri,
        name: `sankalp-timelapse-${Date.now()}.mp4`,
        type: "video/mp4",
      } as any);
      const response = await fetch(
        `${API_URL}/api/timelapses/${created.id}/complete`,
        {
          method: "POST",
          headers: auth ? { Authorization: `Bearer ${auth}` } : undefined,
          body,
        },
      );
      const result = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(result?.error?.message ?? "Timelapse upload failed.");
      Alert.alert(
        "Timelapse saved",
        "Your private study timelapse is now on your profile.",
      );
    } catch (e: any) {
      setTimelapseError(e.message);
      Alert.alert("Timelapse could not be saved", e.message);
    } finally {
      setTimelapseUploading(false);
    }
  };
  const nearlyExhausted = remaining !== undefined && remaining <= 300 && remaining > 0;
  if (!room) return roomNotice ? (
    <ScrollView contentContainerStyle={styles.content}>
      <Text accessibilityRole="alert" style={{ color: c.danger }}>{roomNotice}</Text>
      <Button title="Retry" onPress={() => setDetailAttempt((value) => value + 1)} />
      <Button title="Back to rooms" variant="ghost" onPress={() => router.replace("/(tabs)/rooms")} />
    </ScrollView>
  ) : <Loading />;
  const liveRoom = token && livekitUrl;
  if (liveRoom)
    return (
      <View style={{ flex: 1, backgroundColor: "#12162E" }}>
        <StatusBar style="light"/>
        <View
          style={{
            marginHorizontal: 14,
            marginTop: top + 12,
            marginBottom: 8,
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <View
            style={{
              flexShrink: 1,
              paddingHorizontal: 13,
              paddingVertical: 9,
              borderRadius: 20,
              backgroundColor: "rgba(0,0,0,.62)",
            }}
          >
            <Text
              style={{ color: "#fff", fontWeight: "800" }}
              numberOfLines={1}
            >
              {room.name}
            </Text>
          </View>
          <View
            style={{
              paddingHorizontal: 12,
              paddingVertical: 9,
              borderRadius: 20,
              backgroundColor: "rgba(0,0,0,.62)",
            }}
          >
            <Text style={{ color: "#fff", fontWeight: "700" }}>
              {joined ? formatTime(elapsed) : "Connecting…"}{" "}
              {remaining !== undefined
                ? `· ${formatTime(remaining)} left`
                : joined ? "· Live" : ""}
            </Text>
          </View>
        </View>
        {nearlyExhausted && <Text accessibilityLiveRegion="polite" style={{color:c.heroAccent,textAlign:'center',marginBottom:8}}>Free time is running low · Plans available at the end</Text>}
        <LiveRoom
          cameraLocked={!joined || timelapseRecording}
          ref={liveRoomRef}
          policy={policy}
          token={token}
          url={livekitUrl}
          disconnectRequested={disconnectRequested}
          onConnected={handleConnected}
          onDisconnected={() => {
            if (!cleanedUp.current) leave(false, "Live video disconnected. Join again to continue.");
          }}
          onError={(e) => leave(false, e.message)}
          onCameraChanged={(on) => {
            setCameraOn(on);
            if (!on && timelapseRecording) {
              timelapseRef.current?.stop();
              setTimelapseRecording(false);
            }
            api
              .patch(`/rooms/${id}/presence`, { camOn: on })
              .catch(() => undefined);
          }}
        />
        {timelapseRecording && (
          <View
            style={{
              position: "absolute",
              left: 16,
              right: 16,
              bottom: 106,
              height: 150,
              borderRadius: 18,
              overflow: "hidden",
              borderWidth: 2,
              borderColor: "#ef4444",
            }}
          >
            <TimelapseCamera
              ref={timelapseRef}
              onComplete={(uri) => {
                setTimelapseRecording(false);
                void uploadTimelapse(uri);
              }}
              onError={(message) => {
                setTimelapseRecording(false);
                setTimelapseError(message);
                Alert.alert("Timelapse", message);
              }}
            />
          </View>
        )}
        <View
          style={{
            marginHorizontal: 12,
            marginBottom: bottom + 12,
            padding: 10,
            borderRadius: 26,
            backgroundColor: "rgba(255,255,255,.96)",
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-around",
            elevation: 10,
          }}
        >
          <Pressable
            disabled={!joined || timelapseRecording}
            onPress={() =>
              Alert.alert(
                "Video controls",
                cameraOn
                  ? "Choose a camera action."
                  : "Video is currently off.",
                [
                  {
                    text: cameraOn ? "Turn video off" : "Turn video on",
                    onPress: () => void liveRoomRef.current?.toggleCamera().catch((error) => Alert.alert("Could not change video", error.message)),
                  },
                  ...(cameraOn
                    ? [
                        {
                          text: "Flip camera",
                          onPress: () => void liveRoomRef.current?.flipCamera().catch((error) => Alert.alert("Could not switch camera", error.message)),
                        },
                      ]
                    : []),
                  { text: "Cancel", style: "cancel" },
                ],
              )
            }
            style={{ alignItems: "center", flex: 1, minWidth: 0 }}
          >
            {cameraOn ? <Video color="#232849"/> : <VideoOff color="#232849"/>}
            <Text style={{ color: "#232849", fontSize: 11, fontWeight: "800" }}>
              Video
            </Text>
          </Pressable>
          <Pressable
            onPress={() => {
              if (timelapseRecording) timelapseRef.current?.stop();
              else if (!joined || timelapseUploading) return;
              else if (cameraOn) Alert.alert("Turn off room video first", "The private recorder needs exclusive use of the camera.");
              else setTimelapseRecording(true);
            }}
            style={{ alignItems: "center", flex: 1, minWidth: 0 }}
          >
            <Clapperboard color="#232849"/>
            <Text style={{ color: "#232849", fontSize: 11, fontWeight: "800" }}>
              {timelapseRecording ? "Save" : "Timelapse"}
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setShowPersonalPomo(true)}
            style={{ alignItems: "center", flex: 1, minWidth: 0 }}
          >
            <Timer color="#232849"/>
            <Text style={{ color: "#232849", fontSize: 11, fontWeight: "800" }}>
              {pomoState === "ready" ? "Pomodoro" : formatTime(personalSeconds)}
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={!joined}
            onPress={() => setShowTools(true)}
            style={{ alignItems: "center", flex: 1 }}
          >
            <LayoutGrid color="#232849"/>
            <Text style={{ color: "#232849", fontSize: 11, fontWeight: "800" }}>Tools</Text>
          </Pressable>
          <Pressable
            onPress={() => leave(true, undefined, true)}
            style={{ alignItems: "center", flex: 1, minWidth: 0 }}
          >
            <LogOut color="#c43b3b"/>
            <Text style={{ color: "#c43b3b", fontSize: 11, fontWeight: "800" }}>
              Leave
            </Text>
          </Pressable>
        </View>
        <Modal visible={showTools} transparent animationType={reduced ? "none" : "fade"} onRequestClose={() => setShowTools(false)}>
          <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "#0008" }}>
            <ScrollView style={{ maxHeight: "85%", backgroundColor: c.canvas, borderTopLeftRadius: 24, borderTopRightRadius: 24 }} contentContainerStyle={{ padding: 16, paddingBottom: bottom+16 }}>
              <Button title="Close tools" variant="ghost" onPress={() => setShowTools(false)} />
              {nearlyExhausted && <Text style={{ color: c.danger }}>Free room time is running low.</Text>}
          <Card>
            <Text style={[styles.section, { color: c.ink, marginTop: 0 }]}>
              Shared Pomodoro
            </Text>
            <Text
              style={{
                color: c.accentStrong,
                fontSize: 32,
                fontWeight: "800",
                textAlign: "center",
                marginVertical: 8,
              }}
            >
              {sharedTimer?.running ? formatTime(sharedSeconds) : "READY"}
            </Text>
            <Text
              style={[
                styles.body,
                { color: c.muted, textAlign: "center", marginBottom: 12 },
              ]}
            >
              {sharedTimer?.running
                ? `${sharedTimer.mode === "break" ? "Break" : "Focus"} · controlled by the room host`
                : `${room.pomodoroConfig?.focusMin ?? 25}m focus · ${room.pomodoroConfig?.breakMin ?? 5}m break`}
            </Text>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Button
                  title="Start focus"
                  onPress={() => startSharedTimer("focus")}
                  loading={timerBusy}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Button
                  title="Start break"
                  variant="secondary"
                  onPress={() => startSharedTimer("break")}
                  loading={timerBusy}
                />
              </View>
            </View>
            {sharedTimer?.running && (
              <View style={{ marginTop: 8 }}>
                <Button
                  title="Stop timer"
                  variant="danger"
                  onPress={stopSharedTimer}
                  loading={timerBusy}
                />
              </View>
            )}
          </Card>
          <Card>
            <Text style={[styles.section, { color: c.ink, marginTop: 0 }]}>
              Room tools
            </Text>
            <Button
              title={handRaised ? "Lower hand" : "Raise hand"}
              variant="secondary"
              onPress={toggleHand}
            />
            <View
              style={{
                flexDirection: "row",
                flexWrap: "wrap",
                gap: 8,
                marginTop: 8,
              }}
            >
              {["🔥", "👏", "💪", "✨", "❤️", "🎯"].map((emoji) => (
                <Button
                  key={emoji}
                  title={emoji}
                  variant="ghost"
                  onPress={() => react(emoji)}
                />
              ))}
            </View>
            <Field
              label="Room chat"
              value={chat}
              onChangeText={setChat}
              placeholder="Message the room"
            />
            <Button
              title="Send message"
              variant="secondary"
              onPress={sendChat}
            />
            {messages.map((message, index) => (
              <Text
                key={`${message.id ?? index}`}
                style={[styles.body, { color: c.muted, marginTop: 8 }]}
              >
                {message.username ?? "member"}: {message.text}
              </Text>
            ))}
            <Field
              label="Invite friend by username"
              value={inviteUsername}
              onChangeText={setInviteUsername}
              autoCapitalize="none"
              placeholder="username"
            />
            <Button
              title="Send room invite"
              variant="secondary"
              onPress={invite}
            />
          </Card>

              {showTools && <RoomWhiteboard roomId={id} />}
            </ScrollView>
          </View>
        </Modal>
        <Modal
          visible={showPersonalPomo}
          transparent
          animationType={reduced ? "none" : "slide"}
          onRequestClose={() => setShowPersonalPomo(false)}
        >
          <View
            style={{
              flex: 1,
              justifyContent: "flex-end",
              backgroundColor: "rgba(0,0,0,.45)",
            }}
          >
            <View
              style={{
                padding: 22,
                paddingBottom: 34,
                borderTopLeftRadius: 26,
                borderTopRightRadius: 26,
                backgroundColor: c.surface,
              }}
            >
              <View
                style={{
                  flexDirection: "row",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <Text style={[styles.section, { color: c.ink, marginTop: 0 }]}>
                  Personal Pomodoro
                </Text>
                <Pressable onPress={() => setShowPersonalPomo(false)}>
                  <Text style={{ color: c.muted, fontSize: 26 }}>×</Text>
                </Pressable>
              </View>
              <Text
                style={{
                  color: c.accentStrong,
                  fontSize: 52,
                  fontWeight: "800",
                  textAlign: "center",
                  marginVertical: 16,
                }}
              >
                {formatTime(personalSeconds)}
              </Text>
              <Text
                style={[
                  styles.body,
                  { color: c.muted, textAlign: "center", marginBottom: 16 },
                ]}
              >
                {pomoState === "focusing"
                  ? `Focus · round ${pomoRounds + 1}`
                  : pomoState === "paused"
                    ? "Paused"
                    : pomoState === "short_break"
                      ? "Short break"
                      : pomoState === "long_break"
                        ? "Long break"
                        : `${pomoConfig.focusMin}m focus · ${pomoConfig.breakMin}m break`}
              </Text>
              <View style={{ flexDirection: "row", gap: 10 }}>
                {pomoState === "ready" && (
                  <View style={{ flex: 1 }}>
                    <Button title="Start focus" onPress={startPersonalFocus} />
                  </View>
                )}
                {pomoState === "focusing" && (
                  <View style={{ flex: 1 }}>
                    <Button
                      title="Pause"
                      onPress={pausePersonal}
                      variant="secondary"
                    />
                  </View>
                )}
                {pomoState === "paused" && (
                  <View style={{ flex: 1 }}>
                    <Button title="Resume" onPress={resumePersonal} />
                  </View>
                )}
                {pomoState !== "ready" && (
                  <View style={{ flex: 1 }}>
                    <Button
                      title="Reset"
                      onPress={resetPersonal}
                      variant="danger"
                    />
                  </View>
                )}
              </View>
              <Text
                style={[
                  styles.body,
                  { color: c.muted, textAlign: "center", marginTop: 14 },
                ]}
              >
                Only you can see this timer. Your study session continues during breaks.
              </Text>
            </View>
          </View>
        </Modal>
      </View>
    );
  return (
    <ScrollView style={{ backgroundColor: c.canvas }} contentContainerStyle={styles.content}>
      <View style={{alignSelf:"flex-start",marginTop:top}}>
        <Button title="Rooms" icon={<ArrowLeft size={18} color={c.accent}/>} variant="ghost" onPress={() => leave()} />
      </View>
      <Card style={{backgroundColor:c.hero, marginTop:18,gap:14,padding:24}}>
        <Text style={{color:c.heroAccent,fontWeight:"700"}}>{room.community?.name || "Silent study"}</Text>
        <Text style={[styles.title, { color: c.heroInk }]}>{room.name}</Text>
        {!!room.description && <Text style={[styles.body,{color:c.heroMuted}]}>{room.description}</Text>}
        <Text style={{color:c.heroInk}}>{!room.isLive ? "Room ended" : room.participantCount ? room.participantCount+" studying now" : "Open · be the first to join"}</Text>
      </Card>
      <Card style={{gap:16}}>
        <View style={[styles.row,{gap:12}]}>
          <VideoOff size={22} color={c.accent}/>
          <Text style={[styles.body, { flex:1,color: c.muted }]}>Your camera starts off. Microphones stay muted for everyone.</Text>
        </View>
        {roomNotice && <Text accessibilityRole="alert" style={{ color: c.danger }}>{roomNotice}</Text>}
        {needsGroup && room.community && <Button title={"View "+room.community.name} variant="secondary" onPress={()=>router.push("/community/"+room.community!.slug)}/>}
        {room.isLive && <Button title={leaving ? "Saving session…" : "Join room"} onPress={join} loading={joining || leaving} disabled={joining || leaving} />}
      </Card>
    </ScrollView>
  );
}
