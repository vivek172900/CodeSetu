"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { API_BASE_URL } from "@/app/lib/auth";

type HistoryItem = {
  sessionId: string;
  subject: string;
  startedAt: string | null;
  completedAt: string | null;
  scores: {
    participant: "You" | "Partner";
    points: number;
    solvedCount: number;
  }[];
  receivedFeedback: {
    rating: number;
    communication: number;
    problemSolving: number;
    comments: string;
    createdAt: string;
  } | null;
};

type HistoryResponse = {
  message?: string;
  history?: HistoryItem[];
};

export default function InterviewHistoryPage() {
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadHistory() {
      try {
        const response = await fetch(
          `${API_BASE_URL}/api/interviews/my-history`,
          {
            credentials: "include",
            cache: "no-store",
            signal: controller.signal,
          },
        );
        const data = (await response.json()) as HistoryResponse;
        if (!response.ok) {
          throw new Error(data.message || "Unable to load interview history");
        }
        setHistory(data.history ?? []);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load interview history",
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }

    void loadHistory();
    return () => controller.abort();
  }, []);

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-950 p-6 text-slate-100">
        <p role="status">Loading interview history...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-950 p-6 text-white">
      <div className="mx-auto max-w-4xl">
        <div className="mb-6 flex items-center justify-between gap-4">
          <h1 className="text-3xl font-bold">Interview History</h1>
          <Link
            href="/dashboard"
            className="rounded-lg bg-slate-800 px-4 py-2 hover:bg-slate-700"
          >
            Dashboard
          </Link>
        </div>

        {error ? (
          <p role="alert" className="text-red-300">
            {error}
          </p>
        ) : history.length === 0 ? (
          <p className="text-slate-400">No completed interviews yet.</p>
        ) : (
          <div className="space-y-4">
            {history.map((item) => (
              <article
                key={item.sessionId}
                className="rounded-xl border border-white/10 bg-slate-900 p-5"
              >
                <h2 className="text-xl font-semibold">
                  {item.subject || "Peer Interview"}
                </h2>
                <p className="mt-1 text-sm text-slate-400">
                  Completed:{" "}
                  {item.completedAt
                    ? new Date(item.completedAt).toLocaleString()
                    : "Date unavailable"}
                </p>

                {item.scores.length > 0 && (
                    <div className="mt-4 grid grid-cols-2 gap-3">
                      {item.scores.map((score) => (
                        <div
                          key={score.participant}
                          className="rounded-lg border border-slate-700 bg-slate-800 px-4 py-3"
                        >
                          <p className="text-sm text-slate-400">
                            {score.participant} · {score.solvedCount} solved
                          </p>
                          <p className="mt-1 font-semibold text-emerald-300">
                            {score.points} points
                          </p>
                        </div>
                      ))}
                    </div>
                )}

                <div className="mt-4 border-t border-slate-700 pt-4">
                  <h3 className="mb-2 font-medium">Feedback received</h3>
                  {item.receivedFeedback ? (
                    <div className="space-y-1">
                      <p>Overall: {item.receivedFeedback.rating}/5</p>
                      <p>
                        Communication: {item.receivedFeedback.communication}/5
                      </p>
                      <p>
                        Problem solving: {item.receivedFeedback.problemSolving}/5
                      </p>
                      {item.receivedFeedback.comments && (
                        <p className="mt-3 whitespace-pre-wrap text-slate-300">
                          {item.receivedFeedback.comments}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm text-slate-400">
                      Your peer has not submitted feedback yet.
                    </p>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
