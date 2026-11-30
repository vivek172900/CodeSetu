"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { API_BASE_URL } from "@/app/lib/auth";

type Props = {
  sessionId: string;
};

type ApiResponse = {
  message?: string;
};

type ScoreRoomResponse = ApiResponse & {
  room?: {
    currentUserId: string;
    roundState: {
      scores: {
        userId: string;
        points: number;
        solvedCount: number;
      }[];
    } | null;
  };
};

export default function InterviewFeedbackForm({ sessionId }: Props) {
  const [rating, setRating] = useState(5);
  const [communication, setCommunication] = useState(5);
  const [problemSolving, setProblemSolving] = useState(5);
  const [comments, setComments] = useState("");
  const [message, setMessage] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [scores, setScores] = useState<ScoreRoomResponse["room"] | null>(null);
  const [scoreError, setScoreError] = useState("");

  useEffect(() => {
    const controller = new AbortController();

    async function loadScores() {
      try {
        const response = await fetch(
          `${API_BASE_URL}/api/interviews/sessions/${sessionId}/room`,
          {
            credentials: "include",
            cache: "no-store",
            signal: controller.signal,
          },
        );
        const data = (await response.json()) as ScoreRoomResponse;
        if (!response.ok || !data.room) {
          throw new Error(data.message || "Could not load interview scores");
        }
        setScores(data.room);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setScoreError(
          loadError instanceof Error
            ? loadError.message
            : "Could not load interview scores",
        );
      }
    }

    void loadScores();
    return () => controller.abort();
  }, [sessionId]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting || submitted) return;

    setSubmitting(true);
    setMessage("");
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/interviews/${sessionId}/feedback`,
        {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            rating,
            communication,
            problemSolving,
            comments,
          }),
        },
      );
      const data = (await response.json()) as ApiResponse;

      if (response.status === 409) {
        setSubmitted(true);
        setMessage("You have already submitted feedback for this interview.");
        return;
      }
      if (!response.ok) {
        throw new Error(data.message || "Feedback submission failed");
      }

      setSubmitted(true);
      setMessage("Feedback submitted successfully.");
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "Feedback submission failed",
      );
    } finally {
      setSubmitting(false);
    }
  }

  function ratingInput(
    label: string,
    value: number,
    setValue: (nextValue: number) => void,
  ) {
    return (
      <label className="block">
        <span className="mb-2 block text-sm font-medium">{label}</span>
        <select
          value={value}
          onChange={(event) => setValue(Number(event.target.value))}
          disabled={submitted}
          className="w-full rounded-lg border border-slate-700 bg-slate-800 p-2 disabled:opacity-60"
        >
          {[5, 4, 3, 2, 1].map((number) => (
            <option key={number} value={number}>
              {number} / 5
            </option>
          ))}
        </select>
      </label>
    );
  }

  return (
    <>
      <section
        aria-labelledby="interview-scores-heading"
        className="mb-4 rounded-xl border border-white/10 bg-slate-900 p-5 text-white"
      >
        <h2 id="interview-scores-heading" className="text-xl font-semibold">
          Interview scores
        </h2>
        {scoreError ? (
          <p role="alert" className="mt-3 text-sm text-red-300">
            {scoreError}
          </p>
        ) : !scores ? (
          <p role="status" className="mt-3 text-sm text-slate-400">
            Loading scores...
          </p>
        ) : scores.roundState?.scores.length ? (
          <div className="mt-3 overflow-hidden rounded-lg border border-slate-700">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-800 text-slate-300">
                <tr>
                  <th scope="col" className="px-4 py-2">Participant</th>
                  <th scope="col" className="px-4 py-2">Solved</th>
                  <th scope="col" className="px-4 py-2">Points</th>
                </tr>
              </thead>
              <tbody>
                {scores.roundState.scores.map((score) => (
                  <tr key={score.userId} className="border-t border-slate-700">
                    <th scope="row" className="px-4 py-3 font-medium">
                      {score.userId === scores.currentUserId ? "You" : "Partner"}
                    </th>
                    <td className="px-4 py-3">{score.solvedCount}</td>
                    <td className="px-4 py-3 font-semibold text-emerald-300">
                      {score.points}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="border-t border-slate-700 px-4 py-2 text-xs text-slate-400">
              Easy: 1 point · Medium: 3 points · Hard: 5 points
            </p>
          </div>
        ) : (
          <p className="mt-3 text-sm text-slate-400">
            Scoring is available for two-person peer interviews.
          </p>
        )}
      </section>

      <form
        onSubmit={(event) => void handleSubmit(event)}
        className="space-y-4 rounded-xl border border-white/10 bg-slate-900 p-5 text-white"
      >
        <h2 className="text-xl font-semibold">Interview Feedback</h2>
        <p className="text-sm text-slate-400">
          Give constructive feedback to your interview partner.
        </p>

        {ratingInput("Overall rating", rating, setRating)}
        {ratingInput("Communication", communication, setCommunication)}
        {ratingInput("Problem solving", problemSolving, setProblemSolving)}

        <label className="block">
          <span className="mb-2 block text-sm font-medium">Comments</span>
          <textarea
            value={comments}
            onChange={(event) => setComments(event.target.value)}
            maxLength={1000}
            rows={4}
            placeholder="What went well? What could improve?"
            disabled={submitted}
            className="w-full rounded-lg border border-slate-700 bg-slate-800 p-3 disabled:opacity-60"
          />
        </label>

        {message && (
          <p role="status" className="text-sm text-blue-200">
            {message}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={submitting || submitted}
            className="rounded-lg bg-blue-600 px-4 py-2 font-medium hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting
              ? "Submitting..."
              : submitted
                ? "Feedback submitted"
                : "Submit Feedback"}
          </button>
          {submitted && (
            <Link
              href="/dashboard"
              className="rounded-lg bg-slate-700 px-4 py-2 font-medium hover:bg-slate-600"
            >
              Return to dashboard
            </Link>
          )}
        </div>
      </form>
    </>
  );
}
