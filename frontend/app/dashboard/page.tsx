"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CalendarClock,
  Code2,
  Clock3,
  LogOut,
  MessagesSquare,
  Play,
  RefreshCw,
  Star,
  UserRound,
  Video,
  X,
} from "lucide-react";
import {
  API_BASE_URL,
  getCurrentSession,
  logout,
  type AuthUser,
} from "@/app/lib/auth";
import {
  NavigationLink as Link,
  useToast,
} from "@/app/components/NavigationFeedback";

type InterviewSubject =
  | "DSA"
  | "SYSTEM_DESIGN"
  | "SQL"
  | "REACT"
  | "JAVASCRIPT"
  | "DBMS"
  | "COMPUTER_NETWORKS";
type InterviewMode = "PEER" | "AI" | "RECRUITER";
type InterviewDifficulty = "EASY" | "MEDIUM" | "HARD";
type InterviewStatus = "SCHEDULED" | "LIVE" | "COMPLETED" | "CANCELLED";

type InterviewSlot = {
  _id: string;
  subject: InterviewSubject;
  mode: InterviewMode;
  startsAt: string;
  endsAt: string;
  capacity: number;
  registeredCount: number;
  isRegistrationOpen: boolean;
};

type InterviewRegistration = {
  _id: string;
  status: string;
  joinStatus: string;
  difficulty: InterviewDifficulty;
  slotId: InterviewSlot;
};

type DashboardInterviewSession = {
  _id: string;
  subject: InterviewSubject;
  mode: InterviewMode;
  status: InterviewStatus;
  scheduledAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
};

type DashboardApiResponse<T> = {
  message?: string;
  data?: T;
  slots?: InterviewSlot[];
  registrations?: InterviewRegistration[];
  sessions?: DashboardInterviewSession[];
  completedPeerSlotIds?: string[];
  history?: InterviewHistoryItem[];
};

type InterviewHistoryItem = {
  sessionId: string;
  registrationId: string | null;
  subject: string;
  mode: InterviewMode;
  difficulty: InterviewDifficulty;
  status: string;
  scheduledAt: string | null;
  slotStartsAt: string | null;
  registeredAt: string | null;
  joined: boolean;
  startedAt: string | null;
  completedAt: string | null;
  durationMinutes: number | null;
  scores: {
    participant: "You" | "Partner";
    points: number;
    solvedCount: number;
  }[];
  feedbackSubmitted: boolean;
  receivedFeedback: {
    rating: number;
    communication: number;
    problemSolving: number;
    comments: string;
    createdAt: string;
  } | null;
};

function getInterviewHistoryTimestamp(item: InterviewHistoryItem) {
  const date =
    item.completedAt ??
    item.startedAt ??
    item.slotStartsAt ??
    item.scheduledAt ??
    item.registeredAt;
  const timestamp = date ? Date.parse(date) : 0;
  return Number.isFinite(timestamp) ? timestamp : 0;
}

const interviewSubjects: { value: InterviewSubject; label: string }[] = [
  { value: "DSA", label: "Data Structures & Algorithms" },
  { value: "SYSTEM_DESIGN", label: "System Design" },
  { value: "SQL", label: "SQL" },
  { value: "REACT", label: "React" },
  { value: "JAVASCRIPT", label: "JavaScript" },
  { value: "DBMS", label: "DBMS" },
  { value: "COMPUTER_NETWORKS", label: "Computer Networks" },
];

