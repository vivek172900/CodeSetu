import mongoose from "mongoose";
import InterviewFeedback from "../../models/interview/InterviewFeedback";
import InterviewSession from "../../models/interview/InterviewSession";

export type SubmitInterviewFeedbackInput = {
  sessionId: string;
  reviewerId: string;
  rating: number;
  communication: number;
  problemSolving: number;
  comments: string;
};

function isRating(value: number) {
  return Number.isInteger(value) && value >= 1 && value <= 5;
}

export async function submitInterviewFeedback(
  input: SubmitInterviewFeedbackInput,
) {
  const {
    sessionId,
    reviewerId,
    rating,
    communication,
    problemSolving,
    comments,
  } = input;

  if (
    !mongoose.Types.ObjectId.isValid(sessionId) ||
    !mongoose.Types.ObjectId.isValid(reviewerId)
  ) {
    throw new Error("INVALID_ID");
  }
  if (![rating, communication, problemSolving].every(isRating)) {
    throw new Error("INVALID_RATING");
  }
  if (typeof comments !== "string" || comments.length > 1000) {
    throw new Error("INVALID_COMMENTS");
  }

  const session = await InterviewSession.findById(sessionId).select(
    "participants status",
  );
  if (!session) {
    throw new Error("SESSION_NOT_FOUND");
  }
  const participants = session.participants.map(String);
  if (!participants.includes(reviewerId)) {
    throw new Error("NOT_A_PARTICIPANT");
  }
  if (session.status !== "COMPLETED") {
    throw new Error("SESSION_NOT_COMPLETED");
  }
  if (participants.length !== 2) {
    throw new Error("INVALID_PARTICIPANTS");
  }

  const recipientId = participants.find(
    (participantId) => participantId !== reviewerId,
  );
  if (!recipientId) {
    throw new Error("INVALID_PARTICIPANTS");
  }

  return InterviewFeedback.create({
    sessionId: session._id,
    fromUserId: reviewerId,
    toUserId: recipientId,
    rating,
    communication,
    problemSolving,
    comments: comments.trim(),
  });
}
