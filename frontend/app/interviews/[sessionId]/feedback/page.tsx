import Link from "next/link";
import InterviewFeedbackForm from "../../../components/Interview/InterviewFeedbackForm";

export default async function InterviewFeedbackPage({
  params,
}: {
  params: Promise<{ sessionId: string }>;
}) {
  const { sessionId } = await params;

  return (
    <main className="min-h-screen bg-slate-950 px-4 py-10 text-white sm:px-6">
      <div className="mx-auto max-w-2xl">
        <Link
          href="/dashboard"
          className="mb-6 inline-flex text-sm text-slate-400 hover:text-white"
        >
          ← Back to dashboard
        </Link>
        <header className="mb-6">
          <p className="text-sm font-medium uppercase tracking-wide text-blue-300">
            Interview complete
          </p>
          <h1 className="mt-2 text-3xl font-bold">
            Share feedback with your peer
          </h1>
          <p className="mt-2 text-slate-400">
            Your feedback helps your interview partner understand what went
            well and what they can improve.
          </p>
        </header>
        <InterviewFeedbackForm sessionId={sessionId} />
      </div>
    </main>
  );
}
