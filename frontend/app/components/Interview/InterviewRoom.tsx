"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { io, type Socket } from "socket.io-client";
import { API_BASE_URL } from "@/app/lib/auth";
import InterviewQuestionPanel, {
  type InterviewQuestion,
  type InterviewRoundState,
} from "./InterviewQuestionPanel";

type SessionStatus =
  | "SCHEDULED"
  | "MATCHING"
  | "LIVE"
  | "COMPLETED"
  | "CANCELLED";
type InterviewMode = "PEER" | "AI" | "RECRUITER";
type InterviewDifficulty = "EASY" | "MEDIUM" | "HARD";

type RoomDetails = {
  sessionId: string;
  roomId: string;
  status: SessionStatus;
  mode: InterviewMode;
  subject: string;
  difficulty: InterviewDifficulty;
  startsAt: string | null;
  endsAt: string | null;
  participants: string[];
  roundState: InterviewRoundState | null;
  maxDurationMinutes: number;
};

type SignalMessage<T> = {
  sessionId: string;
  payload: T;
};

type ApiError = {
  message?: string;
};

type JoinRoomResult = {
  success: boolean;
  message?: string;
  roomId?: string;
  isOfferer?: boolean;
  peerOnline?: boolean;
};

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

async function readApiError(response: Response, fallback: string) {
  const data = (await response.json()) as ApiError;
  return data.message || fallback;
}

function formatRemainingTime(totalSeconds: number) {
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return [
    String(hours).padStart(2, "0"),
    String(minutes).padStart(2, "0"),
    String(seconds).padStart(2, "0"),
  ].join(":");
}

