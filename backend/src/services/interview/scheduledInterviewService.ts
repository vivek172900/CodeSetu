import mongoose from "mongoose";
import InterviewSession from "../../models/interview/InterviewSession";
import {
  INTERVIEW_SUBJECTS,
  MAX_INTERVIEW_DURATION_MINUTES,
  type InterviewSubject,
} from "../../utils/interviewConstants";

const MIN_SCHEDULE_LEAD_MS = 5 * 60 * 1000;
const MAX_SCHEDULE_LEAD_MS = 30 * 24 * 60 * 60 * 1000;

export async function scheduleRecruiterInterview(
  userId: string,
  subject: string,
  scheduledAtValue: string,
) {
  if (!mongoose.Types.ObjectId.isValid(userId)) {
    throw new Error("INVALID_USER_ID");
  }
  if (!INTERVIEW_SUBJECTS.includes(subject as InterviewSubject)) {
    throw new Error("INVALID_SUBJECT");
  }

  const scheduledAt = new Date(scheduledAtValue);
  const timeUntilInterview = scheduledAt.getTime() - Date.now();
  if (
    !Number.isFinite(scheduledAt.getTime()) ||
    timeUntilInterview < MIN_SCHEDULE_LEAD_MS ||
    timeUntilInterview > MAX_SCHEDULE_LEAD_MS
  ) {
    throw new Error("INVALID_SCHEDULE_TIME");
  }

  return InterviewSession.create({
    participants: [userId],
    subject: subject as InterviewSubject,
    mode: "RECRUITER",
    status: "SCHEDULED",
    scheduledAt,
    startedAt: null,
    completedAt: null,
    durationMinutes: MAX_INTERVIEW_DURATION_MINUTES,
  });
}

export async function activateDueInterviewSessions() {
  const now = new Date();
  const sessions = await InterviewSession.find({
    status: "SCHEDULED",
    $or: [
      { scheduledAt: { $lte: now } },
      {
        mode: "PEER",
        scheduledAt: { $exists: false },
        startedAt: { $lte: now },
      },
    ],
  }).select("_id durationMinutes");

  let activatedCount = 0;
  for (const session of sessions) {
    const startedAt = new Date();
    const result = await InterviewSession.updateOne(
      { _id: session._id, status: "SCHEDULED" },
      {
        $set: {
          status: "LIVE",
          startedAt,
          endedAt: new Date(
            startedAt.getTime() + session.durationMinutes * 60 * 1000,
          ),
        },
      },
    );
    activatedCount += result.modifiedCount;
  }

  return activatedCount;
}
