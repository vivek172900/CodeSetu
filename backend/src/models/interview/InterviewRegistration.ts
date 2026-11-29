import mongoose, { Document, Schema } from "mongoose";
import {
  INTERVIEW_DIFFICULTIES,
  type InterviewDifficulty,
} from "../../utils/interviewConstants";

export interface IInterviewRegistration extends Document {
  userId: mongoose.Types.ObjectId;
  slotId: mongoose.Types.ObjectId;
  difficulty: InterviewDifficulty;
  status: "REGISTERED" | "CANCELLED" | "ATTENDED" | "ABSENT";
  registeredAt: Date;
  joinedAt: Date | null;
  joinStatus: "NOT_JOINED" | "JOINED" | "LATE" | "NO_SHOW";
}

const registrationSchema = new Schema<IInterviewRegistration>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: "User",
    },
    slotId: {
      type: Schema.Types.ObjectId,
      required: true,
      ref: "InterviewSlot",
    },
    difficulty: {
      type: String,
      enum: INTERVIEW_DIFFICULTIES,
      default: "MEDIUM",
      required: true,
    },
    status: {
      type: String,
      enum: ["REGISTERED", "CANCELLED", "ATTENDED", "ABSENT"],
      default: "REGISTERED",
    },
    registeredAt: {
      type: Date,
      default: Date.now,
    },
    joinedAt: {
      type: Date,
      default: null,
    },
    joinStatus: {
      type: String,
      enum: ["NOT_JOINED", "JOINED", "LATE", "NO_SHOW"],
      default: "NOT_JOINED",
    },
  },
  {
    timestamps: true,
  },
);

registrationSchema.index({ userId: 1, slotId: 1 }, { unique: true });

export default mongoose.model<IInterviewRegistration>(
  "InterviewRegistration",
  registrationSchema,
);