export default function InterviewRoom({
  sessionId,
}: {
  sessionId: string;
}) {
  const router = useRouter();
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoContainerRef = useRef<HTMLDivElement>(null);
  const dragOriginRef = useRef<{
    pointerX: number;
    pointerY: number;
    offsetX: number;
    offsetY: number;
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const peerRef = useRef<RTCPeerConnection | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const startedRef = useRef(false);
  const questionAnchorScrolledRef = useRef(false);
  const isOffererRef = useRef(false);
  const offerStartedRef = useRef(false);
  const joinedRoomRef = useRef(false);

  const [room, setRoom] = useState<RoomDetails | null>(null);
  const [currentUserId, setCurrentUserId] = useState("");
  const [roundState, setRoundState] = useState<InterviewRoundState | null>(null);
  const [questionSocket, setQuestionSocket] = useState<Socket | null>(null);
  const [selectedQuestion, setSelectedQuestion] =
    useState<InterviewQuestion | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [preparingDevices, setPreparingDevices] = useState(false);
  const [devicesReady, setDevicesReady] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [socketConnected, setSocketConnected] = useState(false);
  const [connected, setConnected] = useState(false);
  const [peerOnline, setPeerOnline] = useState(false);
  const [micEnabled, setMicEnabled] = useState(true);
  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [started, setStarted] = useState(false);
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState<number | null>(null);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [adminPreview, setAdminPreview] = useState(false);
  const [adminCheckComplete, setAdminCheckComplete] = useState(false);
  const [remoteVideoOffset, setRemoteVideoOffset] = useState({ x: 0, y: 0 });
  const [pendingNavigation, setPendingNavigation] = useState<string | null>(null);
  const isInterviewActive =
    started || (room?.status === "LIVE" && !sessionEnded);

  const stopMediaAndPeer = useCallback(() => {
    peerRef.current?.close();
    peerRef.current = null;
    localStreamRef.current?.getTracks().forEach((track) => track.stop());
    localStreamRef.current = null;
    pendingCandidatesRef.current = [];
    offerStartedRef.current = false;
    setConnected(false);
    setStarted(false);
    if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
  }, []);

  const resetPeerConnection = useCallback(() => {
    peerRef.current?.close();
    peerRef.current = null;
    pendingCandidatesRef.current = [];
    offerStartedRef.current = false;
    setConnected(false);
  }, []);

  const createPeerConnection = useCallback(() => {
    if (peerRef.current) return peerRef.current;

    const peer = new RTCPeerConnection({
      iceServers: [{ urls: "stun:stun.l.google.com:19302" }],
    });

    peer.onicecandidate = (event) => {
      if (event.candidate) {
        socketRef.current?.emit("webrtc:ice-candidate", {
          sessionId,
          payload: event.candidate.toJSON(),
        });
      }
    };

    peer.ontrack = (event) => {
      const remoteVideo = remoteVideoRef.current;
      const [stream] = event.streams;
      if (remoteVideo && stream) {
        remoteVideo.srcObject = stream;
        void remoteVideo.play().catch(() => {
          setError("Select play on the remote video to hear your partner.");
        });
      }
    };

    peer.onconnectionstatechange = () => {
      setConnected(peer.connectionState === "connected");
      if (
        peer.connectionState === "failed" ||
        peer.connectionState === "disconnected" ||
        peer.connectionState === "closed"
      ) {
        setConnected(false);
      }
    };

    const localStream = localStreamRef.current;
    if (localStream) {
      for (const track of localStream.getTracks()) {
        peer.addTrack(track, localStream);
      }
    }

    peerRef.current = peer;
    return peer;
  }, [sessionId]);

  const createOffer = useCallback(async () => {
    const peer = createPeerConnection();
    if (peer.signalingState !== "stable") return;

    const offer = await peer.createOffer();
    await peer.setLocalDescription(offer);
    socketRef.current?.emit("webrtc:offer", {
      sessionId,
      payload: offer,
    });
  }, [createPeerConnection, sessionId]);

  const handleOffer = useCallback(
    async (message: SignalMessage<RTCSessionDescriptionInit>) => {
      if (message.sessionId !== sessionId || !startedRef.current) return;

      const peer = createPeerConnection();
      await peer.setRemoteDescription(message.payload);
      const answer = await peer.createAnswer();
      await peer.setLocalDescription(answer);
      socketRef.current?.emit("webrtc:answer", {
        sessionId,
        payload: answer,
      });

      for (const candidate of pendingCandidatesRef.current) {
        await peer.addIceCandidate(candidate);
      }
      pendingCandidatesRef.current = [];
    },
    [createPeerConnection, sessionId],
  );

  const handleAnswer = useCallback(
    async (message: SignalMessage<RTCSessionDescriptionInit>) => {
      if (message.sessionId !== sessionId) return;
      const peer = peerRef.current;
      if (!peer) return;

      await peer.setRemoteDescription(message.payload);
      for (const candidate of pendingCandidatesRef.current) {
        await peer.addIceCandidate(candidate);
      }
      pendingCandidatesRef.current = [];
    },
    [sessionId],
  );

  const handleIceCandidate = useCallback(
    async (message: SignalMessage<RTCIceCandidateInit>) => {
      if (message.sessionId !== sessionId) return;
      const peer = peerRef.current;
      if (!peer || !peer.remoteDescription) {
        pendingCandidatesRef.current.push(message.payload);
        return;
      }
      await peer.addIceCandidate(message.payload);
    },
    [sessionId],
  );

  const joinInterviewRoom = useCallback(() => {
    const socket = socketRef.current;
    if (!socket?.connected || !startedRef.current || joinedRoomRef.current) {
      return;
    }

    socket.emit(
      "interview:join-room",
      { sessionId },
      (result: JoinRoomResult) => {
        if (!result.success) {
          setError(result.message || "Could not join interview room");
          return;
        }

        joinedRoomRef.current = true;
        isOffererRef.current = result.isOfferer === true;
        setPeerOnline(result.peerOnline === true);
        socket.emit("interview:ready", { sessionId });
      },
    );
  }, [sessionId]);

  useEffect(() => {
    let disposed = false;
    let socket: Socket | null = null;

    async function initializeRoom() {
      try {
        const [sessionResponse, roomResponse] = await Promise.all([
          fetch(`${API_BASE_URL}/api/auth/session`, {
            credentials: "include",
            cache: "no-store",
          }),
          fetch(`${API_BASE_URL}/api/interviews/sessions/${sessionId}/room`, {
            credentials: "include",
            cache: "no-store",
          }),
        ]);
        if (!sessionResponse.ok) {
          throw new Error(
            await readApiError(sessionResponse, "Could not verify your session"),
          );
        }
        if (!roomResponse.ok) {
          throw new Error(
            await readApiError(roomResponse, "Could not load interview room"),
          );
        }

        const [sessionData, data] = (await Promise.all([
          sessionResponse.json(),
          roomResponse.json(),
        ])) as [
          { user?: { id?: string; email?: string } },
          { room: RoomDetails },
        ];
        if (disposed) return;
        const isAdmin =
          sessionData.user?.email?.trim().toLowerCase() ===
          "vivek.pandit316@gmail.com";
        setAdminPreview(isAdmin);
        setCurrentUserId(sessionData.user?.id ?? "");
        setAdminCheckComplete(true);
        setRoom(data.room);
        setRoundState(data.room.roundState);
        if (data.room.status === "LIVE" && data.room.endsAt) {
          const serverEndTime = new Date(data.room.endsAt).getTime();
          if (Number.isFinite(serverEndTime)) {
            setEndsAt(serverEndTime);
            setRemainingSeconds(
              Math.max(0, Math.floor((serverEndTime - Date.now()) / 1000)),
            );
          }
        }

        socket = io(API_BASE_URL, {
          autoConnect: true,
          withCredentials: true,
        });
        socketRef.current = socket;
        setQuestionSocket(socket);

        socket.on("connect", () => {
          setSocketConnected(true);
          joinedRoomRef.current = false;
          joinInterviewRoom();
        });
        socket.on("disconnect", () => {
          setSocketConnected(false);
          setPeerOnline(false);
          joinedRoomRef.current = false;
          resetPeerConnection();
        });
        socket.on("connect_error", (connectError: Error) => {
          setError(`Could not connect to interview signaling: ${connectError.message}`);
        });
        socket.on(
          "interview:question-selected",
          (event: { sessionId: string; question: InterviewQuestion }) => {
            if (event.sessionId !== sessionId) return;
            setSelectedQuestion(event.question);
          },
        );
        socket.on(
          "interview:round-state",
          (event: {
            sessionId: string;
            roundState: InterviewRoundState | null;
          }) => {
            if (event.sessionId !== sessionId) return;
            setRoundState(event.roundState);
            if (event.roundState?.status === "WAITING") {
              setSelectedQuestion(null);
            }
          },
        );
        socket.on(
          "webrtc:offer",
          (message: SignalMessage<RTCSessionDescriptionInit>) => {
            void handleOffer(message).catch((signalError: unknown) => {
              setError(getErrorMessage(signalError, "Could not process peer offer"));
            });
          },
        );
        socket.on(
          "webrtc:answer",
          (message: SignalMessage<RTCSessionDescriptionInit>) => {
            void handleAnswer(message).catch((signalError: unknown) => {
              setError(getErrorMessage(signalError, "Could not process peer answer"));
            });
          },
        );
        socket.on(
          "webrtc:ice-candidate",
          (message: SignalMessage<RTCIceCandidateInit>) => {
            void handleIceCandidate(message).catch((signalError: unknown) => {
              setError(getErrorMessage(signalError, "Could not add network candidate"));
            });
          },
        );
        socket.on("interview:peer-ready", () => {
          if (
            isOffererRef.current &&
            startedRef.current &&
            !offerStartedRef.current
          ) {
            offerStartedRef.current = true;
            void createOffer().catch((offerError: unknown) => {
              offerStartedRef.current = false;
              setError(getErrorMessage(offerError, "Could not connect to your partner"));
            });
          }
        });
        socket.on("interview:peer-joined", () => {
          setPeerOnline(true);
        });
        socket.on("interview:peer-left", () => {
          setPeerOnline(false);
          resetPeerConnection();
        });
        socket.on("interview:session-ended", () => {
          setSessionEnded(true);
          setPeerOnline(false);
          stopMediaAndPeer();
          setRoom((current) =>
            current ? { ...current, status: "COMPLETED" } : current,
          );
        });
      } catch (initializeError) {
        if (!disposed) {
          setAdminCheckComplete(true);
          setError(getErrorMessage(initializeError, "Room initialization failed"));
        }
      } finally {
        if (!disposed) setLoading(false);
      }
    }

    void initializeRoom();

    return () => {
      disposed = true;
      if (socketRef.current === socket) {
        socket?.emit("interview:leave-room", { sessionId });
        socket?.disconnect();
        socketRef.current = null;
        setQuestionSocket(null);
      }
      peerRef.current?.close();
      peerRef.current = null;
      localStreamRef.current?.getTracks().forEach((track) => track.stop());
      localStreamRef.current = null;
      startedRef.current = false;
      joinedRoomRef.current = false;
    };
  }, [
    createOffer,
    handleAnswer,
    handleIceCandidate,
    handleOffer,
    joinInterviewRoom,
    resetPeerConnection,
    sessionId,
    stopMediaAndPeer,
  ]);

  useEffect(() => {
    if (!isInterviewActive) return;

    const warnBeforeLeaving = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };

    window.addEventListener("beforeunload", warnBeforeLeaving);
    return () => window.removeEventListener("beforeunload", warnBeforeLeaving);
  }, [isInterviewActive]);

  useEffect(() => {
    if (
      !room ||
      window.location.hash !== "#interview-question-heading" ||
      questionAnchorScrolledRef.current
    ) {
      return;
    }

    const questionHeading = document.getElementById(
      "interview-question-heading",
    );
    if (!questionHeading) return;

    questionAnchorScrolledRef.current = true;
    questionHeading.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [room]);

  useEffect(() => {
    if (endsAt === null || sessionEnded) return;

    const updateTimer = () => {
      setRemainingSeconds(
        Math.max(0, Math.floor((endsAt - Date.now()) / 1000)),
      );
    };

    updateTimer();
    const interval = window.setInterval(updateTimer, 1000);
    return () => window.clearInterval(interval);
  }, [endsAt, sessionEnded]);

  useEffect(() => {
    if (
      adminCheckComplete &&
      !adminPreview &&
      room?.mode === "PEER" &&
      room.status === "COMPLETED"
    ) {
      router.replace(
        `/interviews/${encodeURIComponent(sessionId)}/feedback`,
      );
    }
  }, [adminCheckComplete, adminPreview, room?.mode, room?.status, router, sessionId]);

  async function prepareDevices() {
    if (preparingDevices || localStreamRef.current) return;

    setPreparingDevices(true);
    setError("");

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera and microphone access requires HTTPS or localhost.");
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
      localStreamRef.current = stream;
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      setDevicesReady(true);
    } catch (deviceError) {
      setError(getErrorMessage(deviceError, "Could not access your camera or microphone"));
    } finally {
      setPreparingDevices(false);
    }
  }

  async function startInterview() {
    if (starting || startedRef.current) return;

    setStarting(true);
    setError("");

    try {
      const stream = localStreamRef.current;
      if (!stream) {
        throw new Error("Enable your camera and microphone before joining.");
      }
      const response = await fetch(
        `${API_BASE_URL}/api/interviews/sessions/${sessionId}/start`,
        {
          method: "POST",
          credentials: "include",
        },
      );
      if (!response.ok) {
        throw new Error(await readApiError(response, "Could not start interview"));
      }
      const data = (await response.json()) as {
        session: { status: SessionStatus; startedAt: string | null; endedAt: string | null };
      };
      if (!data.session.endedAt) {
        throw new Error("The server did not return an interview end time.");
      }
      const serverEndsAt = new Date(data.session.endedAt).getTime();
      if (!Number.isFinite(serverEndsAt)) {
        throw new Error("The server returned an invalid interview end time.");
      }

      localStreamRef.current = stream;
      createPeerConnection();
      startedRef.current = true;
      setStarted(true);
      setEndsAt(serverEndsAt);
      setRemainingSeconds(
        Math.max(0, Math.floor((serverEndsAt - Date.now()) / 1000)),
      );
      setSessionEnded(false);
      setRoom((current) =>
        current
          ? {
              ...current,
              status: data.session.status,
              startsAt: data.session.startedAt,
              endsAt: data.session.endedAt,
            }
          : current,
      );
      joinInterviewRoom();
    } catch (startError) {
      setError(getErrorMessage(startError, "Could not start camera or microphone"));
    } finally {
      setStarting(false);
    }
  }

  function startDraggingRemoteVideo(event: ReactPointerEvent<HTMLButtonElement>) {
    const container = remoteVideoContainerRef.current;
    if (!container) return;

    const bounds = container.getBoundingClientRect();
    dragOriginRef.current = {
      pointerX: event.clientX,
      pointerY: event.clientY,
      offsetX: remoteVideoOffset.x,
      offsetY: remoteVideoOffset.y,
      left: bounds.left - remoteVideoOffset.x,
      top: bounds.top - remoteVideoOffset.y,
      width: bounds.width,
      height: bounds.height,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function dragRemoteVideo(event: ReactPointerEvent<HTMLButtonElement>) {
    const origin = dragOriginRef.current;
    if (!origin) return;

    const maxX = window.innerWidth - origin.left - origin.width;
    const maxY = window.innerHeight - origin.top - origin.height;
    setRemoteVideoOffset({
      x: Math.min(
        maxX,
        Math.max(-origin.left, origin.offsetX + event.clientX - origin.pointerX),
      ),
      y: Math.min(
        maxY,
        Math.max(-origin.top, origin.offsetY + event.clientY - origin.pointerY),
      ),
    });
  }

  function stopDraggingRemoteVideo(event: ReactPointerEvent<HTMLButtonElement>) {
    dragOriginRef.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  function toggleMic() {
    const tracks = localStreamRef.current?.getAudioTracks() ?? [];
    if (tracks.length === 0) return;
    const nextEnabled = !micEnabled;
    tracks.forEach((track) => {
      track.enabled = nextEnabled;
    });
    setMicEnabled(nextEnabled);
  }

  function toggleCamera() {
    const tracks = localStreamRef.current?.getVideoTracks() ?? [];
    if (tracks.length === 0) return;
    const nextEnabled = !cameraEnabled;
    tracks.forEach((track) => {
      track.enabled = nextEnabled;
    });
    setCameraEnabled(nextEnabled);
  }

  function requestNavigation(path: string) {
    if (isInterviewActive) {
      setPendingNavigation(path);
      return;
    }
    router.push(path);
  }

  function handleNavigationClick(
    event: ReactMouseEvent<HTMLAnchorElement>,
    path: string,
  ) {
    if (!isInterviewActive) return;
    event.preventDefault();
    setPendingNavigation(path);
  }

  async function endInterviewAndNavigate() {
    if (!pendingNavigation) return;
    const path = pendingNavigation;
    const completed = await leaveInterview();
    if (completed) {
      setPendingNavigation(null);
      router.push(path);
    }
  }

  async function leaveInterview(): Promise<boolean> {
    setLeaving(true);
    setError("");

    const socket = socketRef.current;
    try {
      if (socket?.connected) {
        try {
          await new Promise<void>((resolve, reject) => {
            const timeout = window.setTimeout(
              () =>
                reject(
                  new Error("Interview completion acknowledgement timed out"),
                ),
              5000,
            );
            socket.emit(
              "interview:finish",
              { sessionId },
              (result: { success: boolean; message?: string }) => {
                window.clearTimeout(timeout);
                if (result?.success) {
                  resolve();
                } else {
                  reject(
                    new Error(
                      result?.message || "Could not complete interview",
                    ),
                  );
                }
              },
            );
          });
        } catch (socketError) {
          console.error(
            "Socket completion failed; using the authenticated API fallback:",
            socketError,
          );
          await completeSessionWithHttp();
        }
      } else {
        await completeSessionWithHttp();
      }

      socket?.emit("interview:leave-room", { sessionId });
      socket?.disconnect();
      if (socketRef.current === socket) {
        socketRef.current = null;
        setQuestionSocket(null);
      }
      stopMediaAndPeer();
      setSessionEnded(true);
      setSocketConnected(false);
      setPeerOnline(false);
      setRoom((current) =>
        current ? { ...current, status: "COMPLETED" } : current,
      );
      return true;
    } catch (leaveError) {
      setError(getErrorMessage(leaveError, "Could not leave interview"));
      setLeaving(false);
      return false;
    }

    async function completeSessionWithHttp() {
        const response = await fetch(
          `${API_BASE_URL}/api/interviews/sessions/${sessionId}/complete`,
          {
            method: "POST",
            credentials: "include",
          },
        );
        if (!response.ok) {
          throw new Error(
            await readApiError(response, "Could not complete interview"),
          );
        }
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-100">
        <p role="status">Loading interview room...</p>
      </main>
    );
  }

  if (!room) {
    return (
      <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
        <div className="mx-auto max-w-2xl rounded-2xl border border-white/10 bg-slate-900 p-6">
          <h1 className="text-xl font-semibold">Interview room unavailable</h1>
          <p role="alert" className="mt-3 text-red-300">
            {error || "Could not load this interview room."}
          </p>
          <button
            type="button"
            onClick={() => router.push("/dashboard")}
            className="mt-6 rounded-lg bg-slate-700 px-4 py-2 hover:bg-slate-600"
          >
            Back to dashboard
          </button>
        </div>
      </main>
    );
  }

  const sessionIsOver =
    sessionEnded ||
    room.status === "COMPLETED" ||
    room.status === "CANCELLED";
  const showJoinLobby = !started && !sessionIsOver;

  return (
    <main className="min-h-screen bg-[#1e1e1e] p-2 text-white xl:h-dvh xl:overflow-hidden">
      <div
        aria-hidden={showJoinLobby}
        inert={showJoinLobby}
        className={`flex min-h-[calc(100vh-1rem)] flex-col transition-[filter] duration-300 xl:h-full xl:min-h-0 ${
          showJoinLobby ? "pointer-events-none select-none blur-sm brightness-50" : ""
        }`}
      >
        <header className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700 bg-[#252526] px-3 py-2">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/dashboard"
              onClick={(event) => handleNavigationClick(event, "/dashboard")}
              className="rounded-md px-2 py-1 text-sm text-slate-300 hover:bg-slate-700 hover:text-white"
            >
              ← Dashboard
            </Link>
            <div className="min-w-0 border-l border-slate-700 pl-3">
              <h1 className="truncate font-semibold">
                {room.subject.replaceAll("_", " ")} Interview
              </h1>
              <p className="truncate text-xs text-slate-400">
                {room.difficulty}
                {adminPreview ? " · Admin preview" : ""}
                {" · Session "}
                {sessionId}
              </p>
            </div>
          </div>
          {room.mode === "PEER" &&
            started &&
            !sessionIsOver &&
            roundState &&
            (currentUserId === roundState.solverId ||
              currentUserId === roundState.interviewerId) && (
              <div className="order-3 flex w-full min-w-0 justify-center md:order-none md:flex-1 md:px-4">
                <div
                  role="status"
                  aria-live="polite"
                  className={`flex max-w-xl items-center gap-3 rounded-lg border px-4 py-2 ${
                    currentUserId === roundState.solverId
                      ? "border-blue-400/30 bg-blue-400/10"
                      : "border-violet-400/30 bg-violet-400/10"
                  }`}
                >
                  <span
                    className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                      currentUserId === roundState.solverId
                        ? "bg-blue-300"
                        : "bg-violet-300"
                    }`}
                    aria-hidden="true"
                  />
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">
                      {currentUserId === roundState.solverId
                        ? roundState.status === "ACTIVE"
                          ? "Your turn to solve"
                          : "You should solve the next question"
                        : "You are the interviewer"}
                    </p>
                    <p className="truncate text-xs text-slate-300">
                      {roundState.status === "WAITING"
                        ? currentUserId === roundState.solverId
                          ? "Wait for your interviewer to choose a question."
                          : "Choose a question for your partner to solve."
                        : currentUserId === roundState.solverId
                          ? "Solve the selected problem and pass all built-in tests."
                          : "Guide your partner as they solve the problem."}
                    </p>
                  </div>
                </div>
              </div>
            )}
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Link
              href="/interviews/history"
              onClick={(event) =>
                handleNavigationClick(event, "/interviews/history")
              }
              className="rounded-md px-2 py-1 text-xs text-slate-400 hover:bg-slate-700 hover:text-white"
            >
              History
            </Link>
            <span
              className={`rounded-full px-3 py-1 text-xs ${
                sessionIsOver
                  ? "bg-slate-700 text-slate-300"
                  : connected
                    ? "bg-emerald-500/15 text-emerald-300"
                    : peerOnline
                      ? "bg-amber-500/15 text-amber-200"
                      : "bg-slate-700 text-slate-300"
              }`}
            >
              {sessionIsOver
                ? "Ended"
                : connected
                  ? "Connected"
                  : peerOnline
                    ? "Connecting"
                    : socketConnected
                      ? "Waiting for peer"
                      : room.status}
            </span>
            {remainingSeconds !== null && started && !sessionIsOver && (
              <span
                className={`rounded-md bg-slate-800 px-3 py-1.5 font-mono text-sm ${
                  remainingSeconds <= 300 ? "text-amber-300" : "text-white"
                }`}
                aria-label="Time remaining"
                aria-live="off"
              >
                {formatRemainingTime(remainingSeconds)}
              </span>
            )}
            {!started && !sessionIsOver && (
              <button
                type="button"
                onClick={() => void startInterview()}
                disabled={starting}
                className="rounded-md bg-emerald-700 px-3 py-1.5 text-sm font-medium hover:bg-emerald-600 disabled:cursor-wait disabled:opacity-60"
              >
                {starting
                  ? "Starting..."
                  : room.status === "LIVE"
                    ? "Join Interview"
                    : "Start Interview"}
              </button>
            )}
            {started && !sessionIsOver && (
              <>
                <button
                  type="button"
                  onClick={toggleMic}
                  className="rounded-md bg-slate-700 px-3 py-1.5 text-sm hover:bg-slate-600"
                >
                  {micEnabled ? "Mute" : "Unmute"}
                </button>
                <button
                  type="button"
                  onClick={toggleCamera}
                  className="rounded-md bg-slate-700 px-3 py-1.5 text-sm hover:bg-slate-600"
                >
                  {cameraEnabled ? "Camera off" : "Camera on"}
                </button>
                <button
                  type="button"
                  onClick={() => void leaveInterview()}
                  disabled={leaving}
                  className="rounded-md bg-red-700 px-3 py-1.5 text-sm hover:bg-red-600 disabled:cursor-wait disabled:opacity-60"
                >
                  {leaving ? "Ending..." : "End interview"}
                </button>
              </>
            )}
          </div>
        </header>

        {sessionIsOver &&
          !(room.mode === "PEER" && room.status === "COMPLETED") && (
            <section className="mb-2 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700 bg-[#252526] px-4 py-3">
              <div>
                <h2 className="font-semibold">Interview ended</h2>
                <p className="mt-1 text-sm text-slate-400">
                  This interview session is {room.status.toLowerCase()}.
                </p>
              </div>
              <button
                type="button"
                onClick={() => router.push("/dashboard")}
                className="rounded-lg bg-slate-700 px-4 py-2 text-sm hover:bg-slate-600"
              >
                Return to dashboard
              </button>
            </section>
          )}

        {room.mode === "PEER" && started && !sessionIsOver && (
          <div
            ref={remoteVideoContainerRef}
            className="fixed bottom-5 right-5 z-40 w-48 overflow-hidden rounded-xl border border-white/20 bg-slate-900 shadow-2xl sm:w-56"
            style={{
              transform: `translate3d(${remoteVideoOffset.x}px, ${remoteVideoOffset.y}px, 0)`,
            }}
          >
            <button
              type="button"
              onPointerDown={startDraggingRemoteVideo}
              onPointerMove={dragRemoteVideo}
              onPointerUp={stopDraggingRemoteVideo}
              onPointerCancel={stopDraggingRemoteVideo}
              className="flex w-full touch-none cursor-grab items-center justify-between bg-slate-800 px-3 py-1.5 text-left text-xs text-slate-200 active:cursor-grabbing"
              aria-label="Drag interview partner video"
              title="Drag to move partner video"
            >
              Interview partner
              <span aria-hidden="true">Move</span>
            </button>
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              aria-label="Interview partner camera and audio"
              className="aspect-video w-full bg-black object-cover"
            />
          </div>
        )}

        <InterviewQuestionPanel
          key={sessionId}
          sessionId={sessionId}
          subject={room.subject}
          fixedDifficulty={
            room.mode === "PEER" ? room.difficulty : undefined
          }
          socket={questionSocket}
          initialSelectedQuestion={selectedQuestion}
          currentUserId={currentUserId}
          peerInterview={
            room.mode === "PEER" && room.participants.length === 2
          }
          roundState={roundState}
          disabled={sessionIsOver || room.status !== "LIVE"}
          previewMode={adminPreview && room.status === "COMPLETED"}
        />
      </div>
      {showJoinLobby && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-950/70 p-4 backdrop-blur-md">
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="join-lobby-title"
            className="my-auto w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-700 bg-[#17191f] shadow-2xl shadow-black/50"
          >
            <div className="border-b border-slate-700 px-6 py-5 sm:px-8">
              <p className="text-sm font-medium uppercase tracking-[0.18em] text-emerald-300">
                You’re almost there
              </p>
              <h2 id="join-lobby-title" className="mt-2 text-2xl font-semibold">
                {room.status === "LIVE" && room.startsAt
                  ? "Your interview is still in progress"
                  : "Get ready for your interview"}
              </h2>
              <p className="mt-2 text-sm text-slate-300">
                {room.status === "LIVE" && room.startsAt
                  ? "Check your camera and microphone, then rejoin. Your session and remaining time are preserved."
                  : "Check your camera and microphone, then join to open the interview workspace."}
              </p>
            </div>

            <div className="grid gap-6 p-6 sm:grid-cols-[1.2fr_1fr] sm:p-8">
              <div className="overflow-hidden rounded-xl border border-slate-700 bg-black">
                <div className="flex items-center justify-between bg-slate-800 px-4 py-2 text-sm">
                  <span>Your camera preview</span>
                  <span className={devicesReady ? "text-emerald-300" : "text-slate-400"}>
                    {devicesReady ? "Ready" : "Not enabled"}
                  </span>
                </div>
                <div className="relative aspect-video">
                  <video
                    ref={localVideoRef}
                    autoPlay
                    muted
                    playsInline
                    aria-label="Your camera preview"
                    className={`h-full w-full object-cover ${
                      cameraEnabled && devicesReady ? "" : "hidden"
                    }`}
                  />
                  {(!cameraEnabled || !devicesReady) && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900 text-slate-300">
                      <span className="text-3xl" aria-hidden="true">◉</span>
                      <span className="text-sm">
                        {devicesReady ? "Camera is off" : "Camera preview will appear here"}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="flex flex-col justify-center">
                <h3 className="font-medium">Before you join</h3>
                <ul className="mt-3 space-y-2 text-sm text-slate-300">
                  <li>• Allow camera and microphone access in your browser.</li>
                  <li>• Check that your microphone and camera are set the way you want.</li>
                  <li>• Keep this page open while you interview.</li>
                </ul>
                {room.mode === "PEER" && room.participants.length === 2 && (
                  <div className="mt-5 rounded-xl border border-blue-400/20 bg-blue-400/5 p-4">
                    <h4 className="font-semibold text-blue-200">
                      Interview rules and points
                    </h4>
                    <ul className="mt-2 space-y-2 text-sm leading-5 text-slate-300">
                      <li>Participant 1 solves the first question; participant 2 interviews and selects it.</li>
                      <li>Roles switch after the solver passes all built-in tests. Both participants can edit the shared code with colored cursors; the solver changes language and runs tests.</li>
                      <li>Earn 1 point for Easy, 3 for Medium, and 5 for Hard questions. Scores appear during the interview and in feedback.</li>
                    </ul>
                  </div>
                )}

                {devicesReady ? (
                  <div className="mt-5 grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={toggleMic}
                      aria-pressed={!micEnabled}
                      className={`rounded-lg border px-3 py-2.5 text-sm font-medium transition ${
                        micEnabled
                          ? "border-slate-600 bg-slate-800 hover:bg-slate-700"
                          : "border-amber-500/50 bg-amber-500/10 text-amber-200"
                      }`}
                    >
                      {micEnabled ? "Mute microphone" : "Unmute microphone"}
                    </button>
                    <button
                      type="button"
                      onClick={toggleCamera}
                      aria-pressed={!cameraEnabled}
                      className={`rounded-lg border px-3 py-2.5 text-sm font-medium transition ${
                        cameraEnabled
                          ? "border-slate-600 bg-slate-800 hover:bg-slate-700"
                          : "border-amber-500/50 bg-amber-500/10 text-amber-200"
                      }`}
                    >
                      {cameraEnabled ? "Turn camera off" : "Turn camera on"}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => void prepareDevices()}
                    disabled={preparingDevices}
                    className="mt-5 rounded-lg border border-slate-600 bg-slate-800 px-4 py-2.5 text-sm font-medium hover:bg-slate-700 disabled:cursor-wait disabled:opacity-60"
                  >
                    {preparingDevices ? "Checking devices..." : "Enable camera & microphone"}
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-col-reverse gap-3 border-t border-slate-700 bg-slate-900/60 px-6 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-8">
              <button
                type="button"
                onClick={() => requestNavigation("/dashboard")}
                className="rounded-lg px-4 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                Back to dashboard
              </button>
              <div className="flex flex-col gap-2 sm:items-end">
                <p className="text-xs text-slate-400">
                  {room.status === "LIVE" && room.startsAt
                    ? "The timer continues while you are disconnected."
                    : "Your interview timer starts when you join."}
                </p>
                <button
                  type="button"
                  onClick={() => void startInterview()}
                  disabled={!devicesReady || starting}
                  className="rounded-lg bg-emerald-600 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-950/40 transition hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {starting
                    ? "Joining..."
                    : room.status === "LIVE"
                      ? room.startsAt
                        ? "Rejoin Interview"
                        : "Join Interview"
                      : "Start Interview"}
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
      {pendingNavigation && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/80 p-4 backdrop-blur-sm">
          <section
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="end-before-leaving-title"
            aria-describedby="end-before-leaving-description"
            className="w-full max-w-md rounded-2xl border border-slate-700 bg-[#17191f] p-6 shadow-2xl"
          >
            <h2 id="end-before-leaving-title" className="text-lg font-semibold">
              End the interview before leaving?
            </h2>
            <p
              id="end-before-leaving-description"
              className="mt-2 text-sm text-slate-300"
            >
              This interview is still active. Ending it will complete the session;
              reloading the page keeps it available to rejoin.
            </p>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPendingNavigation(null)}
                disabled={leaving}
                className="rounded-lg px-4 py-2 text-sm text-slate-300 hover:bg-slate-800 disabled:opacity-50"
              >
                Stay in interview
              </button>
              <button
                type="button"
                onClick={() => void endInterviewAndNavigate()}
                disabled={leaving}
                className="rounded-lg bg-red-700 px-4 py-2 text-sm font-medium hover:bg-red-600 disabled:cursor-wait disabled:opacity-60"
              >
                {leaving ? "Ending..." : "End interview & leave"}
              </button>
            </div>
          </section>
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="fixed bottom-24 left-5 z-[80] flex max-w-md items-start gap-4 rounded-xl border border-red-400/40 bg-red-950/95 px-4 py-3 text-sm text-red-100 shadow-2xl shadow-black/50"
        >
          <p className="flex-1">{error}</p>
          <button
            type="button"
            onClick={() => setError("")}
            className="shrink-0 rounded px-2 py-1 text-xs font-medium text-red-200 hover:bg-red-900"
          >
            Dismiss
          </button>
        </div>
      )}
    </main>
  );
}
