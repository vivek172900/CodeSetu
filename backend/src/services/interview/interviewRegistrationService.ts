import mongoose from "mongoose";
import InterviewRegistration from "../../models/interview/InterviewRegistration";
import InterviewSlot from "../../models/interview/InterviewSlot";
import {
  INTERVIEW_DIFFICULTIES,
  REGISTRATION_WINDOW_HOURS,
  type InterviewDifficulty,
} from "../../utils/interviewConstants";

const REGISTRATION_WINDOW_MS =
  REGISTRATION_WINDOW_HOURS * 60 * 60 * 1000;

function isDuplicateKeyError(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    error.code === 11000
  );
}

export async function registerForInterview(
  slotId: string,
  userId: string,
  difficulty: unknown,
) {
  if (
    !mongoose.Types.ObjectId.isValid(slotId) ||
    !mongoose.Types.ObjectId.isValid(userId)
  ) {
    throw new Error("INVALID_ID");
  }
  if (
    typeof difficulty !== "string" ||
    !INTERVIEW_DIFFICULTIES.includes(difficulty as InterviewDifficulty)
  ) {
    throw new Error("INVALID_DIFFICULTY");
  }

  await Promise.all([InterviewSlot.init(), InterviewRegistration.init()]);
  await InterviewSlot.updateMany(
    { registeredCount: { $exists: false } },
    { $set: { registeredCount: 0 } },
  );

  const now = new Date();
  const slot = await InterviewSlot.findById(slotId);

  if (!slot) {
    throw new Error("SLOT_NOT_FOUND");
  }
  if (!slot.isActive) {
    throw new Error("SLOT_INACTIVE");
  }
  if (slot.mode !== "PEER") {
    throw new Error("NOT_PEER_SLOT");
  }
  if (slot.startsAt.getTime() <= now.getTime()) {
    throw new Error("REGISTRATION_CLOSED");
  }
  if (slot.startsAt.getTime() - now.getTime() > REGISTRATION_WINDOW_MS) {
    throw new Error("REGISTRATION_NOT_OPEN");
  }
  if (now.getTime() < slot.registrationOpensAt.getTime()) {
    throw new Error("REGISTRATION_NOT_OPEN");
  }
  if (now.getTime() >= slot.registrationClosesAt.getTime()) {
    throw new Error("REGISTRATION_CLOSED");
  }

  const existingRegistration = await InterviewRegistration.exists({
    slotId: slot._id,
    userId,
  });
  if (existingRegistration) {
    throw new Error("ALREADY_REGISTERED");
  }

  const reservedSlot = await InterviewSlot.findOneAndUpdate(
    {
      _id: slot._id,
      isActive: true,
      mode: "PEER",
      startsAt: { $gt: now },
      registrationOpensAt: { $lte: now },
      registrationClosesAt: { $gt: now },
      capacity: slot.capacity,
      registeredCount: { $lt: slot.capacity },
    },
    { $inc: { registeredCount: 1 } },
    { new: true },
  );

  if (!reservedSlot) {
    throw new Error("SLOT_FULL_OR_CLOSED");
  }

  try {
    return await InterviewRegistration.create({
      slotId: slot._id,
      userId,
      status: "REGISTERED",
      difficulty,
    });
  } catch (error) {
    await InterviewSlot.updateOne(
      { _id: slot._id, registeredCount: { $gt: 0 } },
      { $inc: { registeredCount: -1 } },
    );

    if (isDuplicateKeyError(error)) {
      throw new Error("ALREADY_REGISTERED");
    }

    throw error;
  }
}

export async function cancelInterviewRegistration(
  slotId: string,
  userId: string,
) {
  if (
    !mongoose.Types.ObjectId.isValid(slotId) ||
    !mongoose.Types.ObjectId.isValid(userId)
  ) {
    throw new Error("INVALID_ID");
  }

  await Promise.all([InterviewSlot.init(), InterviewRegistration.init()]);

  const now = new Date();
  const slot = await InterviewSlot.findOne({
    _id: slotId,
    startsAt: { $gt: now },
  });

  if (!slot) {
    throw new Error("SLOT_NOT_FOUND_OR_STARTED");
  }

  const registration = await InterviewRegistration.findOneAndUpdate(
    {
      slotId: slot._id,
      userId,
      status: "REGISTERED",
    },
    { $set: { status: "CANCELLED" } },
    { new: true },
  );

  if (!registration) {
    throw new Error("REGISTRATION_NOT_FOUND");
  }

  await InterviewSlot.updateOne(
    { _id: slot._id, registeredCount: { $gt: 0 } },
    { $inc: { registeredCount: -1 } },
  );

  return registration;
}
