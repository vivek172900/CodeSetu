import mongoose from "mongoose";
import InterviewRegistration from "../../models/interview/InterviewRegistration";
import InterviewSlot from "../../models/interview/InterviewSlot";
import { JOIN_WINDOW_MINUTES } from "../../utils/interviewConstants";

const JOIN_WINDOW_MS = JOIN_WINDOW_MINUTES * 60 * 1000;

export async function joinInterviewSlot(slotId: string, userId: string) {
  if (
    !mongoose.Types.ObjectId.isValid(slotId) ||
    !mongoose.Types.ObjectId.isValid(userId)
  ) {
    throw new Error("INVALID_ID");
  }

  const slot = await InterviewSlot.findById(slotId);
  if (!slot || !slot.isActive) {
    throw new Error("SLOT_NOT_FOUND");
  }
  if (slot.mode !== "PEER") {
    throw new Error("NOT_PEER_SLOT");
  }

  const now = new Date();
  const startTime = slot.startsAt.getTime();
  const joinDeadline = startTime + JOIN_WINDOW_MS;

  if (now.getTime() < startTime) {
    throw new Error("TOO_EARLY");
  }
  if (now.getTime() >= joinDeadline) {
    throw new Error("JOIN_WINDOW_CLOSED");
  }

  const registration = await InterviewRegistration.findOneAndUpdate(
    {
      slotId: slot._id,
      userId,
      status: "REGISTERED",
      joinStatus: { $in: ["NOT_JOINED", null] },
    },
    {
      $set: {
        joinStatus: "JOINED",
        joinedAt: now,
      },
    },
    { new: true },
  );

  if (!registration) {
    const existing = await InterviewRegistration.findOne({
      slotId: slot._id,
      userId,
      status: "REGISTERED",
    });

    if (existing?.joinStatus === "JOINED") {
      throw new Error("ALREADY_JOINED");
    }

    throw new Error("REGISTRATION_REQUIRED");
  }

  return {
    registration,
    joinDeadline: new Date(joinDeadline),
  };
}
