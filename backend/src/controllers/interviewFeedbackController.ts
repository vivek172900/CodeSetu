import { Request, Response } from "express";
import mongoose from "mongoose";
import InterviewFeedback from "../models/interview/InterviewFeedback";
import InterviewRegistration from "../models/interview/InterviewRegistration";
import InterviewSession from "../models/interview/InterviewSession";
import InterviewSlot from "../models/interview/InterviewSlot";
import type { SessionUser } from "../services/authToken.service";
import { submitInterviewFeedback } from "../services/interview/interviewFeedbackService";
import { getInterviewRoundState } from "../services/interview/interviewRoundService";

type InterviewHistoryRecord = {
  sessionId: string;
  registrationId: string | null;
  subject: string;
  mode: string;
  difficulty: string;
  status: string;
  scheduledAt: Date | null;
  slotStartsAt: Date | null;
  registeredAt: Date | null;
  joined: boolean;
  startedAt: Date | null;
  completedAt: Date | null;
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
    createdAt: Date;
  } | null;
};

function getAuthenticatedUserId(res: Response) {
  const sessionUser = res.locals.sessionUser as SessionUser | undefined;
  return sessionUser?.id;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function submitFeedback(req: Request, res: Response) {
  const reviewerId = getAuthenticatedUserId(res);
  if (!reviewerId) {
    return res.status(401).json({ message: "Authentication required" });
  }
  if (typeof req.params.sessionId !== "string" || !isRecord(req.body)) {
    return res.status(400).json({ message: "Invalid feedback request" });
  }

  const { rating, communication, problemSolving, comments } = req.body;
  if (
    typeof rating !== "number" ||
    typeof communication !== "number" ||
    typeof problemSolving !== "number" ||
    (comments !== undefined && typeof comments !== "string")
  ) {
    return res.status(400).json({ message: "Invalid feedback values" });
  }

  try {
    const feedback = await submitInterviewFeedback({
      sessionId: req.params.sessionId,
      reviewerId,
      rating,
      communication,
      problemSolving,
      comments: comments ?? "",
    });

    return res.status(201).json({ success: true, feedback });
  } catch (error) {
    const knownErrors: Record<string, { status: number; message: string }> = {
      INVALID_ID: { status: 400, message: "Invalid session or user ID" },
      INVALID_RATING: {
        status: 400,
        message: "Ratings must be integers between 1 and 5",
      },
      INVALID_COMMENTS: {
        status: 400,
        message: "Comments must be 1000 characters or fewer",
      },
      SESSION_NOT_FOUND: { status: 404, message: "Interview session not found" },
      SESSION_NOT_COMPLETED: {
        status: 400,
        message: "Feedback is available after the interview ends",
      },
      NOT_A_PARTICIPANT: {
        status: 403,
        message: "You are not a participant in this interview",
      },
      INVALID_PARTICIPANTS: {
        status: 400,
        message: "Could not identify the other participant",
      },
    };

    if (error instanceof mongoose.mongo.MongoServerError && error.code === 11000) {
      return res.status(409).json({
        message: "You have already submitted feedback for this interview",
      });
    }
    const response =
      error instanceof Error ? knownErrors[error.message] : undefined;
    if (response) {
      return res.status(response.status).json({ message: response.message });
    }

    console.error("Interview feedback submission error:", error);
    return res.status(500).json({ message: "Unable to submit feedback" });
  }
}

export async function getReceivedFeedback(_req: Request, res: Response) {
  const userId = getAuthenticatedUserId(res);
  if (!userId) {
    return res.status(401).json({ message: "Authentication required" });
  }

  try {
    const feedback = await InterviewFeedback.find({ toUserId: userId })
      .select("sessionId rating communication problemSolving comments comment createdAt")
      .sort({ createdAt: -1 })
      .lean();

    return res.status(200).json({ success: true, feedback });
  } catch (error) {
    console.error("Received feedback error:", error);
    return res.status(500).json({ message: "Unable to load feedback" });
  }
}

export async function getInterviewHistory(_req: Request, res: Response) {
  const userId = getAuthenticatedUserId(res);
  if (!userId) {
    return res.status(401).json({ message: "Authentication required" });
  }
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    return res.status(400).json({ message: "Invalid user ID" });
  }

  try {
    const [sessions, registrations] = await Promise.all([
      InterviewSession.find({ participants: userId })
        .select(
          "slotId subject mode difficulty status scheduledAt startedAt endedAt completedAt durationMinutes participants questionRounds",
        )
        .sort({ completedAt: -1, startedAt: -1, scheduledAt: -1 })
        .lean(),
      InterviewRegistration.find({ userId })
        .select("slotId status registeredAt joinedAt joinStatus difficulty")
        .sort({ registeredAt: -1 })
        .lean(),
    ]);
    const slotIds = registrations.map((registration) => registration.slotId);
    const slots = await InterviewSlot.find({ _id: { $in: slotIds } })
      .select("subject mode startsAt endsAt")
      .lean();
    const slotsById = new Map(
      slots.map((slot) => [String(slot._id), slot]),
    );

    const sessionIds = sessions.map((session) => session._id);
    const feedback = await InterviewFeedback.find({
      sessionId: { $in: sessionIds },
      $or: [{ toUserId: userId }, { fromUserId: userId }],
    })
      .select(
        "sessionId fromUserId toUserId rating communication problemSolving comments comment createdAt",
      )
      .lean();

    const receivedFeedbackBySession = new Map(
      feedback
        .filter((item) => String(item.toUserId) === userId)
        .map((item) => [
          String(item.sessionId),
          {
            rating: item.rating,
            communication: item.communication,
            problemSolving: item.problemSolving,
            comments: item.comments ?? item.comment ?? "",
            createdAt: item.createdAt,
          },
        ]),
    );
    const submittedFeedbackSessionIds = new Set(
      feedback
        .filter((item) => String(item.fromUserId) === userId)
        .map((item) => String(item.sessionId)),
    );
    const registrationsBySlot = new Map(
      registrations.map((registration) => [
        String(registration.slotId),
        registration,
      ]),
    );

    const history: InterviewHistoryRecord[] = sessions.map((session) => {
      const registration = session.slotId
        ? registrationsBySlot.get(String(session.slotId))
        : undefined;
      const endTime = session.completedAt ?? session.endedAt ?? null;
      const elapsedMinutes =
        session.startedAt && endTime
          ? Math.max(
              0,
              Math.round(
                (new Date(endTime).getTime() -
                  new Date(session.startedAt).getTime()) /
                  60_000,
              ),
            )
          : null;
      const roundState = getInterviewRoundState(session);

      return {
        sessionId: String(session._id),
        registrationId: registration ? String(registration._id) : null,
        subject: session.subject,
        mode: session.mode,
        difficulty: session.difficulty ?? registration?.difficulty ?? "MEDIUM",
        status: session.status,
        scheduledAt: session.scheduledAt ?? null,
        slotStartsAt: registration
          ? slotsById.get(String(registration.slotId))?.startsAt ?? null
          : null,
        registeredAt: registration?.registeredAt ?? null,
        joined: registration?.joinStatus === "JOINED",
        startedAt: session.startedAt,
        completedAt: session.completedAt,
        durationMinutes: elapsedMinutes,
        scores:
          roundState?.scores.map((score) => ({
            participant: score.userId === userId ? "You" : "Partner",
            points: score.points,
            solvedCount: score.solvedCount,
          })) ?? [],
        feedbackSubmitted: submittedFeedbackSessionIds.has(
          String(session._id),
        ),
        receivedFeedback:
          receivedFeedbackBySession.get(String(session._id)) ?? null,
      };
    });

    const sessionsBySlot = new Set(
      sessions
        .filter((session) => session.slotId)
        .map((session) => String(session.slotId)),
    );
    for (const registration of registrations) {
      const slotId = String(registration.slotId);
      if (sessionsBySlot.has(slotId)) continue;

      const slot = slotsById.get(slotId);
      history.push({
        sessionId: "",
        registrationId: String(registration._id),
        subject: slot?.subject ?? "Peer interview",
        mode: "PEER",
        difficulty: registration.difficulty ?? "MEDIUM",
        status: registration.joinStatus === "NO_SHOW"
          ? "NO_SHOW"
          : registration.status,
        scheduledAt: null,
        slotStartsAt: slot?.startsAt ?? null,
        registeredAt: registration.registeredAt,
        joined: registration.joinStatus === "JOINED",
        startedAt: null,
        completedAt: null,
        durationMinutes: null,
        scores: [],
        feedbackSubmitted: false,
        receivedFeedback: null,
      });
    }

    history.sort((left, right) => {
      const leftDate = new Date(
        left.startedAt ?? left.slotStartsAt ?? left.registeredAt ?? 0,
      ).getTime();
      const rightDate = new Date(
        right.startedAt ?? right.slotStartsAt ?? right.registeredAt ?? 0,
      ).getTime();
      return rightDate - leftDate;
    });

    return res.status(200).json({ success: true, history });
  } catch (error) {
    console.error("Interview history error:", error);
    return res.status(500).json({ message: "Unable to load interview history" });
  }
}
