import mongoose, { Document, Schema } from "mongoose";
import {
  INTERVIEW_MODES,
  INTERVIEW_SUBJECTS,
  type InterviewMode,
  type InterviewSubject,
} from "../../utils/interviewConstants";

export interface IInterviewSlot extends Document {
  subject: InterviewSubject;
  mode: InterviewMode;
  startsAt: Date;
  endsAt: Date;
  registrationOpensAt: Date;
  registrationClosesAt: Date;
  capacity: number;
  registeredCount: number;
  isActive: boolean;
  matchingStatus: "WAITING" | "MATCHING" | "COMPLETED";
  matchingStartedAt: Date | null;
  matchingCompletedAt: Date | null;
}

const interviewSlotSchema = new Schema<IInterviewSlot>(
  {
    subject: {
      type: String,
      required: true,
      enum: INTERVIEW_SUBJECTS,
    },
    mode: {
      type: String,
      required: true,
      enum: INTERVIEW_MODES,
      default: "PEER",
    },
    startsAt: {
      type: Date,
      required: true,
    },
    endsAt: {
      type: Date,
      required: true,
    },
    registrationOpensAt: {
      type: Date,
      required: true,
    },
    registrationClosesAt: {
      type: Date,
      required: true,
    },
    capacity: {
      type: Number,
      default: 100,
      min: 2,
    },
    registeredCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    matchingStatus: {
      type: String,
      enum: ["WAITING", "MATCHING", "COMPLETED"],
      default: "WAITING",
    },
    matchingStartedAt: {
      type: Date,
      default: null,
    },
    matchingCompletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  },
);

interviewSlotSchema.index({ subject: 1, startsAt: 1 });
interviewSlotSchema.index(
  {
    subject: 1,
    mode: 1,
    startsAt: 1,
  },
  {
    unique: true,
  },
);

export default mongoose.model<IInterviewSlot>(
  "InterviewSlot",
  interviewSlotSchema,
);
