"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, Code2, LoaderCircle } from "lucide-react";
import { API_BASE_URL } from "@/app/lib/auth";
import {
  NavigationLink as Link,
  useNavigationFeedback,
} from "@/app/components/NavigationFeedback";

type AuthFormProps = {
  mode: "login" | "signup";
};

export default function AuthForm({ mode }: AuthFormProps) {
  const router = useRouter();
  const { showLoading, hideLoading } = useNavigationFeedback();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSignup = mode === "signup";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting) return;

    setError("");
    setIsSubmitting(true);
    showLoading(isSignup ? "Creating your account..." : "Signing you in...");

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/auth/${isSignup ? "signup" : "login"}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            ...(isSignup ? { username } : {}),
            email,
            password,
          }),
        },
      );
      const data = (await response.json()) as { message?: string };

      if (!response.ok) {
        throw new Error(data.message ?? "Authentication failed");
      }

      router.replace("/dashboard");
      router.refresh();
    } catch (requestError) {
      setError(
        requestError instanceof Error
          ? requestError.message
          : "Could not connect to codeSetu",
      );
      hideLoading();
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#080b12] px-4 py-12 text-white">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_0%,rgba(74,108,247,0.2),transparent_60%)]" />
      <div className="relative w-full max-w-md">
        <Link
          href="/codeSetu"
          className="mb-8 inline-flex items-center gap-2 text-sm text-slate-400 transition hover:text-white"
        >
          <ArrowLeft size={15} /> Back to codeSetu
        </Link>

        <section className="rounded-2xl border border-white/10 bg-[#0f131d]/95 p-7 shadow-2xl shadow-black/30 sm:p-9">
          <Link href="/codeSetu" className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-blue-400 to-violet-600">
              <Code2 size={21} strokeWidth={2.5} />
            </span>
            <span className="text-lg font-bold tracking-tight">codeSetu</span>
          </Link>

          <h1 className="mt-8 text-2xl font-semibold tracking-tight">
            {isSignup ? "Create your account" : "Welcome back"}
          </h1>
          <p className="mt-2 text-sm leading-6 text-slate-400">
            {isSignup
              ? "Sign up to start coding and collaborating."
              : "Sign in to pick up where you left off."}
          </p>

          <form onSubmit={handleSubmit} className="mt-7 space-y-4">
            {isSignup && (
              <label className="block space-y-2 text-sm">
                <span className="text-slate-300">Name</span>
                <input
                  autoComplete="name"
                  required
                  minLength={2}
                  maxLength={32}
                  value={username}
                  onChange={(event) => setUsername(event.target.value)}
                  className="w-full rounded-lg border border-white/10 bg-[#090d15] px-3.5 py-3 text-white outline-none transition placeholder:text-slate-600 focus:border-blue-400/60"
                  placeholder="Your name"
                />
              </label>
            )}

            <label className="block space-y-2 text-sm">
              <span className="text-slate-300">Email</span>
              <input
                type="email"
                autoComplete="email"
                required
                maxLength={254}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#090d15] px-3.5 py-3 text-white outline-none transition placeholder:text-slate-600 focus:border-blue-400/60"
                placeholder="you@example.com"
              />
            </label>

            <label className="block space-y-2 text-sm">
              <span className="text-slate-300">Password</span>
              <input
                type="password"
                autoComplete={isSignup ? "new-password" : "current-password"}
                required
                minLength={isSignup ? 8 : undefined}
                maxLength={128}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="w-full rounded-lg border border-white/10 bg-[#090d15] px-3.5 py-3 text-white outline-none transition placeholder:text-slate-600 focus:border-blue-400/60"
                placeholder={isSignup ? "At least 8 characters" : "Your password"}
              />
            </label>

            {error && (
              <p className="rounded-lg border border-red-400/20 bg-red-400/[0.07] px-3 py-2.5 text-sm text-red-300" role="alert">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-blue-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-blue-400 disabled:cursor-wait disabled:opacity-60"
            >
              {isSubmitting ? (
                <>
                  <LoaderCircle size={16} className="animate-spin" />
                  {isSignup ? "Creating account..." : "Signing in..."}
                </>
              ) : (
                <>
                  {isSignup ? "Create account" : "Sign in"}
                  <ArrowRight size={16} />
                </>
              )}
            </button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-400">
            {isSignup ? "Already have an account?" : "New to codeSetu?"}{" "}
            <Link
              href={isSignup ? "/login" : "/signup"}
              className="font-medium text-blue-300 hover:text-blue-200"
            >
              {isSignup ? "Sign in" : "Create an account"}
            </Link>
          </p>
          <p className="mt-5 text-center text-xs text-slate-600">
            Your session stays active for up to 2 hours.
          </p>
        </section>
      </div>
    </main>
  );
}
