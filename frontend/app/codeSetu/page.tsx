import { NavigationLink as Link } from "@/app/components/NavigationFeedback";
import {
  ArrowRight,
  Check,
  Code2,
  MessagesSquare,
  Play,
  Radio,
  Users,
  Video,
} from "lucide-react";

const codeLines = [
  <><span className="text-[#c792ea]">function</span> <span className="text-[#82aaff]">findPair</span>(numbers, target) {"{"}</>,
  <>{"  "}<span className="text-[#c792ea]">const</span> seen = <span className="text-[#c3e88d]">new Map</span>();</>,
  <>{""}</>,
  <>{"  "}<span className="text-[#c792ea]">for</span> (<span className="text-[#c792ea]">let</span> i = <span className="text-[#f78c6c]">0</span>; i &lt; numbers.length; i++) {"{"}</>,
  <>{"    "}<span className="text-[#c792ea]">const</span> needed = target - numbers[i];</>,
  <>{"    "}<span className="text-[#c792ea]">if</span> (seen.has(needed)) {"{"}</>,
  <>{"      "}<span className="text-[#c792ea]">return</span> [seen.get(needed), i];</>,
  <>{"    }"}</>,
  <>{"    "}seen.set(numbers[i], i);</>,
  <>{"  }"}</>,
  <>{""}</>,
  <>{"  "}<span className="text-[#c792ea]">return</span> [];</>,
  <>{"}"}</>,
];

const benefits = [
  {
    icon: Users,
    title: "Think together",
    description:
      "Invite a friend into the same editor. See edits, cursors, and ideas take shape as you work.",
  },
  {
    icon: Video,
    title: "Practice interviews",
    description:
      "Share a coding space for mock interviews, pair programming, and technical screens.",
  },
  {
    icon: Radio,
    title: "Stay in sync",
    description:
      "Your files and changes stay up to date for everyone in the project—no refresh needed.",
  },
];

