"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { io, type Socket } from "socket.io-client";
import { API_BASE_URL } from "@/app/lib/auth";
import InterviewQuestionPanel, {
  type InterviewQuestion,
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
  const [questionSocket, setQuestionSocket] = useState<Socket | null>(null);
  const [selectedQuestion, setSelectedQuestion] =
    useState<InterviewQuestion | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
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
          { user?: { email?: string } },
          { room: RoomDetails },
        ];
        if (disposed) return;
        const isAdmin =
          sessionData.user?.email?.trim().toLowerCase() ===
          "vivek.pandit316@gmail.com";
        setAdminPreview(isAdmin);
        setAdminCheckComplete(true);
        setRoom(data.room);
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

  async function startInterview() {
    if (starting || startedRef.current) return;

    setStarting(true);
    setError("");
    let stream: MediaStream | null = null;

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error("Camera and microphone access requires HTTPS or localhost.");
      }

      stream = await navigator.mediaDevices.getUserMedia({
        video: true,
        audio: true,
      });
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
      stream?.getTracks().forEach((track) => track.stop());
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

  async function leaveInterview() {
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
    } catch (leaveError) {
      setError(getErrorMessage(leaveError, "Could not leave interview"));
      setLeaving(false);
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

  return (
    <main className="min-h-screen bg-[#1e1e1e] p-2 text-white xl:h-dvh xl:overflow-hidden">
      <div className="flex min-h-[calc(100vh-1rem)] flex-col xl:h-full xl:min-h-0">
        <header className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-700 bg-[#252526] px-3 py-2">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/dashboard"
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
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Link
              href="/interviews/history"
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

        {error && (
          <p
            role="alert"
            className="mb-2 rounded-lg border border-red-500/30 bg-red-500/10 px-4 py-2 text-sm text-red-200"
          >
            {error}
          </p>
        )}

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
          disabled={sessionIsOver || room.status !== "LIVE"}
          previewMode={adminPreview && room.status === "COMPLETED"}
        />
      </div>
    </main>
  );
}
