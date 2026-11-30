import mongoose from "mongoose";
import InterviewSession from "../../models/interview/InterviewSession";
import { MAX_INTERVIEW_DURATION_MINUTES } from "../../utils/interviewConstants";
import { getInterviewRoundState } from "./interviewRoundService";

function isParticipant(
  participants: mongoose.Types.ObjectId[],
  userId: string,
) {
  return participants.some((participant) => String(participant) === userId);
}

export async function getInterviewRoom(
  sessionId: string,
  userId: string,
  allowAdminPreview = false,
) {
  if (
    !mongoose.Types.ObjectId.isValid(sessionId) ||
    !mongoose.Types.ObjectId.isValid(userId)
  ) {
    throw new Error("INVALID_ID");
  }

  const session = await InterviewSession.findById(sessionId);
  if (!session) {
    throw new Error("SESSION_NOT_FOUND");
  }
  if (!allowAdminPreview && !isParticipant(session.participants, userId)) {
    throw new Error("NOT_A_PARTICIPANT");
  }
  if (session.status === "CANCELLED") {
    throw new Error("SESSION_NOT_ACTIVE");
  }
  if (session.status !== "LIVE" && session.status !== "COMPLETED") {
    throw new Error("SESSION_NOT_LIVE");
  }

  const roomId = String(session._id);
  if (session.roomId !== roomId) {
    await InterviewSession.updateOne(
      { _id: session._id },
      { $set: { roomId } },
    );
  }

  return {
    sessionId: String(session._id),
    roomId,
    status: session.status,
    subject: session.subject,
    difficulty: session.difficulty,
    mode: session.mode,
    startsAt: session.startedAt,
    endsAt: session.endedAt,
    participants: session.participants.map(String),
    currentUserId: userId,
    roundState: getInterviewRoundState(session),
    maxDurationMinutes: MAX_INTERVIEW_DURATION_MINUTES,
  };
}