export default function CodeSetuPage() {
  return (
    <main className="min-h-screen overflow-hidden bg-[#080b12] text-white">
      <div className="pointer-events-none absolute inset-x-0 top-0 -z-0 h-[680px] bg-[radial-gradient(ellipse_at_50%_-20%,rgba(74,108,247,0.22),transparent_65%)]" />

      <header className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-5 py-5 sm:px-8">
        <Link href="/codeSetu" className="flex items-center gap-2.5" aria-label="codeSetu home">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-blue-400 to-violet-600 shadow-lg shadow-blue-950/40">
            <Code2 size={20} strokeWidth={2.5} />
          </span>
          <span className="text-lg font-bold tracking-tight">codeSetu</span>
        </Link>

        <nav className="hidden items-center gap-8 text-sm text-slate-400 md:flex">
          <a className="transition hover:text-white" href="#features">Features</a>
          <a className="transition hover:text-white" href="#how-it-works">How it works</a>
          <a className="transition hover:text-white" href="#interviews">For interviews</a>
        </nav>

        <div className="flex items-center gap-3">
          <Link
            href="/login"
            className="hidden px-2 py-2.5 text-sm font-medium text-slate-300 transition hover:text-white sm:inline"
          >
            Sign in
          </Link>
          <Link
            href="/signup"
            className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/[0.05] px-4 py-2.5 text-sm font-medium transition hover:border-blue-400/40 hover:bg-white/10"
          >
            Get started <ArrowRight size={15} />
          </Link>
        </div>
      </header>

      <section className="relative z-10 mx-auto grid w-full max-w-7xl items-center gap-14 px-5 pb-24 pt-12 sm:px-8 md:pt-20 lg:grid-cols-[0.92fr_1.08fr] lg:gap-10 lg:pb-32">
        <div className="max-w-2xl">
          <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-blue-400/20 bg-blue-400/[0.07] px-3 py-1.5 text-xs font-medium text-blue-200">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399]" />
            A better way to code together
          </div>
          <h1 className="text-5xl font-semibold leading-[1.08] tracking-[-0.045em] sm:text-6xl lg:text-[4.35rem]">
            Great ideas
            <br />
            <span className="bg-gradient-to-r from-blue-300 via-indigo-300 to-violet-300 bg-clip-text text-transparent">
              happen together.
            </span>
          </h1>
          <p className="mt-6 max-w-xl text-base leading-7 text-slate-400 sm:text-lg sm:leading-8">
            Pair program with friends, build in real time, and make technical
            interviews feel more like a conversation. One shared editor, every
            idea in sync.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <Link
              href="/signup"
              className="inline-flex items-center gap-2 rounded-xl bg-blue-500 px-5 py-3 text-sm font-semibold shadow-lg shadow-blue-950/40 transition hover:bg-blue-400"
            >
              Start coding <ArrowRight size={16} />
            </Link>
            <a
              href="#features"
              className="rounded-xl border border-white/10 px-5 py-3 text-sm font-medium text-slate-300 transition hover:border-white/20 hover:bg-white/[0.04]"
            >
              Explore the workspace
            </a>
          </div>
          <div className="mt-9 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1.5"><Check size={14} className="text-emerald-400" /> Live collaboration</span>
            <span className="inline-flex items-center gap-1.5"><Check size={14} className="text-emerald-400" /> Built for interviews</span>
            <span className="inline-flex items-center gap-1.5"><Check size={14} className="text-emerald-400" /> No setup to pair</span>
          </div>
        </div>

        <div className="relative mx-auto w-full max-w-[620px]">
          <div className="absolute -inset-8 rounded-[2rem] bg-blue-500/10 blur-3xl" />
          <div className="relative overflow-hidden rounded-2xl border border-white/10 bg-[#0f131d] shadow-[0_30px_100px_-35px_rgba(28,66,190,0.45)]">
            <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-[#ff5f57]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#febc2e]" />
                <span className="h-2.5 w-2.5 rounded-full bg-[#28c840]" />
                <span className="ml-3 text-xs text-slate-400">pairing-room / solution.js</span>
              </div>
              <div className="flex items-center gap-2 text-[11px] text-emerald-300">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                Live
              </div>
            </div>
            <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs text-slate-300">
                <span className="rounded-md bg-white/[0.06] px-2.5 py-1.5">solution.js</span>
                <span className="text-slate-600">+</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex -space-x-2">
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#0f131d] bg-violet-500 text-[10px] font-semibold">AM</span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#0f131d] bg-emerald-500 text-[10px] font-semibold">JR</span>
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border-2 border-[#0f131d] bg-orange-400 text-[10px] font-semibold">You</span>
                </div>
                <button className="ml-1 inline-flex items-center gap-1.5 rounded-md bg-emerald-500/15 px-2.5 py-1.5 text-[11px] font-medium text-emerald-300">
                  <Play size={11} fill="currentColor" /> Run
                </button>
              </div>
            </div>
            <div className="grid min-h-[310px] grid-cols-[42px_1fr] py-5 font-mono text-[12px] leading-[1.9] sm:min-h-[350px] sm:text-[13px]">
              <div className="select-none text-right text-slate-600">
                {codeLines.map((_, index) => <div key={index} className="pr-3">{index + 1}</div>)}
              </div>
              <div className="relative overflow-hidden pl-4 text-slate-300">
                {codeLines.map((line, index) => <div key={index} className="whitespace-pre">{line}</div>)}
                <div className="absolute left-[49%] top-[112px] hidden sm:block">
                  <div className="h-5 w-px bg-violet-400 shadow-[0_0_8px_#a78bfa]" />
                  <span className="absolute left-0 top-[-17px] rounded-r bg-violet-500 px-1.5 py-0.5 font-sans text-[9px] text-white">Alex</span>
                </div>
                <div className="absolute left-[69%] top-[164px] hidden sm:block">
                  <div className="h-5 w-px bg-emerald-400 shadow-[0_0_8px_#34d399]" />
                  <span className="absolute left-0 top-[-17px] rounded-r bg-emerald-500 px-1.5 py-0.5 font-sans text-[9px] text-white">Jamie</span>
                </div>
                <div className="absolute left-4 top-[219px] hidden rounded bg-violet-400/10 px-2 text-violet-100 sm:block">
                  {"      return [seen.get(needed), i];"}
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-white/[0.07] px-4 py-2.5 text-[11px] text-slate-500">
              <span className="inline-flex items-center gap-1.5"><MessagesSquare size={13} /> 3 people in this room</span>
              <span>JavaScript · UTF-8</span>
            </div>
          </div>
          <div className="absolute -bottom-5 -left-4 hidden items-center gap-2 rounded-xl border border-white/10 bg-[#151a27] px-3 py-2.5 shadow-xl sm:flex">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-violet-500/15 text-violet-300"><MessagesSquare size={15} /></span>
            <span className="text-xs text-slate-300">“Nice, that handles the edge case.”</span>
          </div>
        </div>
      </section>

      <section id="features" className="relative z-10 border-y border-white/[0.06] bg-white/[0.015]">
        <div className="mx-auto max-w-7xl px-5 py-20 sm:px-8 lg:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-blue-300">Built for shared problem solving</p>
            <h2 className="mt-4 text-3xl font-semibold tracking-tight sm:text-4xl">Your coding space, together.</h2>
            <p className="mt-4 text-sm leading-6 text-slate-400 sm:text-base">
              Spend less time coordinating and more time building, learning, and thinking out loud.
            </p>
          </div>
          <div className="mt-12 grid gap-4 md:grid-cols-3">
            {benefits.map(({ icon: Icon, title, description }) => (
              <article key={title} className="rounded-2xl border border-white/[0.08] bg-[#0e121c] p-6 transition hover:-translate-y-1 hover:border-blue-400/25">
                <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-blue-300/10 bg-blue-400/[0.08] text-blue-300">
                  <Icon size={20} />
                </span>
                <h3 className="mt-5 text-lg font-semibold">{title}</h3>
                <p className="mt-2 text-sm leading-6 text-slate-400">{description}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="how-it-works" className="relative z-10 mx-auto grid max-w-7xl gap-10 px-5 py-20 sm:px-8 md:grid-cols-2 md:items-center lg:py-24">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.22em] text-violet-300">Simple by design</p>
          <h2 className="mt-4 max-w-lg text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">From “want to try this?” to coding in seconds.</h2>
          <p className="mt-4 max-w-lg text-sm leading-7 text-slate-400 sm:text-base">
            Start a project, share its link, and work in the same files. Whether you are learning from a friend or solving a challenge together, everyone stays on the same page.
          </p>
          <Link href="/dashboard" className="mt-7 inline-flex items-center gap-2 text-sm font-semibold text-blue-300 transition hover:text-blue-200">
            Go to your dashboard <ArrowRight size={15} />
          </Link>
        </div>
        <div id="interviews" className="rounded-2xl border border-white/[0.08] bg-gradient-to-br from-[#141a29] to-[#0d111a] p-6 sm:p-8">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-400/10 text-violet-300"><Video size={19} /></span>
            <div>
              <h3 className="font-semibold">A calmer interview workspace</h3>
              <p className="mt-1 text-xs text-slate-500">For candidates, interviewers, and practice partners</p>
            </div>
          </div>
          <ul className="mt-7 space-y-4 text-sm text-slate-300">
            {[
              "Give both people the same view of the code",
              "Discuss trade-offs while you solve the problem",
              "Run code and explore examples together",
              "Practice explaining your thinking out loud",
            ].map((item) => (
              <li key={item} className="flex items-start gap-3">
                <Check size={16} className="mt-0.5 shrink-0 text-emerald-400" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
          <div className="mt-7 flex items-center justify-between rounded-xl border border-white/[0.07] bg-black/20 px-4 py-3">
            <span className="text-xs text-slate-400">Ready when your team is</span>
            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-300"><span className="h-1.5 w-1.5 rounded-full bg-emerald-400" /> Online</span>
          </div>
        </div>
      </section>

      <section className="relative z-10 px-5 pb-20 sm:px-8">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 rounded-3xl border border-blue-300/15 bg-gradient-to-r from-blue-500/10 via-indigo-500/[0.08] to-violet-500/10 p-8 text-center sm:p-10 md:flex-row md:text-left">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Make your next coding session a shared one.</h2>
            <p className="mt-2 text-sm text-slate-400">Open codeSetu and invite someone to build with you.</p>
          </div>
          <Link href="/dashboard" className="inline-flex shrink-0 items-center gap-2 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-slate-950 transition hover:bg-blue-100">
            Go to dashboard <ArrowRight size={16} />
          </Link>
        </div>
      </section>

      <footer className="relative z-10 border-t border-white/[0.06] px-5 py-6 sm:px-8">
        <div className="mx-auto flex max-w-7xl items-center justify-between text-xs text-slate-500">
          <span>© codeSetu</span>
          <span className="inline-flex items-center gap-1.5">Built for better collaboration <MessagesSquare size={13} /></span>
        </div>
      </footer>
    </main>
  );
}