export default function DashboardPage() {
  const showToast = useToast();
  const router = useRouter();
  const redirectedSessionRef = useRef<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [bookingOpen, setBookingOpen] = useState(false);
  const [subject, setSubject] = useState<InterviewSubject>("DSA");
  const [selectedSlotId, setSelectedSlotId] = useState("");
  const [slots, setSlots] = useState<InterviewSlot[]>([]);
  const [registrations, setRegistrations] = useState<InterviewRegistration[]>([]);
  const [sessions, setSessions] = useState<DashboardInterviewSession[]>([]);
  const [interviewHistory, setInterviewHistory] = useState<InterviewHistoryItem[]>([]);
  const [visibleHistoryCount, setVisibleHistoryCount] = useState(5);
  const [completedPeerSlotIds, setCompletedPeerSlotIds] = useState<string[]>([]);
  const [interviewsLoading, setInterviewsLoading] = useState(false);
  const [interviewsError, setInterviewsError] = useState("");
  const [actionInProgress, setActionInProgress] = useState<string | null>(null);
  const [interviewDifficulty, setInterviewDifficulty] =
    useState<InterviewDifficulty>("MEDIUM");
  const [currentTime, setCurrentTime] = useState(() => Date.now());
  const sortedInterviewHistory = [...interviewHistory].sort(
    (left, right) =>
      getInterviewHistoryTimestamp(right) - getInterviewHistoryTimestamp(left),
  );
  const visibleInterviewHistory = sortedInterviewHistory.slice(
    0,
    visibleHistoryCount,
  );

  useEffect(() => {
    let active = true;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;

    getCurrentSession()
      .then((session) => {
        if (!active) return;
        setUser(session.user);
        expiryTimer = setTimeout(
          () => window.location.replace("/login"),
          Math.max(0, Date.parse(session.expiresAt) - Date.now()),
        );
      })
      .catch((error: unknown) => {
        console.error("Could not load dashboard session:", error);
        if (active) window.location.replace("/login");
      });

    return () => {
      active = false;
      if (expiryTimer) clearTimeout(expiryTimer);
    };
  }, []);

  const loadInterviews = useCallback(async () => {
    setInterviewsLoading(true);
    setInterviewsError("");
    try {
      const [
        slotResponse,
        registrationResponse,
        sessionResponse,
        historyResponse,
      ] =
        await Promise.all([
          fetch(`${API_BASE_URL}/api/interviews/slots`, {
            credentials: "include",
            cache: "no-store",
          }),
          fetch(`${API_BASE_URL}/api/interviews/my-registrations`, {
            credentials: "include",
            cache: "no-store",
          }),
          fetch(`${API_BASE_URL}/api/interviews/my-sessions`, {
            credentials: "include",
            cache: "no-store",
          }),
          fetch(`${API_BASE_URL}/api/interviews/my-history`, {
            credentials: "include",
            cache: "no-store",
          }),
        ]);
      const [slotData, registrationData, sessionData, historyData] = (await Promise.all([
        slotResponse.json(),
        registrationResponse.json(),
        sessionResponse.json(),
        historyResponse.json(),
      ])) as [
        DashboardApiResponse<InterviewSlot[]>,
        DashboardApiResponse<InterviewRegistration[]>,
        DashboardApiResponse<DashboardInterviewSession[]>,
        DashboardApiResponse<InterviewHistoryItem[]>,
      ];

      if (!slotResponse.ok) {
        throw new Error(slotData.message || "Could not load interview slots");
      }
      if (!registrationResponse.ok) {
        throw new Error(
          registrationData.message || "Could not load your registrations",
        );
      }
      if (!sessionResponse.ok) {
        throw new Error(
          sessionData.message || "Could not load your interview sessions",
        );
      }
      if (!historyResponse.ok) {
        throw new Error(
          historyData.message || "Could not load your interview history",
        );
      }

      setSlots(slotData.data ?? slotData.slots ?? []);
      setRegistrations(registrationData.registrations ?? []);
      setSessions(sessionData.sessions ?? []);
      setCompletedPeerSlotIds(sessionData.completedPeerSlotIds ?? []);
      setInterviewHistory(historyData.history ?? []);
    } catch (error) {
      console.error("Could not load dashboard interviews:", error);
      setInterviewsError(
        error instanceof Error ? error.message : "Could not load interviews",
      );
    } finally {
      setInterviewsLoading(false);
    }
  }, []);

  const refreshMySessions = useCallback(async () => {
    try {
      const [response, historyResponse] = await Promise.all([
        fetch(`${API_BASE_URL}/api/interviews/my-sessions`, {
          credentials: "include",
          cache: "no-store",
        }),
        fetch(`${API_BASE_URL}/api/interviews/my-history`, {
          credentials: "include",
          cache: "no-store",
        }),
      ]);
      const [data, historyData] = (await Promise.all([
        response.json(),
        historyResponse.json(),
      ])) as [
        DashboardApiResponse<DashboardInterviewSession[]>,
        DashboardApiResponse<InterviewHistoryItem[]>,
      ];
      if (!response.ok) {
        throw new Error(data.message || "Could not refresh your sessions");
      }
      if (!historyResponse.ok) {
        throw new Error(
          historyData.message || "Could not refresh interview history",
        );
      }
      setSessions(data.sessions ?? []);
      setCompletedPeerSlotIds(data.completedPeerSlotIds ?? []);
      setInterviewHistory(historyData.history ?? []);
    } catch (error) {
      console.error("Could not refresh interview sessions:", error);
    }
  }, []);

  useEffect(() => {
    if (!user) return;

    const initialLoad = window.setTimeout(() => {
      void loadInterviews();
    }, 0);
    const refreshTimer = window.setInterval(() => {
      void refreshMySessions();
    }, 5_000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(refreshTimer);
    };
  }, [loadInterviews, refreshMySessions, user]);

  useEffect(() => {
    const livePeerSession = sessions.find(
      (session) => session.mode === "PEER" && session.status === "LIVE",
    );
    if (
      !livePeerSession ||
      redirectedSessionRef.current === livePeerSession._id
    ) {
      return;
    }

    redirectedSessionRef.current = livePeerSession._id;
    router.push(
      `/interviews/${livePeerSession._id}#interview-question-heading`,
    );
  }, [router, sessions]);

  useEffect(() => {
    const clockTimer = window.setInterval(() => {
      setCurrentTime(Date.now());
    }, 5_000);
    return () => window.clearInterval(clockTimer);
  }, []);

  async function submitInterviewAction(
    actionKey: string,
    url: string,
    options: RequestInit,
    successMessage: string,
  ): Promise<boolean> {
    setActionInProgress(actionKey);
    setInterviewsError("");
    try {
      const response = await fetch(`${API_BASE_URL}${url}`, {
        ...options,
        credentials: "include",
      });
      const data = (await response.json()) as DashboardApiResponse<unknown>;
      if (!response.ok) {
        throw new Error(data.message || "Interview request failed");
      }
      showToast(successMessage, "success");
      await loadInterviews();
      return true;
    } catch (error) {
      console.error("Interview dashboard action failed:", error);
      showToast(
        error instanceof Error ? error.message : "Interview request failed",
        "error",
      );
      return false;
    } finally {
      setActionInProgress(null);
    }
  }

  async function registerForSlot(slot: InterviewSlot) {
    const registered = await submitInterviewAction(
      `register-${slot._id}`,
      `/api/interviews/slots/${slot._id}/register`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ difficulty: interviewDifficulty }),
      },
      `Registered for the ${interviewDifficulty.toLowerCase()}-difficulty peer interview.`,
    );
    if (registered) setBookingOpen(false);
  }

  function checkInToSlot(slot: InterviewSlot) {
    void submitInterviewAction(
      `checkin-${slot._id}`,
      `/api/interviews/slots/${slot._id}/join`,
      { method: "POST" },
      "Checked in. You’ll be paired as soon as another participant is waiting.",
    );
  }

  async function handleLogout() {
    try {
      await logout();
      window.location.replace("/login");
    } catch (error) {
      console.error("Could not sign out:", error);
      showToast("Could not sign out. Please try again.", "error");
    }
  }

  const hasLivePeerSession = sessions.some(
    (session) => session.mode === "PEER" && session.status === "LIVE",
  );
  const waitingRegistration = hasLivePeerSession
    ? undefined
    : registrations.find((registration) => {
        const slot = registration.slotId;
        if (
          registration.joinStatus !== "JOINED" ||
          !slot ||
          typeof slot !== "object" ||
          slot.mode !== "PEER"
        ) {
          return false;
        }

        const startsAt = new Date(slot.startsAt).getTime();
        return (
          !completedPeerSlotIds.includes(slot._id) &&
          Number.isFinite(startsAt) &&
          currentTime >= startsAt &&
          currentTime < startsAt + 30 * 60_000
        );
      });
  const matchingSlots = slots.filter(
    (slot) => slot.mode === "PEER" && slot.subject === subject,
  );
  const selectedSlot = matchingSlots.find(
    (slot) => slot._id === selectedSlotId,
  );

  return (
    <main className="min-h-screen bg-[#080b12] text-white">
      <header className="border-b border-white/[0.07]">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
          <Link href="/dashboard" className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-400 to-violet-600">
              <Code2 size={20} strokeWidth={2.5} />
            </span>
            <span className="text-lg font-bold tracking-tight">codeSetu</span>
          </Link>
          <div className="flex items-center gap-3">
            <span className="hidden items-center gap-2 text-sm text-slate-400 sm:flex">
              <UserRound size={15} />
              {user?.username ?? "Loading..."}
            </span>
            <button
              onClick={() => void handleLogout()}
              className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300 transition hover:bg-white/[0.06] hover:text-white"
            >
              <LogOut size={15} />
              Sign out
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-7xl px-5 py-12 sm:px-8 sm:py-16">
        {waitingRegistration ? (
          <section
            className="mx-auto flex min-h-[65vh] max-w-3xl items-center justify-center"
            aria-labelledby="waiting-area-heading"
            aria-live="polite"
          >
            <div className="w-full rounded-3xl border border-blue-300/15 bg-gradient-to-br from-[#151c30] via-[#111729] to-[#11121d] p-8 text-center shadow-2xl shadow-blue-950/20 sm:p-12">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-blue-400/10 text-blue-200">
                <MessagesSquare size={30} />
              </div>
              <p className="mt-6 inline-flex items-center gap-2 rounded-full border border-amber-300/20 bg-amber-300/[0.07] px-3 py-1.5 text-xs font-medium text-amber-200">
                <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-300" />
                Peer interview waiting area
              </p>
              <h1
                id="waiting-area-heading"
                className="mt-5 text-3xl font-semibold tracking-tight sm:text-4xl"
              >
                You’re checked in
              </h1>
              <p className="mx-auto mt-3 max-w-xl text-sm leading-7 text-slate-300 sm:text-base">
                You’re in the waiting area for{" "}
                {waitingRegistration.slotId.subject.replaceAll("_", " ")} at{" "}
                {(waitingRegistration.difficulty ?? "MEDIUM").toLowerCase()}{" "}
                difficulty. We’ll pair you only with another checked-in
                participant who chose the same difficulty.
              </p>
              <div className="mt-8 rounded-2xl border border-white/[0.08] bg-black/20 p-5">
                <div className="flex items-center justify-center gap-3 text-blue-200">
                  <RefreshCw size={18} className="animate-spin" />
                  <span className="font-medium">Finding your interview partner</span>
                </div>
                <p className="mt-3 text-sm text-slate-400">
                  This page updates automatically. When two participants are
                  matched, you’ll be taken directly to the interview.
                </p>
              </div>
              <p className="mt-6 text-xs text-slate-500">
                Keep this page open while you wait. Check-in is available for
                30 minutes after the scheduled start time.
              </p>
            </div>
          </section>
        ) : (
          <div className="space-y-12">
          <section className="relative overflow-hidden rounded-3xl border border-blue-300/10 bg-gradient-to-br from-[#151c30] via-[#111729] to-[#11121d] p-7 sm:p-10 lg:p-12">
          <div className="pointer-events-none absolute -right-20 -top-32 h-80 w-80 rounded-full bg-blue-500/10 blur-3xl" />
          <div className="relative max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-emerald-300/15 bg-emerald-300/[0.06] px-3 py-1.5 text-xs font-medium text-emerald-200">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              Your collaborative workspace
            </span>
            <h1 className="mt-6 text-3xl font-semibold tracking-tight sm:text-4xl">
              {user ? `Welcome, ${user.username}.` : "Welcome to codeSetu."}
            </h1>
            <p className="mt-3 max-w-xl text-sm leading-7 text-slate-400 sm:text-base">
              Start a coding session, invite a friend, or practice a technical
              interview together. Your shared editor is ready when you are.
            </p>
            <Link
              href="/editor"
              className="mt-7 inline-flex items-center gap-2 rounded-xl bg-blue-500 px-5 py-3 text-sm font-semibold shadow-lg shadow-blue-950/30 transition hover:bg-blue-400"
            >
              <Play size={16} fill="currentColor" />
              Open collaborative editor
              <ArrowRight size={16} />
            </Link>
          </div>
          <div className="relative mt-10 grid gap-3 sm:grid-cols-3 lg:absolute lg:bottom-10 lg:right-10 lg:mt-0 lg:w-[440px]">
            <div className="rounded-2xl border border-white/[0.08] bg-black/20 p-4 backdrop-blur">
              <MessagesSquare size={19} className="text-blue-300" />
              <p className="mt-3 text-sm font-medium">Pair program</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">Build and debug together in real time.</p>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-black/20 p-4 backdrop-blur">
              <Video size={19} className="text-violet-300" />
              <p className="mt-3 text-sm font-medium">Practice interviews</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">Work through challenges as a team.</p>
            </div>
            <div className="rounded-2xl border border-white/[0.08] bg-black/20 p-4 backdrop-blur">
              <Code2 size={19} className="text-emerald-300" />
              <p className="mt-3 text-sm font-medium">Share projects</p>
              <p className="mt-1 text-xs leading-5 text-slate-500">Invite others into your workspace.</p>
            </div>
          </div>
        </section>

        <section className="mt-12">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-blue-300">
              Get started
            </p>
            <h2 className="mt-2 text-xl font-semibold">Choose your next step</h2>
          </div>
          <div className="mt-5 grid gap-4 md:grid-cols-2">
            <Link
              href="/editor"
              className="group rounded-2xl border border-white/[0.08] bg-[#0f131d] p-6 transition hover:border-blue-300/25 hover:bg-[#111827]"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-400/10 text-blue-300">
                <Code2 size={19} />
              </span>
              <div className="mt-5 flex items-center justify-between">
                <h3 className="font-semibold">Open the code editor</h3>
                <ArrowRight size={17} className="text-slate-500 transition group-hover:translate-x-1 group-hover:text-blue-300" />
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                Create a project, write code, and invite collaborators to join.
              </p>
            </Link>
            <Link
              href="/codeSetu"
              className="group rounded-2xl border border-white/[0.08] bg-[#0f131d] p-6 transition hover:border-violet-300/25 hover:bg-[#111827]"
            >
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-400/10 text-violet-300">
                <MessagesSquare size={19} />
              </span>
              <div className="mt-5 flex items-center justify-between">
                <h3 className="font-semibold">Explore codeSetu</h3>
                <ArrowRight size={17} className="text-slate-500 transition group-hover:translate-x-1 group-hover:text-violet-300" />
              </div>
              <p className="mt-2 text-sm leading-6 text-slate-400">
                See how shared editing can help with interviews and pair
                programming.
              </p>
            </Link>
          </div>
        </section>

        <section className="mt-14" aria-labelledby="interviews-heading">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-violet-300">
                Interview center
              </p>
              <h2 id="interviews-heading" className="mt-2 text-2xl font-semibold">
                Schedule and join interviews
              </h2>
              <p className="mt-2 text-sm text-slate-400">
                Interview rooms can only be joined after their session is live.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void loadInterviews()}
              disabled={interviewsLoading}
              className="inline-flex items-center gap-2 rounded-lg border border-white/10 px-3 py-2 text-sm text-slate-300 transition hover:bg-white/[0.06] disabled:opacity-50"
            >
              <RefreshCw
                size={15}
                className={interviewsLoading ? "animate-spin" : ""}
              />
              Refresh
            </button>
          </div>

          <button
            type="button"
            onClick={() => {
              setBookingOpen(true);
              void loadInterviews();
            }}
            className="mt-6 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 text-sm font-semibold shadow-lg shadow-violet-950/30 transition hover:bg-violet-500"
          >
            <CalendarClock size={17} />
            Schedule an interview
          </button>

          {bookingOpen && (
            <div
              className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
              role="presentation"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  setBookingOpen(false);
                }
              }}
            >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="booking-heading"
              className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-white/10 bg-[#0b0f19] p-5 shadow-2xl sm:p-7"
            >
              <div className="mb-5 flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-violet-300">
                    Peer interview booking
                  </p>
                  <h3 id="booking-heading" className="mt-2 text-xl font-semibold">
                    Choose your interview
                  </h3>
                  <p className="mt-1 text-sm text-slate-400">
                    Select a subject, difficulty, and available time to register.
                  </p>
                </div>
                <button
                  type="button"
                  aria-label="Close interview booking"
                  onClick={() => setBookingOpen(false)}
                  className="rounded-lg p-2 text-slate-400 transition hover:bg-white/10 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="rounded-2xl border border-white/[0.08] bg-[#0f131d] p-5 sm:p-6">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-lg font-semibold">
                      Available peer interview slots
                    </h3>
                    <p className="mt-1 text-sm text-slate-400">
                      Registration opens within 24 hours of the slot. Check in
                      when it begins. You’ll be matched only with someone who
                      chose the same difficulty.
                    </p>
                  </div>
                  <label className="text-sm text-slate-300">
                    Subject
                    <select
                      value={subject}
                      onChange={(event) => {
                        setSubject(event.target.value as InterviewSubject)
                        setSelectedSlotId("");
                      }}
                      className="ml-2 rounded-lg border border-white/10 bg-[#080b12] px-3 py-2"
                    >
                      {interviewSubjects.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="text-sm text-slate-300">
                    Difficulty
                    <select
                      value={interviewDifficulty}
                      onChange={(event) => {
                        setInterviewDifficulty(
                          event.target.value as InterviewDifficulty,
                        );
                        setSelectedSlotId("");
                      }}
                      className="ml-2 rounded-lg border border-white/10 bg-[#080b12] px-3 py-2"
                    >
                      <option value="EASY">Easy</option>
                      <option value="MEDIUM">Medium</option>
                      <option value="HARD">Hard</option>
                    </select>
                  </label>
                </div>

                {interviewsError && (
                  <p role="alert" className="mt-4 text-sm text-red-300">
                    {interviewsError}
                  </p>
                )}

                {interviewsLoading && slots.length === 0 ? (
                  <p role="status" className="mt-5 text-sm text-slate-400">
                    Loading available slots...
                  </p>
                ) : (
                  <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                    {matchingSlots.map((slot) => {
                        const existingRegistration = registrations.find(
                          (registration) =>
                            registration.slotId?._id === slot._id,
                        );
                        const registered = Boolean(existingRegistration);
                        const full = slot.registeredCount >= slot.capacity;
                        return (
                          <li
                            key={slot._id}
                            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-black/20 p-4"
                          >
                            <div>
                              <p className="font-medium">
                                {new Date(slot.startsAt).toLocaleString()}
                              </p>
                              <p className="mt-1 text-xs text-slate-400">
                                {slot.registeredCount}/{slot.capacity} places
                              </p>
                            </div>
                            {registered ? (
                              <span className="rounded-lg bg-emerald-400/10 px-3 py-2 text-sm text-emerald-200">
                                Registered
                              </span>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setSelectedSlotId(slot._id)}
                                disabled={
                                  !slot.isRegistrationOpen ||
                                  full
                                }
                                aria-pressed={selectedSlotId === slot._id}
                                className={`rounded-lg px-3 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:bg-slate-700 disabled:text-slate-400 ${
                                  selectedSlotId === slot._id
                                    ? "bg-blue-400 text-slate-950"
                                    : "bg-blue-500 hover:bg-blue-400"
                                }`}
                              >
                                {full
                                  ? "Full"
                                  : slot.isRegistrationOpen
                                    ? selectedSlotId === slot._id
                                      ? "Selected"
                                      : "Choose time"
                                    : "Registration closed"}
                              </button>
                            )}
                          </li>
                        );
                      })}
                  </ul>
                )}

                {!interviewsLoading &&
                  matchingSlots.length === 0 && (
                    <p className="mt-5 text-sm text-slate-400">
                      No peer slots are available for this subject in the next
                      24 hours.
                    </p>
                  )}
                {matchingSlots.length > 0 && (
                  <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.08] pt-5">
                    <p className="text-sm text-slate-400">
                      {selectedSlot
                        ? `Selected: ${new Date(selectedSlot.startsAt).toLocaleString()} · ${interviewDifficulty.toLowerCase()}`
                        : "Choose an available time to continue."}
                    </p>
                    <button
                      type="button"
                      onClick={() => selectedSlot && void registerForSlot(selectedSlot)}
                      disabled={
                        !selectedSlot ||
                        actionInProgress !== null ||
                        !selectedSlot.isRegistrationOpen ||
                        selectedSlot.registeredCount >= selectedSlot.capacity
                      }
                      className="rounded-lg bg-violet-600 px-4 py-2.5 text-sm font-semibold hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {selectedSlot &&
                      actionInProgress === `register-${selectedSlot._id}`
                        ? "Registering..."
                        : "Register for interview"}
                    </button>
                  </div>
                )}
            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setBookingOpen(false)}
                className="rounded-lg border border-white/10 px-4 py-2 text-sm text-slate-300 hover:bg-white/[0.06]"
              >
                Close
              </button>
            </div>
          </div>
          </div>
          </div>
          )}

          <section className="mt-8" aria-labelledby="registrations-heading">
            <h3 id="registrations-heading" className="text-lg font-semibold">
              Your peer registrations
            </h3>
            {registrations.length === 0 ? (
              <p className="mt-3 text-sm text-slate-400">
                You have no active peer interview registrations.
              </p>
            ) : (
              <ul className="mt-3 grid gap-3 md:grid-cols-2">
                {registrations.map((registration) => {
                  const slot = registration.slotId;
                  if (!slot || typeof slot !== "object") return null;
                  const startsAt = new Date(slot.startsAt).getTime();
                  const checkInDeadline = startsAt + 30 * 60_000;
                  const checkInIsOpen =
                    currentTime >= startsAt && currentTime < checkInDeadline;
                  const withinCheckInWindow =
                    Number.isFinite(startsAt) && checkInIsOpen;
                  const checkedIn = registration.joinStatus === "JOINED";
                  const checkInLabel =
                    currentTime < startsAt
                      ? `Check-in opens at ${new Date(startsAt).toLocaleTimeString()}`
                      : currentTime >= checkInDeadline
                        ? "Check-in closed"
                        : "Check in";
                  return (
                    <li
                      key={registration._id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0f131d] p-4"
                    >
                      <div>
                        <p className="font-medium">
                          {slot.subject.replaceAll("_", " ")} peer interview
                        </p>
                        <p className="mt-1 text-sm text-slate-400">
                          {new Date(slot.startsAt).toLocaleString()}
                        </p>
                        <p className="mt-1 text-xs text-slate-500">
                          {checkedIn
                            ? `Checked in — waiting for a ${(registration.difficulty ?? "MEDIUM").toLowerCase()}-difficulty match`
                            : "Registration confirmed"}
                        </p>
                      </div>
                      {!checkedIn && (
                        <button
                          type="button"
                          onClick={() => checkInToSlot(slot)}
                          disabled={
                            actionInProgress !== null || !withinCheckInWindow
                          }
                          className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-medium hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
                        >
                          {actionInProgress === `checkin-${slot._id}`
                            ? "Checking in..."
                            : checkInLabel}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="mt-8" aria-labelledby="sessions-heading">
            <h3 id="sessions-heading" className="text-lg font-semibold">
              Your interview sessions
            </h3>
            {sessions.length === 0 ? (
              <p className="mt-3 text-sm text-slate-400">
                No live or scheduled interview sessions yet. This list refreshes
                automatically.
              </p>
            ) : (
              <ul className="mt-3 grid gap-3 md:grid-cols-2">
                {sessions.map((session) => (
                  <li
                    key={session._id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/[0.08] bg-[#0f131d] p-4"
                  >
                    <div>
                      <p className="font-medium">
                        {session.subject.replaceAll("_", " ")} ·{" "}
                        {session.mode === "RECRUITER"
                          ? "Recruiter simulation"
                          : session.mode === "AI"
                            ? "AI interview"
                            : "Peer interview"}
                      </p>
                      <p className="mt-1 text-sm text-slate-400">
                        {session.status === "LIVE"
                          ? `Live since ${session.startedAt ? new Date(session.startedAt).toLocaleTimeString() : "now"}`
                          : `Scheduled for ${session.scheduledAt ? new Date(session.scheduledAt).toLocaleString() : "matching"}`}
                      </p>
                    </div>
                    {session.status === "LIVE" ? (
                      <Link
                        href={`/interviews/${session._id}#interview-question-heading`}
                        loadingMessage="Joining your interview..."
                        className="inline-flex items-center gap-2 rounded-lg bg-blue-500 px-3 py-2 text-sm font-medium hover:bg-blue-400"
                      >
                        <Video size={15} />
                        Join interview questions
                      </Link>
                    ) : (
                      <span className="rounded-lg bg-amber-400/10 px-3 py-2 text-sm text-amber-200">
                        Not live yet
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="mt-10" aria-labelledby="interview-history-heading">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3
                  id="interview-history-heading"
                  className="text-lg font-semibold"
                >
                  Interview history
                </h3>
                <p className="mt-1 text-sm text-slate-400">
                  Your bookings, attendance, completed sessions, and feedback.
                </p>
              </div>
              <Link
                href="/interviews/history"
                className="text-sm text-blue-300 hover:text-blue-200"
              >
                Full history
              </Link>
            </div>
            {sortedInterviewHistory.length === 0 ? (
              <p className="mt-4 rounded-xl border border-white/[0.08] bg-[#0f131d] p-4 text-sm text-slate-400">
                Your interview bookings and results will appear here.
              </p>
            ) : (
              <>
                <ul className="mt-4 space-y-3">
                  {visibleInterviewHistory.map((item) => {
                  const interviewTime =
                    item.startedAt ??
                    item.slotStartsAt ??
                    item.scheduledAt ??
                    item.registeredAt;
                  return (
                    <li
                      key={item.sessionId || item.registrationId}
                      className="rounded-xl border border-white/[0.08] bg-[#0f131d] p-4 sm:p-5"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-4">
                        <div>
                          <h4 className="font-semibold">
                            {item.subject.replaceAll("_", " ")} ·{" "}
                            {item.mode === "PEER"
                              ? "Peer interview"
                              : item.mode === "AI"
                                ? "AI interview"
                                : "Recruiter simulation"}
                          </h4>
                          <p className="mt-1 text-sm text-slate-400">
                            {interviewTime
                              ? new Date(interviewTime).toLocaleString()
                              : "Time unavailable"}
                            {" · "}
                            {item.difficulty.toLowerCase()} difficulty
                          </p>
                        </div>
                        <span className="rounded-full bg-slate-800 px-3 py-1 text-xs text-slate-300">
                          {item.status.replaceAll("_", " ").toLowerCase()}
                        </span>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-sm text-slate-400">
                        <span>
                          {item.joined ? "Checked in" : "Not checked in"}
                        </span>
                        {item.registeredAt && (
                          <span>
                            Registered{" "}
                            {new Date(item.registeredAt).toLocaleString()}
                          </span>
                        )}
                        {item.durationMinutes !== null && (
                          <span className="inline-flex items-center gap-1.5">
                            <Clock3 size={14} />
                            Lasted {item.durationMinutes}{" "}
                            {item.durationMinutes === 1 ? "minute" : "minutes"}
                          </span>
                        )}
                        {item.completedAt && (
                          <span>
                            Completed{" "}
                            {new Date(item.completedAt).toLocaleString()}
                          </span>
                        )}
                      </div>
                      <div className="mt-4 border-t border-white/[0.07] pt-3">
                        {item.scores.length > 0 && (
                          <div className="mb-3 grid grid-cols-2 gap-2">
                            {item.scores.map((score) => (
                              <div
                                key={score.participant}
                                className="rounded-lg bg-slate-900 px-3 py-2 text-sm"
                              >
                                <span className="text-slate-400">
                                  {score.participant} · {score.solvedCount} solved
                                </span>
                                <p className="font-semibold text-emerald-300">
                                  {score.points} points
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                        {item.receivedFeedback ? (
                          <div className="text-sm text-slate-300">
                            <p className="inline-flex items-center gap-1.5 font-medium text-amber-200">
                              <Star size={15} />
                              Feedback received · {item.receivedFeedback.rating}/5
                            </p>
                            <p className="mt-1 text-slate-400">
                              Communication {item.receivedFeedback.communication}/5
                              {" · "}Problem solving{" "}
                              {item.receivedFeedback.problemSolving}/5
                            </p>
                            {item.receivedFeedback.comments && (
                              <p className="mt-2 whitespace-pre-wrap text-slate-300">
                                {item.receivedFeedback.comments}
                              </p>
                            )}
                          </div>
                        ) : item.feedbackSubmitted ? (
                          <p className="text-sm text-emerald-300">
                            Your feedback was submitted. No feedback has been
                            received yet.
                          </p>
                        ) : item.status === "COMPLETED" ? (
                          <p className="text-sm text-slate-400">
                            Feedback isn’t available yet.
                          </p>
                        ) : (
                          <p className="text-sm text-slate-400">
                            Feedback will be available after the interview.
                          </p>
                        )}
                      </div>
                    </li>
                  );
                  })}
                </ul>
                {visibleHistoryCount < sortedInterviewHistory.length && (
                  <div className="mt-4 flex justify-center">
                    <button
                      type="button"
                      onClick={() =>
                        setVisibleHistoryCount((count) =>
                          Math.min(count + 5, sortedInterviewHistory.length),
                        )
                      }
                      className="rounded-lg border border-white/10 bg-slate-800 px-4 py-2 text-sm font-medium text-slate-200 hover:bg-slate-700"
                    >
                      Show{" "}
                      {Math.min(
                        5,
                        sortedInterviewHistory.length - visibleHistoryCount,
                      )}{" "}
                      more
                    </button>
                  </div>
                )}
              </>
            )}
          </section>
          </section>
          </div>
        )}
      </div>
    </main>
  );
}
