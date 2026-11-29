"use client";

import { useEffect, useState } from "react";
import {
  ArrowRight,
  Code2,
  LogOut,
  MessagesSquare,
  Play,
  UserRound,
  Video,
} from "lucide-react";
import { getCurrentSession, logout, type AuthUser } from "@/app/lib/auth";
import {
  NavigationLink as Link,
  useToast,
} from "@/app/components/NavigationFeedback";

export default function DashboardPage() {
  const showToast = useToast();
  const [user, setUser] = useState<AuthUser | null>(null);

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

  async function handleLogout() {
    try {
      await logout();
      window.location.replace("/login");
    } catch (error) {
      console.error("Could not sign out:", error);
      showToast("Could not sign out. Please try again.", "error");
    }
  }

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
      </div>
    </main>
  );
}
