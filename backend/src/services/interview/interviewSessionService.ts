import mongoose from "mongoose";
import InterviewSession from "../../models/interview/InterviewSession";

function isParticipant(
  participants: mongoose.Types.ObjectId[],
  userId: string,
) {
  return participants.some((participant) => String(participant) === userId);
}

async function getAuthorizedSession(sessionId: string, userId: string) {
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
  if (!isParticipant(session.participants, userId)) {
    throw new Error("NOT_A_PARTICIPANT");
  }

  return session;
}

export async function startInterviewSession(
  sessionId: string,
  userId: string,
) {
  const session = await getAuthorizedSession(sessionId, userId);

  if (session.status === "LIVE") {
    return session;
  }
  if (session.status === "COMPLETED") {
    throw new Error("SESSION_COMPLETED");
  }
  if (session.status === "CANCELLED") {
    throw new Error("SESSION_CANCELLED");
  }

  throw new Error("SESSION_NOT_LIVE");
}

export async function completeInterviewSession(
  sessionId: string,
  userId: string,
) {
  const session = await getAuthorizedSession(sessionId, userId);

  if (session.status === "COMPLETED") {
    return session;
  }
  if (session.status === "CANCELLED") {
    throw new Error("SESSION_CANCELLED");
  }
  if (session.status !== "LIVE") {
    throw new Error("SESSION_NOT_LIVE");
  }

  const completedAt = new Date();
  const updated = await InterviewSession.findOneAndUpdate(
    {
      _id: session._id,
      status: "LIVE",
    },
    {
      $set: {
        status: "COMPLETED",
        completedAt,
      },
    },
    { new: true },
  );

  if (updated) {
    return updated;
  }

  const current = await InterviewSession.findById(session._id);
  if (current?.status === "COMPLETED") {
    return current;
  }
  throw new Error("SESSION_COULD_NOT_COMPLETE");
}
