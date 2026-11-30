import mongoose, { Document, Schema } from "mongoose";
import {
  INTERVIEW_MODES,
  INTERVIEW_DIFFICULTIES,
  INTERVIEW_STATUS,
  INTERVIEW_SUBJECTS,
  MAX_INTERVIEW_DURATION_MINUTES,
  type InterviewMode,
  type InterviewDifficulty,
  type InterviewStatus,
  type InterviewSubject,
} from "../../utils/interviewConstants";

export interface IInterviewQuestionRound {
  question: mongoose.Types.ObjectId;
  roundNumber: number;
  solver: mongoose.Types.ObjectId;
  interviewer: mongoose.Types.ObjectId;
  status: "ACTIVE" | "SOLVED";
  points: number;
  solvedAt: Date | null;
}

export interface IInterviewSession extends Document {
  slotId?: mongoose.Types.ObjectId;
  participants: mongoose.Types.ObjectId[];
  pairKey?: string;
  roomId?: string;
  subject: InterviewSubject;
  difficulty: InterviewDifficulty;
  codeLanguage: "javascript" | "python" | "java" | "cpp";
  mode: InterviewMode;
  status: InterviewStatus;
  scheduledAt?: Date;
  workspaceCode: string;
  startedAt: Date | null;
  endedAt?: Date;
  completedAt: Date | null;
  durationMinutes: number;
  questionRounds: IInterviewQuestionRound[];
}

const interviewQuestionRoundSchema = new Schema<IInterviewQuestionRound>(
  {
    question: {
      type: Schema.Types.ObjectId,
      ref: "InterviewQuestion",
      required: true,
    },
    roundNumber: {
      type: Number,
      required: true,
      min: 1,
    },
    solver: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    interviewer: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    status: {
      type: String,
      enum: ["ACTIVE", "SOLVED"],
      default: "ACTIVE",
      required: true,
    },
    points: {
      type: Number,
      default: 0,
      min: 0,
      required: true,
    },
    solvedAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false },
);

const interviewSessionSchema = new Schema<IInterviewSession>(
  {
    slotId: {
      type: Schema.Types.ObjectId,
      ref: "InterviewSlot",
    },
    participants: [
      {
        type: Schema.Types.ObjectId,
        required: true,
        ref: "User",
      },
    ],
    pairKey: {
      type: String,
    },
    roomId: {
      type: String,
    },
    subject: {
      type: String,
      required: true,
      enum: INTERVIEW_SUBJECTS,
    },
    difficulty: {
      type: String,
      enum: INTERVIEW_DIFFICULTIES,
      default: "MEDIUM",
      required: true,
    },
    codeLanguage: {
      type: String,
      enum: ["javascript", "python", "java", "cpp"],
      default: "javascript",
      required: true,
    },
    mode: {
      type: String,
      required: true,
      enum: INTERVIEW_MODES,
    },
    status: {
      type: String,
      enum: INTERVIEW_STATUS,
      default: "SCHEDULED",
    },
    scheduledAt: Date,
    workspaceCode: {
      type: String,
      default: "",
      maxlength: 50000,
    },
    startedAt: {
      type: Date,
      default: null,
    },
    endedAt: Date,
    completedAt: {
      type: Date,
      default: null,
    },
    durationMinutes: {
      type: Number,
      default: MAX_INTERVIEW_DURATION_MINUTES,
      min: 1,
      max: MAX_INTERVIEW_DURATION_MINUTES,
    },
    questionRounds: {
      type: [interviewQuestionRoundSchema],
      default: [],
    },
  },
  {
    timestamps: true,
  },
);

interviewSessionSchema.index({ slotId: 1, status: 1 });
interviewSessionSchema.index({ status: 1, scheduledAt: 1 });
interviewSessionSchema.index({ pairKey: 1 }, { unique: true, sparse: true });
interviewSessionSchema.index({ roomId: 1 }, { unique: true, sparse: true });

export default mongoose.model<IInterviewSession>(
  "InterviewSession",
  interviewSessionSchema,
);
